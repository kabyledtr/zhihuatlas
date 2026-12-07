import { ProviderError } from "./errors.ts";

/** Montants en micro-dollars (1 $ = 1 000 000) pour éviter les erreurs d'arrondi. */
export const usd = (micros: number): string => `$${(micros / 1_000_000).toFixed(4)}`;
export const toMicros = (dollars: number): number => Math.round(dollars * 1_000_000);

export interface CostEntry {
  provider: string;
  op: string;
  micros: number;
  /** Ce que le fournisseur a facturé dans ses propres unités (crédits, lignes…). */
  units: string;
}

/** Registre des coûts d'une mission, avec plafond dur. */
export class CostLedger {
  readonly limitMicros: number;
  readonly entries: CostEntry[] = [];

  constructor(limitMicros: number) {
    this.limitMicros = limitMicros;
  }

  get spentMicros(): number {
    return this.entries.reduce((sum, e) => sum + e.micros, 0);
  }

  get remainingMicros(): number {
    return Math.max(0, this.limitMicros - this.spentMicros);
  }

  /** Lève une erreur `budget` si l'appel estimé ferait dépasser le plafond. */
  reserve(provider: string, estimateMicros: number): void {
    if (estimateMicros > this.remainingMicros) {
      throw new ProviderError(
        "budget",
        `${provider} coûterait ~${usd(estimateMicros)}, reste ${usd(this.remainingMicros)}`,
      );
    }
  }

  record(entry: CostEntry): void {
    this.entries.push(entry);
  }

  byProvider(): Record<string, { micros: number; calls: number }> {
    const out: Record<string, { micros: number; calls: number }> = {};
    for (const e of this.entries) {
      const row = out[e.provider] ?? { micros: 0, calls: 0 };
      out[e.provider] = row;
      row.micros += e.micros;
      row.calls += 1;
    }
    return out;
  }
}

/** Tarifs connus (décembre 2026). À revoir si un fournisseur change ses prix. */
export const PRICES = {
  /** Tavily : recherche basique = 1 crédit ≈ 0,008 $ (au-delà des 1 000 crédits gratuits par mois). */
  tavilySearch: 8_000,
  /** ScrapeCreators : ≈ 1,88 $ pour 1 000 crédits ; la réponse donne `credits_charged`. */
  scrapeCreatorsCredit: 1_880,
  /** Apify memo23 quora-scraper : 0,005 $ par démarrage + 0,004 $ par ligne. */
  apifyQuoraStart: 5_000,
  apifyQuoraRow: 4_000,
  /** Apify junglee : 0,005 $ par produit Amazon trouvé, 0,006 $ par avis. */
  apifyAmazonProduct: 5_000,
  apifyAmazonReview: 6_000,
  /** Apify socialdatax-xhs-data-api (小红书) : 0,005 $ par note. */
  apifyXhsNote: 5_000,
  /** Arctic Shift : gratuit. */
  arcticShift: 0,
} as const;
