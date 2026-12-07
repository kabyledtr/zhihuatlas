// « 收藏 → 出海课 » : une personne voit un produit sympa sur Zhihu et le met en favori ; on lit ses favoris, une IA
// trouve le produit dont parle la réponse ou l'article, choisit le marché (produit chinois → un pays où l'exporter ;
// produit étranger → une ville chinoise où le vendre) et lance le cours (startLesson, comme le bouton du site).
//
// Lecture des favoris (quota user_data : 10 000 / jour d après /api/v1/quota le 5/12, partagé par toute l équipe) :
// - compte relié pour de vrai : avec SON jeton OAuth (valable 1 h, la doc ne prévoit pas de refresh_token) ;
// - faux Zhihu (pas encore les clés du concours) : les favoris du compte propriétaire de ZHIHU_ACCESS_SECRET,
//   ce qui permet déjà la démo « je mets en favori → le cours se lance ».
// Le format des favoris n'est pas documenté : on prend dans la réponse tout ce qui ressemble à un contenu Zhihu
// (adresse + titre ou texte), quelle que soit sa place.
//
// Seuls les favoris ajoutés APRÈS la liaison sont analysés d'office (pas 200 cours d'un coup) ; les autres peuvent
// l'être un par un (POST /api/bookmarks/analyze).

import { fileURLToPath } from "node:url";
import { z } from "zod";
import { AnthropicLlm, callWithBudget, type LlmClient } from "../../engine/analysis/llm.ts";
import { CostLedger, createContext, FileCache, toMicros } from "../../engine/sources/index.ts";
import { zhihuSearch } from "../../engine/sources/providers/zhihu.ts";
import { startLesson } from "../routes/lessons.js";
import { jsonFile } from "./jsonFile.js";
import { allLinked, expire, type Linked, tokenAlive, userHeaders, zhihuOk } from "./zhihuAuth.js";

const FILE = fileURLToPath(new URL("../../data/bookmarks.json", import.meta.url));
const API = "https://developer.zhihu.com";
const CACHE = fileURLToPath(new URL("../../data/engine-cache/sources", import.meta.url));

export interface Favorite {
  url: string;
  title: string;
  text: string;
}

export interface BookmarkItem extends Favorite {
  detectedAt: string;
  /** found : produit repéré par l'IA, en attente du choix de la personne (demande de Flo : plus de cours lancé d'office) */
  status: "analyzing" | "found" | "started" | "skipped" | "failed";
  /** ce que l'IA a trouvé */
  product: string | null;
  brand: string | null;
  /** nom donné à la fabrication du cours (« 静星 碳纤维轻量化月亮椅 ») : le studio le retrouve avec */
  company: string | null;
  direction: "export" | "import" | null;
  market: string | null;
  reason: string | null;
  /** fabrication du cours : suivre GET /api/lessons/:jobId */
  jobId: string | null;
  error: string | null;
}

interface UserState {
  seen: string[];
  items: BookmarkItem[];
  checkedAt: string | null;
}

/* ---------- état sur disque ---------- */

// rangé par personne (identifiant Zhihu) ; le faux Zhihu n'a qu'une personne, partagée par tous les navigateurs
const store = jsonFile<Record<string, UserState>>(FILE, () => ({}));
const save = () => store.save();

async function userState(id: string): Promise<UserState> {
  const s = await store.get();
  return (s[id] ??= { seen: [], items: [], checkedAt: null });
}

export async function bookmarksOf(l: Linked): Promise<UserState> {
  return userState(l.user.id);
}

/* ---------- lecture des favoris ---------- */

