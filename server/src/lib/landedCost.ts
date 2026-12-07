// « 到岸成本 » (demande de Flo, idée vue chez 跨制通 mais sans rien taper à la main sauf le prix de revient) :
// combien coûte une pièce une fois arrivée dans le pays, et combien il en reste au prix du marché.
//
// Tout ce qui est donné ici vient d'une source officielle lue au moment de la demande, avec son lien :
// - code douanier : Claude (Sonnet) propose le code HS à 6 chiffres à partir de la fiche produit, puis choisit la
//   ligne exacte du tarif officiel parmi celles que le pays publie (il ne peut pas inventer une ligne) ;
// - droit de douane : US = USITC HTS (hts.usitc.gov, API publique), GB = UK Trade Tariff (trade-tariff.service.gov.uk,
//   API publique : droit « third country » + droits propres à la Chine s'il y en a). UE et autres : lien vers la
//   base officielle, pas de taux inventé ;
// - taxe à l'import / TVA : taux standard publié (gov.uk, Commission européenne) ;
// - change : taux de référence de la Banque centrale européenne du jour (ecb.europa.eu) ;
// - prix du marché : les prix relevés par le moteur pour ce cours.
// - frais Amazon FBA (配送费) : grille officielle Europe d'Amazon (UK, DE, FR), calculée avec le poids et les
//   dimensions de la fiche produit (lib/fbaFees.ts). Amazon US/IN, FedEx, EMS ne publient pas de grille en accès
//   libre : lien vers la page officielle, l'entreprise tape le montant.

import { z } from "zod";
import { callWithBudget } from "../../engine/analysis/index.ts";
import type { ProductDetail } from "../../../shared/types.js";
import { fbaFee } from "./fbaFees.js";
import { profit, type ToolBase, toolsLedger, toolsLlm } from "./tools.js";

const SYS = "你是海关归类专家，只用简体中文回答，不编造；信息不够就直说要核实什么。";

const MODEL = "claude-sonnet-5-5";
const UA = { "User-Agent": "zhihu-atlas/1.0", Accept: "application/json" };

interface Src {
  title: string;
  url: string;
}
interface Line {
  code: string;
  description: string;
  rateText: string;
  /** droit en pourcentage du prix, null si le droit n'est pas un simple pourcentage (¢/kg + %…) */
  rate: number | null;
  source: Src;
}

/* ---------- taxes à l'import (taux standard publiés) ---------- */
const EU_VAT: Src = { title: "European Commission · VAT rates", url: "https://taxation-customs.ec.europa.eu/taxation/vat/vat-directive/vat-rates_en" };
const VAT: Record<string, { rate: number | null; name: string; note: string; source: Src }> = {
  gb: { rate: 20, name: "增值税 VAT（标准税率）", note: "进口时按（货值 + 运费 + 关税）征收；部分商品税率更低。", source: { title: "GOV.UK · VAT rates", url: "https://www.gov.uk/vat-rates" } },
  de: { rate: 19, name: "增值税 MwSt（标准税率）", note: "进口时按（货值 + 运费 + 关税）征收；部分商品 7%。", source: EU_VAT },
  fr: { rate: 20, name: "增值税 TVA（标准税率）", note: "进口时按（货值 + 运费 + 关税）征收；部分商品更低。", source: EU_VAT },
  us: { rate: null, name: "销售税（各州不同）", note: "美国没有全国增值税，销售税由各州在零售时收，不进到岸成本。", source: { title: "USA.gov · State taxes", url: "https://www.usa.gov/state-taxes" } },
  in: { rate: null, name: "GST（按品类）", note: "进口还要交 IGST，税率按商品类别查。", source: { title: "CBIC · GST rates", url: "https://cbic-gst.gov.in/gst-goods-services-rates.html" } },
};

