import type { Evidence } from "../core/index.ts";
import { stableHash } from "../sources/index.ts";

/**
 * Filtres gratuits (sans LLM), appliqués avant tout appel payant :
 * spam / promo → trop court → doublons → hors sujet → plafonds par fil et global.
 */
export interface FunnelOptions {
  /** Requêtes de la collecte : un texte est pertinent s'il correspond assez à l'une d'elles. */
  queries: string[];
  minChars?: number;
  maxPerThread?: number;
  maxTotal?: number;
  /**
   * Qui garder quand un fil ou l'échantillon dépasse son plafond : un tirage stable (« random », défaut),
   * ou les plus votés (« weight »), ce qui surreprésente les avis populaires.
   */
  capOrder?: "random" | "weight";
  /**
   * Preuves du marché lui-même (avis Amazon du pays, forums locaux, subreddits du pays) : une part de l'échantillon
   * leur est réservée (`localShare`, défaut 40 %), sinon les posts Reddit mondiaux passent devant et les évincent.
   */
  isLocal?: (e: Evidence) => boolean;
  localShare?: number;
}

export type DropReason =
  | "spam"
  | "too_short"
  | "duplicate"
  | "near_duplicate"
  | "off_topic"
  | "thread_cap"
  | "total_cap";

export interface FunnelResult {
  kept: Evidence[];
  dropped: { id: string; reason: DropReason }[];
  /** Vrai si le filtre de pertinence aurait tout supprimé (ex. requêtes et textes dans des langues différentes). */
  offTopicBypassed: boolean;
}

const STOPWORDS = new Set([
  "the",
  "a",
  "an",
  "and",
  "or",
  "of",
  "for",
  "to",
  "in",
  "on",
  "is",
  "are",
  "best",
  "good",
  "worth",
  "it",
  "der",
  "die",
  "das",
  "und",
  "ein",
  "eine",
  "für",
  "mit",
  "ist",
  "beste",
]);

const SPAM =
  /(promo code|discount code|use (my )?code|coupon|affiliate|amzn\.to|bit\.ly|tinyurl|dm me|check out my|link in bio|something went wrong. wait a moment and try again)/i;

export function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** Racine grossière, suffisante pour « fryers » → « fryer », « Heißluftfritteusen » → « heißluftfritteuse ». */
const stem = (t: string): string => t.replace(/(es|s|en|n)$/u, "");

export function queryTerms(query: string): string[] {
  const terms = tokenize(query).filter((t) => t.length > 1 && !STOPWORDS.has(t));
  return [...new Set(terms.map(stem))];
}

/** Part des termes de la requête présents dans le texte (0 à 1). */
export function relevance(text: string, terms: string[]): number {
  if (terms.length === 0) return 1;
  const stems = new Set(tokenize(text).map(stem));
  const joined = tokenize(text).join("");
  const hits = terms.filter((t) => stems.has(t) || joined.includes(t)).length;
  return hits / terms.length;
}

const threadKey = (e: Evidence): string => e.parentUrl ?? e.url;
const dupKey = (e: Evidence): string => tokenize(e.excerpt).slice(0, 30).join(" ");
const weight = (e: Evidence): number => (e.engagement.score ?? 0) + (e.kind === "post" ? 1_000_000 : 0);

export function runFunnel(evidence: Evidence[], opts: FunnelOptions): FunnelResult {
  const minChars = opts.minChars ?? 40;
  const maxPerThread = opts.maxPerThread ?? 8;
  const maxTotal = opts.maxTotal ?? 120;
  const termSets = opts.queries.map(queryTerms).filter((t) => t.length > 0);
  const score = (text: string): number =>
    termSets.length === 0 ? 1 : Math.max(...termSets.map((t) => relevance(text, t)));
  const dropped: FunnelResult["dropped"] = [];
  const drop = (e: Evidence, reason: DropReason) => dropped.push({ id: e.id, reason });

  // 1. Spam et contenus vides.
  let pool = evidence.filter((e) => {
    const text = `${e.title ?? ""} ${e.excerpt}`;
    const urls = (e.excerpt.match(/https?:\/\//g) ?? []).length;
    if (SPAM.test(text) || urls > 2) {
      drop(e, "spam");
      return false;
    }
    if (e.excerpt.length < minChars && !(e.title && e.title.length >= minChars / 2)) {
      drop(e, "too_short");
      return false;
    }
    return true;
  });

  // 2. Doublons : on garde la version la mieux notée.
  const byDup = new Map<string, Evidence>();
  for (const e of [...pool].sort((a, b) => weight(b) - weight(a))) {
    const key = dupKey(e);
    if (byDup.has(key)) drop(e, "duplicate");
    else byDup.set(key, e);
  }
  pool = pool.filter((e) => byDup.get(dupKey(e)) === e);

  // 3. Pertinence : un fil est pertinent si son titre ou son post l'est ; ses commentaires en héritent
  //    (dans un fil « air fryer », les réponses ne répètent pas toujours le mot).
  const relevantThreads = new Set<string>();
  for (const e of pool) {
    if (e.kind !== "comment" && score(`${e.title ?? ""} ${e.excerpt}`) >= 0.5) {
      relevantThreads.add(threadKey(e));
    }
  }
  const onTopic = (e: Evidence) => relevantThreads.has(threadKey(e)) || score(e.excerpt) >= 0.5;
  // Garde-fou : si rien ne passe, le filtre lexical est inadapté (langue, synonymes) ; on laisse
  // l'annotation LLM juger la pertinence plutôt que de tout jeter.
  const offTopicBypassed = pool.length > 0 && !pool.some(onTopic);
  if (!offTopicBypassed) {
    pool = pool.filter((e) => {
      const ok = onTopic(e);
      if (!ok) drop(e, "off_topic");
      return ok;
    });
  }

  // 4. Plafonds : un fil très bavard ne doit pas écraser les autres. Le post de chaque fil passe en premier
  //    (il donne le contexte), puis un tirage stable : garder les plus votés biaiserait vers le populaire.
  const perThread = new Map<string, number>();
  const kept: Evidence[] = [];
  const order =
    opts.capOrder === "weight"
      ? (a: Evidence, b: Evidence) => weight(b) - weight(a)
      : (a: Evidence, b: Evidence) =>
          (b.kind === "post" ? 1 : 0) - (a.kind === "post" ? 1 : 0) || stableHash(a.id) - stableHash(b.id);
  const sorted = [...pool].sort(order);
  // les preuves locales d'abord, jusqu'à leur part réservée ; le reste suit dans l'ordre habituel
  if (opts.isLocal) {
    const quota = Math.floor(maxTotal * (opts.localShare ?? 0.4));
    const local = sorted.filter(opts.isLocal).slice(0, quota);
    const first = new Set(local);
    sorted.splice(0, sorted.length, ...local, ...sorted.filter((e) => !first.has(e)));
  }
  for (const e of sorted) {
    const k = threadKey(e);
    const n = perThread.get(k) ?? 0;
    if (n >= maxPerThread) {
      drop(e, "thread_cap");
      continue;
    }
    if (kept.length >= maxTotal) {
      drop(e, "total_cap");
      continue;
    }
    perThread.set(k, n + 1);
    kept.push(e);
  }
  return { kept, dropped, offTopicBypassed };
}
