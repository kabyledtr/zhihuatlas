import { PRICES } from "../budget.ts";
import { TTL } from "../cache.ts";
import { type Cached, cached, type SourceContext } from "../context.ts";
import { fetchJson, requireKey } from "../http.ts";

/** Une ligne du dataset memo23/quora-scraper (réponse Quora). */
export interface QuoraRow {
  aid?: number;
  id?: string;
  url?: string;
  permaUrl?: string;
  content?: string;
  creationTime?: string;
  numUpvotes?: number;
  numViews?: number;
  numComments?: number;
  questionTitle?: string;
  questionUrl?: string;
  questionAnswerCount?: number;
  topics?: string[];
  authorName?: string;
  isMachineAnswer?: boolean;
  /** Requête qui a trouvé la réponse (présente quand plusieurs requêtes partagent un run). */
  searchQuery?: string;
}

const API = "https://api.apify.com/v2";
const QUORA_ACTOR = "memo23~quora-scraper";

async function runQuoraActor(
  ctx: SourceContext,
  op: string,
  input: Record<string, unknown>,
  maxItems: number,
  signal: AbortSignal,
): Promise<QuoraRow[]> {
  const token = requireKey(ctx.env, "APIFY_TOKEN");
  ctx.ledger.reserve("apify", PRICES.apifyQuoraStart + PRICES.apifyQuoraRow * maxItems);
  const rows = await fetchJson<QuoraRow[]>(
    `${API}/acts/${QUORA_ACTOR}/run-sync-get-dataset-items?timeout=120`,
    {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ ...input, maxItems, descriptionMaxLength: 1200 }),
    },
    { fetch: ctx.fetch, signal },
  );
  const list = Array.isArray(rows) ? rows : [];
  ctx.ledger.record({
    provider: "apify",
    op,
    micros: PRICES.apifyQuoraStart + PRICES.apifyQuoraRow * list.length,
    units: `1 run + ${list.length} lignes`,
  });
  return list;
}

/** Recherche Quora : renvoie directement des réponses (question + texte + votes). */
export async function apifyQuoraSearch(
  ctx: SourceContext,
  params: { queries: string[]; maxItems: number; answersPerQuestion: number },
  signal: AbortSignal,
): Promise<Cached<QuoraRow[]>> {
  return cached(
    ctx,
    `apify:quora:search:${params.maxItems}:${params.answersPerQuestion}:${params.queries.join("|").toLowerCase()}`,
    TTL.search,
    () =>
      runQuoraActor(
        ctx,
        "quora_search",
        {
          searchQueries: params.queries,
          searchReturns: "answers",
          answersPerQuestion: params.answersPerQuestion,
          sortOrder: "relevance",
        },
        params.maxItems,
        signal,
      ),
    (v) => v.length === 0,
  );
}

/** Lecture de questions Quora connues (URLs trouvées par la recherche web). */
export async function apifyQuoraFromUrls(
  ctx: SourceContext,
  params: { urls: string[]; answersPerQuestion: number },
  signal: AbortSignal,
): Promise<Cached<QuoraRow[]>> {
  const maxItems = params.urls.length * params.answersPerQuestion;
  return cached(
    ctx,
    `apify:quora:urls:${params.answersPerQuestion}:${params.urls.join("|")}`,
    TTL.url,
    () =>
      runQuoraActor(
        ctx,
        "quora_urls",
        {
          startUrls: params.urls.map((url) => ({ url })),
          answersPerQuestion: params.answersPerQuestion,
        },
        maxItems,
        signal,
      ),
    (v) => v.length === 0,
  );
}

export interface ApifyUsage {
  maxMonthlyUsd: number | null;
  usedMonthlyUsd: number | null;
}

/** Crédit Apify restant ce mois-ci (`GET /v2/users/me/limits`, gratuit). */
export async function apifyLimits(ctx: SourceContext, signal?: AbortSignal): Promise<ApifyUsage> {
  const token = requireKey(ctx.env, "APIFY_TOKEN");
  const body = await fetchJson<{
    data?: { limits?: { maxMonthlyUsageUsd?: number }; current?: { monthlyUsageUsd?: number } };
  }>(
    `${API}/users/me/limits`,
    { headers: { authorization: `Bearer ${token}` } },
    { fetch: ctx.fetch, signal },
  );
  return {
    maxMonthlyUsd: body.data?.limits?.maxMonthlyUsageUsd ?? null,
    usedMonthlyUsd: body.data?.current?.monthlyUsageUsd ?? null,
  };
}
