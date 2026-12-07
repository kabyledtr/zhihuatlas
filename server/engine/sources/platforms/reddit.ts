import type { Evidence } from "../../core/index.ts";
import type { SourceContext } from "../context.ts";
import { ProviderError } from "../errors.ts";
import {
  arcticTreeToComments,
  normalizeArcticPosts,
  normalizeScPosts,
  normalizeScThread,
  normalizeTavilyReddit,
  parseThreadUrl,
} from "../normalize/reddit.ts";
import { arcticCommentTree, arcticSearchPosts } from "../providers/arcticshift.ts";
import { scRedditComments, scRedditSearch } from "../providers/scrapecreators.ts";
import { tavilySearch } from "../providers/tavily.ts";
import { type Attempt, runRelay } from "../relay.ts";
import { sampleReddit } from "./reddit-sample.ts";
import {
  type CollectOptions,
  type CollectResult,
  interleave,
  mergeEvidence,
  metaFor,
  monthsAgo,
  type PlatformConnector,
  relayOptions,
} from "./types.ts";

const isEmptyList = (v: Evidence[]) => v.length === 0;
/** Arctic Shift limite son débit selon la charge : on plafonne le nombre de recherches par mission. */
const MAX_ARCTIC_SEARCHES = 4;
/** sous ce nombre de posts tirés au hasard, l'échantillon est complété par les posts les plus récents (ScrapeCreators) */
const MIN_SAMPLED_POSTS = 40;
/** requêtes du secours « plus récents » (1 crédit ScrapeCreators chacune, 25 posts) */
const NEWEST_QUERIES = 3;

/**
 * Reddit, sans l'API officielle (fermée aux nouveaux comptes, usage commercial sous licence).
 * Découverte : Tavily (une recherche par requête) ∥ Arctic Shift (gratuit), secours ScrapeCreators search.
 * Lecture : ScrapeCreators (scores à jour) → Arctic Shift comments/tree (gratuit) → extrait de découverte.
 */
