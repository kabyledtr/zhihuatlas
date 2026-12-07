import type { Evidence } from "../../core/index.ts";
import type { SourceContext } from "../context.ts";
import {
  arcticTreeToComments,
  normalizeArcticPosts,
  normalizeScThread,
  stableHash,
} from "../normalize/reddit.ts";
import { arcticCommentTree, arcticListPosts } from "../providers/arcticshift.ts";
import { type Attempt, runRelay } from "../relay.ts";
import { type CollectOptions, metaFor, relayOptions } from "./types.ts";

/** Ce que le sondage a mesuré pour une communauté, et la part de l'échantillon qu'elle reçoit. */
export interface CommunityPlan {
  name: string;
  /** Posts par jour (tous sujets), mesurés sur un mois tiré au hasard. */
  postsPerDay: number;
  /** Part de ces posts qui parlent du produit. */
  relevance: number;
  /** Posts sur le produit par jour : le poids réel de la communauté dans la conversation. */
  volume: number;
  /** « enthusiast » si le produit y est un sujet central (≥ 25 % des posts), sinon « general ». */
  kind: "enthusiast" | "general";
  windows: number;
  kept: boolean;
}

const DAY = 86_400_000;
const unit = (key: string) => stableHash(key) / 2 ** 32;

/**
 * Échantillon de mesure Reddit, conçu pour ne pas orienter les chiffres :
 * - aucun mot-clé de défaut ni d'opinion : on liste TOUS les posts de fenêtres de temps tirées au hasard ;
 * - chaque communauté candidate (passionnés comme grand public) est d'abord sondée : son volume réel de posts
 *   sur le produit décide de sa part de l'échantillon, et chaque post reçoit un poids d'inclusion inverse
 *   (une communauté sous-échantillonnée compte pour ce qu'elle pèse vraiment) ;
 * - les fenêtres sont assez courtes pour être listées en entier, avec un début tiré au hasard dans le mois :
 *   plus de biais « fin de mois » sur les gros subreddits ;
 * - aucun tri par popularité : fils lus et commentaires gardés tirés au hasard (ordre stable) ;
 * - la pertinence est jugée par rapport au PRODUIT seulement (le sens, via `rankTexts`).
 * Tout passe par Arctic Shift (gratuit) : listing léger, puis arbres de commentaires complets.
 */
