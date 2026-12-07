import { z } from "zod";

/** Marchés d'export couverts. Les villes du Guangdong passent par Zhihu (côté Chine). */
export const MarketId = z.enum([
  "US",
  "UK",
  "DE",
  "KR",
  "FR",
  "IN",
  "HK",
  "MO",
  // villes de Chine continentale (voix des consommateurs : 小红书)
  "CN_GZ",
  "CN_SZ",
  "CN_DG",
  "CN_FS",
  "CN_BJ",
  "CN_SH",
  "CN_HZ",
  "CN_CD",
  "CN_WH",
  "CN_XA",
]);
export type MarketId = z.infer<typeof MarketId>;

/** Ce que l'utilisateur voit et ce qui sert de clé de déduplication. Indépendant du fournisseur. */
export const PlatformId = z.enum([
  "reddit",
  "quora",
  "amazon",
  "x",
  "tiktok",
  "instagram",
  "naver_kin",
  "naver_blog",
  "naver_cafe",
  "daum_cafe",
  "lihkg",
  "openrice",
  "discuss_hk",
  "mumsnet",
  "mse",
  "trustpilot",
  "gutefrage",
  "mydealz",
  "zhihu",
  "xiaohongshu",
  "web",
]);
export type PlatformId = z.infer<typeof PlatformId>;

export const EvidenceKind = z.enum(["post", "comment", "question", "answer", "search_hit"]);
export type EvidenceKind = z.infer<typeof EvidenceKind>;

/** Longueur maximale d'un extrait conservé : on garde des extraits courts, jamais des copies complètes. */
export const MAX_EXCERPT_CHARS = 1200;

/**
 * Une preuve normalisée, quelle que soit la plateforme ou le fournisseur qui l'a rapportée.
 * `excerptZh` est rempli plus tard par l'étape de traduction.
 */
export const Evidence = z.object({
  id: z.string().min(3),
  platform: PlatformId,
  provider: z.string().min(1),
  kind: EvidenceKind,
  url: z.url(),
  parentUrl: z.url().nullable(),
  title: z.string().nullable(),
  excerpt: z.string().max(MAX_EXCERPT_CHARS),
  excerptZh: z.string().nullable(),
  author: z.string().nullable(),
  community: z.string().nullable(),
  languageHint: z.string().nullable(),
  publishedAt: z.iso.datetime().nullable(),
  retrievedAt: z.iso.datetime(),
  engagement: z.object({
    score: z.number().nullable(),
    replies: z.number().nullable(),
    views: z.number().nullable(),
  }),
  query: z.string(),
  /**
   * Mode de collecte : « random » (tirage au hasard dans le temps, sert aux chiffres), « search » (classé par
   * un moteur de recherche, donc biaisé vers le populaire), « targeted » (recherche orientée, exclue des chiffres).
   */
  sampling: z.enum(["random", "search", "targeted"]).optional(),
  /** Poids d'inclusion inverse du plan d'échantillonnage (moyenne 1) : ce que l'item représente vraiment. */
  sampleWeight: z.number().positive().optional(),
  /** Niveau d'autorité donné par la plateforme quand elle en a un (Zhihu : 1 faible à 4 très haute). */
  authority: z.number().int().min(1).max(4).optional(),
});
export type Evidence = z.infer<typeof Evidence>;

/** Ce qu'un exportateur chinois veut savoir d'un marché. */
export const InsightType = z.enum([
  "objection",
  "expectation",
  "price",
  "brand_perception",
  "usage",
  "competitor",
]);
export type InsightType = z.infer<typeof InsightType>;

export const Confidence = z.enum(["high", "medium", "low"]);
export type Confidence = z.infer<typeof Confidence>;

/**
 * Un enseignement tiré de plusieurs preuves. Le texte vient du LLM ; les preuves, la citation vérifiée,
 * la confiance et les alertes sont calculées par du code (Evidence Judge), jamais par le LLM.
 */
export const Insight = z.object({
  id: z.string(),
  type: InsightType,
  statementZh: z.string(),
  statementEn: z.string(),
  actionZh: z.string(),
  sentiment: z.enum(["positive", "negative", "mixed", "neutral"]),
  aspect: z.string().nullable(),
  /** Marques concernées, avec leur origine issue du référentiel (null si inconnue). */
  brands: z.array(
    z.object({
      name: z.string(),
      relation: z.string().nullable(),
      owner: z.string().nullable(),
      gba: z.boolean().nullable(),
    }),
  ),
  /** Part des preuves citées dont l'annotation confirme l'aspect ou la marque (0 à 1). */
  support: z.number().min(0).max(1),
  /** Citation courte, recopiée mot pour mot d'une preuve (null si elle n'a pas pu être vérifiée). */
  quote: z.string().nullable(),
  quoteZh: z.string().nullable(),
  quoteEvidenceId: z.string().nullable(),
  evidenceIds: z.array(z.string()).min(1),
  platforms: z.array(PlatformId),
  threads: z.number().int(),
  confidence: Confidence,
  flags: z.array(z.string()),
});
export type Insight = z.infer<typeof Insight>;

/** Coupe proprement un texte à la longueur maximale d'un extrait. */
export function toExcerpt(text: string | null | undefined, max = MAX_EXCERPT_CHARS): string {
  const clean = (text ?? "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

/** Convertit un timestamp Unix (secondes) ou une date ISO en ISO, sinon null. */
export function toIso(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return new Date(value * 1000).toISOString();
  }
  if (typeof value === "string" && value !== "") {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  return null;
}

export function toNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
