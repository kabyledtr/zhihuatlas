import { TTL } from "../cache.ts";
import { type Cached, limiterFor, type SourceContext } from "../context.ts";
import { ProviderError } from "../errors.ts";
import { fetchJson, requireKey } from "../http.ts";

/**
 * API officielle du Zhihu Open Platform (developer.zhihu.com), la seule voie autorisée pour Zhihu.
 *
 * Ce que d'autres équipes ont mesuré en vrai (S3) et qui guide ce client :
 * - le quota réel peut être très inférieur à la doc (10 recherches/jour mesurées contre 5 000 annoncées) :
 *   on lit `/api/v1/quota` avant d'appeler, on ne bloque que sur un « reste = 0 » explicite ;
 * - chaque requête est mise en cache et jamais refaite ; `ZHIHU_OFFLINE=1` ne sert que le cache (démo) ;
 * - les codes métier sont dans le corps (HTTP 200) : 10001 paramètre, 20001 clé, 30001 limite ou quota,
 *   30002 quota du jour épuisé, 30003 contrôle des risques, 90001 erreur interne.
 * La clé (`ZHIHU_ACCESS_SECRET`) n'apparaît jamais dans un message, un log ou le cache.
 */
const BASE = "https://developer.zhihu.com";
/** Pas de limite publiée : un appel par seconde reste prudent. */
const MIN_INTERVAL_MS = 1_000;
const QUOTA_TTL_MS = 5 * 60 * 1000;

/** Groupe de quota (APIID renvoyé par /api/v1/quota) de chaque opération. */
export const ZHIHU_QUOTA_GROUP = {
  search: "zhihu_search",
  globalSearch: "global_search",
  answers: "question_answers",
  zhida: "zhida_openai",
  /**
   * questions recommandées par thème : groupe « question_discovery » (100 par jour), pas « creator ». Vérifié le 5/12 :
   * question_discovery à 0/100 et creator intact à 500/500, et l'appel répond « 30002 quota exceeded ».
   */
  questions: "question_discovery",
} as const;

export interface ZhihuSearchItem {
  Title?: string;
  ContentType?: string;
  ContentID?: string;
  ContentText?: string;
  Url?: string;
  CommentCount?: number;
  VoteUpCount?: number;
  AuthorName?: string;
  AuthorBadgeText?: string;
  EditTime?: number;
  CommentInfoList?: { Content?: string }[];
  /** 1 faible à 4 très haute autorité (chaîne dans la réponse). */
  AuthorityLevel?: string | number;
  RankingScore?: number;
}

export interface ZhihuAnswerItem {
  ContentType?: string;
  ContentToken?: string;
  Url?: string;
  Summary?: string;
}

interface Envelope<T> {
  Code?: number;
  code?: number;
  Message?: string;
  Data?: T;
  data?: T;
}

export interface QuotaEntry {
  total: number | null;
  remaining: number | null;
}

function headers(secret: string): Record<string, string> {
  return {
    Authorization: `Bearer ${secret}`,
    "X-Request-Timestamp": String(Math.floor(Date.now() / 1000)),
    "Content-Type": "application/json",
  };
}

/** Traduit le code métier Zhihu en erreur typée (le relais sait alors s'il faut réessayer ou passer). */
export function checkZhihuCode<T>(body: Envelope<T>): T {
  const code = body.Code ?? body.code ?? 0;
  const msg = (body.Message ?? "").slice(0, 120);
  if (code === 0) return (body.Data ?? body.data) as T;
  if (code === 20001) throw new ProviderError("no_key", `clé Zhihu refusée (20001) ${msg}`);
  if (code === 30001 || code === 30002) throw new ProviderError("budget", `quota ou limite Zhihu atteint (${code}) ${msg}`);
  if (code === 30003) throw new ProviderError("budget", `contrôle des risques Zhihu (30003) ${msg}`);
  if (code === 10001) throw new ProviderError("http", `paramètre refusé par Zhihu (10001) ${msg}`);
  throw new ProviderError("http", `erreur Zhihu ${code} ${msg}`, { retryable: code === 90001 });
}

async function zhihuGet<T>(
  ctx: SourceContext,
  path: string,
  params: Record<string, string>,
  signal?: AbortSignal,
): Promise<T> {
  const secret = requireKey(ctx.env, "ZHIHU_ACCESS_SECRET");
  const url = `${BASE}${path}?${new URLSearchParams(params)}`;
  return limiterFor(ctx, "zhihu", MIN_INTERVAL_MS).schedule(async () => {
    const body = await fetchJson<Envelope<T>>(
      url,
      { headers: headers(secret) },
      { fetch: ctx.fetch, signal },
    );
    return checkZhihuCode(body);
  });
}

// ---- quota ----

const quotaState = new WeakMap<SourceContext, { at: number; groups: Map<string, QuotaEntry> }>();

