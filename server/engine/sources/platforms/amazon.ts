import { type Evidence, MAX_EXCERPT_CHARS } from "../../core/index.ts";
import type { SourceContext } from "../context.ts";
import { type AmazonProductRow, type AmazonReviewRow, amazonReviews, amazonSearch } from "../providers/amazon.ts";
import { type Attempt, runRelay } from "../relay.ts";
import { type CollectOptions, type CollectResult, type PlatformConnector, relayOptions } from "./types.ts";

/**
 * Avis Amazon : la voix des ACHETEURS du marché (côté « réalité locale », jamais côté Zhihu).
 *
 * 1. recherche Amazon avec les requêtes neutres du planificateur (le produit seul) → produits ;
 * 2. les produits les plus évalués (hors sponsorisés) → leurs avis les plus RÉCENTS.
 *
 * Mesure : les avis sont pris dans l'ordre des dates, sans tri par popularité ni par note : ils comptent dans les
 * proportions (sampling « random »). Chaque produit est un « fil » : sa fiche (prix, étoiles) en tête, ses avis
 * dessous, ce qui laisse au tri ses plafonds par fil (un produit ne peut pas écraser les autres).
 */
const SEARCH_QUERIES = 2;
const PER_QUERY = 6;
const PRODUCTS = 8;
const REVIEWS_PER_PRODUCT = 10;
const TIMEOUT_MS = 135_000;
/** runs d'avis lancés en même temps (mémoire Apify limitée selon le forfait) */
const PARALLEL = 3; // 4 runs à la fois dépassaient la mémoire Apify (16 Go) quand 小红书 tourne aussi

const dp = (domain: string, asin: string) => `https://${domain}/dp/${asin}`;
const cut = (s: string) => (s.length > MAX_EXCERPT_CHARS ? `${s.slice(0, MAX_EXCERPT_CHARS - 1)}…` : s);

function productEvidence(p: AmazonProductRow, domain: string, query: string, now: string, lang: string | null): Evidence {
  const price = p.price?.value ? `${p.price.currency ?? ""}${p.price.value}` : null;
  const facts = [price && `Price ${price}`, p.stars && `${p.stars} out of 5 stars`, p.reviewsCount && `${p.reviewsCount} ratings`]
    .filter(Boolean)
    .join(", ");
  return {
    id: `amazon:product:${p.asin}`,
    platform: "amazon",
    provider: "apify",
    kind: "post",
    url: dp(domain, p.asin!),
    parentUrl: null,
    title: p.title ?? null,
    excerpt: cut(`${p.title ?? ""}${facts ? ` (${facts})` : ""}`),
    excerptZh: null,
    author: null,
    community: domain,
    languageHint: lang,
    publishedAt: null,
    retrievedAt: now,
    engagement: { score: p.reviewsCount ?? null, replies: null, views: null },
    query,
    sampling: "search",
  };
}

function reviewEvidence(r: AmazonReviewRow, product: AmazonProductRow, domain: string, query: string, now: string, lang: string | null): Evidence | null {
  const text = `${r.reviewTitle ?? ""}. ${r.reviewDescription ?? ""}`.replace(/\s+/g, " ").trim();
  if (!r.reviewId || (r.reviewDescription ?? "").trim().length < 20) return null;
  const date = r.date && /^\d{4}-\d{2}-\d{2}/.test(r.date) ? `${r.date.slice(0, 10)}T00:00:00.000Z` : null;
  const tags = [r.ratingScore ? `Rated ${r.ratingScore}/5` : null, r.isVerified ? "verified purchase" : null, r.reviewedIn ?? null]
    .filter(Boolean)
    .join(" · ");
  return {
    id: `amazon:review:${r.reviewId}`,
    platform: "amazon",
    provider: "apify",
    kind: "comment",
    url: r.reviewUrl ?? `https://${domain}/gp/customer-reviews/${r.reviewId}`,
    parentUrl: dp(domain, product.asin!),
    title: product.title ?? null,
    excerpt: cut(`${text}${tags ? ` [${tags}]` : ""}`),
    excerptZh: null,
    author: null, // pas de nom : RGPD, et inutile pour l'analyse
    community: domain,
    languageHint: lang,
    publishedAt: date,
    retrievedAt: now,
    engagement: { score: null, replies: null, views: null },
    query,
    sampling: "random",
  };
}

