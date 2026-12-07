import type { Evidence, PlatformId } from "../core/index.ts";
import type { Annotation, Aspect, Sentiment } from "./annotate.ts";
import type { AuditReport } from "./audit.ts";
import type { BrandMatcher } from "./brands/match.ts";
import type { BrandInfo } from "./brands/seed.ts";
import {
  clusterBootstrap,
  leaveOneOut,
  mergeByAuthor,
  negativeShare,
  type Robustness,
  type Voice,
} from "./robust.ts";

/**
 * Étape « reduce » : agrégation par du code, sans LLM. Trois idées qui changent la qualité :
 * 1. Pondération par l'engagement (log des votes) et par l'expérience vécue (propriétaire > curieux) :
 *    un commentaire à 172 votes représente plus de gens qu'un commentaire à 1 vote.
 * 2. Intervalle de Wilson sur la part d'avis négatifs : avec 6 avis, « 83 % négatif » veut dire 44–97 %.
 *    Le décideur voit la marge d'erreur au lieu d'un pourcentage trompeur.
 * 3. Comptage par fil distinct : 10 commentaires d'un même fil ne valent pas 10 sources indépendantes.
 */
export const threadOf = (e: Evidence): string => e.parentUrl ?? e.url;

export function weightOf(e: Evidence, a: Annotation | undefined): number {
  const votes = 1 + Math.log10(1 + Math.max(0, e.engagement.score ?? 0));
  const stage =
    a?.stage === "owner" || a?.stage === "former_owner" ? 1.5 : a?.stage === "considering" ? 0.8 : 1;
  return votes * stage * (e.sampleWeight ?? 1);
}

/** Intervalle de Wilson à 95 % pour k succès sur n essais. */
export function wilson(k: number, n: number, z = 1.96): [number, number] {
  if (n === 0) return [0, 1];
  const p = k / n;
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return [Math.max(0, center - half), Math.min(1, center + half)];
}

const opinionated = (voices: Voice[]) => voices.filter((v) => v.negativity !== null);

/**
 * Intervalle de la part négative : bootstrap par fil (les avis d'un même fil se ressemblent), élargi à
 * l'intervalle de Wilson sur le nombre d'avis. Sans ce plancher, 2 avis négatifs sur 2 donnent « 100 %
 * [100–100 %] » : chaque tirage du bootstrap redonne les deux mêmes avis. Wilson donne alors 34–100 %.
 */
export function negativeInterval(voices: Voice[]): [number, number] {
  const ops = opinionated(voices);
  const boot = clusterBootstrap(voices, (x) => negativeShare(x, true));
  const w = wilson(
    ops.reduce((s, v) => s + (v.negativity ?? 0), 0),
    ops.length,
  );
  return [Math.min(boot[0], w[0]), Math.max(boot[1], w[1])];
}

interface Tally {
  positive: number;
  negative: number;
  neutral: number;
  mixed: number;
}
const emptyTally = (): Tally => ({ positive: 0, negative: 0, neutral: 0, mixed: 0 });

export interface AspectStat extends Tally {
  aspect: Aspect;
  mentions: number;
  threads: number;
  owners: number;
  /** Auteurs distincts qui en parlent (une personne, une voix). */
  authors: number;
  /** Part des auteurs de l'échantillon qui en parlent, et son intervalle (bootstrap par fil). */
  prevalence: number;
  prevalenceCI: [number, number];
  /** Part négative par auteur, pondérée (mixte = moitié), sur les voix non neutres. */
  negativeShare: number;
  /** Voix qui expriment un avis (non neutres) : la base réelle de la part négative. */
  opinions: number;
  /** Intervalle à 95 % par bootstrap sur les fils (pas par avis : les avis d'un fil se ressemblent). */
  negativeCI: [number, number];
  /** Même part sans pondération : si elle s'écarte de la pondérée, la pondération pèse sur le résultat. */
  negativeShareRaw: number;
  /** Part négative hors des fils ouverts pour se plaindre (corrige l'auto-sélection), null si trop peu de voix. */
  negativeShareOutsideComplaints: number | null;
  /** Retirer une communauté ou un gros fil change-t-il le résultat ? */
  robustness: Robustness;
  weight: number;
  topDetails: { detail: string; count: number }[];
  evidenceIds: string[];
}

export interface BrandStat extends Tally {
  brand: string;
  info: BrandInfo | null;
  mentions: number;
  threads: number;
  evidenceIds: string[];
}

export interface PriceStat {
  currency: string;
  count: number;
  min: number;
  p25: number;
  median: number;
  p75: number;
  max: number;
}

