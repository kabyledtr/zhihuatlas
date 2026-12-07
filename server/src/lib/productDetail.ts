// Analyse détaillée d'un article (« 企业档案 » → 深度分析的商品) : matière, fabrication, dimensions,
// poids, couleurs, caractéristiques, entretien, certifications, usages, points forts, points à vérifier
// avant l'export.
//
// 1. On lit la fiche produit du site : données structurées (Product : material, weight, color, size…),
//    tableaux et listes de caractéristiques (« 材质 », « Material », « Dimensions »…), texte de la page.
// 2. Avec une clé : Claude Opus 5.5 rédige la fiche à partir de ce texte, sans rien inventer.
//    Sans clé (ou si l'IA échoue) : on garde ce qu'on a lu tel quel (engine « page »).

import Anthropic from "@anthropic-ai/sdk";
import type { ProductDetail } from "../../../shared/types.js";
import { tryFetch } from "./fetchPage.js";
import { renderPage } from "./render.js";
import { clean, jsonLd, title, typeOf, visibleText } from "./html.js";

/** libellés de caractéristiques reconnus (chinois, anglais, français, allemand) */
const SPEC = /^(材质|材料|面料|成分|尺寸|规格|重量|净重|容量|颜色|产地|功率|电池|材質|產地|material|materials|fabric|composition|dimensions?|size|weight|capacity|colou?r|origin|made in|power|battery|matière|dimensions|poids|couleur|fabriqué|material|maße|gewicht|farbe)\s*[:：]\s*(.{1,120})$/i;

const NOT_PRODUCT = /privacy|cookie|personal|identifier|email|e-mail|ip address|payment|credit card|geolocation|billing|shipping|delivery|return|refund|隐私|个人信息|支付|配送|退货|退款|confidentialit|livraison|paiement/i;

interface PageFacts {
  name: string;
  text: string;
  specs: { label: string; value: string }[];
  ld: Record<string, unknown> | null;
  /** fiche produit d'une boutique Shopify (/products/<handle>.json) : type, options, description */
  shop: { type: string | null; vendor: string | null; options: { name: string; values: string[] }[]; body: string } | null;
}

