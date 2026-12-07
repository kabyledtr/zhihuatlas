import type { Evidence } from "../../core/index.ts";
import type { SourceContext } from "../context.ts";
import {
  normalizeZhihuAnswers,
  normalizeZhihuSearch,
  zhihuQuestionUrl,
} from "../normalize/zhihu.ts";
import {
  type ZhidaAnswer,
  type ZhidaModel,
  zhidaAsk,
  zhihuQuestionAnswers,
  zhihuSearch,
} from "../providers/zhihu.ts";
import { type Attempt, runRelay } from "../relay.ts";
import {
  type CollectOptions,
  type CollectResult,
  interleave,
  mergeEvidence,
  metaFor,
  type PlatformConnector,
  relayOptions,
} from "./types.ts";

const CJK = /[㐀-鿿]/;
/**
 * Volume par analyse. Le quota (5 000 recherches/jour) n'est pas la limite : une recherche ne rend que 10
 * résultats sans page suivante, donc le volume vient de requêtes variées et de la lecture des questions.
 * 21 recherches + 12 questions × jusqu'à 2 pages de 50 réponses ≈ 45 appels, moins de 1 % du quota du jour.
 * (Les appels déjà faits sont servis par le cache et ne coûtent rien.)
 */
const MAX_QUERIES = 21;
const SCOUT_QUERIES = 2;
/** Questions dont on lit les réponses (les plus citées par les recherches, puis par autorité). */
export const ZHIHU_QUESTIONS = 12;
/** Réponses lues par page (maximum de l'API). */
export const ZHIHU_ANSWERS = 50;
/** Pages de réponses lues pour les questions les plus citées (les autres : une page). */
const ZHIHU_PAGES = 2;
const ZHIHU_DEEP_QUESTIONS = 4;

/**
 * Requêtes chinoises par défaut, une par rôle de Zhihu dans le produit :
 * le produit en Chine (contexte d'origine), l'expérience 出海 vers ce marché, et le marché vu par la diaspora.
 */
export function defaultZhihuQueries(opts: CollectOptions): string[] {
  const product =
    opts.queries.find((q) => CJK.test(q)) ?? opts.queries[0] ?? "";
  const zh = opts.market.nameZh;
  const city = opts.market.cityZh ?? zh;
  // marché chinois : pas d'« 出海 », la ville et ses habitants
  const list = opts.market.domestic
    ? [product, `${city} ${product}`, `${city}人 ${product}`]
    : [product, `${product} 出海 ${zh}`, `${zh} ${product}`];
  return list.filter((q) => q.trim());
}

/** Question posée à Zhida : ce que les vendeurs chinois croient savoir du marché, avec leurs sources. */
export function zhidaQuestion(product: string, marketNameZh: string, domestic = false): string {
  if (domestic)
    return `品牌把${product}卖给${marketNameZh}的消费者，业内普遍认为${marketNameZh}消费者最看重什么、最常抱怨什么？价格上有什么共识？和其他城市相比有什么不同？有哪些常见的经验和踩坑？请分点列出，每点注明依据。`;
  return `中国卖家把${product}卖到${marketNameZh}市场，普遍认为${marketNameZh}消费者最看重什么、最常抱怨什么？价格上有什么共识？有哪些常见的经验和踩坑？请分点列出，每点注明依据。`;
}

export interface ZhidaBriefing {
  question: string;
  answer: ZhidaAnswer | null;
  fromCache: boolean;
  error: string | null;
}