export interface Aggregates {
  sample: {
    items: number;
    threads: number;
    owners: number;
    authors: number;
    communities: Partial<Record<string, number>>;
    /** Ce que font les items (demandes de conseil, récits, plaintes…). */
    intents: Partial<Record<string, number>>;
    /** Indices de localisation des auteurs. */
    market: Partial<Record<string, number>>;
    platforms: Partial<Record<PlatformId, number>>;
  };
  aspects: AspectStat[];
  brands: BrandStat[];
  prices: PriceStat[];
  /** Audit de l'annotateur par un modèle plus fort, et parts corrigées (absent si non lancé). */
  audit?: AuditReport | null;
}

/** Sites, médias et distributeurs : cités souvent, mais ce ne sont pas des marques de produit. */
const NOT_PRODUCT_BRANDS = new Set([
  "reddit",
  "quora",
  "amazon",
  "youtube",
  "google",
  "costco",
  "walmart",
  "target",
  "ebay",
  "bestbuy",
  "cnn",
  "wirecutter",
  "consumerreports",
  "nytimes",
  "rtings",
  "aliexpress",
  "temu",
  "shein",
  "tiktok",
]);

const quantile = (sorted: number[], q: number): number => {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return (sorted[lo] ?? 0) + ((sorted[hi] ?? 0) - (sorted[lo] ?? 0)) * (pos - lo);
};

const bump = (t: Tally, s: Sentiment) => {
  t[s] += 1;
};

