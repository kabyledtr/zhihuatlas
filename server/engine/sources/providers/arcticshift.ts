import { TTL } from "../cache.ts";
import { type Cached, cached, limiterFor, type SourceContext } from "../context.ts";
import { ProviderError } from "../errors.ts";
import { fetchJson } from "../http.ts";

/** Post au format Reddit renvoyé par Arctic Shift (archive gratuite, sans clé). */
export interface ArcticPost {
  id: string;
  subreddit: string;
  title: string;
  selftext?: string;
  author?: string;
  score?: number;
  num_comments?: number;
  created_utc?: number;
  permalink?: string;
}

/** Commentaire de `/api/comments/tree` (format Reddit, réponses imbriquées). */
export interface ArcticComment {
  id: string;
  author?: string;
  body?: string;
  score?: number;
  created_utc?: number;
  permalink?: string;
  stickied?: boolean;
  replies?: { data?: { children?: { kind: string; data: ArcticComment }[] } } | "";
}

interface ArcticResponse<T> {
  data: T | null;
  error?: string;
}

const BASE = "https://arctic-shift.photon-reddit.com/api";
/** Doc Arctic Shift : limite calculée selon la charge ; mesuré : des appels espacés de ~1 s finissent en 422, ~2,5 s passent. */
// API gratuite : « a couple requests per second » est accepté (README Arctic Shift) ; le limiteur
// double l'intervalle tout seul au premier refus pour surcharge (429).
const MIN_INTERVAL_MS = 600;
const POST_FIELDS = "id,subreddit,title,selftext,author,score,num_comments,created_utc";

/**
 * Appel commun : espacement entre requêtes, et traduction des réponses « Timeout. Maybe slow down »
 * (HTTP 422) en erreur `rate_limit` qui garde le délai indiqué par `X-RateLimit-Reset`.
 */
async function arcticGet<T>(ctx: SourceContext, path: string, signal: AbortSignal): Promise<T> {
  const limiter = limiterFor(ctx, "arcticshift", MIN_INTERVAL_MS);
  return limiter.schedule(async () => {
    let body: ArcticResponse<T>;
    try {
      body = await fetchJson<ArcticResponse<T>>(`${BASE}${path}`, {}, { fetch: ctx.fetch, signal });
      limiter.speedUp();
    } catch (err) {
      if (err instanceof ProviderError && (err.status === 422 || err.status === 429)) {
        limiter.slowDown(); // le serveur est chargé : on espace les appels suivants
        throw new ProviderError("rate_limit", `Arctic Shift surchargé (${err.status})`, {
          status: err.status,
          retryable: true,
          retryAfterMs: err.retryAfterMs,
        });
      }
      throw err;
    }
    if (body.error) throw new ProviderError("http", body.error, { retryable: true });
    if (body.data == null) throw new ProviderError("parse", "réponse sans données");
    return body.data;
  });
}

/**
 * Recherche dans les titres d'un subreddit (`title` exige `subreddit` ou `author`).
 * Fenêtre `after` toujours bornée et champs limités (`fields`) pour rester sous le délai du serveur.
 */
export async function arcticSearchPosts(
  ctx: SourceContext,
  params: { subreddit: string; title: string; after: string; limit: number },
  signal: AbortSignal,
): Promise<Cached<ArcticPost[]>> {
  const qs = new URLSearchParams({
    subreddit: params.subreddit,
    title: params.title,
    after: params.after,
    limit: String(params.limit),
    sort: "desc",
    fields: POST_FIELDS,
  });
  return cached(
    ctx,
    `arctic:posts:${qs.toString()}`,
    TTL.search,
    () => arcticGet<ArcticPost[]>(ctx, `/posts/search?${qs}`, signal),
    (v) => v.length === 0,
  );
}

/**
 * Posts d'un subreddit sur une période, sans mot-clé : la requête la plus légère pour le serveur (~1 s),
 * et la base d'un échantillon non orienté (on ne choisit ni le thème ni la popularité).
 */
export async function arcticListPosts(
  ctx: SourceContext,
  params: { subreddit: string; after: string; before: string; limit: number },
  signal: AbortSignal,
): Promise<Cached<ArcticPost[]>> {
  const qs = new URLSearchParams({
    subreddit: params.subreddit,
    after: params.after,
    before: params.before,
    limit: String(Math.min(100, Math.max(1, params.limit))),
    sort: "desc",
    fields: POST_FIELDS,
  });
  // une période close depuis plus d'une semaine ne change plus : gardée 6 mois (les cours qui lisent les mêmes
  // communautés ne refont pas ces appels, les plus nombreux de la collecte Reddit)
  const closed = Date.parse(params.before) < Date.now() - 7 * 24 * 3600 * 1000;
  return cached(
    ctx,
    `arctic:list:${qs.toString()}`,
    closed ? 180 * 24 * 3600 * 1000 : TTL.search,
    () => arcticGet<ArcticPost[]>(ctx, `/posts/search?${qs}`, signal),
    (v) => v.length === 0,
  );
}

/** Arbre des commentaires d'un fil, gratuit. Sert de secours à la lecture payante. */
export async function arcticCommentTree(
  ctx: SourceContext,
  params: { postId: string; limit?: number },
  signal: AbortSignal,
): Promise<Cached<ArcticComment[]>> {
  const qs = new URLSearchParams({ link_id: params.postId, limit: String(params.limit ?? 100) });
  return cached(
    ctx,
    `arctic:tree:${qs.toString()}`,
    TTL.url,
    async () => {
      const items = await arcticGet<{ kind: string; data: ArcticComment }[]>(
        ctx,
        `/comments/tree?${qs}`,
        signal,
      );
      return items.filter((i) => i.kind === "t1").map((i) => i.data);
    },
    (v) => v.length === 0,
  );
}