/* ---------- change BCE ---------- */
let fx: { at: string; eur: Record<string, number>; t: number } | null = null;
async function rates() {
  if (fx && Date.now() - fx.t < 6 * 3600_000) return fx;
  const xml = await fetch("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml", { signal: AbortSignal.timeout(15_000) }).then((r) => r.text());
  const eur: Record<string, number> = { EUR: 1 };
  for (const m of xml.matchAll(/currency='([A-Z]{3})' rate='([\d.]+)'/g)) eur[m[1]] = Number(m[2]);
  fx = { at: /time='([\d-]+)'/.exec(xml)?.[1] ?? "", eur, t: Date.now() };
  return fx;
}

/* ---------- tarifs officiels ---------- */
const pct = (s: string) => {
  const m = /^\s*(\d+(?:\.\d+)?)\s*%\s*$/.exec(s);
  return m ? Number(m[1]) : /^\s*free\s*$/i.test(s) ? 0 : null;
};

async function usLines(hs6: string): Promise<Line[]> {
  const q = `${hs6.slice(0, 4)}.${hs6.slice(4, 6)}`;
  const rows = (await fetch(`https://hts.usitc.gov/reststop/search?keyword=${q}`, { headers: UA, signal: AbortSignal.timeout(20_000) }).then((r) => r.json())) as {
    htsno: string;
    description: string;
    general: string;
  }[];
  return rows
    .filter((r) => r.htsno.replace(/\./g, "").startsWith(hs6) && r.general)
    .map((r) => ({ code: r.htsno, description: r.description, rateText: r.general, rate: pct(r.general), source: { title: `USITC HTS ${r.htsno}`, url: `https://hts.usitc.gov/search?query=${encodeURIComponent(r.htsno)}` } }));
}

async function gbLines(hs6: string): Promise<{ code: string; description: string }[]> {
  const res = await fetch(`https://www.trade-tariff.service.gov.uk/api/v2/headings/${hs6.slice(0, 4)}`, { headers: UA, signal: AbortSignal.timeout(20_000) });
  const o = (await res.json()) as { included?: { type: string; attributes: { goods_nomenclature_item_id: string; formatted_description?: string; description?: string; leaf?: boolean } }[] };
  const all = (o.included ?? []).filter((x) => x.type === "commodity");
  // le chemin de chaque ligne (« Of man-made fibres › Anoraks › Other ») pour que Claude choisisse en connaissance
  return all
    .filter((c) => c.attributes.leaf && c.attributes.goods_nomenclature_item_id.startsWith(hs6))
    .map((c) => {
      const id = c.attributes.goods_nomenclature_item_id;
      const path = all
        .filter((p) => !p.attributes.leaf && id.startsWith(p.attributes.goods_nomenclature_item_id.replace(/0+$/, "")) && p.attributes.goods_nomenclature_item_id !== id)
        .map((p) => p.attributes.formatted_description ?? p.attributes.description ?? "")
        .slice(-2);
      return { code: id, description: [...path, c.attributes.formatted_description ?? c.attributes.description ?? ""].filter(Boolean).join(" › ").replace(/<[^>]+>/g, "") };
    });
}

async function gbDuty(code: string): Promise<{ line: Line; extra: { text: string; url: string }[] }> {
  const url = `https://www.trade-tariff.service.gov.uk/commodities/${code}`;
  const o = (await fetch(`https://www.trade-tariff.service.gov.uk/api/v2/commodities/${code}`, { headers: UA, signal: AbortSignal.timeout(20_000) }).then((r) => r.json())) as {
    data: { attributes: { formatted_description?: string; description?: string } };
    included?: { id: string; type: string; attributes: Record<string, unknown>; relationships?: Record<string, { data?: { id: string } | null }> }[];
  };
  const inc = o.included ?? [];
  const byId = (type: string, id?: string) => inc.find((x) => x.type === type && x.id === id);
  const measures = inc
    .filter((x) => x.type === "measure")
    .map((m) => ({
      type: String(byId("measure_type", m.relationships?.measure_type?.data?.id)?.attributes.description ?? ""),
      geo: m.relationships?.geographical_area?.data?.id ?? "",
      duty: String(byId("duty_expression", m.relationships?.duty_expression?.data?.id)?.attributes.base ?? "").replace(/<[^>]+>/g, ""),
    }));
  const third = measures.find((m) => /third country duty/i.test(m.type) && m.geo === "1011");
  const china = measures.filter((m) => m.geo === "CN" && m.duty);
  const desc = (o.data.attributes.formatted_description ?? o.data.attributes.description ?? "").replace(/<[^>]+>/g, "");
  return {
    line: { code, description: desc, rateText: third?.duty ?? "—", rate: third ? pct(third.duty) : null, source: { title: `UK Trade Tariff ${code}`, url } },
    extra: china.map((m) => ({ text: `对中国产品另有：${m.type} ${m.duty}`, url })),
  };
}