export function aggregate(
  evidence: Evidence[],
  annotations: Map<string, Annotation>,
  matcher: BrandMatcher,
): Aggregates {
  const platforms: Partial<Record<PlatformId, number>> = {};
  let owners = 0;
  const aspects = new Map<
    Aspect,
    {
      tally: Tally;
      threads: Set<string>;
      owners: number;
      w: number;
      wNeg: number;
      wPolar: number;
      details: Map<string, number>;
      ev: { id: string; w: number }[];
      voices: Voice[];
    }
  >();
  const communities: Record<string, number> = {};
  const intents: Record<string, number> = {};
  const market: Record<string, number> = {};
  const sampleVoices: Voice[] = [];
  // Intention du fil = celle de son post d'ouverture.
  const complaintThreads = new Set(
    evidence
      .filter((e) => e.kind === "post" && annotations.get(e.id)?.intent === "complaint")
      .map((e) => threadOf(e)),
  );
  // Auteur inconnu (supprimé, extrait de recherche) : chaque avis compte comme une personne distincte.
  const authorOf = (e: Evidence) => (e.author ? `${e.platform}:${e.author.toLowerCase()}` : `anon:${e.id}`);
  const communityOf = (e: Evidence) => e.community ?? e.platform;
  const brands = new Map<string, { tally: Tally; threads: Set<string>; ev: Set<string> }>();
  // Marques hors référentiel : « Aer », « AER » et « aer » sont la même marque (première graphie gardée).
  const spelling = new Map<string, string>();
  const canonical = (name: string): string => {
    const key = name
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, "");
    const seen = spelling.get(key);
    if (seen) return seen;
    spelling.set(key, name);
    return name;
  };
  const prices = new Map<string, number[]>();

  for (const e of evidence) {
    platforms[e.platform] = (platforms[e.platform] ?? 0) + 1;
    communities[communityOf(e)] = (communities[communityOf(e)] ?? 0) + 1;
    const a = annotations.get(e.id);
    const w = weightOf(e, a);
    if (a?.intent) intents[a.intent] = (intents[a.intent] ?? 0) + 1;
    market[a?.market ?? "unknown"] = (market[a?.market ?? "unknown"] ?? 0) + 1;
    const voiceBase = {
      author: authorOf(e),
      thread: threadOf(e),
      community: communityOf(e),
      weight: w,
      complaintThread: complaintThreads.has(threadOf(e)),
    };
    sampleVoices.push({ ...voiceBase, negativity: null });
    const isOwner = a?.stage === "owner" || a?.stage === "former_owner";
    if (isOwner) owners += 1;

    for (const asp of a?.aspects ?? []) {
      const s = aspects.get(asp.aspect) ?? {
        tally: emptyTally(),
        threads: new Set(),
        owners: 0,
        w: 0,
        wNeg: 0,
        wPolar: 0,
        details: new Map(),
        ev: [] as { id: string; w: number }[],
        voices: [] as Voice[],
      };
      aspects.set(asp.aspect, s);
      bump(s.tally, asp.sentiment);
      s.threads.add(threadOf(e));
      if (isOwner) s.owners += 1;
      s.w += w;
      if (asp.sentiment !== "neutral") s.wPolar += w;
      s.wNeg += asp.sentiment === "negative" ? w : asp.sentiment === "mixed" ? w / 2 : 0;
      const detail = asp.detail
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s-]/gu, "")
        .trim();
      if (detail) s.details.set(detail, (s.details.get(detail) ?? 0) + 1);
      s.ev.push({ id: e.id, w });
      s.voices.push({
        ...voiceBase,
        negativity:
          asp.sentiment === "negative"
            ? 1
            : asp.sentiment === "mixed"
              ? 0.5
              : asp.sentiment === "positive"
                ? 0
                : null,
      });
    }

    // Marques : celles nommées par l'annotation + celles trouvées par le dictionnaire (rattrape les oublis).
    const named = new Map<string, Sentiment>();
    for (const b of a?.brands ?? [])
      named.set(matcher.lookup(b.name)?.brand ?? canonical(b.name.trim()), b.sentiment);
    for (const b of matcher.find(`${e.title ?? ""} ${e.excerpt}`)) if (!named.has(b)) named.set(b, "neutral");
    for (const [name, sentiment] of named) {
      if (!name || NOT_PRODUCT_BRANDS.has(name.toLowerCase().replace(/[^a-z0-9]/g, ""))) continue;
      const s = brands.get(name) ?? { tally: emptyTally(), threads: new Set(), ev: new Set() };
      brands.set(name, s);
      bump(s.tally, sentiment);
      s.threads.add(threadOf(e));
      s.ev.add(e.id);
    }

    if (a?.price) {
      const cur = a.price.currency.toUpperCase();
      prices.set(cur, [...(prices.get(cur) ?? []), a.price.amount]);
    }
  }

  // Prévalence : part des auteurs de l'échantillon qui parlent de l'aspect, marges par fil.
  const people = mergeByAuthor(sampleVoices);
  const totalAuthors = people.length;
  const aspectStats: AspectStat[] = [...aspects.entries()].map(([aspect, s]) => {
    const voices = mergeByAuthor(s.voices);
    const speakers = new Set(voices.map((v) => v.author));
    const tagged = people.map((p) => ({ ...p, negativity: speakers.has(p.author) ? 1 : 0 }));
    return {
      aspect,
      ...s.tally,
      mentions: s.ev.length,
      threads: s.threads.size,
      owners: s.owners,
      authors: voices.length,
      prevalence: totalAuthors ? voices.length / totalAuthors : 0,
      prevalenceCI: clusterBootstrap(tagged, (x) => negativeShare(x, false)),
      negativeShare: negativeShare(voices, true) ?? 0,
      opinions: opinionated(voices).length,
      negativeCI: negativeInterval(voices),
      negativeShareRaw: negativeShare(voices, false) ?? 0,
      negativeShareOutsideComplaints: (() => {
        const rest = voices.filter((v) => !v.complaintThread);
        return rest.filter((v) => v.negativity !== null).length >= 5 ? negativeShare(rest, true) : null;
      })(),
      robustness: leaveOneOut(voices),
      weight: s.w,
      topDetails: [...s.details.entries()]
        .sort((x, y) => y[1] - x[1])
        .slice(0, 5)
        .map(([detail, count]) => ({ detail, count })),
      evidenceIds: s.ev.sort((x, y) => y.w - x.w).map((x) => x.id),
    };
  });
  aspectStats.sort((x, y) => y.weight - x.weight);

  const brandStats: BrandStat[] = [...brands.entries()]
    .map(([brand, s]) => ({
      brand,
      info: matcher.lookup(brand) ?? null,
      ...s.tally,
      mentions: s.ev.size,
      threads: s.threads.size,
      evidenceIds: [...s.ev],
    }))
    .sort((x, y) => y.mentions - x.mentions);

  const priceStats: PriceStat[] = [...prices.entries()].map(([currency, values]) => {
    const v = [...values].sort((x, y) => x - y);
    return {
      currency,
      count: v.length,
      min: v[0] ?? 0,
      p25: quantile(v, 0.25),
      median: quantile(v, 0.5),
      p75: quantile(v, 0.75),
      max: v[v.length - 1] ?? 0,
    };
  });

  return {
    sample: {
      items: evidence.length,
      threads: new Set(evidence.map(threadOf)).size,
      owners,
      authors: totalAuthors,
      communities,
      intents,
      market,
      platforms,
    },
    aspects: aspectStats,
    brands: brandStats,
    prices: priceStats,
  };
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const r2 = (x: number) => Math.round(x * 100) / 100;

const RELATION_LABEL: Record<string, string> = {
  chinese: "marque chinoise",
  chinese_owned: "rachetée par un groupe chinois",
  chinese_roots: "origine chinoise, siège à l'étranger",
  chinese_brand_foreign_owned: "marque chinoise à capitaux étrangers",
  foreign: "étrangère",
};

