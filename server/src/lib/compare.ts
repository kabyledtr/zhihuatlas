// « 不知道去哪？» : un comparatif RAPIDE de toutes les destinations, pour recommander la meilleure.
// Ce n'est pas le moteur complet (3 $ et plusieurs minutes par pays) : pour chaque pays, une recherche Amazon
// (demande, prix, concurrence, notes) et une recherche Zhihu, puis une note calculée par du code.
// Chaque chiffre affiché est mesuré et renvoie à sa source ; rien n'est estimé par l'IA.
// Environ 0,10 $ par pays (Apify), Zhihu sur le quota gratuit ; 30 à 90 s en tout (les pays en parallèle).

import { fileURLToPath } from "node:url";
import { AnthropicLlm, planQueries } from "../../engine/analysis/index.ts";
import type { MarketConfig } from "../../engine/markets/index.ts";
import { CostLedger, createContext, FileCache, toMicros } from "../../engine/sources/index.ts";
import { type AmazonProductRow, amazonSearch } from "../../engine/sources/providers/amazon.ts";
import { type ZhihuSearchItem, zhidaAsk, zhihuSearch } from "../../engine/sources/providers/zhihu.ts";
import { cleanUrl } from "./tools.js";
import { engineMarket } from "./engine.ts";

const CACHE = fileURLToPath(new URL("../../data/engine-cache/", import.meta.url));
/** les destinations à l'étranger de la carte (web/src/markets.ts) */
export const ABROAD = ["us", "gb", "de", "fr", "in"];

/** change approximatif vers le dollar, pour comparer des prix entre pays (pas pour les afficher) */
const TO_USD: Record<string, number> = { USD: 1, EUR: 1.08, GBP: 1.27, INR: 0.012, CNY: 0.14, RMB: 0.14, HKD: 0.13 };
const SYM: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", INR: "₹", CNY: "¥", HKD: "HK$" };

export interface CompareMarket {
  /** identifiant de la carte (us, fr…) */
  id: string;
  nameZh: string;
  /** 0 à 100 ; null : pas assez de données pour noter ce pays */
  score: number | null;
  rank: number;
  /** « low » : peu de produits trouvés, la note est fragile */
  confidence: "ok" | "low";
  demand: { reviews: number; products: number; query: string; url: string } | null;
  price: { median: number; low: number; high: number; currency: string; n: number; medianUsd: number } | null;
  /** part des avis captée par les 3 premiers produits (0 à 1) : plus c'est bas, plus il y a de place */
  top3Share: number | null;
  /** part des produits notés sous 4,2 étoiles (0 à 1) : des acheteurs mal servis */
  lowRated: number | null;
  zhihu: { votes: number; count: number; items: { title: string; url: string; votes: number }[] } | null;
  /** atouts et limites, en chinois, tirés des chiffres ci-dessus */
  pros: string[];
  cons: string[];
}

export interface CompareResult {
  product: string;
  /** prix de l'article de l'entreprise (pour juger le positionnement), null si inconnu */
  mine: { price: number; currency: string } | null;
  markets: CompareMarket[];
  /** id du pays recommandé, null si aucun n'a assez de données */
  best: string | null;
  /** la recommandation de Liu, en chinois (écrite par le code à partir des chiffres) */
  summaryZh: string;
  costUsd: number;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2) : 0;
};
const pct = (x: number) => `${Math.round(x * 100)}%`;
const money = (v: number, cur: string) => `${SYM[cur] ?? `${cur} `}${v >= 100 ? Math.round(v) : v.toFixed(2).replace(/\.00$/, "")}`;
const big = (n: number) => (n >= 10_000 ? `${(n / 10_000).toFixed(1).replace(/\.0$/, "")} 万` : String(n));

interface Raw {
  id: string;
  market: MarketConfig;
  query: string;
  rows: AmazonProductRow[] | null;
  zhihu: ZhihuSearchItem[] | null;
}

