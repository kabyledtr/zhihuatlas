import type { Evidence } from "../../core/index.ts";
import type { BrandInfo } from "./seed.ts";

export interface BrandMention {
  brand: string;
  evidenceId: string;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** « Bambu Lab » doit aussi trouver « Bambu-Lab » ou « Bambu  Lab ». */
const pattern = (alias: string) => escapeRegex(alias).replace(/[\s-]+/g, "[\\s\\-]+");

/** Dictionnaire de marques compilé une fois : recherche par frontières de mots, Unicode, casse au besoin. */
export class BrandMatcher {
  private readonly rules: { brand: string; re: RegExp }[] = [];
  private readonly byKey = new Map<string, BrandInfo>();

  constructor(brands: BrandInfo[]) {
    for (const b of brands) this.add(b);
  }

  add(b: BrandInfo): void {
    this.byKey.set(BrandMatcher.key(b.brand), b);
    for (const alias of [b.brand, ...(b.aliases ?? [])]) {
      this.byKey.set(BrandMatcher.key(alias), b);
      const flags = b.caseSensitive ? "u" : "iu";
      this.rules.push({
        brand: b.brand,
        re: new RegExp(`(?<![\\p{L}\\p{N}])${pattern(alias)}(?![\\p{L}\\p{N}])`, flags),
      });
    }
  }

  static key(name: string): string {
    return name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  }

  /**
   * Fiche d'une marque citée sous n'importe lequel de ses noms. Un nom de modèle (« Ninja Foodi MAX »,
   * « Instant Vortex Pro ») est ramené à sa marque par le plus long préfixe connu : sinon chaque modèle
   * deviendrait une « marque » distincte, recherchée et payée séparément, avec des réponses incohérentes.
   */
  lookup(name: string): BrandInfo | undefined {
    const exact = this.byKey.get(BrandMatcher.key(name));
    if (exact) return exact;
    const words = name.trim().split(/\s+/);
    for (let k = words.length - 1; k >= 1; k--) {
      const hit = this.byKey.get(BrandMatcher.key(words.slice(0, k).join(" ")));
      if (hit) return hit;
    }
    return undefined;
  }

  /** Marques trouvées dans un texte (dédoublonnées, nom canonique). */
  find(text: string): string[] {
    const found = new Set<string>();
    for (const r of this.rules) if (r.re.test(text)) found.add(r.brand);
    return [...found];
  }

  findInEvidence(list: Evidence[]): BrandMention[] {
    return list.flatMap((e) =>
      this.find(`${e.title ?? ""} ${e.excerpt}`).map((brand) => ({ brand, evidenceId: e.id })),
    );
  }
}
