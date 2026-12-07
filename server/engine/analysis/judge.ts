import type { Confidence, Evidence, Insight, PlatformId } from "../core/index.ts";
import type { Aggregates } from "./aggregate.ts";
import type { Annotation } from "./annotate.ts";
import type { BrandMatcher } from "./brands/match.ts";
import type { ExtractOutput } from "./extract.ts";
import type { Indexed } from "./prompt.ts";

/** Normalise pour comparer une citation à son texte source (casse, espaces, guillemets typographiques). */
export function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…|\.\.\./g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Vrai si la citation figure dans le texte (les « … » de coupe sont tolérés). */
export function quoteFound(quote: string, source: string): boolean {
  const src = normalizeForMatch(source);
  const parts = quote
    .split(/…|\.\.\./)
    .map(normalizeForMatch)
    .filter((p) => p.length > 0);
  return parts.length > 0 && parts.every((p) => src.includes(p));
}

function confidenceFor(sources: number, threads: number, platforms: number): Confidence {
  if (sources >= 4 && threads >= 2) return platforms >= 2 || threads >= 3 ? "high" : "medium";
  if (sources >= 2) return "medium";
  return "low";
}

const RANK: Record<Confidence, number> = { high: 0, medium: 1, low: 2 };

/**
 * Evidence Judge : tout ce qui touche à la fiabilité est recalculé par du code.
 * - ids inconnus retirés, enseignement sans preuve supprimé ;
 * - citation vérifiée contre le texte réel (sinon retirée et signalée) ;
 * - confiance selon le nombre de preuves, de fils et de plateformes ;
 * - alertes : une seule plateforme, un seul fil.
 */
export function judge(
  output: ExtractOutput,
  items: Indexed[],
  ctx: {
    annotations?: Map<string, Annotation>;
    matcher?: BrandMatcher;
    aggregates?: Aggregates;
    /** l'auteur est-il dans le marché ? (annotation ou source locale) */
    isLocal?: (e: Evidence) => boolean;
  } = {},
): { insights: Insight[]; rejected: number } {
  const byShort = new Map(items.map((i) => [i.shortId, i.evidence]));
  const annotations = ctx.annotations ?? new Map<string, Annotation>();
  const insights: Insight[] = [];
  let rejected = 0;

  output.insights.forEach((raw, idx) => {
    const evidence = [...new Set(raw.evidence_ids)]
      .map((id) => byShort.get(id))
      .filter((e) => e !== undefined);
    if (evidence.length === 0) {
      rejected += 1;
      return;
    }
    const flags: string[] = [];
    const quoteSource = byShort.get(raw.quote_evidence_id);
    const verified =
      !!quoteSource && quoteFound(raw.quote, `${quoteSource.title ?? ""} ${quoteSource.excerpt}`);
    if (!verified) flags.push("quote_unverified");

    const platforms = [...new Set(evidence.map((e) => e.platform))] as PlatformId[];
    const threads = new Set(evidence.map((e) => e.parentUrl ?? e.url)).size;
    if (platforms.length === 1) flags.push("single_platform");
    if (threads === 1) flags.push("single_thread");

    const ids = evidence.map((e) => e.id);
    if (verified && quoteSource && !ids.includes(quoteSource.id)) ids.push(quoteSource.id);

    // Cohérence avec les annotations : les preuves citées parlent-elles vraiment de cet aspect / ces marques ?
    const brandKeys = new Set(
      raw.brands.map((b) => ctx.matcher?.lookup(b)?.brand ?? b).map((b) => b.toLowerCase()),
    );
    const supports = (e: (typeof evidence)[number]) => {
      const a = annotations.get(e.id);
      if (!a) return true; // pas d'annotation : on ne pénalise pas
      const aspectOk = raw.aspect ? a.aspects.some((x) => x.aspect === raw.aspect) : false;
      const named = [
        ...a.brands.map((b) => ctx.matcher?.lookup(b.name)?.brand ?? b.name),
        ...(ctx.matcher?.find(`${e.title ?? ""} ${e.excerpt}`) ?? []),
      ].map((b) => b.toLowerCase());
      const brandOk = brandKeys.size > 0 && named.some((b) => brandKeys.has(b));
      return (!raw.aspect && brandKeys.size === 0) || aspectOk || brandOk;
    };
    const support = evidence.filter(supports).length / evidence.length;
    if (support < 0.5) flags.push("weak_support");

    const brands = raw.brands.map((name) => {
      const info = ctx.matcher?.lookup(name);
      return {
        name: info?.brand ?? name,
        relation: info?.relation ?? null,
        owner: info?.owner ?? null,
        gba: info ? info.gba : null,
      };
    });
    if (raw.type === "brand_perception" && brands.some((b) => b.relation === null))
      flags.push("brand_origin_unknown");

    let confidence = confidenceFor(ids.length, threads, platforms.length);
    if (support < 0.5) confidence = confidence === "high" ? "medium" : "low";
    // Un résultat qui ne tient qu'à une communauté ou à un fil ne peut pas être « élevé ».
    const stat = raw.aspect ? ctx.aggregates?.aspects.find((a) => a.aspect === raw.aspect) : undefined;
    if (stat?.robustness.fragile) {
      flags.push("fragile");
      if (confidence === "high") confidence = "medium";
    }

    // Voix du marché : un enseignement sans aucun auteur du pays ne peut pas dépasser « faible », et un
    // enseignement surtout porté par des auteurs d'ailleurs ne peut pas être « élevé » (banc d'essai du 5 décembre :
    // MINISO → Inde, une partie des voix « papeterie » venait d'utilisateurs non indiens).
    if (ctx.isLocal) {
      const localShare = evidence.filter(ctx.isLocal).length / evidence.length;
      if (localShare === 0) {
        flags.push("not_local");
        confidence = "low";
      } else if (localShare < 0.5) {
        flags.push("mostly_not_local");
        if (confidence === "high") confidence = "medium";
      }
    }

    insights.push({
      id: `insight_${idx + 1}`,
      type: raw.type,
      statementZh: raw.statement_zh,
      statementEn: raw.statement_en,
      actionZh: raw.action_zh,
      sentiment: raw.sentiment,
      aspect: raw.aspect,
      brands,
      support: Math.round(support * 100) / 100,
      quote: verified ? raw.quote : null,
      quoteZh: verified ? raw.quote_zh : null,
      quoteEvidenceId: verified && quoteSource ? quoteSource.id : null,
      evidenceIds: ids,
      platforms,
      threads,
      confidence,
      flags,
    });
  });

  insights.sort(
    (a, b) => RANK[a.confidence] - RANK[b.confidence] || b.evidenceIds.length - a.evidenceIds.length,
  );
  return { insights, rejected };
}