/** collecte d'un pays : la requête native (cache du moteur, sinon le produit tel quel), Amazon et Zhihu en parallèle */
async function collect(id: string, product: string, deps: Deps, terms: () => Promise<Record<string, string> | null>, signal: AbortSignal): Promise<Raw | null> {
  const market = engineMarket(id);
  if (!market) return null;
  let query = product;
  try {
    query = (await planQueries(deps.llm, deps.ledger, deps.llmCache, { product, marketName: market.name, languages: market.languages, max: 1 })).queries[0] ?? product;
  } catch {
    // pas de Claude (crédit épuisé…) : les mots-clés traduits par 直答 ; sinon le produit tel quel
    const t = await terms();
    query = t?.[market.languages[0] ?? "en"] ?? t?.en ?? product;
  }
  product = product.replace(/[（(][^）)]*[）)]/g, "").trim() || product
  const [rows, zhihu] = await Promise.all([
    market.amazonDomain
      ? amazonSearch(deps.ctx, { domain: market.amazonDomain, queries: [query], perQuery: 20 }, signal)
          .then((r) => r.value)
          .catch((e) => (console.warn(`comparatif ${id} · amazon : ${(e as Error).message}`), null))
      : Promise.resolve(null),
    zhihuSearch(deps.ctx, { query: `${market.cityZh ?? market.nameZh} ${product} ${market.domestic ? "" : "出海"}`.trim(), count: 10 }, signal)
      .then((r) => r.value)
      .catch((e) => (console.warn(`comparatif ${id} · zhihu : ${(e as Error).message}`), null)),
  ]);
  return { id, market, query, rows, zhihu };
}

/** les mots-clés de recherche Amazon par langue, demandés à 直答 (l'IA de Zhihu, quota gratuit) quand Claude manque */
async function zhidaTerms(ctx: Deps["ctx"], product: string, signal: AbortSignal): Promise<Record<string, string> | null> {
  try {
    const q = `把下面这个商品品类翻译成在亚马逊上搜索用的关键词（每种语言 2 到 4 个词，买家会搜的说法，不要品牌名）。只回复一行 JSON，不要别的内容：{"en":"…","fr":"…","de":"…"}\n品类：${product}`;
    const a = await zhidaAsk(ctx, { question: q, model: "zhida-fast-1p5" }, signal);
    const m = a.value.content.match(/\{[^{}]*\}/);
    const j = m ? (JSON.parse(m[0]) as Record<string, unknown>) : {};
    const out = Object.fromEntries(Object.entries(j).filter(([k, v]) => /^[a-z]{2}$/.test(k) && typeof v === "string" && v.trim() && !/[㐀-鿿]/.test(v)).map(([k, v]) => [k, (v as string).trim()]));
    return Object.keys(out).length ? out : null;
  } catch (e) {
    console.warn(`comparatif · 直答 (mots-clés) : ${(e as Error).message}`);
    return null;
  }
}

interface Deps {
  ctx: ReturnType<typeof createContext>;
  ledger: CostLedger;
  llm: AnthropicLlm;
  llmCache: FileCache;
}

