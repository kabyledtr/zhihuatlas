import { PRICES } from "../budget.ts";
import { TTL } from "../cache.ts";
import { type Cached, cached, type SourceContext } from "../context.ts";
import { fetchJson, requireKey } from "../http.ts";

/**
 * Amazon via Apify (même jeton que Quora) : deux acteurs maintenus par Apify.
 * - junglee/amazon-crawler : page de recherche Amazon → produits (ASIN, titre, prix, étoiles, nombre d'avis) ;
 * - junglee/amazon-reviews-scraper : avis d'un produit, triés par date (« recent »), sans nom ni profil (RGPD).
 * Mesuré : environ 10 s par appel ; 0,005 $ par produit, 0,006 $ par avis.
 */
const API = "https://api.apify.com/v2";
const SEARCH_ACTOR = "junglee~amazon-crawler";
const REVIEWS_ACTOR = "junglee~amazon-reviews-scraper";

export interface AmazonProductRow {
  asin?: string;
  title?: string;
  price?: { value?: number; currency?: string } | null;
  reviewsCount?: number;
  stars?: number;
  isSponsored?: boolean;
  position?: number;
  input?: string;
}

export interface AmazonReviewRow {
  reviewId?: string;
  reviewTitle?: string;
  reviewDescription?: string;
  ratingScore?: number;
  date?: string;
  reviewedIn?: string;
  reviewUrl?: string;
  isVerified?: boolean;
  isAmazonVine?: boolean;
  variant?: string;
  reviewCategoryUrl?: string;
  productAsin?: string;
  input?: string;
}

async function runActor<T>(
  ctx: SourceContext,
  actor: string,
  op: string,
  input: Record<string, unknown>,
  priceEach: number,
  maxRows: number,
  signal: AbortSignal,
): Promise<T[]> {
  const token = requireKey(ctx.env, "APIFY_TOKEN");
  ctx.ledger.reserve("apify", priceEach * maxRows);
  const rows = await fetchJson<T[]>(
    `${API}/acts/${actor}/run-sync-get-dataset-items?timeout=120`,
    {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(input),
    },
    { fetch: ctx.fetch, signal },
  );
  const list = Array.isArray(rows) ? rows : [];
  ctx.ledger.record({ provider: "apify", op, micros: priceEach * list.length, units: `${list.length} lignes` });
  return list;
}

/** Produits des pages de recherche Amazon (une recherche par requête). */
export async function amazonSearch(
  ctx: SourceContext,
  params: { domain: string; queries: string[]; perQuery: number },
  signal: AbortSignal,
): Promise<Cached<AmazonProductRow[]>> {
  const urls = params.queries.map((q) => `https://${params.domain}/s?k=${encodeURIComponent(q).replace(/%20/g, "+")}`);
  return cached(
    ctx,
    `apify:amazon:search:${params.perQuery}:${urls.join("|").toLowerCase()}`,
    TTL.search,
    () =>
      runActor<AmazonProductRow>(
        ctx,
        SEARCH_ACTOR,
        "amazon_search",
        { categoryOrProductUrls: urls.map((url) => ({ url })), maxItemsPerStartUrl: params.perQuery, scrapeProductDetails: false },
        PRICES.apifyAmazonProduct,
        urls.length * params.perQuery,
        signal,
      ),
    (v) => v.length === 0,
  );
}

/** Avis récents de produits connus (un seul run pour tous). */
export async function amazonReviews(
  ctx: SourceContext,
  params: { urls: string[]; perProduct: number },
  signal: AbortSignal,
): Promise<Cached<AmazonReviewRow[]>> {
  return cached(
    ctx,
    `apify:amazon:reviews:${params.perProduct}:${params.urls.join("|")}`,
    TTL.search,
    () =>
      runActor<AmazonReviewRow>(
        ctx,
        REVIEWS_ACTOR,
        "amazon_reviews",
        { productUrls: params.urls.map((url) => ({ url })), maxReviews: params.perProduct, sort: "recent", includeGdprSensitive: false },
        PRICES.apifyAmazonReview,
        params.urls.length * params.perProduct,
        signal,
      ),
    (v) => v.length === 0,
  );
}
