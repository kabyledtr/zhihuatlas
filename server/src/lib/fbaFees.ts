// Frais d'expédition Amazon FBA (配送费) pour le 到岸成本 : grille officielle publiée en accès libre par Amazon
// (« Rate Card — Fulfilment by Amazon (FBA) », Europe, PDF sur m.media-amazon.com, relevée le 2026-12-06).
// Royaume-Uni (£), Allemagne (€, stock en Allemagne seulement) et France (€), envoi local / Pan-EU, hors Low-Price FBA.
//
// Règles du même document :
// - enveloppes : poids réel ; colis et hors-gabarit : le plus grand du poids réel et du poids volumique
//   (L × l × h en cm / 5000), sauf vêtements et accessoires, sacs à dos et sacs à main (poids réel) ;
// - haute saison du 15 octobre 2026 au 14 janvier 2027 : grille « peak » (publiée pour UK et DE) ;
// - supplément carburant et logistique sur les frais : 1,5 %, 2 % à partir du 2 novembre 2026.
// Les États-Unis, l'Inde et les autres pays ne publient pas leur grille en accès libre : rien n'est inventé, on
// renvoie vers la page officielle.

export const FBA_SOURCE = {
  title: "Amazon · Rate Card — Fulfilment by Amazon (FBA) Europe",
  url: "https://m.media-amazon.com/images/G/02/sell/images/261014-FBA-Rate-Card-EN.pdf",
};

type Mk = "gb" | "de" | "fr";
const CUR: Record<Mk, string> = { gb: "GBP", de: "EUR", fr: "EUR" };

interface Tier {
  id: string;
  nameZh: string;
  /** côtés triés du plus grand au plus petit, cm */
  dims: [number, number, number];
  /** poids réel maximum (g) */
  maxUnitG: number;
  /** poids volumique maximum (g), null = pas de limite propre au palier */
  maxDimG: number | null;
  envelope: boolean;
  /** paliers : poids d'expédition maximum (g) → [gb, de, fr] hors saison ; peak = [gb, de] en haute saison */
  steps: { upToG: number; fee: [number, number, number]; peak?: [number, number] }[];
  /** au-delà du dernier palier : + par kg [gb, de, fr] */
  perKg?: [number, number, number];
}

const TIERS: Tier[] = [
  {
    id: "light_envelope", nameZh: "轻型信封", dims: [33, 23, 2.5], maxUnitG: 100, maxDimG: null, envelope: true,
    steps: [
      { upToG: 20, fee: [1.83, 2.33, 2.75] },
      { upToG: 40, fee: [1.87, 2.37, 2.76] },
      { upToG: 60, fee: [1.89, 2.39, 2.78] },
      { upToG: 80, fee: [2.07, 2.52, 3.3] },
      { upToG: 100, fee: [2.08, 2.54, 3.32] },
    ],
  },
  {
    id: "standard_envelope", nameZh: "标准信封", dims: [33, 23, 2.5], maxUnitG: 460, maxDimG: null, envelope: true,
    steps: [
      { upToG: 210, fee: [2.1, 2.57, 3.33] },
      { upToG: 460, fee: [2.16, 2.68, 3.77] },
    ],
  },
  { id: "large_envelope", nameZh: "大号信封", dims: [33, 23, 4], maxUnitG: 960, maxDimG: null, envelope: true, steps: [{ upToG: 960, fee: [2.72, 3.04, 4.39], peak: [2.79, 3.04] }] },
  { id: "xl_envelope", nameZh: "超大号信封", dims: [33, 23, 6], maxUnitG: 960, maxDimG: null, envelope: true, steps: [{ upToG: 960, fee: [2.94, 3.42, 4.72], peak: [3.01, 3.42] }] },
  {
    id: "small_parcel", nameZh: "小包裹", dims: [35, 25, 12], maxUnitG: 3900, maxDimG: 2100, envelope: false,
    steps: [
      { upToG: 150, fee: [2.91, 3.38, 4.56], peak: [3.02, 3.59] },
      { upToG: 400, fee: [3.0, 3.39, 5.07], peak: [3.11, 3.6] },
      { upToG: 900, fee: [3.04, 3.4, 5.79], peak: [3.15, 3.61] },
      { upToG: 1400, fee: [3.05, 3.41, 5.87], peak: [3.16, 3.63] },
      { upToG: 1900, fee: [3.25, 3.43, 6.1], peak: [3.37, 3.65] },
      { upToG: 3900, fee: [3.27, 4.54, 7.8], peak: [3.39, 4.83] },
    ],
  },
  {
    id: "standard_parcel", nameZh: "标准包裹", dims: [45, 34, 26], maxUnitG: 11900, maxDimG: 7960, envelope: false,
    steps: [
      { upToG: 150, fee: [2.94, 3.39, 4.58], peak: [3.05, 3.6] },
      { upToG: 400, fee: [3.01, 3.42, 5.22], peak: [3.12, 3.64] },
      { upToG: 900, fee: [3.06, 3.44, 6.01], peak: [3.18, 3.66] },
      { upToG: 1400, fee: [3.26, 3.93, 6.41], peak: [3.38, 4.18] },
      { upToG: 1900, fee: [3.48, 3.95, 6.44], peak: [3.61, 4.2] },
      { upToG: 2900, fee: [3.49, 4.55, 7.08], peak: [3.62, 4.84] },
      { upToG: 3900, fee: [3.54, 5.09, 7.81], peak: [3.67, 5.42] },
      { upToG: 5900, fee: [3.56, 5.22, 8.22], peak: [3.69, 5.56] },
      { upToG: 8900, fee: [3.57, 6.03, 8.84], peak: [3.7, 6.42] },
      { upToG: 11900, fee: [3.58, 6.65, 9.38], peak: [3.71, 7.09] },
    ],
  },
  {
    id: "small_oversize", nameZh: "小号大件", dims: [61, 46, 46], maxUnitG: 1760, maxDimG: 25820, envelope: false,
    steps: [{ upToG: 760, fee: [3.49, 4.56, 7.05] }], perKg: [0.25, 0.18, 0.2],
  },
  {
    id: "standard_oversize_light", nameZh: "标准大件（轻）", dims: [101, 60, 60], maxUnitG: 15000, maxDimG: 72720, envelope: false,
    steps: [{ upToG: 760, fee: [4.35, 4.59, 7.29] }], perKg: [0.15, 0.18, 0.21],
  },
];