/* ---------- Claude : code HS puis ligne exacte ---------- */
const HeadsOut = z.object({ heads: z.array(z.string()) });
const PickOut = z.object({ code: z.string(), why: z.string() });

const facts = (b: ToolBase, d: ProductDetail | null) =>
  d
    ? `商品：${d.name}\n类别：${d.category ?? "（无）"}\n材质：${d.materials.join("、") || "（无）"}\n用途：${d.useCases.join("、") || "（无）"}\n重量：${d.weight ?? "（无）"}\n尺寸：${d.dimensions ?? "（无）"}\n说明：${d.summary}`
    : `商品：${b.productZh}（${b.product}）`;

export async function landedCost(b: ToolBase, d: ProductDetail | null) {
  const raw = b.market.id.toLowerCase();
  const m = raw === "uk" ? "gb" : raw;
  const product = facts(b, d);
  // 1. trois familles possibles (4 chiffres), 2. leurs lignes officielles complètes (nomenclature commune, lue dans le
  //    tarif britannique), 3. Claude choisit UNE ligne qui existe : ses 6 premiers chiffres sont le code HS international
  const heads = (
    await callWithBudget(
      toolsLlm(),
      toolsLedger(0.05),
      {
        op: "tool_landed_heads",
        model: MODEL,
        effort: "medium",
        maxTokens: 600,
        system: `${SYS}\n任务：这个商品在 HS 编码里可能属于哪几个品目（4 位）？按可能性给 1 到 3 个，只写 4 位数字。`,
        user: product,
        schema: HeadsOut,
      },
      200,
    )
  ).data.heads
    .map((h) => h.replace(/\D/g, "").slice(0, 4))
    .filter((h, i, a) => h.length === 4 && a.indexOf(h) === i)
    .slice(0, 3);
  const listed = (await Promise.all(heads.map((h) => gbLines(h).catch(() => [])))).flat();
  if (!listed.length) throw new Error("aucune ligne officielle pour ces familles");
  const chosen = (
    await callWithBudget(
      toolsLlm(),
      toolsLedger(0.08),
      {
        op: "tool_landed_hs",
        model: MODEL,
        effort: "medium",
        maxTokens: 900,
        system: `${SYS}\n任务：从 <lines>（官方税则原文）里选出最符合这个商品的一行，code 一字不差照抄。nameZh：这一行说的是什么商品（中文，≤ 20 字）；why：为什么选它（材质、做法、用途，≤ 60 字；信息不够就一句话说要核实什么）。`,
        user: `${product}\n<lines>\n${listed.map((l) => `${l.code}：${l.description}`).join("\n")}\n</lines>`,
        schema: z.object({ code: z.string(), nameZh: z.string(), why: z.string() }),
      },
      300,
    )
  ).data;
  const leaf = listed.find((l) => l.code === chosen.code.trim()) ?? listed.find((l) => l.code.startsWith(chosen.code.replace(/\D/g, "").slice(0, 6)));
  if (!leaf) throw new Error("ligne choisie absente du tarif");
  const hs6 = leaf.code.slice(0, 6);
  const hs = { nameZh: chosen.nameZh, why: chosen.why };

  // lignes officielles du pays, puis Claude choisit (il ne peut rendre qu'une ligne de la liste)
  let line: Line | null = null;
  let extra: { text: string; url: string }[] = [];
  let lineWhy = "";
  const pick = async (list: { code: string; description: string }[]) => {
    if (list.length <= 1) return list[0]?.code ?? null;
    const out = (
      await callWithBudget(
        toolsLlm(),
        toolsLedger(0.05),
        {
          op: "tool_landed_line",
          model: MODEL,
          effort: "low",
          maxTokens: 600,
          system: `${SYS}\n任务：从 <lines> 里选出这个商品在${b.market.nameZh}税则里的那一行，code 一字不差照抄；why：为什么是这一行（≤ 40 字）。`,
          user: `${product}\n<lines>\n${list.map((l) => `${l.code}：${l.description}`).join("\n")}\n</lines>`,
          schema: PickOut,
        },
        200,
      )
    ).data;
    lineWhy = out.why;
    return list.find((l) => l.code === out.code.trim())?.code ?? null;
  };
  try {
    if (m === "us") {
      const lines = await usLines(hs6);
      const code = await pick(lines);
      line = lines.find((l) => l.code === code) ?? null;
      extra = [{ text: "中国产品另有加征关税（301 条款等），税率常变，按 HTS 第 99 章核对。", url: `https://hts.usitc.gov/search?query=${hs6.slice(0, 4)}` }];
    } else if (m === "gb") {
      // la ligne choisie plus haut EST la ligne du tarif britannique
      ({ line, extra } = await gbDuty(leaf.code));
      lineWhy = chosen.why;
    }
  } catch (err) {
    console.warn(`到岸成本 : tarif ${m} illisible (${err instanceof Error ? err.message : err})`);
  }
  const lookup: Src | null =
    m === "us" || m === "gb"
      ? null
      : ["de", "fr"].includes(m)
        ? { title: "EU TARIC（欧盟官方税则）", url: `https://ec.europa.eu/taxation_customs/dds2/taric/measures.jsp?Lang=en&Taric=${hs6}&Area=CN` }
        : m === "in"
          ? { title: "CBIC · Customs Tariff", url: "https://www.cbic.gov.in/entities/view-sticky/customs-tariff" }
          : null;

  const pr = profit(b).prices;
  const ex = await rates().catch(() => null);
  const perCny = (cur: string) => (ex?.eur[cur] && ex.eur.CNY ? ex.eur[cur] / ex.eur.CNY : null);
  return {
    market: b.market.id,
    place: b.market.nameZh,
    product: d?.name ?? b.productZh,
    hs: { code: hs6, nameZh: hs.nameZh, why: hs.why },
    line: line ? { ...line, why: lineWhy } : null,
    extra,
    lookup,
    /** US : droit sur le prix de la marchandise (valeur transactionnelle) ; GB/UE : sur marchandise + transport */
    dutyBase: m === "us" ? "goods" : "goods+freight",
    vat: VAT[m] ?? null,
    market_price: pr ? { currency: pr.currency, n: pr.n, p25: pr.p25, median: pr.median, p75: pr.p75 } : null,
    fx: ex && pr ? { at: ex.at, currency: pr.currency, perCny: perCny(pr.currency), source: { title: "European Central Bank · euro reference rates", url: "https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html" } } : null,
    /** frais Amazon FBA par pièce (grille officielle UK/DE/FR) ; null ailleurs, voir fbaLookup */
    fba: fbaFee(m, d?.weight, d?.dimensions, `${d?.category ?? ""} ${d?.name ?? b.productZh}`),
    fbaLookup:
      m === "us"
        ? { title: "Amazon · FBA fulfillment fees（卖家后台）", url: "https://sellercentral.amazon.com/help/hub/reference/external/GPDC3KPYAGDTVDJP" }
        : m === "in"
          ? { title: "Amazon.in · Easy Ship & FBA fees", url: "https://sell.amazon.in/fees" }
          : null,
    weight: d?.weight ?? null,
    dimensions: d?.dimensions ?? null,
    checkedAt: new Date().toISOString().slice(0, 10),
  };
}
