import type { Evidence, Insight } from "../core/index.ts";
import { type Cache, type CostLedger, NoCache } from "../sources/index.ts";
import { type Aggregates, aggregate, weightOf } from "./aggregate.ts";
import { type Annotation, type AspectDef, annotate } from "./annotate.ts";
import { auditAnnotations } from "./audit.ts";
import { BrandMatcher } from "./brands/match.ts";
import { type ResolveReport, resolveUnknownBrands } from "./brands/resolve.ts";
import { SEED_BRANDS } from "./brands/seed.ts";
import { type CrossCheck, crossCheck, type ExtractedBeliefs, extractBeliefs } from "./crosscheck.ts";
import type { Embedder } from "./embed.ts";
import { synthesize } from "./extract.ts";
import { type FunnelResult, runFunnel } from "./funnel.ts";
import { judge } from "./judge.ts";
import type { LlmClient } from "./llm.ts";
import { mergeDetails, semanticDedup } from "./semantic.ts";

export * from "./aggregate.ts";
export * from "./annotate.ts";
export * from "./aspects.ts";
export * from "./audit.ts";
export * from "./brands/match.ts";
export * from "./brands/resolve.ts";
export * from "./brands/seed.ts";
export * from "./crosscheck.ts";
export * from "./discover.ts";
export * from "./embed.ts";
export * from "./extract.ts";
export * from "./funnel.ts";
export * from "./judge.ts";
export * from "./llm.ts";
export * from "./planner.ts";
export * from "./prompt.ts";
export * from "./relevance.ts";
export * from "./robust.ts";
export * from "./semantic.ts";

export interface AnalyzeOptions {
  /** Requêtes ayant servi à la collecte (sert au filtre de pertinence). */
  queries: string[];
  /** Produit tel que saisi (peut être en chinois), affiché dans les prompts. */
  product: string;
  /** Fiche de l'entreprise qui lira le cours : la synthèse s'adresse à elle (optionnelle). */
  company?: string;
  marketName: string;
  cache?: Cache;
  minRelevance?: number;
  maxForSynthesis?: number;
  /** Nombre maximal de marques inconnues à rechercher sur le web (0 pour désactiver). */
  resolveBrands?: number;
  /** Taxonomie d'aspects induite pour la catégorie (sinon liste générique). */
  aspects?: AspectDef[];
  /** Embeddings locaux : quasi-doublons et regroupement des plaintes reformulées (optionnel). */
  embedder?: Embedder;
  /** Plafonds du filtrage (défauts : 120 au total, 8 par fil). */
  maxTotal?: number;
  maxPerThread?: number;
  /** Lots d'annotation Haiku envoyés en même temps. */
  annotateConcurrency?: number;
  /** Items ré-annotés par Sonnet pour auditer Haiku et corriger les parts (défaut 0 : pas d'audit). */
  audit?: number;
  /** Taille minimale de l'échantillon aléatoire pour qu'il serve seul de base aux chiffres (défaut 30). */
  minRandomForStats?: number;
  /**
   * Preuves qui viennent du marché lui-même (avis Amazon du pays, forums locaux, subreddits du pays). Elles ont une
   * part réservée dans l'échantillon, et elles servent de base aux chiffres quand l'échantillon aléatoire de Reddit
   * vient surtout de communautés mondiales (r/ManyBaggers pour l'Inde : 1 auteur sur 113 vraiment en Inde).
   */
  isLocal?: (e: Evidence) => boolean;
  /**
   * Côté Chine (Zhihu + 直答) : le croisement est fait avant la synthèse, pour qu'Opus en tienne compte
   * (croyances contredites, angles morts). Absent : pas de croisement.
   */
  china?: { zhihu: Evidence[]; zhida: string | null };
}

export interface AnalysisResult {
  insights: Insight[];
  coverageNoteZh: string | null;
  aggregates: Aggregates;
  brandResolution: ResolveReport;
  stats: {
    input: number;
    afterFunnel: number;
    annotated: number;
    relevant: number;
    sentToSynthesis: number;
    annotateFailedBatches: number;
    rejectedInsights: number;
    dropped: Record<string, number>;
    offTopicBypassed: boolean;
    /** Points précis fusionnés avec une formulation équivalente, et nombre de groupes obtenus. */
    detailsMerged: number;
    detailGroups: number;
    /** Raison si les embeddings n'ont pas pu servir (l'analyse continue sans). */
    embedError: string | null;
    /** Base des chiffres : l'échantillon aléatoire seul, ou tout (s'il est trop petit). */
    statsBase: "random" | "all" | "local";
    /** Preuves écartées des chiffres parce que l'auteur est explicitement hors du marché. */
    outOfMarket: number;
    /** Voix du pays parmi celles envoyées à la synthèse. */
    localInSynthesis: number;
    sampling: Record<string, number>;
  };
  funnel: FunnelResult;
  annotations: Record<string, Annotation>;
  /** Croisement Chine ↔ marché (null sans données Chine) et raison s'il a échoué. */
  crosscheck: CrossCheck | null;
  crosscheckError: string | null;
}