/** Lecture tolérante : Data peut être une liste, un objet { Items } ou un dictionnaire par APIID. */
export function parseQuota(data: unknown): Map<string, QuotaEntry> {
  const groups = new Map<string, QuotaEntry>();
  const num = (v: unknown) =>
    typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : null;
  const raw = data as Record<string, unknown> | unknown[] | null;
  const list: unknown[] = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as Record<string, unknown>)?.Items)
      ? ((raw as Record<string, unknown>).Items as unknown[])
      : Object.entries(raw ?? {}).map(([k, v]) => ({ APIID: k, ...(v as object) }));
  for (const it of list) {
    const o = it as Record<string, unknown>;
    const id = (o.APIID ?? o.ApiId ?? o.ApiID ?? o.Name) as string | undefined;
    if (!id) continue;
    const total = num(o.TotalQuota ?? o.Total);
    const used = num(o.UsedQuota ?? o.Used);
    let remaining = num(o.RemainingQuota ?? o.Remaining);
    if (remaining === null && total !== null && used !== null) remaining = total - used;
    groups.set(id, { total, remaining });
  }
  return groups;
}

/** Quota du jour, relu au plus toutes les 5 minutes. `null` si illisible (n'empêche alors aucun appel). */
export async function zhihuQuota(
  ctx: SourceContext,
  signal?: AbortSignal,
): Promise<Map<string, QuotaEntry> | null> {
  const s = quotaState.get(ctx);
  if (s && ctx.now() - s.at < QUOTA_TTL_MS) return s.groups;
  try {
    const groups = parseQuota(await zhihuGet<unknown>(ctx, "/api/v1/quota", {}, signal));
    quotaState.set(ctx, { at: ctx.now(), groups });
    return groups;
  } catch (err) {
    if (err instanceof ProviderError && err.kind === "no_key") throw err;
    return null;
  }
}

/** Refuse l'appel seulement si le quota dit explicitement qu'il ne reste rien ; décompte local ensuite. */
async function spend(ctx: SourceContext, group: string, signal?: AbortSignal): Promise<void> {
  const groups = await zhihuQuota(ctx, signal);
  const entry = groups?.get(group);
  if (entry?.remaining !== null && entry?.remaining !== undefined) {
    if (entry.remaining <= 0)
      throw new ProviderError(
        "budget",
        `quota Zhihu ${group} épuisé pour aujourd'hui (${entry.total ?? "?"}/jour)`,
      );
    entry.remaining -= 1;
  }
}

/**
 * Cache d'abord, toujours : une requête Zhihu n'est jamais refaite. En mode `ZHIHU_OFFLINE=1`, seul le cache
 * répond (démo sans consommer de quota) ; un manque est signalé, jamais remplacé par un résultat vide.
 */
async function cachedCall<T>(
  ctx: SourceContext,
  key: string,
  ttl: number,
  group: string,
  load: () => Promise<T>,
  signal?: AbortSignal,
): Promise<Cached<T>> {
  const hit = await ctx.cache.get<T>(key, ttl);
  if (hit !== undefined) return { value: hit, fromCache: true };
  if (ctx.env.ZHIHU_OFFLINE === "1")
    throw new ProviderError(
      "budget",
      "mode hors ligne : cette requête Zhihu n'a pas encore de résultat enregistré",
    );
  await spend(ctx, group, signal);
  const value = await load();
  await ctx.cache.set(key, value);
  ctx.ledger.record({ provider: "zhihu", op: group, micros: 0, units: "1 appel (quota du jour)" });
  return { value, fromCache: false };
}

// ---- endpoints ----

/** Recherche dans Zhihu : 10 résultats au plus, pas de pagination (HasMore toujours faux). */
export async function zhihuSearch(
  ctx: SourceContext,
  params: { query: string; count?: number },
  signal?: AbortSignal,
): Promise<Cached<ZhihuSearchItem[]>> {
  const query = params.query.trim();
  const count = Math.min(10, Math.max(1, params.count ?? 10));
  return cachedCall(
    ctx,
    `zhihu:search:${count}:${query.toLowerCase()}`,
    TTL.search,
    ZHIHU_QUOTA_GROUP.search,
    async () => {
      const data = await zhihuGet<{ Items?: ZhihuSearchItem[] }>(
        ctx,
        "/api/v1/content/zhihu_search",
        { Query: query, Count: String(count) },
        signal,
      );
      return data?.Items ?? [];
    },
    signal,
  );
}

/**
 * Recherche sur le web CHINOIS de Zhihu (global_search), limitée à des sites : 20 résultats au plus.
 * Sert aux sites d'avis chinois (什么值得买…) pour les marchés chinois ; ne couvre pas les forums étrangers.
 */