/** boutique Shopify : la fiche produit interne donne les options (couleurs, tailles) et la description */
async function shopProduct(url: string): Promise<PageFacts["shop"]> {
  if (!/\/products\/[^/?#]+/.test(url)) return null;
  const r = await tryFetch(`${url.split(/[?#]/)[0].replace(/\/$/, "")}.json`, { timeoutMs: 6000, accept: "application/json" });
  if (!r) return null;
  try {
    const p = (JSON.parse(r.body.toString("utf8")) as { product?: { product_type?: string; vendor?: string; options?: { name?: string; values?: string[] }[]; body_html?: string } }).product;
    if (!p) return null;
    return {
      type: p.product_type || null,
      vendor: p.vendor || null,
      options: (p.options ?? []).filter((o) => o.name && o.values?.length && !/^title$/i.test(o.name)).map((o) => ({ name: o.name!, values: o.values!.slice(0, 20) })),
      body: clean(visibleText(p.body_html ?? "")).slice(0, 6000),
    };
  } catch {
    return null;
  }
}

async function readPage(url: string): Promise<PageFacts | null> {
  const r = await tryFetch(url, { timeoutMs: 9000 });
  let html = r && /html/i.test(r.type) ? r.body.toString("utf8") : "";
  // page presque vide (fiche affichée en JavaScript) : on l'ouvre dans le navigateur invisible
  const textLen = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, "").replace(/\s+/g, "").length;
  if (!html || (textLen < 1500 && !jsonLd(html).some((o) => typeOf(o).includes("Product")))) html = (await renderPage(url)) ?? html;
  if (!html) return null;
  const ld = jsonLd(html).find((o) => typeOf(o).includes("Product")) ?? null;
  // tableaux (<tr><th|td>libellé</th><td>valeur</td>) et listes « libellé : valeur »
  const specs: { label: string; value: string }[] = [];
  for (const m of html.matchAll(/<tr\b[^>]*>\s*<t[hd]\b[^>]*>([\s\S]{1,80}?)<\/t[hd]>\s*<td\b[^>]*>([\s\S]{1,300}?)<\/td>/gi)) {
    const label = clean(visibleText(m[1])).trim()
    const value = clean(visibleText(m[2])).trim()
    if (label && value && label.length <= 30) specs.push({ label, value: value.slice(0, 160) })
  }
  const text = clean(visibleText(html))
  for (const line of text.split(/\n|(?<=[。.;；])\s/)) {
    const m = line.trim().match(SPEC)
    if (m) specs.push({ label: m[1], value: m[2].trim() })
  }
  const seen = new Set<string>()
  const shop = await shopProduct(url)
  // la description de la boutique contient souvent « Material: … », « Care: … »
  if (shop?.body)
    for (const line of shop.body.split(/\n|(?<=[。.;；])\s/)) {
      const m = line.trim().match(SPEC)
      if (m) specs.push({ label: m[1], value: m[2].trim() })
    }
  return {
    shop,
    name: String(ld?.name ?? title(html).split(/\s+[|–—-]\s+/)[0] ?? "").slice(0, 100),
    text: `${shop?.body ? `${shop.body}\n\n` : ""}${text}`.slice(0, 12000),
    // on écarte les tableaux qui ne parlent pas du produit (confidentialité, cookies, paiement, livraison…)
    specs: specs
      .filter((x) => !NOT_PRODUCT.test(`${x.label} ${x.value}`))
      .filter((x) => (seen.has(x.label + x.value) ? false : (seen.add(x.label + x.value), true)))
      .slice(0, 40),
    ld,
  };
}

const list = (v: unknown, n = 8) => (Array.isArray(v) ? v.map((x) => String(x ?? "").trim()).filter((x) => x && !/^(null|未知|unknown)$/i.test(x)).slice(0, n) : []);
const one = (v: unknown) => {
  const t = v == null ? "" : String(v).trim();
  return t && !/^(null|undefined|未知|unknown|n\/a)$/i.test(t) ? t.slice(0, 300) : null;
};

/** ce qu'on sait sans IA : données structurées et tableaux de la page */
function fromPage(f: PageFacts, fallbackName: string): ProductDetail {
  const ld = f.ld ?? {};
  const find = (re: RegExp) => f.specs.find((s) => re.test(s.label))?.value ?? null;
  const ldStr = (k: string) => {
    const v = ld[k];
    if (v == null) return null;
    if (typeof v === "object") return one((v as { value?: unknown; name?: unknown }).value ?? (v as { name?: unknown }).name);
    return one(v);
  };
  const opt = (re: RegExp) => f.shop?.options.find((o) => re.test(o.name))?.values ?? [];
  return {
    name: f.name || fallbackName,
    category: ldStr("category") ?? f.shop?.type ?? null,
    materials: [ldStr("material") ?? find(/材质|材料|面料|成分|material|fabric|composition|matière/i)].filter((x): x is string => !!x),
    manufacturing: null,
    origin: ldStr("countryOfOrigin") ?? find(/产地|產地|origin|made in|fabriqué/i),
    dimensions: ldStr("size") ?? find(/尺寸|规格|dimension|maße/i),
    weight: ldStr("weight") ?? find(/重量|净重|weight|poids|gewicht/i),
    capacity: find(/容量|电池|capacity|battery/i),
    colors: opt(/colou?r|颜色|couleur|farbe/i).length ? opt(/colou?r|颜色|couleur|farbe/i) : [ldStr("color") ?? find(/颜色|colou?r|couleur|farbe/i)].filter((x): x is string => !!x),
    sizes: opt(/size|尺码|尺寸|taille|größe/i),
    specs: f.specs.slice(0, 20),
    features: [],
    care: null,
    certifications: [],
    useCases: [],
    sellingPoints: [],
    exportNotes: [],
    summary: (one(ld.description) ?? f.shop?.body.split(/(?<=[。.!?])\s/)[0] ?? "").slice(0, 240),
  };
}

const PROMPT = `你是一名资深的产品分析师，帮助粤港澳大湾区企业把产品卖到海外。
下面是一件商品的官网页面内容（含结构化数据和规格表）。请把这件商品"吃透"，整理成一张详细的产品档案。
规则：只写页面里能找到或能直接推出的信息；页面没写的字段一律写 null 或空数组，绝不编造数字、材质或认证。
所有文字用简体中文（品牌名、型号保留原文），具体、简洁。

只输出一个 JSON 对象，不要输出其他任何文字：
{
  "name": "商品名称",
  "category": "品类",
  "materials": ["每种材质一条，含比例或部位，如 '鞋面：100% 美利奴羊毛'"],
  "manufacturing": "工艺与制造方式（如 无缝针织、手工缝制、注塑），没有写 null",
  "origin": "产地，没有写 null",
  "dimensions": "尺寸（带单位），没有写 null",
  "weight": "重量（带单位），没有写 null",
  "capacity": "容量/电池/功率等，没有写 null",
  "colors": ["可选颜色"],
  "sizes": ["可选尺码或规格"],
  "specs": [{"label": "参数名", "value": "参数值"}],
  "features": ["功能与设计亮点，3~6 条"],
  "care": "保养与清洗方式，没有写 null",
  "certifications": ["页面提到的认证或标准，如 CE、FCC、FSC、OEKO-TEX"],
  "useCases": ["使用场景与目标人群，2~4 条"],
  "sellingPoints": ["最能打动海外消费者的卖点，2~3 条"],
  "exportNotes": ["出海前要核查的事项（标准、敏感材质、电池运输、标签要求等），2~4 条，根据品类判断"],
  "summary": "两句话说清楚这件商品"
}`;

let client: Anthropic | null = null;

async function withClaude(f: PageFacts, url: string, hint: string, cheap = false): Promise<ProductDetail | null> {
  client ??= new Anthropic();
  const facts = JSON.stringify({ 结构化数据: f.ld, 规格表: f.specs, 店铺商品数据: f.shop ? { 类型: f.shop.type, 品牌: f.shop.vendor, 选项: f.shop.options } : null });
  const response = await client.beta.messages
    .stream({
      // public (lib/access.ts) : Claude Haiku, le modèle le moins cher, sans réflexion
      ...(cheap
        ? { model: "claude-haiku-5-5", max_tokens: 6000, output_config: { effort: "low" as const } }
        : { model: "claude-opus-5-5", max_tokens: 16000, thinking: { type: "adaptive" as const }, output_config: { effort: "medium" as const }, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }),
      system: PROMPT,
      messages: [{ role: "user", content: `商品：${hint}\n网址：${url}\n\n${facts}\n\n页面文字：\n${f.text}` }],
    })
    .finalMessage();
  if (response.stop_reason === "refusal") return null;
  const text = response.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  const j = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as Record<string, unknown>;
  return {
    name: one(j.name) ?? hint,
    category: one(j.category),
    materials: list(j.materials),
    manufacturing: one(j.manufacturing),
    origin: one(j.origin),
    dimensions: one(j.dimensions),
    weight: one(j.weight),
    capacity: one(j.capacity),
    colors: list(j.colors, 12),
    sizes: list(j.sizes, 12),
    specs: Array.isArray(j.specs)
      ? (j.specs as Record<string, unknown>[]).map((x) => ({ label: one(x?.label) ?? "", value: one(x?.value) ?? "" })).filter((x) => x.label && x.value).slice(0, 24)
      : [],
    features: list(j.features),
    care: one(j.care),
    certifications: list(j.certifications),
    useCases: list(j.useCases),
    sellingPoints: list(j.sellingPoints, 4),
    exportNotes: list(j.exportNotes, 5),
    summary: one(j.summary) ?? "",
  };
}

/** le prix lu sur la fiche produit (offre des données structurées) */
function pagePrice(f: PageFacts): { price: number | null; currency: string | null } {
  const offers = [f.ld?.offers].flat().filter(Boolean) as Record<string, unknown>[];
  const prices = offers.map((o) => Number(o.price ?? o.lowPrice)).filter((v) => v > 0);
  return { price: prices.length ? Math.min(...prices) : null, currency: (offers.find((o) => o.priceCurrency)?.priceCurrency as string) ?? null };
}

/** analyse un article ; lève une erreur si la page est illisible. Renvoie aussi le prix de la fiche. */
export async function analyzeProduct(url: string, name: string, cheap = false): Promise<{ engine: "claude" | "page"; detail: ProductDetail; price: number | null; currency: string | null }> {
  const f = await readPage(url);
  if (!f) throw new Error("la page du produit ne répond pas");
  const pp = pagePrice(f);
  try {
    const ai = await withClaude(f, url, name, cheap);
    if (ai) return { engine: "claude", detail: ai, ...pp };
  } catch (err) {
    console.warn(`analyse produit IA impossible (${err instanceof Error ? err.message : String(err)}), lecture simple à la place`);
  }
  return { engine: "page", detail: fromPage(f, name), ...pp };
}
