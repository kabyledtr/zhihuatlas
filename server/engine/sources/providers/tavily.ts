import { PRICES } from "../budget.ts";
import { TTL } from "../cache.ts";
import { type Cached, cached, type SourceContext } from "../context.ts";
import { fetchJson, requireKey } from "../http.ts";

export interface TavilyResult {
  url: string;
  title: string;
  content: string;
  score: number;
}

interface TavilyResponse {
  results?: TavilyResult[];
}

/** Recherche web limitée à des domaines (ex. reddit.com). 1 crédit par appel en mode basique. */
export async function tavilySearch(
  ctx: SourceContext,
  params: { query: string; domains: string[]; maxResults: number },
  signal: AbortSignal,
): Promise<Cached<TavilyResult[]>> {
  const key = requireKey(ctx.env, "TAVILY_API_KEY");
  const cacheKey = `tavily:search:${params.domains.join(",")}:${params.maxResults}:${params.query.toLowerCase()}`;
  return cached(
    ctx,
    cacheKey,
    TTL.search,
    async () => {
      ctx.ledger.reserve("tavily", PRICES.tavilySearch);
      const body = await fetchJson<TavilyResponse>(
        "https://api.tavily.com/search",
        {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
          body: JSON.stringify({
            query: params.query,
            include_domains: params.domains,
            max_results: Math.min(20, params.maxResults), // plafond de l'API Tavily
            search_depth: "basic",
          }),
        },
        { fetch: ctx.fetch, signal },
      );
      ctx.ledger.record({ provider: "tavily", op: "search", micros: PRICES.tavilySearch, units: "1 crédit" });
      return body.results ?? [];
    },
    (v) => v.length === 0,
  );
}

export interface TavilyNewsResult extends TavilyResult {
  published_date?: string;
}

/**
 * Actualités des `days` derniers jours (topic « news »), sur tout le web : pour la veille hebdomadaire du
 * 微信智能体 (ai/watch.ts). Cache de 12 h seulement : l'actualité change. 1 crédit par appel.
 */
export async function tavilyNews(
  ctx: SourceContext,
  params: { query: string; days: number; maxResults: number },
  signal?: AbortSignal,
): Promise<Cached<TavilyNewsResult[]>> {
  const key = requireKey(ctx.env, "TAVILY_API_KEY");
  const cacheKey = `tavily:news:${params.days}:${params.maxResults}:${params.query.toLowerCase()}`;
  return cached(
    ctx,
    cacheKey,
    12 * 3600 * 1000,
    async () => {
      ctx.ledger.reserve("tavily", PRICES.tavilySearch);
      const body = await fetchJson<{ results?: TavilyNewsResult[] }>(
        "https://api.tavily.com/search",
        {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
          body: JSON.stringify({ query: params.query, topic: "news", days: params.days, max_results: Math.min(20, params.maxResults), search_depth: "basic" }),
        },
        { fetch: ctx.fetch, signal: signal ?? AbortSignal.timeout(20_000) },
      );
      ctx.ledger.record({ provider: "tavily", op: "news", micros: PRICES.tavilySearch, units: "1 crédit" });
      return body.results ?? [];
    },
    (v) => v.length === 0,
  );
}