export async function zhihuGlobalSearch(
  ctx: SourceContext,
  params: { query: string; hosts: string[]; count?: number },
  signal?: AbortSignal,
): Promise<Cached<ZhihuSearchItem[]>> {
  const query = params.query.trim();
  const count = Math.min(20, Math.max(1, params.count ?? 10));
  const filter = params.hosts.map((h) => `host=="${h}"`).join(" OR ");
  return cachedCall(
    ctx,
    `zhihu:global:${count}:${filter}:${query.toLowerCase()}`,
    TTL.search,
    ZHIHU_QUOTA_GROUP.globalSearch,
    async () => {
      const data = await zhihuGet<{ Items?: ZhihuSearchItem[] }>(
        ctx,
        "/api/v1/content/global_search",
        { Query: query, Count: String(count), ...(filter ? { Filter: filter } : {}) },
        signal,
      );
      return data?.Items ?? [];
    },
    signal,
  );
}

/** Questions Zhihu ouvertes sur un thème (titre et lien), pour inviter l'entreprise à y répondre. */
export async function zhihuQuestionRecommend(
  ctx: SourceContext,
  params: { query: string; count?: number },
  signal?: AbortSignal,
): Promise<Cached<{ Title?: string; Url?: string }[]>> {
  const query = params.query.trim();
  const count = Math.min(20, Math.max(1, params.count ?? 5));
  return cachedCall(
    ctx,
    `zhihu:recommend:${count}:${query.toLowerCase()}`,
    TTL.search,
    ZHIHU_QUOTA_GROUP.questions,
    async () => {
      const data = await zhihuGet<{ Items?: { Title?: string; Url?: string }[] }>(
        ctx,
        "/api/v1/user/question_recommendations",
        { Query: query, Count: String(count) },
        signal,
      );
      return data?.Items ?? [];
    },
    signal,
  );
}

/** Réponses d'une question (résumés seulement), 50 au plus par appel. */
export async function zhihuQuestionAnswers(
  ctx: SourceContext,
  params: { questionUrl: string; limit?: number; offset?: number },
  signal?: AbortSignal,
): Promise<Cached<ZhihuAnswerItem[]>> {
  const limit = Math.min(50, Math.max(1, params.limit ?? 20));
  const offset = Math.max(0, params.offset ?? 0);
  return cachedCall(
    ctx,
    `zhihu:answers:${limit}:${offset}:${params.questionUrl}`,
    TTL.url,
    ZHIHU_QUOTA_GROUP.answers,
    async () => {
      const data = await zhihuGet<{ Items?: ZhihuAnswerItem[] }>(
        ctx,
        "/api/v1/content/question_answers",
        { QuestionUrl: params.questionUrl, Offset: String(offset), Limit: String(limit) },
        signal,
      );
      return data?.Items ?? [];
    },
    signal,
  );
}

export type ZhidaModel = "zhida-fast-1p5" | "zhida-thinking-1p5" | "zhida-agent";

export interface ZhidaAnswer {
  model: string;
  content: string;
  /** Raisonnement du modèle (non affiché, gardé pour l'audit). */
  reasoning: string | null;
}

interface ZhidaResponse {
  model?: string;
  choices?: { message?: { content?: string; reasoning_content?: string } }[];
  Code?: number;
  code?: number;
  Message?: string;
}

/**
 * 直答 (Zhida), l'IA de recherche de Zhihu, au format OpenAI. Elle cherche elle-même dans Zhihu et le web
 * chinois puis répond : c'est la meilleure source pour « ce que croient les vendeurs chinois ».
 * 100 appels par jour : la réponse est gardée 30 jours, jamais redemandée.
 */
export async function zhidaAsk(
  ctx: SourceContext,
  params: { question: string; model?: ZhidaModel },
  signal?: AbortSignal,
): Promise<Cached<ZhidaAnswer>> {
  const model = params.model ?? "zhida-thinking-1p5";
  const question = params.question.trim();
  return cachedCall(
    ctx,
    `zhida:${model}:${question}`,
    TTL.url,
    ZHIHU_QUOTA_GROUP.zhida,
    async () => {
      const secret = requireKey(ctx.env, "ZHIHU_ACCESS_SECRET");
      return limiterFor(ctx, "zhihu", MIN_INTERVAL_MS).schedule(async () => {
        const body = await fetchJson<ZhidaResponse>(
          `${BASE}/v1/chat/completions`,
          {
            method: "POST",
            headers: headers(secret),
            body: JSON.stringify({ model, stream: false, messages: [{ role: "user", content: question }] }),
          },
          { fetch: ctx.fetch, signal },
        );
        if (!body.choices) checkZhihuCode(body as Envelope<unknown>);
        const msg = body.choices?.[0]?.message;
        const content = msg?.content?.trim() ?? "";
        if (!content) throw new ProviderError("parse", "réponse Zhida vide");
        return { model: body.model ?? model, content, reasoning: msg?.reasoning_content ?? null };
      });
    },
    signal,
  );
}