export const amazonConnector: PlatformConnector = {
  platform: "amazon",

  async collect(ctx: SourceContext, opts: CollectOptions): Promise<CollectResult> {
    const attempts: Attempt[] = [];
    const domain = opts.market.amazonDomain;
    if (opts.scout || !domain) return { platform: "amazon", evidence: [], attempts };
    const relay = relayOptions(ctx);
    const skip = ctx.env.APIFY_TOKEN ? null : "APIFY_TOKEN absent";
    const queries = opts.queries.slice(0, SEARCH_QUERIES);
    const now = new Date(ctx.now()).toISOString();
    const lang = opts.market.languages[0] ?? null;

    // 1. produits
    let fromCache = false;
    const search = await runRelay<AmazonProductRow[]>(
      [
        {
          provider: "apify",
          op: "amazon_search",
          skip,
          timeoutMs: TIMEOUT_MS,
          run: async (signal) => {
            const r = await amazonSearch(ctx, { domain, queries, perQuery: PER_QUERY }, signal);
            fromCache = r.fromCache;
            return r.value;
          },
          isEmpty: (v) => v.length === 0,
          fromCache: () => fromCache,
        },
      ],
      relay,
    );
    attempts.push(...search.attempts);
    const seen = new Set<string>();
    const products = (search.value ?? [])
      .filter((p) => p.asin && p.title && !p.isSponsored && !seen.has(p.asin) && seen.add(p.asin))
      .sort((a, b) => (b.reviewsCount ?? 0) - (a.reviewsCount ?? 0))
      .slice(0, PRODUCTS);
    if (!products.length) return { platform: "amazon", evidence: [], attempts };
    const queryOf = (p: AmazonProductRow) =>
      queries.find((q) => p.input && decodeURIComponent(p.input.replace(/\+/g, " ")).toLowerCase().includes(`k=${q.toLowerCase()}`)) ??
      queries[0] ??
      "";

    // 2. avis récents des produits les plus évalués. maxReviews de l'acteur compte pour TOUT le run : un run par
    //    produit (4 à la fois), sinon le premier produit prend tous les avis.
    const readOne = async (p: AmazonProductRow) => {
      let reviewsCached = false;
      const r = await runRelay<AmazonReviewRow[]>(
        [
          {
            provider: "apify",
            op: "amazon_reviews",
            skip,
            timeoutMs: TIMEOUT_MS,
            run: async (signal) => {
              const res = await amazonReviews(ctx, { urls: [dp(domain, p.asin!)], perProduct: REVIEWS_PER_PRODUCT }, signal);
              reviewsCached = res.fromCache;
              return res.value;
            },
            isEmpty: (v) => v.length === 0,
            fromCache: () => reviewsCached,
          },
        ],
        relay,
      );
      attempts.push(...r.attempts);
      return (r.value ?? []).map((row) => ({ row, product: p }));
    };
    const reviews: { row: AmazonReviewRow; product: AmazonProductRow }[] = [];
    for (let i = 0; i < products.length; i += PARALLEL) reviews.push(...(await Promise.all(products.slice(i, i + PARALLEL).map(readOne))).flat());

    const evidence: Evidence[] = products.map((p) => productEvidence(p, domain, queryOf(p), now, lang));
    const ids = new Set<string>();
    for (const { row: r, product } of reviews) {
      const p = product; // un run par produit : chaque avis appartient au produit demandé
      const e = p && reviewEvidence(r, p, domain, queryOf(p), now, lang);
      if (e && !ids.has(e.id)) {
        ids.add(e.id);
        evidence.push(e);
      }
    }
    return { platform: "amazon", evidence, attempts };
  },
};
