import type { Evidence } from "../../core/index.ts";
import type { SourceContext } from "../context.ts";
import { normalizeQuoraRows, normalizeTavilyQuora } from "../normalize/quora.ts";
import { apifyQuoraFromUrls, apifyQuoraSearch } from "../providers/apify.ts";
import { tavilySearch } from "../providers/tavily.ts";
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

const isEmptyList = (v: Evidence[]) => v.length === 0;
/** Un run Apify synchrone peut durer jusqu'à 120 s côté serveur. */
const APIFY_TIMEOUT_MS = 135_000;

/**
 * Quora n'a pas d'API publique. Découverte : Apify memo23 (un seul run pour toutes les requêtes, renvoie
 * directement des réponses) ∥ Tavily site:quora (une recherche par requête).
 * Si Apify ne renvoie rien, on lit avec Apify les questions trouvées par Tavily.
 */
export const quoraConnector: PlatformConnector = {
  platform: "quora",

  async collect(ctx: SourceContext, opts: CollectOptions): Promise<CollectResult> {
    const meta = metaFor(ctx, opts, opts.queries[0] ?? "");
    const relay = relayOptions(ctx);
    const attempts: Attempt[] = [];
    const noApify = opts.scout
      ? "éclaireur : lecture au 2e passage"
      : ctx.env.APIFY_TOKEN
        ? null
        : "APIFY_TOKEN absent";

    let apifyCached = false;
    const apifyRun = runRelay<Evidence[]>(
      [
        {
          provider: "apify",
          op: "quora_search",
          skip: noApify,
          timeoutMs: APIFY_TIMEOUT_MS,
          run: async (signal) => {
            const r = await apifyQuoraSearch(
              ctx,
              {
                queries: opts.queries,
                maxItems: opts.threads * opts.perThread,
                answersPerQuestion: opts.perThread,
              },
              signal,
            );
            apifyCached = r.fromCache;
            return normalizeQuoraRows(r.value, meta);
          },
          isEmpty: isEmptyList,
          fromCache: () => apifyCached,
        },
      ],
      relay,
    );
    const tavilyRuns = opts.queries.map((query) => {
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
                { query, domains: [opts.market.quoraDomain], maxResults: Math.max(5, opts.threads * 2) },
                signal,
              );
              fromCache = r.fromCache;
              return normalizeTavilyQuora(r.value, metaFor(ctx, opts, query));
            },
            isEmpty: isEmptyList,
            fromCache: () => fromCache,
          },
        ],
        relay,
      );
    });

    const [apify, tavily] = await Promise.all([apifyRun, Promise.all(tavilyRuns)]);
    attempts.push(...apify.attempts);
    for (const t of tavily) attempts.push(...t.attempts);

    let answers = apify.value ?? [];
    const hits = mergeEvidence(interleave(tavily.map((t) => t.value ?? [])));

    if (answers.length === 0 && hits.length > 0 && !opts.scout) {
      let readCached = false;
      const read = await runRelay<Evidence[]>(
        [
          {
            provider: "apify",
            op: "quora_read",
            skip: noApify,
            timeoutMs: APIFY_TIMEOUT_MS,
            run: async (signal) => {
              const r = await apifyQuoraFromUrls(
                ctx,
                { urls: hits.slice(0, opts.threads).map((h) => h.url), answersPerQuestion: opts.perThread },
                signal,
              );
              readCached = r.fromCache;
              return normalizeQuoraRows(r.value, meta);
            },
            isEmpty: isEmptyList,
            fromCache: () => readCached,
          },
        ],
        relay,
      );
      attempts.push(...read.attempts);
      answers = read.value ?? [];
    }

    // Les questions déjà couvertes par des réponses ne sont pas répétées.
    const covered = new Set(answers.map((a) => a.parentUrl).filter(Boolean));
    const extraHits = hits.filter((h) => !covered.has(h.url));
    return { platform: "quora", evidence: mergeEvidence(answers, extraHits), attempts };
  },
};