/** les chiffres d'un pays, sans note */
function measure(r: Raw, mine: CompareResult["mine"]): Omit<CompareMarket, "score" | "rank" | "pros" | "cons"> {
  const rows = (r.rows ?? []).filter((x) => x.title);
  const domain = r.market.amazonDomain;
  const demand = rows.length && domain
    ? { reviews: rows.reduce((s, x) => s + (x.reviewsCount ?? 0), 0), products: rows.length, query: r.query, url: `https://${domain}/s?k=${encodeURIComponent(r.query).replace(/%20/g, "+")}` }
    : null;
  // prix lisibles et plausibles (Apify rend parfois des montants aberrants : 7 792 149 ₹ pour un vêtement)
  const priced = rows.filter((x) => x.price?.value && x.price.value > 0 && x.price.currency && x.price.value * (TO_USD[x.price.currency] ?? 1) < 5000);
  const cur = priced[0]?.price?.currency ?? "";
  const vals = priced.filter((x) => x.price!.currency === cur).map((x) => x.price!.value!);
  const price =
    vals.length >= 3
      ? { median: Math.round(median(vals) * 100) / 100, low: Math.min(...vals), high: Math.max(...vals), currency: cur, n: vals.length, medianUsd: median(vals) * (TO_USD[cur] ?? 1) }
      : null;
  const reviewed = [...rows].filter((x) => (x.reviewsCount ?? 0) > 0).sort((a, b) => (b.reviewsCount ?? 0) - (a.reviewsCount ?? 0));
  const total = reviewed.reduce((s, x) => s + (x.reviewsCount ?? 0), 0);
  const top3Share = reviewed.length >= 5 && total ? reviewed.slice(0, 3).reduce((s, x) => s + (x.reviewsCount ?? 0), 0) / total : null;
  const starred = rows.filter((x) => typeof x.stars === "number" && x.stars > 0);
  const lowRated = starred.length >= 5 ? starred.filter((x) => x.stars! < 4.2).length / starred.length : null;
  // seulement les discussions qui parlent de CE pays (la recherche Zhihu rend aussi des articles généraux sur le produit)
  const place = r.market.cityZh ?? r.market.nameZh
  const zItems = (r.zhihu ?? [])
    .filter((x) => x.Title && x.Url && `${x.Title}${x.ContentText ?? ""}`.includes(place))
    .map((x) => ({ title: x.Title!.replace(/<[^>]+>/g, "").trim(), url: cleanUrl(x.Url) ?? x.Url!, votes: x.VoteUpCount ?? 0 }))
    .slice(0, 10);
  const zhihu = r.zhihu ? { votes: zItems.reduce((s, x) => s + x.votes, 0), count: zItems.length, items: zItems.slice(0, 3) } : null;
  void mine;
  return {
    id: r.id,
    nameZh: r.market.cityZh ?? r.market.nameZh,
    confidence: rows.length >= 8 ? "ok" : "low",
    demand,
    price,
    top3Share,
    lowRated,
    zhihu,
  };
}

/** la note sur 100 : demande 35 %, place pour un nouveau 20 %, prix 20 %, acheteurs mal servis 10 %, Zhihu 15 % */
function score(ms: ReturnType<typeof measure>[], mine: CompareResult["mine"]): CompareMarket[] {
  const logs = (f: (m: (typeof ms)[number]) => number | null) => {
    const v = ms.map((m) => f(m)).map((x) => (x == null ? null : Math.log10(1 + x)));
    const ok = v.filter((x): x is number => x != null);
    const lo = Math.min(...ok);
    const hi = Math.max(...ok);
    return v.map((x) => (x == null ? null : hi > lo ? (x - lo) / (hi - lo) : 1));
  };
  const dem = logs((m) => m.demand?.reviews ?? null);
  const zh = logs((m) => m.zhihu?.votes ?? null);
  const mineUsd = mine ? mine.price * (TO_USD[mine.currency] ?? NaN) : NaN;
  const out = ms.map((m, i) => {
    const fit = m.price && Number.isFinite(mineUsd) ? Math.max(0, 1 - Math.abs(Math.log(mineUsd / m.price.medianUsd)) / Math.log(3)) : null;
    const parts: [number | null, number][] = [
      [dem[i] ?? null, 35],
      [m.top3Share == null ? null : 1 - m.top3Share, 20],
      [fit, 20],
      [m.lowRated, 10],
      [zh[i] ?? null, 15],
    ];
    const known = parts.filter(([v]) => v != null) as [number, number][];
    const w = known.reduce((s, [, k]) => s + k, 0);
    // sans Amazon (pas de boutique, ou recherche vide), pas de note : Zhihu seul ne suffit pas
    const sc = m.demand && w >= 50 ? Math.round((known.reduce((s, [v, k]) => s + v * k, 0) / w) * 100) : null;
    const pros: string[] = [];
    const cons: string[] = [];
    if (m.demand) {
      if ((dem[i] ?? 0) >= 0.7) pros.push(`需求大：亚马逊上同类前 ${m.demand.products} 个商品共有 ${big(m.demand.reviews)} 条评价`);
      else if ((dem[i] ?? 1) <= 0.3) cons.push(`需求较小：同类前 ${m.demand.products} 个商品只有 ${big(m.demand.reviews)} 条评价`);
    } else cons.push("亚马逊上没找到足够的同类商品，数据不足");
    if (m.top3Share != null) {
      if (m.top3Share <= 0.45) pros.push(`新品牌有空间：头部 3 个商品只占 ${pct(m.top3Share)} 的评价`);
      else if (m.top3Share >= 0.7) cons.push(`头部集中：前 3 个商品占了 ${pct(m.top3Share)} 的评价`);
    }
    if (m.price && fit != null && mine) {
      if (fit >= 0.6) pros.push(`你的价格 ${money(mine.price, mine.currency)} 接近当地中位价 ${money(m.price.median, m.price.currency)}`);
      else if (fit <= 0.25) cons.push(`价格差距大：当地中位价 ${money(m.price.median, m.price.currency)}，你的是 ${money(mine.price, mine.currency)}`);
    }
    if (m.lowRated != null && m.lowRated >= 0.3) pros.push(`${pct(m.lowRated)} 的热门商品评分低于 4.2 星，买家不太满意，有改进机会`);
    if (m.zhihu && m.zhihu.items.length && (zh[i] ?? 0) >= 0.6) pros.push(`知乎上有人专门讨论在${m.nameZh}卖这类产品（${m.zhihu.count} 篇，共 ${big(m.zhihu.votes)} 个赞同），经验可借鉴`);
    if (m.confidence === "low" && m.demand) cons.push("找到的商品不多，这一项打分仅供参考");
    return { ...m, score: sc, rank: 0, pros, cons };
  });
  [...out]
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
    .forEach((m, k) => (m.rank = k + 1));
  return out.sort((a, b) => a.rank - b.rank);
}