/**
 * Sélection pour la synthèse : d'abord les meilleures preuves de chaque aspect important (couverture),
 * puis le reste par poids. Évite qu'un seul thème bavard remplisse le contexte du modèle.
 */
export function selectForSynthesis(
  evidence: Evidence[],
  annotations: Map<string, Annotation>,
  agg: Aggregates,
  max: number,
  isLocal?: (e: Evidence) => boolean,
): Evidence[] {
  const byId = new Map(evidence.map((e) => [e.id, e]));
  const chosen = new Set<string>();
  for (const a of agg.aspects.slice(0, 8)) for (const id of a.evidenceIds.slice(0, 3)) if (byId.has(id)) chosen.add(id);
  for (const b of agg.brands.slice(0, 6)) for (const id of b.evidenceIds.slice(0, 2)) if (byId.has(id)) chosen.add(id);
  // les voix du pays d'abord ; quand elles suffisent, les autres ne passent qu'en petit nombre (30 % au plus)
  const here = (e: Evidence) => (isLocal?.(e) ? 1 : 0);
  const rest = [...evidence].sort(
    (x, y) =>
      here(y) - here(x) ||
      (annotations.get(y.id)?.relevance ?? 2) - (annotations.get(x.id)?.relevance ?? 2) ||
      weightOf(y, annotations.get(y.id)) - weightOf(x, annotations.get(x.id)),
  );
  const enoughLocal = isLocal ? evidence.filter(isLocal).length >= 20 : false;
  let others = isLocal ? [...chosen].filter((id) => !isLocal(byId.get(id)!)).length : 0;
  const maxOthers = Math.floor(max * 0.3);
  for (const e of rest) {
    if (chosen.size >= max) break;
    if (chosen.has(e.id)) continue;
    if (enoughLocal && isLocal && !isLocal(e)) {
      if (others >= maxOthers) continue;
      others += 1;
    }
    chosen.add(e.id);
  }
  return [...chosen]
    .slice(0, max)
    .map((id) => byId.get(id))
    .filter((e): e is Evidence => !!e);
}

/**
 * Étapes 5 à 8 : filtres gratuits → annotation par aspect (Haiku) → origine des marques → agrégats chiffrés
 * → synthèse (Opus) → Evidence Judge.
 */
