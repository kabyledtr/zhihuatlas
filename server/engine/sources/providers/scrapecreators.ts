import { PRICES } from "../budget.ts";
import { TTL } from "../cache.ts";
import { type Cached, cached, type SourceContext } from "../context.ts";
import { ProviderError } from "../errors.ts";
import { fetchJson, requireKey } from "../http.ts";

export interface ScPost {
  id: string;
  author?: string;
  subreddit?: string;
  title?: string;
  selftext?: string;
  score?: number;
  num_comments?: number;
  url?: string;
  permalink?: string;
  created_utc?: number;
}

export interface ScComment {
  id: string;
  url?: string;
  author?: string;
  body?: string;
  score?: number;
  created_utc?: number;
  permalink?: string;
  stickied?: boolean;
  replies?: { items?: ScComment[] } | "" | null;
}

interface ScBase {
  success?: boolean;
  credits_charged?: number;
  message?: string;
}

const BASE = "https://api.scrapecreators.com/v1/reddit";

async function call<T extends ScBase>(ctx: SourceContext, op: string, url: string, signal: AbortSignal) {
  const key = requireKey(ctx.env, "SCRAPECREATORS_API_KEY");
  ctx.ledger.reserve("scrapecreators", PRICES.scrapeCreatorsCredit);
  const body = await fetchJson<T>(url, { headers: { "x-api-key": key } }, { fetch: ctx.fetch, signal });
  if (body.success === false) throw new ProviderError("http", body.message ?? "success=false");
  const credits = body.credits_charged ?? 1;
  ctx.ledger.record({
    provider: "scrapecreators",
    op,
    micros: credits * PRICES.scrapeCreatorsCredit,
    units: `${credits} crédit${credits > 1 ? "s" : ""}`,
  });
  return body;
}

/** Recherche Reddit (25 posts par crédit). Secours de la découverte ; « new » : les plus récents (secours de l'échantillon). */
export async function scRedditSearch(
  ctx: SourceContext,
  params: { query: string; sort?: "new" },
  signal: AbortSignal,
): Promise<Cached<ScPost[]>> {
  return cached(
    ctx,
    `sc:search:${params.sort ? `${params.sort}:` : ""}${params.query.toLowerCase()}`,
    TTL.search,
    async () => {
      const body = await call<ScBase & { posts?: ScPost[] }>(
        ctx,
        "search",
        `${BASE}/search?query=${encodeURIComponent(params.query)}${params.sort ? `&sort=${params.sort}` : ""}`,
        signal,
      );
      return body.posts ?? [];
    },
    (v) => v.length === 0,
  );
}

export interface ScThread {
  post: ScPost | null;
  comments: ScComment[];
}

/** Post + commentaires d'un fil (≈ 15 à 25 commentaires de premier niveau par crédit). */
export async function scRedditComments(
  ctx: SourceContext,
  params: { url: string },
  signal: AbortSignal,
): Promise<Cached<ScThread>> {
  return cached(
    ctx,
    `sc:comments:${params.url}`,
    TTL.url,
    async () => {
      const body = await call<ScBase & { post?: ScPost; comments?: ScComment[] }>(
        ctx,
        "comments",
        `${BASE}/post/comments?url=${encodeURIComponent(params.url)}`,
        signal,
      );
      return { post: body.post ?? null, comments: body.comments ?? [] };
    },
    (v) => v.comments.length === 0 && !v.post,
  );
}