/** la phrase de Liu : le pays recommandé et ses deux meilleurs atouts, puis le suivant */
function summary(ms: CompareMarket[]): string {
  const [a, b] = ms.filter((m) => m.score != null);
  if (!a) return "这次没收集到足够的数据，暂时没法比较。可以换个商品名称再试，或者直接选一个市场开始。";
  const why = a.pros.slice(0, 2).join("；");
  const next = b ? `其次是${b.nameZh}（${b.score} 分）。` : "";
  const thin = a.confidence === "low" ? "不过数据还不多，建议先用完整课程再确认一次。" : "";
  return `我建议先做${a.nameZh}（${a.score} 分）${why ? `：${why}` : ""}。${next}${thin}`;
}

/** le comparatif : `onStep` reçoit l'avancement (0 à 1) */
export async function compareMarkets(
  opts: { product: string; mine: CompareResult["mine"]; markets: string[] },
  onStep: (p: number) => void,
  signal: AbortSignal,
): Promise<CompareResult> {
  const ledger = new CostLedger(toMicros(Number(process.env.COMPARE_BUDGET_USD) || 1.5));
  const deps: Deps = { ctx: createContext({ env: process.env, ledger, cache: new FileCache(`${CACHE}sources`) }), ledger, llm: new AnthropicLlm(), llmCache: new FileCache(`${CACHE}llm`) };
  let done = 0;
  // une seule traduction 直答 pour tous les pays, et seulement si Claude n'a pas répondu
  let termsP: Promise<Record<string, string> | null> | null = null;
  const terms = () => (termsP ??= zhidaTerms(deps.ctx, opts.product, signal));
  const raws = await Promise.all(
    opts.markets.map((id) =>
      collect(id, opts.product, deps, terms, signal).finally(() => onStep(++done / opts.markets.length)),
    ),
  );
  const measured = raws.filter((r): r is Raw => !!r).map((r) => measure(r, opts.mine));
  const markets = score(measured, opts.mine);
  const best = markets.find((m) => m.score != null)?.id ?? null;
  return { product: opts.product, mine: opts.mine, markets, best, summaryZh: summary(markets), costUsd: ledger.spentMicros / 1_000_000 };
}
