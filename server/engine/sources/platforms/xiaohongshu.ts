import { type Evidence, MAX_EXCERPT_CHARS } from "../../core/index.ts";
import type { SourceContext } from "../context.ts";
import { type XhsNoteRow, xhsSearch } from "../providers/xiaohongshu.ts";
import { type Attempt, runRelay } from "../relay.ts";
import { type CollectOptions, type CollectResult, type PlatformConnector, relayOptions } from "./types.ts";

/**
 * 小红书 : la voix des CONSOMMATEURS chinois (côté « réalité locale » des marchés chinois — villes, 中国香港,
 * 中国澳门). Zhihu reste le côté « croyances » : ce que disent les 答主, vendeurs et gens du métier.
 *
 * - requêtes neutres du produit, notes les plus RÉCENTES d'abord : elles comptent dans les proportions
 *   (sampling « random ») ;
 * - « ville + produit », notes les plus pertinentes : surtout pour les citations (sampling « search »).
 * 小红书 ne donne pas la ville de l'auteur : la requête « ville + produit » est le seul signal de lieu.
 */
const PRODUCT_QUERIES = 3;
const NEWEST_PER_QUERY = 50; // environ 150 notes récentes, assez d auteurs pour trancher une croyance
const CITY_PER_QUERY = 20;
const TIMEOUT_MS = 170_000;

const cut = (s: string) => (s.length > MAX_EXCERPT_CHARS ? `${s.slice(0, MAX_EXCERPT_CHARS - 1)}…` : s);

function noteEvidence(n: XhsNoteRow, query: string, sampling: "random" | "search", now: string): Evidence | null {
  if (!n.id || !n.url) return null;
  const text = [n.title, n.desc ?? n.body].filter(Boolean).join("。").replace(/\s+/g, " ").trim();
  if (!text) return null;
  const e = n.engagement ?? {};
  return {
    id: `xiaohongshu:note:${n.id}`,
    platform: "xiaohongshu",
    provider: "apify",
    kind: "post",
    url: n.url,
    parentUrl: null,
    title: n.title ?? null,
    excerpt: cut(text),
    excerptZh: null,
    author: n.author?.nickname ?? null,
    community: "小红书",
    languageHint: "zh",
    publishedAt: n.timestamp ? new Date(n.timestamp * 1000).toISOString() : null,
    retrievedAt: now,
    engagement: { score: e.liked_count ?? null, replies: e.comments_count ?? null, views: null },
    query,
    sampling,
  };
}

export const xiaohongshuConnector: PlatformConnector = {
  platform: "xiaohongshu",

  async collect(ctx: SourceContext, opts: CollectOptions): Promise<CollectResult> {
    const attempts: Attempt[] = [];
    if (opts.scout) return { platform: "xiaohongshu", evidence: [], attempts };
    const relay = relayOptions(ctx);
    const skip = ctx.env.APIFY_TOKEN ? null : "APIFY_TOKEN absent";
    const now = new Date(ctx.now()).toISOString();
    const product = opts.queries.slice(0, PRODUCT_QUERIES);
    const city = opts.market.cityZh ?? opts.market.nameZh;
    const runs: { query: string; newest: boolean; per: number }[] = [
      ...product.map((query) => ({ query, newest: true, per: NEWEST_PER_QUERY })),
      ...(product[0] ? [{ query: `${city} ${product[0]}`, newest: false, per: CITY_PER_QUERY }] : []),
    ];

    // un run par requête (on sait ainsi quelle requête a trouvé quelle note), tous en même temps
    const results = await Promise.all(
      runs.map(async (r) => {
        let fromCache = false;
        const res = await runRelay<XhsNoteRow[]>(
          [
            {
              provider: "apify",
              op: "xhs_search",
              skip,
              timeoutMs: TIMEOUT_MS,
              run: async (signal) => {
                const out = await xhsSearch(ctx, { keywords: [r.query], perKeyword: r.per, newest: r.newest }, signal);
                fromCache = out.fromCache;
                return out.value;
              },
              isEmpty: (v) => v.length === 0,
              fromCache: () => fromCache,
            },
          ],
          relay,
        );
        attempts.push(...res.attempts);
        return (res.value ?? []).map((n) => noteEvidence(n, r.query, r.newest ? "random" : "search", now));
      }),
    );
    const seen = new Set<string>();
    const evidence = results.flat().filter((e): e is Evidence => !!e && !seen.has(e.id) && !!seen.add(e.id));
    return { platform: "xiaohongshu", evidence, attempts };
  },
};