const PEAK = { from: "2026-10-15", to: "2027-01-14" };

/** « 350 g », « 0.8kg », « 1.2 lb », « 12 oz », « 净重 500克 » → grammes */
export function parseWeightG(s: string | null | undefined): number | null {
  if (!s) return null;
  const m = s.replace(/,/g, ".").match(/(\d+(?:\.\d+)?)\s*(kg|公斤|千克|g|克|lbs?|磅|oz|盎司)(?![a-z])/i);
  if (!m) return null;
  const n = Number(m[1]);
  const u = m[2]!.toLowerCase();
  const g = /kg|公斤|千克/.test(u) ? n * 1000 : /lb|磅/.test(u) ? n * 453.6 : /oz|盎司/.test(u) ? n * 28.35 : n;
  return g > 0 && g < 200_000 ? Math.round(g) : null;
}

/** « 30 x 20 x 5 cm », « 12×8×4 in », « 30*20*5厘米 » → côtés en cm, du plus grand au plus petit */
export function parseDimsCm(s: string | null | undefined): [number, number, number] | null {
  if (!s) return null;
  const m = s.replace(/,/g, ".").match(/(\d+(?:\.\d+)?)\s*[x×*✕]\s*(\d+(?:\.\d+)?)\s*[x×*✕]\s*(\d+(?:\.\d+)?)\s*(cm|厘米|mm|毫米|in|inch|inches|英寸|")?/i);
  if (!m) return null;
  const u = (m[4] ?? "cm").toLowerCase();
  const k = /mm|毫米/.test(u) ? 0.1 : /in|英寸|"/.test(u) ? 2.54 : 1;
  const d = [m[1], m[2], m[3]].map((x) => Number(x) * k).sort((a, b) => b - a) as [number, number, number];
  return d.every((x) => x > 0 && x < 500) ? d : null;
}

/** vêtements, accessoires, sacs : poids réel même pour un colis (note 4 de la grille) */
const UNIT_ONLY = /服|衣|裤|裙|外套|夹克|袜|帽|围巾|手套|内衣|文胸|背包|手提包|包袋|cloth|apparel|jacket|shirt|dress|bag|backpack|handbag/i;

export function fbaFee(market: string, weight: string | null | undefined, dimensions: string | null | undefined, kind: string, today = new Date()) {
  const raw = market.toLowerCase();
  const m = (raw === "uk" ? "gb" : raw) as Mk;
  if (!(m in CUR)) return null;
  const date = today.toISOString().slice(0, 10);
  // la grille « haute saison » n'est publiée que pour UK et DE : en France, tarif normal
  const peak = m !== "fr" && date >= PEAK.from && date <= PEAK.to;
  const surchargePct = date >= "2026-11-02" ? 2 : 1.5;
  const base = { currency: CUR[m], source: FBA_SOURCE, checkedAt: "2026-12-06", surchargePct, peak: peak ? PEAK : null };
  const unitG = parseWeightG(weight);
  const dims = parseDimsCm(dimensions);
  if (unitG == null || !dims) {
    return { ...base, estimate: null, missing: [...(unitG == null ? ["重量"] : []), ...(dims ? [] : ["尺寸"])] };
  }
  const dimG = Math.round(((dims[0] * dims[1] * dims[2]) / 5000) * 1000);
  const unitOnly = UNIT_ONLY.test(kind);
  const col = m === "gb" ? 0 : m === "de" ? 1 : 2;
  for (const t of TIERS) {
    if (dims[0] > t.dims[0] || dims[1] > t.dims[1] || dims[2] > t.dims[2]) continue;
    if (unitG > t.maxUnitG) continue;
    if (t.maxDimG != null && dimG > t.maxDimG) continue;
    const shipG = t.envelope || unitOnly ? unitG : Math.max(unitG, dimG);
    const step = t.steps.find((s) => shipG <= s.upToG);
    const last = t.steps[t.steps.length - 1]!;
    let fee: number;
    if (step) fee = peak && step.peak && col !== 2 ? step.peak[col as 0 | 1] : step.fee[col];
    else if (t.perKg) fee = last.fee[col] + Math.ceil((shipG - last.upToG) / 1000) * t.perKg[col];
    else continue;
    const withSurcharge = Math.round(fee * (1 + surchargePct / 100) * 100) / 100;
    return {
      ...base,
      estimate: {
        tier: t.id,
        tierZh: t.nameZh,
        unitG,
        dimG: t.envelope ? null : dimG,
        shipG,
        weightRule: t.envelope ? "信封按实重" : unitOnly ? "服装、包袋类按实重" : "按实重与体积重（长×宽×高÷5000）中较大的",
        fee,
        feeWithSurcharge: withSurcharge,
      },
      missing: [] as string[],
    };
  }
  return { ...base, estimate: null, missing: [] as string[], note: "尺寸或重量超过标准大件，请按官方费率表核对" };
}
