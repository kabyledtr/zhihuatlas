import type { Evidence, PlatformId } from "../../core/index.ts";
import type { MarketConfig } from "../../markets/index.ts";
import type { SourceContext } from "../context.ts";
import type { NormalizeMeta } from "../normalize/reddit.ts";
import type { Attempt, RelayOptions } from "../relay.ts";

export interface CollectOptions {
  /** Requêtes natives du marché (la première est la principale), idéalement issues du planificateur. */
  queries: string[];
  market: MarketConfig;
  /** Nombre de fils / questions lus en détail (le poste le plus coûteux). */
  threads: number;
  /** Commentaires ou réponses gardés par fil. */
  perThread: number;
  /**
   * Communautés à fouiller dans les archives (ex. subreddits), découvertes à partir des données plutôt
   * que fixées à l'avance. Absent : communautés locales de la config marché, en dernier recours.
   */
  communities?: string[];
  /** Termes courts (1 à 2 mots) pour chercher dans les titres des archives d'une communauté. */
  archiveTerms?: string[];
  /** Éclaireur : recherche large et rapide, sans lecture de fil ni fournisseur lent ou cher. */
  scout?: boolean;
  /** Nombre de recherches dans les archives (couples communauté × terme). Défaut : une par communauté, 4 au plus. */
  archiveSearches?: number;
  /** Posts gardés par recherche d'archives (défaut 10, 100 au plus). */
  archiveLimit?: number;
  /**
   * Échantillon de mesure, sans orientation : dans chaque communauté, des mois tirés au hasard, tous les posts
   * de ces mois (jusqu'à `postsPerMonth`), triés par le sens (produit seulement), puis des fils tirés au hasard
   * parmi les pertinents et lus en entier. Remplace la recherche par mots-clés dans les titres.
   */
  sample?: {
    monthsBack: number;
    /** Fenêtres par communauté EN MOYENNE : la répartition suit ensuite le volume mesuré. */
    monthsPerCommunity: number;
    postsPerMonth: number;
    minRank?: number;
    /** Candidates de plus (ex. grand public) : sondées comme les autres, gardées si le produit y est discuté. */
    extraCommunities?: string[];
    /** Reçoit la mesure de chaque communauté (rythme, part produit, fenêtres allouées). */
    onPlan?: (plan: import("./reddit-sample.ts").CommunityPlan[]) => void;
  };
  /**
   * Note de pertinence (0 à 1) de textes pour le PRODUIT, fournie par l'appelant (ex. embeddings locaux).
   * Absente : correspondance de mots avec les requêtes.
   */
  rankTexts?: (texts: string[]) => Promise<number[]>;
  /**
   * Heure limite (ms depuis 1970) pour lister l'échantillon aléatoire : passé ce moment, les fenêtres pas encore
   * listées sont abandonnées et l'analyse continue avec ce qui a été trouvé (les poids d'inclusion s'adaptent).
   */
  deadlineAt?: number;
  /** Requêtes en chinois pour Zhihu (côté Chine). Absentes : construites à partir du produit et du marché. */
  zhihuQueries?: string[];
  /** Questions Zhihu dont on lit les réponses (défaut 6) et réponses lues par question (défaut 50). */
  zhihuQuestions?: number;
  zhihuAnswers?: number;
}

export interface CollectResult {
  platform: PlatformId;
  evidence: Evidence[];
  attempts: Attempt[];
}

/** Un connecteur de plateforme : découvre, lit, normalise. Le fournisseur utilisé reste un détail interne. */
export interface PlatformConnector {
  platform: PlatformId;
  collect(ctx: SourceContext, opts: CollectOptions): Promise<CollectResult>;
}

export function relayOptions(ctx: SourceContext): RelayOptions {
  return { breaker: ctx.breaker, sleep: ctx.sleep, now: ctx.now, onAttempt: ctx.onAttempt };
}

export function metaFor(ctx: SourceContext, opts: CollectOptions, query: string): NormalizeMeta {
  return {
    query,
    languageHint: opts.market.languages[0] ?? null,
    retrievedAt: new Date(ctx.now()).toISOString(),
  };
}

/** Dédoublonne par id ; en cas de doublon, complète les champs vides du premier avec ceux du suivant. */
export function mergeEvidence(...lists: Evidence[][]): Evidence[] {
  const byId = new Map<string, Evidence>();
  for (const list of lists) {
    for (const e of list) {
      const prev = byId.get(e.id);
      if (!prev) {
        byId.set(e.id, e);
        continue;
      }
      byId.set(e.id, {
        ...prev,
        title: prev.title ?? e.title,
        excerpt: prev.excerpt.length >= e.excerpt.length ? prev.excerpt : e.excerpt,
        author: prev.author ?? e.author,
        community: prev.community ?? e.community,
        publishedAt: prev.publishedAt ?? e.publishedAt,
        engagement: {
          score: prev.engagement.score ?? e.engagement.score,
          replies: prev.engagement.replies ?? e.engagement.replies,
          views: prev.engagement.views ?? e.engagement.views,
        },
      });
    }
  }
  return [...byId.values()];
}

/** Entrelace des listes (1er de chaque, puis 2e…) : chaque requête a sa chance d'être lue. */
export function interleave<T>(lists: T[][]): T[] {
  const out: T[] = [];
  const longest = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < longest; i++) {
    for (const list of lists) {
      const item = list[i];
      if (item !== undefined) out.push(item);
    }
  }
  return out;
}

/** Date `after` pour les archives : il y a `months` mois, au format AAAA-MM-JJ. */
export function monthsAgo(now: number, months: number): string {
  const d = new Date(now);
  d.setUTCMonth(d.getUTCMonth() - months);
  return d.toISOString().slice(0, 10);
}