export const redditConnector: PlatformConnector = {
  platform: "reddit",

  async collect(ctx: SourceContext, opts: CollectOptions): Promise<CollectResult> {
    const relay = relayOptions(ctx);
    const attempts: Attempt[] = [];
    const main = opts.queries[0] ?? "";
    const metaMain = metaFor(ctx, opts, main);

    // 1. Découverte : Tavily pour chaque requête, en parallèle d'Arctic Shift.
    const tavilyRuns = opts.queries.map(async (query) => {
      let fromCache = false;
      return runRelay<Evidence[]>(
        [
          {
            provider: "tavily",
            op: "discover",
            skip: ctx.env.TAVILY_API_KEY ? null : "TAVILY_API_KEY absent",
            run: async (signal) => {
              const r = await tavilySearch(
                ctx,
                {
                  query,
                  domains: ["reddit.com"],
                  maxResults: opts.scout ? 10 : Math.max(5, opts.threads * 2),
                },
                signal,
              );
              fromCache = r.fromCache;
              return normalizeTavilyReddit(r.value, metaFor(ctx, opts, query));
            },
            isEmpty: isEmptyList,
            fromCache: () => fromCache,
          },
        ],
        relay,
      );
    });

    // Archives : chaque communauté découverte reçoit un terme court, en tourniquet (Arctic Shift cherche
    // dans les titres ; « backpack » trouve plus que « best backpack for work »).
    const communities = (opts.communities ?? opts.market.subreddits).map((c) => c.replace(/^\/?r\//i, ""));
    const terms = opts.archiveTerms?.length ? opts.archiveTerms : opts.queries;
    // Couples distincts communauté × terme : on parcourt les communautés, puis on décale le terme à chaque tour.
    const nPairs = opts.archiveSearches
      ? Math.min(opts.archiveSearches, communities.length * Math.max(1, terms.length))
      : Math.min(MAX_ARCTIC_SEARCHES, communities.length);
    const pairs =
      opts.scout || opts.sample
        ? []
        : Array.from({ length: nPairs }, (_, i) => ({
            subreddit: communities[i % communities.length] ?? "",
            query: terms[(i + Math.floor(i / communities.length)) % terms.length] ?? main,
          }));
    const archiveLimit = Math.min(100, Math.max(1, opts.archiveLimit ?? 10));
    let arcticCached = false;
    const arcticRun = runRelay<Evidence[]>(
      [
        {
          provider: "arcticshift",
          op: "discover",
          skip: pairs.length
            ? null
            : opts.scout
              ? "éclaireur : archives au 2e passage"
              : opts.sample
                ? "remplacé par l'échantillon aléatoire"
                : "aucune communauté",
          timeoutMs: 30_000,
          retries: 1,
          // Les archives sont la source profonde et gratuite : attendre la pause demandée (souvent ~30 s) vaut le coup,
          // la lecture Quora du même passage dure de toute façon plus d'une minute.
          maxRetryWaitMs: 35_000,
          run: async (signal) => {
            const found: Evidence[] = [];
            let lastError: unknown = null;
            arcticCached = true;
            for (const { query, subreddit } of pairs) {
              try {
                const r = await arcticSearchPosts(
                  ctx,
                  { subreddit, title: query, after: monthsAgo(ctx.now(), 24), limit: archiveLimit },
                  signal,
                );
                arcticCached &&= r.fromCache;
                found.push(...normalizeArcticPosts(r.value, metaFor(ctx, opts, query)));
              } catch (err) {
                lastError = err;
                // Le serveur demande une pause : inutile d'enchaîner les autres recherches.
                if (err instanceof ProviderError && err.kind === "rate_limit") break;
              }
            }
            if (found.length === 0 && lastError) throw lastError;
            return found.sort((a, b) => (b.engagement.score ?? 0) - (a.engagement.score ?? 0));
          },
          isEmpty: isEmptyList,
          fromCache: () => arcticCached,
        },
      ],
      relay,
    );

    const [tavily, arctic] = await Promise.all([Promise.all(tavilyRuns), arcticRun]);
    for (const t of tavily) attempts.push(...t.attempts);
    attempts.push(...arctic.attempts);
    let discovered = mergeEvidence(interleave(tavily.map((t) => t.value ?? [])), arctic.value ?? []);
    // Ce que renvoie un moteur de recherche est classé par popularité : utile, mais à distinguer du tirage au hasard.
    const asSearch = (list: Evidence[]) =>
      list.map((e) => ({ ...e, sampling: e.sampling ?? ("search" as const) }));
    if (opts.scout) return { platform: "reddit", evidence: asSearch(discovered), attempts };

    // Échantillon de mesure : remplace la recherche par titres et la lecture des fils les plus populaires.
    if (opts.sample) {
      const sampled = await sampleReddit(ctx, opts, communities);
      attempts.push(...sampled.attempts);
      // Arctic Shift saturé ou communautés trop calmes : on complète avec les posts les plus RÉCENTS sur le produit
      // (requêtes neutres, ordre chronologique et non de popularité : ils comptent dans les proportions)
      const posts = sampled.evidence.filter((e) => e.kind === "post").length;
      let newest: Evidence[] = [];
      if (posts < MIN_SAMPLED_POSTS) {
        const runs = await Promise.all(
          opts.queries.slice(0, NEWEST_QUERIES).map(async (query) => {
            let scCached = false;
            const r = await runRelay<Evidence[]>(
              [
                {
                  provider: "scrapecreators",
                  op: "newest",
                  skip: ctx.env.SCRAPECREATORS_API_KEY ? null : "SCRAPECREATORS_API_KEY absent",
                  timeoutMs: 25_000,
                  run: async (signal) => {
                    const res = await scRedditSearch(ctx, { query, sort: "new" }, signal);
                    scCached = res.fromCache;
                    return normalizeScPosts(res.value, metaFor(ctx, opts, query));
                  },
                  isEmpty: isEmptyList,
                  fromCache: () => scCached,
                },
              ],
              relay,
            );
            attempts.push(...r.attempts);
            return (r.value ?? []).map((e) => ({ ...e, sampling: "random" as const }));
          }),
        );
        newest = mergeEvidence(...runs);
      }
      return {
        platform: "reddit",
        evidence: mergeEvidence(sampled.evidence, newest, asSearch(discovered)),
        attempts,
      };
    }

    // 2. Secours payant si la découverte ne suffit pas.
    if (discovered.length < opts.threads) {
      let scCached = false;
      const fallback = await runRelay<Evidence[]>(
        [
          {
            provider: "scrapecreators",
            op: "discover",
            skip: ctx.env.SCRAPECREATORS_API_KEY ? null : "SCRAPECREATORS_API_KEY absent",
            run: async (signal) => {
              const r = await scRedditSearch(ctx, { query: main }, signal);
              scCached = r.fromCache;
              return normalizeScPosts(r.value, metaMain);
            },
            isEmpty: isEmptyList,
            fromCache: () => scCached,
          },
        ],
        relay,
      );
      attempts.push(...fallback.attempts);
      discovered = mergeEvidence(discovered, fallback.value ?? []);
    }

    // 3. Lecture des meilleurs fils.
    const toRead = discovered.slice(0, opts.threads);
    const read = await Promise.all(
      toRead.map(async (candidate) => {
        const meta = metaFor(ctx, opts, candidate.query);
        const postId = parseThreadUrl(candidate.url)?.id;
        let scCached = false;
        let arcticTreeCached = false;
        return runRelay<Evidence[]>(
          [
            {
              provider: "scrapecreators",
              op: "read_thread",
              skip: ctx.env.SCRAPECREATORS_API_KEY ? null : "SCRAPECREATORS_API_KEY absent",
              timeoutMs: 20_000,
              run: async (signal) => {
                const res = await scRedditComments(ctx, { url: candidate.url }, signal);
                scCached = res.fromCache;
                if (!res.value.post && res.value.comments.length === 0) {
                  throw new ProviderError("parse", "fil vide ou supprimé");
                }
                return normalizeScThread(res.value, candidate.url, meta, opts.perThread);
              },
              isEmpty: isEmptyList,
              fromCache: () => scCached,
            },
            {
              provider: "arcticshift",
              op: "read_thread",
              skip: postId ? null : "id du fil introuvable",
              timeoutMs: 20_000,
              run: async (signal) => {
                const res = await arcticCommentTree(ctx, { postId: postId ?? "" }, signal);
                arcticTreeCached = res.fromCache;
                const comments = normalizeScThread(
                  { post: null, comments: arcticTreeToComments(res.value) },
                  candidate.url,
                  meta,
                  opts.perThread,
                  "arcticshift",
                );
                return comments.length ? [candidate, ...comments] : [];
              },
              isEmpty: isEmptyList,
              fromCache: () => arcticTreeCached,
            },
          ],
          relay,
        );
      }),
    );
    for (const r of read) attempts.push(...r.attempts);

    const evidence = mergeEvidence(...read.map((r) => r.value ?? []), discovered);
    return { platform: "reddit", evidence: asSearch(evidence), attempts };
  },
};