const clean = (s: unknown, n: number) => (typeof s === "string" ? s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().slice(0, n) : "");
const norm = (u: string) => u.replace(/^https?:\/\/(www\.)?/, "").replace(/[#?].*$/, "").replace(/\/$/, "");

/** tout objet qui ressemble à un contenu Zhihu, n'importe où dans la réponse */
function contents(json: unknown, out: Favorite[] = [], depth = 0): Favorite[] {
  if (depth > 8 || json == null || typeof json !== "object") return out;
  if (Array.isArray(json)) {
    for (const x of json) contents(x, out, depth + 1);
    return out;
  }
  const o = json as Record<string, unknown>;
  const url = [o.Url, o.url, o.link, o.Link].find((v): v is string => typeof v === "string" && /zhihu\.com\//.test(v));
  const title = clean(o.Title ?? o.title ?? o.question_title ?? o.QuestionTitle, 200);
  const text = clean(o.ContentText ?? o.content_text ?? o.excerpt ?? o.Excerpt ?? o.content ?? o.Content ?? o.description, 3_000);
  // un dossier de favoris (zhihu.com/collection/…) n'est pas un contenu
  if (url && (title || text) && !/zhihu\.com\/collection\//.test(url)) out.push({ url, title, text });
  for (const v of Object.values(o)) if (v && typeof v === "object") contents(v, out, depth + 1);
  return out;
}

/** le jeton n'est plus accepté par Zhihu : la personne doit se reconnecter */
export class ZhihuExpired extends Error {
  constructor() {
    super("知乎授权已过期，请重新登录");
    this.name = "ZhihuExpired";
  }
}

/** `oauth` : le jeton OAuth de la personne (null avec le faux Zhihu : compte de l'équipe) */
async function get(path: string, oauth: string | null): Promise<unknown> {
  const res = await fetch(`${API}${path}`, {
    headers: userHeaders(oauth),
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => null)) as { Code?: number; code?: number; Message?: string } | null;
  // jeton refusé : Zhihu répond HTTP 200 avec {"Code":20001,"Message":"Authorization failed"} (vérifié le 5/12)
  if (res.status === 401 || (json?.Code ?? json?.code) === 20001) throw new ZhihuExpired();
  if (!res.ok || !json || !zhihuOk(json.Code ?? json.code)) throw new Error(`Zhihu ${path} : HTTP ${res.status} ${clean(json?.Message, 80)}`);
  return json;
}

/**
 * jeton OAuth avec lequel lire les favoris de cette personne : null pour le faux Zhihu (compte de l'équipe, via
 * ZHIHU_ACCESS_SECRET), undefined si elle doit se reconnecter. Un compte réel expiré ne retombe JAMAIS sur le compte
 * de l'équipe (doc Zhihu : « 不静默切换到 Access Secret 所属账号 »).
 */
function tokenFor(l: Linked): string | null | undefined {
  if (l.mock) return null;
  return tokenAlive(l) && l.token ? l.token : undefined;
}

export async function readFavorites(l: Linked): Promise<Favorite[]> {
  try {
    return await readFavoritesWith(l);
  } catch (err) {
    // jeton refusé avant l'heure prévue : la session passe « expirée » (le site propose de se reconnecter)
    if (err instanceof ZhihuExpired) {
      // faux Zhihu : c'est la clé de l'équipe qui est refusée, pas la personne qui doit se reconnecter
      if (l.mock) throw new Error("ZHIHU_ACCESS_SECRET refusé par Zhihu");
      await expire(l);
    }
    throw err;
  }
}

async function readFavoritesWith(l: Linked): Promise<Favorite[]> {
  const token = tokenFor(l);
  if (token === undefined) throw new ZhihuExpired();
  if (!process.env.ZHIHU_ACCESS_SECRET && (l.mock || token === null)) throw new Error("ZHIHU_ACCESS_SECRET absent");
  const found: Favorite[] = [];
  for (const path of ["/api/v1/user/collections", "/api/v1/user/favlists"]) {
    const json = await get(path, token);
    contents(json, found);
    // dossiers de favoris (titre, sans contenu) : leur contenu se lit avec leur UrlToken (pas leur Id), 50 au plus
    // par page (doc du Skill : zhihu/references/user-api.md)
    if (path.endsWith("favlists")) {
      const items = ((json as { Data?: { Items?: unknown[] } }).Data?.Items ?? []) as Record<string, unknown>[];
      for (const f of items.slice(0, 5)) {
        const ut = f.UrlToken ?? f.url_token ?? f.urlToken;
        if (ut == null) continue;
        const sub = await get(`/api/v1/user/favlist_contents?FavlistUrlToken=${encodeURIComponent(String(ut))}&Offset=0&Limit=50`, token).catch(() => null);
        if (sub) contents(sub, found);
      }
    }
  }
  const byUrl = new Map<string, Favorite>();
  for (const f of found) if (!byUrl.has(norm(f.url))) byUrl.set(norm(f.url), f);
  return [...byUrl.values()];
}

/** à la liaison : ce qui est déjà en favori ne sera pas analysé d'office */
export async function markExistingSeen(l: Linked) {
  const favs = await readFavorites(l);
  const st = await userState(l.user.id);
  st.seen = [...new Set([...st.seen, ...favs.map((f) => norm(f.url))])].slice(-2_000);
  st.checkedAt = new Date().toISOString();
  await save();
}

/* ---------- le produit du favori, puis le cours ---------- */

const EXPORT_MARKETS = ["us", "gb", "de", "fr", "in", "hk", "mo"] as const;
const CN_MARKETS = ["sh", "bj", "gz", "sz", "hz", "cd", "wh", "xa", "dg", "fs"] as const;

const Pick = z.object({
  isProduct: z.boolean(),
  product: z.string().default(""),
  brand: z.string().nullable().default(null),
  direction: z.enum(["export", "import"]).nullable().default(null),
  market: z.string().default(""),
  reason: z.string().default(""),
});

const SYSTEM = `用户在知乎上收藏了一篇回答或文章，因为里面提到一个让他感兴趣的产品，他想知道这个产品能不能做出海或者在中国卖。
判断内容里有没有一个具体的、可以买卖的实体产品（或品牌的某款产品）。没有（纯观点、求职、情感……）就 isProduct=false。
有的话：
- product：产品的中文品类加关键特征，例如「开放式无线耳机」「便携咖啡机」，不超过 15 个字；有型号可以带上。
- brand：品牌名，没有就 null。
- direction：中国品牌或中国制造的产品 → "export"（卖到国外）；国外品牌、国内还少见的产品 → "import"（在中国卖）。
- market：export 时从 ${EXPORT_MARKETS.join(", ")} 里选最有机会的一个；import 时从 ${CN_MARKETS.join(", ")} 里选最适合先卖的城市。
- reason：为什么选这个市场，一句中文，不超过 40 个字。
只输出 JSON：{"isProduct":true,"product":"…","brand":"…","direction":"export","market":"us","reason":"…"}`;

const titleOf = (f: Favorite) => f.title || f.text.slice(0, 40);

/**
 * Les favoris ne donnent que l'adresse et le titre de la question, pas le texte de la réponse ; et l'API ne lit pas
 * le contenu d'autrui (content_detail). On retrouve le texte par la recherche Zhihu sur le titre : la réponse même
 * (même numéro), sinon les meilleures réponses de la même question.
 */
async function withText(fav: Favorite): Promise<Favorite> {
  if (fav.text.length >= 80 || !fav.title) return fav;
  try {
    const ctx = createContext({ env: process.env, ledger: new CostLedger(toMicros(0.05)), cache: new FileCache(CACHE) });
    const hits = (await zhihuSearch(ctx, { query: fav.title, count: 10 })).value;
    const id = fav.url.match(/(\d{6,})\/?$/)?.[1];
    const same = hits.find((h) => id && (h.Url?.includes(id) || String(h.ContentID ?? "") === id));
    const pool = same ? [same] : hits.filter((h) => clean(h.Title, 200).replace(/\s*-\s*知乎$/, "") === fav.title).slice(0, 3);
    const text = pool.map((h) => clean(h.ContentText, 2_500)).filter(Boolean).join("\n---\n").slice(0, 3_000);
    return text ? { ...fav, text } : fav;
  } catch {
    return fav;
  }
}

/** le produit dont parle le contenu, et le marché à étudier */
export async function pickProduct(fav: Favorite, llm: LlmClient = new AnthropicLlm()) {
  const res = await callWithBudget(
    llm,
    new CostLedger(toMicros(0.05)),
    { op: "bookmark_product", model: "claude-sonnet-5-5", effort: "low", maxTokens: 400, system: SYSTEM, user: `标题：${fav.title || "（无）"}\n\n内容：${fav.text.slice(0, 2_500) || "（无，只有标题）"}`, schema: Pick },
    200,
  );
  const p = res.data;
  const markets: readonly string[] = p.direction === "import" ? CN_MARKETS : EXPORT_MARKETS;
  return { ...p, product: p.product.trim(), market: markets.includes(p.market) ? p.market : markets[0]!, direction: p.direction ?? "export", reason: p.reason.trim() };
}

export async function analyzeFavorite(userId: string, fav: Favorite, llm: LlmClient = new AnthropicLlm()): Promise<BookmarkItem> {
  const st = await userState(userId);
  const key = norm(fav.url);
  const existing = st.items.find((i) => norm(i.url) === key && i.status !== "failed");
  if (existing) return existing;
  const item: BookmarkItem = { ...fav, title: titleOf(fav), text: fav.text.slice(0, 400), detectedAt: new Date().toISOString(), status: "analyzing", product: null, brand: null, company: null, direction: null, market: null, reason: null, jobId: null, error: null };
  st.items = [item, ...st.items.filter((i) => norm(i.url) !== key)].slice(0, 50);
  st.seen = [...new Set([...st.seen, key])].slice(-2_000);
  await save();
  try {
    const full = await withText(fav);
    if (full.text !== fav.text) item.text = full.text.slice(0, 400);
    const p = await pickProduct(full, llm);
    if (!p.isProduct || !p.product) {
      Object.assign(item, { status: "skipped", reason: "这条收藏里没有具体的产品" });
    } else {
      // le cours n'est PAS lancé ici : le produit va dans la liste, la personne choisit (startFavorite)
      const company = `${p.brand && !p.product.includes(p.brand) ? `${p.brand} ` : ""}${p.product}`.trim();
      Object.assign(item, { status: "found", product: p.product, brand: p.brand, company, direction: p.direction, market: p.market, reason: p.reason || null });
      console.log(`知乎收藏 → produit repéré : « ${company} » → ${p.market} (${p.direction})`);
    }
  } catch (err) {
    Object.assign(item, { status: "failed", error: err instanceof Error ? err.message : String(err) });
  }
  await save();
  return item;
}

/** marchés possibles pour un favori, selon le sens (出海 : un pays ; 引进 : une ville chinoise) */
export const marketsFor = (direction: "export" | "import" | null): readonly string[] => (direction === "import" ? CN_MARKETS : EXPORT_MARKETS);

/**
 * la personne a choisi ce produit dans la liste : on lance son cours, pour le marché proposé ou celui qu'elle a
 * choisi (même sens seulement). null : produit inconnu ou pas encore repéré.
 */
export async function startFavorite(userId: string, url: string, market?: string | null): Promise<BookmarkItem | null> {
  const st = await userState(userId);
  const item = st.items.find((i) => norm(i.url) === norm(url));
  if (!item || !item.company || (item.status !== "found" && item.status !== "started")) return null;
  if (item.status === "started" && item.jobId && (!market || market === item.market)) return item;
  const m = market && marketsFor(item.direction).includes(market) ? market : item.market!;
  const job = startLesson(m, item.company, null);
  Object.assign(item, { status: "started", market: m, jobId: job.id, error: null });
  await save();
  console.log(`知乎收藏 → cours choisi : « ${item.company} » → ${m}`);
  return item;
}

/** nouveaux favoris d'une personne → l'IA repère le produit (5 au plus par passage ; aucun cours lancé) */
export async function checkUser(l: Linked): Promise<BookmarkItem[]> {
  const favs = await readFavorites(l);
  const st = await userState(l.user.id);
  st.checkedAt = new Date().toISOString();
  const seen = new Set(st.seen);
  const fresh = favs.filter((f) => !seen.has(norm(f.url))).slice(0, 5);
  await save();
  const out: BookmarkItem[] = [];
  for (const f of fresh) out.push(await analyzeFavorite(l.user.id, f));
  return out;
}

/**
 * minuterie (demande de Flo : pas toutes les 10 min) : une personne reliée est relue au plus une fois tous les
 * BOOKMARKS_EVERY_DAYS jours (3 par défaut), d'après SA dernière lecture (checkedAt, gardée sur disque : un
 * redémarrage du serveur ne relance pas tout le monde). On regarde toutes les heures qui est dû.
 * Le jeton Zhihu ne dure qu'1 h : une personne absente depuis plus d'1 h est relue à son retour sur la page.
 */
export function startBookmarksTimer() {
  const every = (Number(process.env.BOOKMARKS_EVERY_DAYS) || 3) * 86_400_000;
  const t = setInterval(async () => {
    for (const l of await allLinked()) {
      if (!tokenFor(l)) continue; // jeton expiré : on attend que la personne revienne sur le site
      const last = (await userState(l.user.id)).checkedAt;
      if (last && Date.now() - Date.parse(last) < every) continue;
      await checkUser(l).catch((err) => console.warn(`知乎收藏 (${l.user.name}) : ${err instanceof Error ? err.message : err}`));
    }
  }, 3_600_000);
  t.unref();
}