/** Synthèse Zhida du côté Chine. Ne lève jamais : sans clé, quota épuisé ou panne, l'erreur est rendue. */
export async function zhidaBriefing(
  ctx: SourceContext,
  opts: Pick<CollectOptions, "queries" | "market"> & {
    model?: ZhidaModel;
    timeoutMs?: number;
  },
): Promise<ZhidaBriefing> {
  const product =
    opts.queries.find((q) => CJK.test(q)) ?? opts.queries[0] ?? "";
  const question = zhidaQuestion(product, opts.market.nameZh, !!opts.market.domestic);
  if (!ctx.env.ZHIHU_ACCESS_SECRET)
    return {
      question,
      answer: null,
      fromCache: false,
      error: "ZHIHU_ACCESS_SECRET absent",
    };
  try {
    const r = await zhidaAsk(
      ctx,
      { question, model: opts.model },
      AbortSignal.timeout(opts.timeoutMs ?? 180_000),
    );
    return { question, answer: r.value, fromCache: r.fromCache, error: null };
  } catch (err) {
    return {
      question,
      answer: null,
      fromCache: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Zhihu, côté Chine, via l'API officielle uniquement. Recherche (10 résultats par requête, avec commentaires
 * sélectionnés et niveau d'autorité), puis lecture des réponses des questions qui reviennent le plus.
 * Le quota étant rare, chaque requête est servie par le cache quand elle a déjà été faite.
 */
export const zhihuConnector: PlatformConnector = {
  platform: "zhihu",

  async collect(
    ctx: SourceContext,
    opts: CollectOptions,
  ): Promise<CollectResult> {
    const relay = relayOptions(ctx);
    const attempts: Attempt[] = [];
    const skip = ctx.env.ZHIHU_ACCESS_SECRET
      ? null
      : "ZHIHU_ACCESS_SECRET absent";
    const queries = [
      ...new Set(
        (opts.zhihuQueries?.length
          ? opts.zhihuQueries
          : defaultZhihuQueries(opts)
        ).map((q) => q.trim()),
      ),
    ]
      .filter(Boolean)
      .slice(0, opts.scout ? SCOUT_QUERIES : MAX_QUERIES);

    // 1. Recherches, l'une après l'autre (quota et limiteur partagés).
    const perQuery: Evidence[][] = [];
    for (const query of queries) {
      let fromCache = false;
      const r = await runRelay<Evidence[]>(
        [
          {
            provider: "zhihu",
            op: "search",
            skip,
            timeoutMs: 15_000,
            run: async (signal) => {
              const res = await zhihuSearch(ctx, { query }, signal);
              fromCache = res.fromCache;
              return normalizeZhihuSearch(res.value, metaFor(ctx, opts, query));
            },
            isEmpty: (v) => v.length === 0,
            fromCache: () => fromCache,
          },
        ],
        relay,
      );
      attempts.push(...r.attempts);
      perQuery.push(r.value ?? []);
    }
    const found = mergeEvidence(interleave(perQuery));
    if (opts.scout) return { platform: "zhihu", evidence: found, attempts };

    // 2. Questions qui reviennent dans plusieurs résultats (puis par autorité) : on lit leurs réponses.
    const score = new Map<
      string,
      { hits: number; authority: number; title: string | null }
    >();
    for (const e of found) {
      const q =
        e.kind === "question"
          ? zhihuQuestionUrl(e.url)
          : e.parentUrl && zhihuQuestionUrl(e.parentUrl);
      if (!q || e.kind === "comment") continue;
      const s = score.get(q) ?? { hits: 0, authority: 0, title: e.title };
      s.hits += 1;
      s.authority += e.authority ?? 1;
      score.set(q, s);
    }
    const expand = [...score.entries()]
      .sort((a, b) => b[1].hits - a[1].hits || b[1].authority - a[1].authority)
      .slice(0, opts.zhihuQuestions ?? ZHIHU_QUESTIONS);
    const answers: Evidence[] = [];
    const limit = Math.min(50, opts.zhihuAnswers ?? ZHIHU_ANSWERS);
    for (const [rank, [questionUrl, s]] of expand.entries()) {
      for (
        let page = 0;
        page < (rank < ZHIHU_DEEP_QUESTIONS ? ZHIHU_PAGES : 1);
        page++
      ) {
        let fromCache = false;
        let full = false;
        const r = await runRelay<Evidence[]>(
          [
            {
              provider: "zhihu",
              op: "read_question",
              skip,
              timeoutMs: 15_000,
              run: async (signal) => {
                const res = await zhihuQuestionAnswers(
                  ctx,
                  { questionUrl, limit, offset: page * limit },
                  signal,
                );
                full = res.value.length >= limit;
                fromCache = res.fromCache;
                return normalizeZhihuAnswers(
                  res.value,
                  questionUrl,
                  s.title,
                  metaFor(ctx, opts, queries[0] ?? ""),
                );
              },
              isEmpty: (v) => v.length === 0,
              fromCache: () => fromCache,
            },
          ],
          relay,
        );
        attempts.push(...r.attempts);
        answers.push(...(r.value ?? []));
        if (!full) break; // moins de 50 réponses : pas de page suivante
      }
    }
    return {
      platform: "zhihu",
      evidence: mergeEvidence(found, answers),
      attempts,
    };
  },
};
