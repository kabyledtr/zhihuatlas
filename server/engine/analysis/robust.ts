/**
 * Statistiques qui résistent aux biais de l'échantillon (aucun LLM, que du calcul) :
 *
 * 1. Une personne, une voix : un auteur qui parle dix fois des fermetures éclair compte une fois,
 *    avec la moyenne de ses avis.
 * 2. Marges d'erreur par fil : les commentaires d'un même fil se répondent et se ressemblent. On
 *    ré-échantillonne donc des fils entiers (bootstrap par grappes) au lieu de traiter chaque avis
 *    comme indépendant, ce qui donnait des marges trop optimistes.
 * 3. Test de robustesse : on refait le calcul en retirant chaque communauté, puis chaque gros fil.
 *    Si le résultat bouge beaucoup, il dépend d'un seul endroit et il est signalé « fragile ».
 */

/** Une voix : un auteur sur un aspect (ou sur l'échantillon), rattaché à son fil et à sa communauté. */
export interface Voice {
  author: string;
  thread: string;
  community: string;
  /** Poids (engagement, expérience vécue) : sert au chiffre pondéré, jamais au chiffre brut. */
  weight: number;
  /** 1 = négatif, 0 = positif, 0,5 = mitigé ; null = neutre (exclu de la part négative). */
  negativity: number | null;
  /** Le fil a été ouvert pour se plaindre ou demander de l'aide sur un défaut (auto-sélection négative). */
  complaintThread?: boolean;
}

/** Générateur pseudo-aléatoire déterministe : mêmes données, mêmes marges. */
export function seededRandom(seed = 1): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Regroupe plusieurs avis d'un même auteur en une seule voix (moyenne des avis non neutres). */
export function mergeByAuthor(voices: Voice[]): Voice[] {
  const by = new Map<string, Voice[]>();
  for (const v of voices) by.set(v.author, [...(by.get(v.author) ?? []), v]);
  return [...by.values()].map((vs) => {
    const polar = vs.filter((v) => v.negativity !== null);
    const main = [...vs].sort((a, b) => b.weight - a.weight)[0] as Voice;
    return {
      ...main,
      weight: Math.max(...vs.map((v) => v.weight)),
      negativity: polar.length ? polar.reduce((s, v) => s + (v.negativity ?? 0), 0) / polar.length : null,
    };
  });
}

/** Part négative parmi les voix non neutres, pondérée ou brute. */
export function negativeShare(voices: Voice[], weighted: boolean): number | null {
  let num = 0;
  let den = 0;
  for (const v of voices) {
    if (v.negativity === null) continue;
    const w = weighted ? v.weight : 1;
    num += w * v.negativity;
    den += w;
  }
  return den > 0 ? num / den : null;
}

/**
 * Intervalle à 95 % par bootstrap sur les fils : on tire des fils entiers avec remise et on recalcule.
 * `stat` reçoit la liste des voix du tirage. Sans au moins 2 fils, l'intervalle n'a pas de sens : [0, 1].
 */
export function clusterBootstrap(
  voices: Voice[],
  stat: (sample: Voice[]) => number | null,
  opts: { draws?: number; seed?: number } = {},
): [number, number] {
  const byThread = new Map<string, Voice[]>();
  for (const v of voices) byThread.set(v.thread, [...(byThread.get(v.thread) ?? []), v]);
  const clusters = [...byThread.values()];
  if (clusters.length < 2) return [0, 1];
  const rand = seededRandom(opts.seed ?? 7);
  const values: number[] = [];
  for (let b = 0; b < (opts.draws ?? 1000); b++) {
    const sample: Voice[] = [];
    for (let i = 0; i < clusters.length; i++)
      sample.push(...(clusters[Math.floor(rand() * clusters.length)] ?? []));
    const s = stat(sample);
    if (s !== null) values.push(s);
  }
  if (values.length < 10) return [0, 1];
  values.sort((a, b) => a - b);
  const at = (q: number) => values[Math.min(values.length - 1, Math.floor(q * values.length))] ?? 0;
  return [at(0.025), at(0.975)];
}

export interface Robustness {
  /** Vrai si retirer une seule communauté ou un seul fil change fortement le résultat. */
  fragile: boolean;
  /** Ce dont le résultat dépend le plus, et la valeur obtenue sans lui. */
  worst: { removed: string; share: number | null; voicesLeft: number } | null;
}

/**
 * Retire tour à tour chaque communauté puis les fils les plus lourds, et regarde l'écart.
 * Fragile si la part négative bouge de plus de `maxShift` (15 points) ou s'il reste moins de la moitié des voix.
 */
export function leaveOneOut(
  voices: Voice[],
  opts: { maxShift?: number; heavyThreads?: number } = {},
): Robustness {
  const maxShift = opts.maxShift ?? 0.15;
  const base = negativeShare(voices, true);
  const units: { removed: string; keep: (v: Voice) => boolean }[] = [];
  for (const c of new Set(voices.map((v) => v.community)))
    units.push({ removed: c, keep: (v) => v.community !== c });
  const threadSize = new Map<string, number>();
  for (const v of voices) threadSize.set(v.thread, (threadSize.get(v.thread) ?? 0) + 1);
  for (const [t] of [...threadSize.entries()].sort((a, b) => b[1] - a[1]).slice(0, opts.heavyThreads ?? 5))
    units.push({ removed: t, keep: (v) => v.thread !== t });

  let worst: Robustness["worst"] = null;
  let worstShift = -1;
  let fragile = false;
  for (const u of units) {
    const rest = voices.filter(u.keep);
    if (rest.length === voices.length) continue;
    const share = negativeShare(rest, true);
    const lostHalf = rest.length < voices.length / 2;
    const shift = base === null || share === null ? (lostHalf ? 1 : 0) : Math.abs(share - base);
    if (shift > maxShift || lostHalf) fragile = true;
    if (shift > worstShift || (lostHalf && !worst)) {
      worstShift = shift;
      worst = { removed: u.removed, share, voicesLeft: rest.length };
    }
  }
  return { fragile, worst };
}
