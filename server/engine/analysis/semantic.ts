import type { Evidence } from "../core/index.ts";
import type { Annotation } from "./annotate.ts";
import { clusterByLeader, type Embedder } from "./embed.ts";

/**
 * Seuils calibrés sur un vrai run (106 avis « 背包 » US, multilingual-e5-small) :
 * - même contenu recopié (Quora snippet = réponse, repost) ≥ 0,95 ; avis distincts du même fil ≤ 0,93 ;
 * - même plainte reformulée ≥ 0,92 (« teeth broken on left side of zipper » / « teeth break on one side
 *   of zipper » = 0,97) ; à 0,90 « facile à réparer » se mêle à « les dents cassent » : trop lâche.
 * Le modèle distingue mal la négation : on ne regroupe donc que dans le même aspect ET la même polarité.
 */
export const NEAR_DUP_THRESHOLD = 0.95;
export const DETAIL_THRESHOLD = 0.92;

const weight = (e: Evidence): number => (e.engagement.score ?? 0) + (e.kind === "post" ? 1_000_000 : 0);

/** Quasi-doublons (même texte à quelques mots près) : on garde la version la mieux notée. Avant Haiku. */
export async function semanticDedup(
  evidence: Evidence[],
  embedder: Embedder,
  threshold = NEAR_DUP_THRESHOLD,
): Promise<{ kept: Evidence[]; dropped: { id: string; reason: "near_duplicate"; of: string }[] }> {
  if (evidence.length < 2) return { kept: evidence, dropped: [] };
  // Le texte seul : les réponses Quora partagent le titre de la question, ce qui fausserait la comparaison.
  const vectors = await embedder.embed(evidence.map((e) => e.excerpt));
  const order = evidence
    .map((_, i) => i)
    .sort((a, b) => weight(evidence[b] as Evidence) - weight(evidence[a] as Evidence));
  const assign = clusterByLeader(vectors, threshold, order);
  const kept: Evidence[] = [];
  const dropped: { id: string; reason: "near_duplicate"; of: string }[] = [];
  evidence.forEach((e, i) => {
    const leader = assign[i] ?? i;
    if (leader === i) kept.push(e);
    else dropped.push({ id: e.id, reason: "near_duplicate", of: evidence[leader]?.id ?? "" });
  });
  return { kept, dropped };
}

const polarity = (s: string) =>
  s === "negative" || s === "mixed" ? "neg" : s === "positive" ? "pos" : "neu";

/**
 * Regroupe les points précis qui disent la même chose (par aspect et polarité) sous un libellé commun :
 * le plus fréquent du groupe. Les comptes « points précis » de l'agrégat deviennent alors parlants
 * (« zipper teeth break on one side (4) » au lieu de quatre lignes à 1).
 */
export async function mergeDetails(
  annotations: Map<string, Annotation>,
  embedder: Embedder,
  threshold = DETAIL_THRESHOLD,
): Promise<{ annotations: Map<string, Annotation>; merged: number; groups: number }> {
  const groups = new Map<string, Map<string, number>>();
  for (const a of annotations.values()) {
    for (const x of a.aspects) {
      const key = `${x.aspect}|${polarity(x.sentiment)}`;
      const g = groups.get(key) ?? new Map<string, number>();
      const d = x.detail.trim();
      if (d) g.set(d, (g.get(d) ?? 0) + 1);
      groups.set(key, g);
    }
  }

  const canonical = new Map<string, string>(); // `${key}|${detail}` → libellé du groupe
  let merged = 0;
  let total = 0;
  const work = [...groups.entries()].filter(([, g]) => g.size > 1);
  const allDetails = work.flatMap(([, g]) => [...g.keys()]);
  const vectors = await embedder.embed(allDetails);
  let offset = 0;
  for (const [key, g] of work) {
    const details = [...g.keys()];
    const vs = vectors.slice(offset, offset + details.length);
    offset += details.length;
    const order = details
      .map((_, i) => i)
      .sort((a, b) => (g.get(details[b] ?? "") ?? 0) - (g.get(details[a] ?? "") ?? 0));
    const assign = clusterByLeader(vs, threshold, order);
    const leaders = new Set(assign);
    total += leaders.size;
    details.forEach((d, i) => {
      const leader = details[assign[i] ?? i] ?? d;
      if (leader !== d) merged += 1;
      canonical.set(`${key}|${d}`, leader);
    });
  }

  const out = new Map<string, Annotation>();
  for (const [id, a] of annotations) {
    out.set(id, {
      ...a,
      aspects: a.aspects.map((x) => ({
        ...x,
        detail: canonical.get(`${x.aspect}|${polarity(x.sentiment)}|${x.detail.trim()}`) ?? x.detail,
      })),
    });
  }
  return { annotations: out, merged, groups: total };
}