export async function sampleReddit(
  ctx: SourceContext,
  opts: CollectOptions,
  communities: string[],
): Promise<{ evidence: Evidence[]; attempts: Attempt[]; plan: CommunityPlan[] }> {
  const sample = opts.sample;
  const candidates: string[] = [];
  for (const raw of [...communities, ...(sample?.extraCommunities ?? [])]) {
    const c = raw.replace(/^\/?r\//i, "").trim();
    if (c && !candidates.some((x) => x.toLowerCase() === c.toLowerCase())) candidates.push(c);
  }
  if (!sample || candidates.length === 0) return { evidence: [], attempts: [], plan: [] };
  const relay = relayOptions(ctx);
  const attempts: Attempt[] = [];
  const main = opts.queries[0] ?? "";
  const meta = metaFor(ctx, opts, main);
  const limit = sample.postsPerMonth;
  const target = Math.max(10, Math.floor(limit * 0.8));
  const minRank = sample.minRank ?? 0.5;

  const now = new Date(ctx.now());
  const monthStart = (back: number) => Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1);
  const iso = (t: number) => new Date(t).toISOString().slice(0, 19);
  const months = (sub: string) =>
    Array.from({ length: sample.monthsBack }, (_, i) => i).sort(
      (a, b) => stableHash(`${sub}:${main}:${a}`) - stableHash(`${sub}:${main}:${b}`),
    );

  /**
   * Appel Arctic Shift « patient » : un échantillon troué n'est plus aléatoire, donc on attend que le
   * fournisseur se remette (disjoncteur, surcharge) au lieu de sauter la fenêtre ou le fil.
   */
  const pause = ctx.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const patient = async (
    op: string,
    load: (signal: AbortSignal) => Promise<{ value: Evidence[]; fromCache: boolean }>,
  ): Promise<Evidence[]> => {
    for (let round = 0; round < 3; round++) {
      if (op === "sample" && late()) return [];
      const wait = ctx.breaker.remainingMs("arcticshift");
      // Arctic Shift en pause au-delà du temps de collecte : on n'attend pas (le secours ScrapeCreators prend le relais)
      if (wait > 0 && opts.deadlineAt !== undefined && Date.now() + wait > opts.deadlineAt) return [];
      if (wait > 0) await pause(Math.min(wait, 120_000));
      let fromCache = false;
      const r = await runRelay<Evidence[]>(
        [
          {
            provider: "arcticshift",
            op,
            timeoutMs: 30_000,
            retries: 2,
            retryDelayMs: 8_000,
            maxRetryWaitMs: 65_000,
            run: async (signal) => {
              const res = await load(signal);
              fromCache = res.fromCache;
              return res.value;
            },
            isEmpty: (v) => v.length === 0,
            fromCache: () => fromCache,
          },
        ],
        relay,
      );
      attempts.push(...r.attempts);
      if (r.value) return r.value;
      if (r.attempts.at(-1)?.status === "empty") return [];
      if (late()) return [];
      if (ctx.breaker.remainingMs("arcticshift") === 0) await pause(15_000);
    }
    return [];
  };

  const late = () => opts.deadlineAt !== undefined && Date.now() > opts.deadlineAt;
  const list = async (subreddit: string, after: number, before: number) =>
    late() ? [] : patient("sample", async (signal) => {
      const res = await arcticListPosts(
        ctx,
        { subreddit, after: iso(after), before: iso(before), limit },
        signal,
      );
      return { value: normalizeArcticPosts(res.value, meta), fromCache: res.fromCache };
    });
  const rank = async (posts: Evidence[]) => {
    const texts = posts.map((e) => `${e.title ?? ""} ${e.excerpt.slice(0, 400)}`.trim());
    const scores = opts.rankTexts ? await opts.rankTexts(texts) : texts.map((t) => lexicalScore(t, opts));
    return posts.map((_, i) => (scores[i] ?? 0) >= minRank);
  };

  // 1. Sondage : un mois tiré au hasard par candidate, pour mesurer son rythme et sa part de posts produit.
  const probes: { name: string; posts: Evidence[]; complete: boolean; postsPerDay: number; back: number }[] =
    [];
  // En parallèle : le limiteur du fournisseur espace déjà les appels, on n'attend plus chaque réponse.
  const listed = await Promise.all(
    candidates.map(async (name) => {
      const back = months(name)[0] ?? 0;
      return { name, back, posts: await list(name, monthStart(back + 1), monthStart(back)) };
    }),
  );
  for (const { name, back, posts } of listed) {
    const complete = posts.length < limit;
    const times = posts
      .map((p) => (p.publishedAt ? Date.parse(p.publishedAt) : Number.NaN))
      .filter(Number.isFinite);
    const spanDays = complete
      ? (monthStart(back) - monthStart(back + 1)) / DAY
      : Math.max(1 / 24, (Math.max(...times) - Math.min(...times)) / DAY);
    probes.push({ name, posts, complete, postsPerDay: posts.length / spanDays, back });
  }
  const probed = probes.flatMap((p) => p.posts);
  const flags = await rank(probed);
  const relevantOf = new Map<string, boolean>();
  for (const [i, e] of probed.entries()) relevantOf.set(e.id, flags[i] ?? false);
  const plan: CommunityPlan[] = probes.map((p) => {
    const hits = p.posts.filter((e) => relevantOf.get(e.id)).length;
    const relevance = p.posts.length ? hits / p.posts.length : 0;
    return {
      name: p.name,
      postsPerDay: p.postsPerDay,
      relevance,
      volume: p.postsPerDay * relevance,
      kind: relevance >= 0.25 ? "enthusiast" : "general",
      windows: 0,
      kept: hits >= 2,
    };
  });
  // 2. Répartition des fenêtres. D'abord un plancher : assez de fenêtres pour espérer ~5 posts produit
  //    (un gros sub grand public n'en donne que 1 ou 2 par fenêtre), puis le reste du budget selon le volume
  //    réel. Les poids d'inclusion (étape 4) corrigent ensuite toute sur- ou sous-représentation.
  const kept = plan.filter((c) => c.kept);
  if (kept.length === 0) return { evidence: [], attempts, plan };
  const budget = Math.max(kept.length, sample.monthsPerCommunity * kept.length);
  const cap = Math.min(sample.monthsBack, 2 * sample.monthsPerCommunity);
  for (const c of kept) {
    const perWindow = Math.min(target, c.postsPerDay * 30.4) * c.relevance;
    c.windows = Math.min(cap, Math.max(1, Math.ceil(5 / Math.max(perWindow, 1e-6))));
  }
  const extra = Math.max(0, budget - kept.reduce((s, c) => s + c.windows, 0));
  const total = kept.reduce((s, c) => s + c.volume, 0) || 1;
  for (const c of kept)
    c.windows = Math.min(sample.monthsBack, c.windows + Math.round((extra * c.volume) / total));

  // 3. Fenêtres tirées au hasard, listées en entier.
  const relevant: Evidence[] = [];
  const sourceOf = new Map<string, string>(); // id → communauté listée (clé du poids)
  // Toutes les fenêtres en parallèle (listage puis tri), résultats repris dans l'ordre d'origine :
  // l'échantillon et les doublons écartés sont exactement ceux de la version séquentielle.
  const windows = kept.flatMap((c) => months(c.name).slice(0, c.windows).map((back) => ({ c, back })));
  const fetched = await Promise.all(
    windows.map(async ({ c, back }) => {
      const probe = probes.find((p) => p.name === c.name);
      const from = monthStart(back + 1);
      const to = monthStart(back);
      const monthDays = (to - from) / DAY;
      if (probe && back === probe.back && probe.complete) {
        // mois entier déjà listé au sondage
        return { c, got: probe.posts, fresh: probe.posts.map((e) => relevantOf.get(e.id) ?? false) };
      }
      const len = Math.min(monthDays, target / Math.max(c.postsPerDay, 1e-6));
      const start = from + unit(`win:${c.name}:${main}:${back}`) * (monthDays - len) * DAY;
      const got = await list(c.name, start, start + len * DAY);
      return { c, got, fresh: await rank(got) };
    }),
  );
  for (const { c, got, fresh } of fetched) {
    got.forEach((e, i) => {
      if (!fresh[i] || sourceOf.has(e.id)) return;
      sourceOf.set(e.id, c.name.toLowerCase());
      relevant.push({ ...e, community: e.community ?? `r/${c.name}`, sampling: "random" as const });
    });
  }

  // 4. Poids d'inclusion inverse : posts produit sur toute la période / posts produit tirés, par communauté.
  const totalDays = (monthStart(0) - monthStart(sample.monthsBack)) / DAY;
  const raw = new Map<string, number>();
  for (const c of kept) {
    const n = relevant.filter((e) => sourceOf.get(e.id) === c.name.toLowerCase()).length;
    if (n) raw.set(c.name.toLowerCase(), (c.volume * totalDays) / n);
  }
  const keyOf = (e: Evidence) => sourceOf.get(e.id) ?? "";
  const meanW = relevant.reduce((s, e) => s + (raw.get(keyOf(e)) ?? 1), 0) / Math.max(1, relevant.length);
  const weighted = relevant.map((e) => ({ ...e, sampleWeight: (raw.get(keyOf(e)) ?? meanW) / meanW }));

  // 5. Fils tirés au hasard parmi les pertinents qui ont des réponses, lus en entier.
  const toRead = weighted
    .filter((e) => (e.engagement.replies ?? 0) >= 2)
    .sort((a, b) => stableHash(a.id) - stableHash(b.id))
    .slice(0, opts.threads);
  // fils lus en parallèle, rendus dans l'ordre du tirage
  const reads = await Promise.all(toRead.map((post) => {
    const postId = post.id.replace(/^reddit:t3_/, "");
    return patient("read_thread", async (signal) => {
      const res = await arcticCommentTree(ctx, { postId, limit: 500 }, signal);
      const value = normalizeScThread(
        { post: null, comments: arcticTreeToComments(res.value) },
        post.url,
        meta,
        opts.perThread,
        "arcticshift",
        "random",
        3,
      ).map((c) => ({
        ...c,
        community: post.community,
        sampling: "random" as const,
        sampleWeight: post.sampleWeight,
      }));
      return { value, fromCache: res.fromCache };
    });
  }));
  const comments: Evidence[] = reads.flat();
  sample.onPlan?.(plan);
  return { evidence: [...weighted, ...comments], attempts, plan };
}

/** Repli sans embeddings : part des mots des requêtes produit présents dans le texte. */
function lexicalScore(text: string, opts: CollectOptions): number {
  const words = new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
  const terms = [...opts.queries, ...(opts.archiveTerms ?? [])].map((q) =>
    (q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((t) => t.length > 2),
  );
  let best = 0;
  for (const t of terms) {
    if (!t.length) continue;
    const hit = t.filter((w) => words.has(w) || words.has(`${w}s`) || words.has(w.replace(/s$/, ""))).length;
    best = Math.max(best, hit / t.length);
  }
  return best;
}