/** Résumé compact des agrégats pour le modèle de synthèse (le modèle cite ces chiffres, il ne les calcule pas). */
export function formatAggregates(agg: Aggregates): string {
  const lines: string[] = [];
  const plat = Object.entries(agg.sample.platforms)
    .map(([p, n]) => `${p} ${n}`)
    .join(", ");
  const comms = Object.entries(agg.sample.communities)
    .sort((x, y) => (y[1] ?? 0) - (x[1] ?? 0))
    .slice(0, 8)
    .map(([c, n]) => `${c} ${n}`)
    .join(", ");
  lines.push(
    `ÉCHANTILLON : ${agg.sample.items} items, ${agg.sample.authors} auteurs distincts, ${agg.sample.threads} fils, ${agg.sample.owners} propriétaires ; ${plat} ; communautés : ${comms}`,
  );
  const fmt = (o: Partial<Record<string, number>>) =>
    Object.entries(o)
      .sort((x, y) => (y[1] ?? 0) - (x[1] ?? 0))
      .map(([k, n]) => `${k} ${n}`)
      .join(", ");
  lines.push(
    `INTENTIONS : ${fmt(agg.sample.intents)} ; LOCALISATION DES AUTEURS : ${fmt(agg.sample.market)}`,
  );
  lines.push(
    "Les parts sont des parts d'AUTEURS qui en discutent (une personne, une voix), pas des parts d'acheteurs. Intervalles à 95 % par bootstrap sur les fils. « hors plaintes » = part négative hors des fils ouverts pour se plaindre.",
  );
  lines.push(
    "ASPECTS (auteurs | fils | part des auteurs qui en parlent [IC95] | part négative pondérée [IC95] (brute) | robustesse | points précis) :",
  );
  for (const a of agg.aspects) {
    const details = a.topDetails.map((d) => `${d.detail} (${d.count})`).join("; ");
    const w = a.robustness.worst;
    const robust = a.robustness.fragile
      ? `FRAGILE (sans ${w?.removed ?? "?"} : ${w?.share == null ? "n/a" : pct(w.share)})`
      : "robuste";
    lines.push(
      `- ${a.aspect} | ${a.authors} | ${a.threads} | ${pct(a.prevalence)} [${pct(a.prevalenceCI[0])}–${pct(a.prevalenceCI[1])}] | ${pct(a.negativeShare)} [${pct(a.negativeCI[0])}–${pct(a.negativeCI[1])}] (${pct(a.negativeShareRaw)} brute, ${a.negativeShareOutsideComplaints === null ? "n/a" : pct(a.negativeShareOutsideComplaints)} hors plaintes) | ${robust} | ${details}`,
    );
  }
  if (agg.audit) {
    const au = agg.audit;
    lines.push(
      `AUDIT DE L'ANNOTATION (${au.audited} items ré-annotés par un modèle plus fort) : accord sur les aspects ${pct(au.aspectAgreement)}, sur le sentiment ${au.sentimentAgreement === null ? "n/a" : pct(au.sentimentAgreement)}. Part des items qui parlent de chaque aspect, corrigée [IC95] (annotateur seul) :`,
    );
    for (const x of au.aspects.slice(0, 12))
      lines.push(
        `- ${x.aspect} : ${pct(x.corrected)} [${pct(x.correctedCI[0])}–${pct(x.correctedCI[1])}] (${pct(x.haikuAll)}), accord ${pct(x.agreement)}`,
      );
  }
  lines.push("MARQUES (origine issue du référentiel ou d'une recherche sourcée, jamais à deviner) :");
  for (const b of agg.brands.slice(0, 15)) {
    const origin = b.info
      ? `${RELATION_LABEL[b.info.relation] ?? b.info.relation}${b.info.owner !== b.brand ? `, groupe ${b.info.owner}` : ""}${b.info.hq ? `, ${b.info.hq}` : ""}${b.info.gba ? ", Grande Baie" : ""}`
      : "origine inconnue";
    lines.push(
      `- ${b.brand} (${origin}) | ${b.mentions} mentions, ${b.threads} fils | +${b.positive} −${b.negative} ~${b.mixed}`,
    );
  }
  if (agg.prices.length) {
    lines.push("PRIX CITÉS :");
    for (const p of agg.prices) {
      lines.push(
        `- ${p.currency} : ${p.count} prix, médiane ${r2(p.median)}, quartiles ${r2(p.p25)}–${r2(p.p75)}, min ${r2(p.min)}, max ${r2(p.max)}`,
      );
    }
  }
  return lines.join("\n");
}