export async function analyze(
  llm: LlmClient,
  ledger: CostLedger,
  evidence: Evidence[],
  opts: AnalyzeOptions,
): Promise<AnalysisResult> {
  const funnel = runFunnel(evidence, {
    queries: opts.queries,
    maxTotal: opts.maxTotal,
    maxPerThread: opts.maxPerThread,
    isLocal: opts.isLocal,
  });
  let embedError: string | null = null;
  const embedSafe = async <T>(fn: (e: Embedder) => Promise<T>): Promise<T | null> => {
    if (!opts.embedder || embedError) return null;
    try {
      return await fn(opts.embedder);
    } catch (err) {
      embedError = err instanceof Error ? err.message : String(err);
      return null;
    }
  };

  // Quasi-doublons écartés avant Haiku : chiffres non gonflés, et moins de jetons payés.
  const dedup = await embedSafe((e) => semanticDedup(funnel.kept, e));
  if (dedup) {
    funnel.kept = dedup.kept;
    funnel.dropped.push(...dedup.dropped);
  }
  const dropped: Record<string, number> = {};
  for (const d of funnel.dropped) dropped[d.reason] = (dropped[d.reason] ?? 0) + 1;

  // croyances côté Chine : ne dépendent pas du marché, extraites PENDANT l'annotation (le verdict vient après)
  const china = opts.china && (opts.china.zhihu.length || opts.china.zhida) ? opts.china : null;
  const beliefsSettled = china
    ? extractBeliefs(llm, ledger, { product: opts.product, marketName: opts.marketName, zhihu: china.zhihu, zhida: china.zhida, aspects: opts.aspects }).then(
        (v) => ({ ok: true as const, v }),
        (e: unknown) => ({ ok: false as const, e }),
      )
    : null;
  const annotated = await annotate(llm, ledger, funnel.kept, {
    query: opts.product,
    marketName: opts.marketName,
    aspects: opts.aspects,
    concurrency: opts.annotateConcurrency,
  });
  const failedBatches = annotated.failedBatches;
  const merged = await embedSafe((e) => mergeDetails(annotated.annotations, e));
  const annotations = merged?.annotations ?? annotated.annotations;
  const minRelevance = opts.minRelevance ?? 2;
  const relevant = funnel.kept.filter(
    (e) => (annotations.get(e.id)?.relevance ?? minRelevance) >= minRelevance,
  );

  // Marques : référentiel vérifié, complété par une recherche web sourcée pour les inconnues les plus citées.
  const matcher = new BrandMatcher(SEED_BRANDS);
  const counts = new Map<string, number>();
  for (const e of relevant) {
    for (const b of annotations.get(e.id)?.brands ?? [])
      counts.set(b.name.trim(), (counts.get(b.name.trim()) ?? 0) + 1);
  }
  const brandResolution =
    (opts.resolveBrands ?? 6) > 0
      ? await resolveUnknownBrands(
          llm,
          ledger,
          opts.cache ?? new NoCache(),
          matcher,
          [...counts.entries()].map(([name, mentions]) => ({ name, mentions })),
          { market: opts.marketName, max: opts.resolveBrands ?? 6 },
        )
      : { resolved: [], unresolved: [], errors: [] };

  // Les chiffres viennent de l'échantillon tiré au hasard quand il est assez grand ; ce qu'a classé un moteur
  // de recherche (populaire, SEO) sert aux citations, pas aux proportions.
  const inMarket = (e: Evidence) => annotations.get(e.id)?.market !== "other_market";
  const outOfMarket = relevant.filter((e) => !inMarket(e)).length;
  const randomPool = relevant.filter((e) => e.sampling === "random" && inMarket(e));
  // local : dit par l'annotation (« je vis en Inde ») ou par la source (Amazon du pays, forum local, subreddit du pays)
  const local = (e: Evidence) => annotations.get(e.id)?.market === "in_market" || (opts.isLocal?.(e) ?? false);
  const localPool = relevant.filter((e) => inMarket(e) && local(e));
  const randomIsLocal = randomPool.length > 0 && randomPool.filter(local).length / randomPool.length >= 0.3;
  const statsBase: "random" | "all" | "local" =
    opts.isLocal && !randomIsLocal && localPool.length >= 20
      ? "local"
      : randomPool.length >= (opts.minRandomForStats ?? 30)
        ? "random"
        : "all";
  const statsPool = statsBase === "random" ? randomPool : statsBase === "local" ? localPool : relevant.filter(inMarket);
  const aggregates = aggregate(statsPool, annotations, matcher);
  if ((opts.audit ?? 0) > 0) {
    try {
      aggregates.audit = await auditAnnotations(llm, ledger, statsPool, annotations, {
        product: opts.product,
        marketName: opts.marketName,
        aspects: opts.aspects,
        n: opts.audit,
      });
    } catch {
      aggregates.audit = null; // l'audit éclaire, il ne doit pas bloquer l'analyse
    }
  }
  let crosscheck: CrossCheck | null = null;
  let crosscheckError: string | null = null;
  if (opts.china && (opts.china.zhihu.length || opts.china.zhida)) {
    try {
      crosscheck = await crossCheck(llm, ledger, {
        extracted: beliefsSettled?.then((r): ExtractedBeliefs | null => {
          if (r.ok) return r.v;
          throw r.e;
        }),
        product: opts.product,
        marketName: opts.marketName,
        zhihu: opts.china.zhihu,
        zhida: opts.china.zhida,
        aggregates,
        aspects: opts.aspects,
        market: { evidence: statsPool, annotations },
      });
    } catch (err) {
      crosscheckError = err instanceof Error ? err.message : String(err); // la synthèse se fait sans
    }
  }
  // la synthèse ne lit pas les auteurs d'un autre pays (annotation « other_market ») ; les voix du pays d'abord
  const survivors = selectForSynthesis(relevant.filter(inMarket), annotations, aggregates, opts.maxForSynthesis ?? 60, local);

  const stats = {
    input: evidence.length,
    afterFunnel: funnel.kept.length,
    annotated: annotations.size,
    relevant: relevant.length,
    sentToSynthesis: survivors.length,
    annotateFailedBatches: failedBatches,
    dropped,
    offTopicBypassed: funnel.offTopicBypassed,
    localInSynthesis: survivors.filter(local).length,
    detailsMerged: merged?.merged ?? 0,
    detailGroups: merged?.groups ?? 0,
    embedError,
    statsBase,
    outOfMarket,
    sampling: Object.fromEntries(
      ["random", "search", "targeted", "unknown"].map((k) => [
        k,
        relevant.filter((e) => (e.sampling ?? "unknown") === k).length,
      ]),
    ),
  };
  const base = {
    aggregates,
    brandResolution,
    funnel,
    annotations: Object.fromEntries(annotations),
    crosscheck,
    crosscheckError,
  };
  if (survivors.length === 0) {
    return { ...base, insights: [], coverageNoteZh: null, stats: { ...stats, rejectedInsights: 0 } };
  }

  const { output, items } = await synthesize(llm, ledger, survivors, {
    query: opts.product,
    marketName: opts.marketName,
    aggregates,
    annotations,
    crosscheck,
    company: opts.company,
    isLocal: local,
  });
  const judged = judge(output, items, { annotations, matcher, aggregates, isLocal: local });
  return {
    ...base,
    insights: judged.insights,
    coverageNoteZh: output.coverage_note_zh,
    stats: { ...stats, rejectedInsights: judged.rejected },
  };
}
