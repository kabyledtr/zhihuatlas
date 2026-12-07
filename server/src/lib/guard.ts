// Garde-fou de la lecture des sites. Le script (quick.ts, catalog.ts) lit vite et gratuitement, mais se trompe
// sur certains sites : vitrine d'entreprise sans boutique (miniso.com : « IP Collaboration » pris pour un produit),
// boutique sur un autre domaine (miniso-us.com), boutique affichée en JavaScript, site chinois sans catalogue.
//
// 1. contrôleur : quelques règles, puis une IA pas chère (Haiku) relit ce que le script a trouvé (produits,
//    ville, rubriques, description) et dit ce qui est faux. ~0,001 $.
// 2. enquêteur : seulement si c'est faux. Claude (Sonnet) cherche sur le web les bonnes pages (boutique en ligne,
//    page catégorie, E-Shop…) et y relance NOTRE script avec l'outil read_page. 10 tours au plus, ~0,10 $.
//    Il n'écrit aucun produit lui-même : il désigne des pages lues ou des adresses de produits que le script a
//    trouvées ; le code reprend nom, prix et photo tels que le script les a lus (rien d'inventé).
// Résultat gardé 7 jours par site (data/engine-cache/guard). GUARD=0 dans .env coupe tout.

import Anthropic from "@anthropic-ai/sdk";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { CompanyLocation, ProductItem, QuickProfile } from "../../../shared/types.js";
import { AnthropicLlm, costMicros } from "../../engine/analysis/llm.ts";
import { FileCache } from "../../engine/sources/index.ts";
import { shopify } from "./catalog.ts";
import { chinaShopProducts } from "./chinaSite.ts";
import { attrs, links, tags, visibleText } from "./html.js";
import { productCards, quickProfile } from "./quick.ts";
import { renderPage } from "./render.js";

const CHECK_MODEL = "claude-haiku-5-5";
const AGENT_MODEL = "claude-sonnet-5-5";
const MAX_TURNS = 10;
/** l'enquêteur s'arrête au-delà de ce coût (micro-dollars) */
const MAX_MICROS = 300_000;
const TTL = 7 * 24 * 3600 * 1000;
const cache = new FileCache(fileURLToPath(new URL("../../data/engine-cache/guard", import.meta.url)));

export const guardOn = () => process.env.GUARD !== "0" && !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_BASE_URL);

/** ce que le script a trouvé sur le site */
export interface SiteReading {
  website: string;
  name: string;
  description: string;
  location: CompanyLocation | null;
  categories: string[];
  items: ProductItem[];
}

export interface Verdict {
  products: boolean;
  location: boolean;
  categories: boolean;
  description: boolean;
  why: string;
}

export interface Rescue {
  items: ProductItem[];
  location: CompanyLocation | null;
  categories: string[];
  description: string | null;
  note: string;
  pagesRead: string[];
  micros: number;
}

const originOf = (u: string) => {
  try {
    return new URL(u).origin.replace("://www.", "://");
  } catch {
    return u;
  }
};

/* ---------- 1. le contrôleur ---------- */

const VerdictSchema = z.object({
  products_ok: z.boolean(),
  location_ok: z.boolean(),
  categories_ok: z.boolean(),
  description_ok: z.boolean(),
  why: z.string(),
});

const CHECK_SYSTEM = `你检查一个网页抓取脚本从品牌官网读到的结果，判断每一项是否可信。
- products_ok：列表里大多数是可以购买的具体商品（有型号、款式或品名），而且至少 3 件。菜单项、系列/合作页面（如 "IP Collaboration"、"New Arrivals"）、店铺名（"天猫旗舰店"）、按钮文字、文章标题都不是商品。
- location_ok：所在城市/国家是这家公司总部的合理位置。对你知道的品牌，用你的知识判断（例如 MINISO 名创优品 总部在广州）；为空也算不可信。只看总部，不看海外分公司。
- categories_ok：分类是商品类别或产品线（不是"关于我们""新闻"之类）。为空算不可信。
- description_ok：描述讲的是这家公司或它的产品。
why：一句话说明哪里不对（中文，60 字以内）。`;

/** un prix, une taille, un nombre, un mot de menu : pas un nom de produit */
const JUNK_NAME =
  /^(?:[¥￥$€£]\s?[\d.,]+|[\d.,]+\s?(?:g|kg|ml|l|mm|cm|m|oz|件|个|元|片|支|瓶|盒|w|v|mah)?|list|more|view( all)?|查看(?:更多|详情)?|更多|了解更多|产品中心|产品系列|全部产品|全部商品|所有产品|商品|产品|首页|关于.*|新闻.*|联系.*|.*旗舰店|.*专卖店|.*官方店|.*商城|.*>|.*›)$/i;

/** les articles qui peuvent être des produits (le reste ne compte pas, et n'est jamais montré seul) */
export const realItems = (items: ProductItem[]) => items.filter((p) => !junk(p.name));

/** « ¥360 / 50g », « 2 件 | 99 元 » : une fois prix, tailles et séparateurs retirés, il ne reste presque rien */
function junk(name: string): boolean {
  const n = name.trim();
  if (n.length < 2 || JUNK_NAME.test(n)) return true;
  const rest = n
    .replace(/[¥￥$€£]\s?[\d.,]+/g, "")
    .replace(/[\d.,]+\s?(?:g|kg|ml|l|mm|cm|m|oz|件|个|元|片|支|瓶|盒|w|v|mah)?(?![\p{L}])/giu, "")
    .replace(/[\s/|·,，:：()（）\-+*x×]/g, "");
  return (rest.match(/\p{L}/gu)?.length ?? 0) < 2;
}

const lastVerdict = new Map<string, { at: number; v: Promise<Verdict> }>();

/** Ce que le script a lu est-il juste ? Ne lève jamais : sans IA, seules les règles jugent. */
export function checkSite(r: SiteReading): Promise<Verdict> {
  const key = originOf(r.website);
  const hit = lastVerdict.get(key);
  // le catalogue et la fiche se contrôlent à quelques secondes d'intervalle : un seul contrôle par site
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.v;
  const v = runCheck(r);
  lastVerdict.set(key, { at: Date.now(), v });
  return v;
}

async function runCheck(read: SiteReading): Promise<Verdict> {
  // prix, tailles et mots de menu retirés avant de juger : il doit rester au moins 3 vrais noms
  const r = { ...read, items: realItems(read.items) };
  const rules: Verdict = {
    products: r.items.length >= 3,
    location: !!r.location?.city && r.location.source !== "domain",
    categories: r.categories.length > 0,
    description: r.description.length >= 10,
    why: "règles",
  };
  if (!guardOn()) return rules;
  const list = r.items
    .slice(0, 30)
    .map((p, i) => `${i + 1}. ${p.name}${p.price ? ` (${p.price} ${p.currency ?? ""})` : ""}${p.url ? ` — ${p.url.replace(/^https?:\/\/[^/]+/, "")}` : ""}`)
    .join("\n");
  const user = `官网：${r.website}
名称：${r.name}
描述：${r.description || "（空）"}
所在地：${r.location?.city ?? "（空）"}，${r.location?.country ?? "（空）"}（来源：${r.location?.source ?? "无"}）
分类：${r.categories.join("、") || "（空）"}
商品（共 ${r.items.length} 件，前 30 件）：
${list || "（没有读到商品）"}`;
  try {
    const res = await new AnthropicLlm().parse({
      op: "guard.check",
      model: CHECK_MODEL,
      system: CHECK_SYSTEM,
      user,
      schema: VerdictSchema,
      maxTokens: 1500,
      effort: "low",
    });
    const d = res.data;
    console.log(`garde-fou ${originOf(r.website)} : produits ${d.products_ok ? "ok" : "faux"}, ville ${d.location_ok ? "ok" : "faux"}, rubriques ${d.categories_ok ? "ok" : "faux"} — ${d.why} (${(costMicros(res.model, res.inputTokens, res.outputTokens) / 1e6).toFixed(4)} $)`);
    return {
      // moins de 3 produits : faux, quoi qu'en dise l'IA
      products: d.products_ok && rules.products,
      location: d.location_ok,
      categories: d.categories_ok,
      description: d.description_ok,
      why: d.why,
    };
  } catch (err) {
    console.warn(`garde-fou : contrôle impossible (${err instanceof Error ? err.message : err}), règles seules`);
    return rules;
  }
}

/** faut-il appeler l'enquêteur ? (produits ou ville faux : ce sont eux qui guident toute l'analyse) */
export const needsRescue = (v: Verdict) => !v.products || !v.location;

/* ---------- 2. l'enquêteur ---------- */

interface PageRead {
  items: ProductItem[];
  /** images légendées de la page (gammes, séries, collections) : produits possibles sans fiche */
  gallery: ProductItem[];
  text: string;
}

/** icônes et images de décor : pas des produits */
const NOT_ITEM = /^(logo|icon|image|img|banner|photo|picture|facebook|instagram|tiktok|twitter|x|youtube|linkedin|wechat|weibo|微信|微博|抖音|二维码|qr ?code|close|menu|search|arrow|play|loading|placeholder)\b/i;

/**
 * Images légendées (texte « alt ») : sur les sites vitrines, les gammes ou séries sont montrées ainsi (MINISO :
 * ONE PIECE, Stitch, CHiiKAWA…), sans fiche produit. Chacune reçoit une adresse propre : page#nom.
 */
function galleryOf(html: string, page: URL, skip: Set<string>): ProductItem[] {
  const out = new Map<string, ProductItem>();
  for (const a of tags(html, "img").map(attrs)) {
    // « 山茶花精华油产品图 » → « 山茶花精华油 »
    const name = (a.alt ?? "").replace(/\s+/g, " ").trim().replace(/\s*(?:产品图片?|商品图片?|主图|效果图|图片|product (?:image|photo|picture))$/i, "").trim();
    const src = a.src || a["data-src"] || a.srcset?.split(/[\s,]/)[0];
    if (name.length < 2 || name.length > 60 || /[`$<>{}]/.test(name) || NOT_ITEM.test(name) || skip.has(name.toLowerCase())) continue;
    if (out.has(name.toLowerCase()) || !src || src.startsWith("data:")) continue;
    let image: string;
    try {
      image = new URL(src, page).href;
    } catch {
      continue;
    }
    out.set(name.toLowerCase(), { name, price: null, currency: null, url: `${page.origin}${page.pathname}#${encodeURIComponent(name)}`, image });
  }
  return [...out.values()].slice(0, 40);
}

/** read_page, 40 s au plus (navigateur invisible compris) */
const readSlow = (url: string, pages: Map<string, PageRead>) =>
  Promise.race([
    readPage(url, pages),
    new Promise<string>((ok) => setTimeout(() => ok(JSON.stringify({ error: "page trop lente (40 s)" })), 40_000).unref()),
  ]);

/** read_page : notre script sur une page choisie par l'enquêteur (plus le navigateur invisible si elle est vide) */
async function readPage(raw: string, pages: Map<string, PageRead>): Promise<string> {
  let url: URL;
  try {
    url = new URL(raw);
    if (!/^https?:$/.test(url.protocol)) throw new Error();
  } catch {
    return JSON.stringify({ error: "adresse invalide" });
  }
  let res;
  try {
    res = await quickProfile(url.href);
  } catch (err) {
    return JSON.stringify({ error: `page illisible : ${err instanceof Error ? err.message : err}` });
  }
  const finalUrl = new URL(res.quick.url);
  let html = res.html;
  const items = new Map<string, ProductItem>();
  // le premier trouvé est gardé (le catalogue Shopify d'abord : noms et prix officiels)
  const add = (list: ProductItem[]) =>
    list.forEach((p) => {
      const k = p.url ?? `name:${p.name}`;
      if (p.name && !items.has(k)) items.set(k, p);
    });
  // boutique Shopify : tout le catalogue public
  if (/cdn\.shopify\.com|Shopify\.theme/i.test(html)) add(await shopify(finalUrl).catch(() => []));
  add(res.quick.productList ?? []);
  add(productCards(html, finalUrl, res.quick.prices?.currency ?? null, 60));
  // page affichée en JavaScript : on l'ouvre dans le navigateur invisible
  if (items.size < 3) {
    const rendered = await renderPage(finalUrl.href).catch(() => null);
    if (rendered) {
      html = rendered;
      add(productCards(rendered, finalUrl, res.quick.prices?.currency ?? null, 60));
    }
  }
  add(chinaShopProducts(html, finalUrl.href).map((p) => ({ name: p.name, price: null, currency: null, url: p.url, image: null })));
  // fiches à numéro que le script ne reconnaît pas (« /product-6426.html », « /goods_123 », « /item-88.html ») :
  // le nom est le texte du premier lien vers la fiche (souvent le modèle, avant les badges « 新品首发 »)
  for (const l of links(html, finalUrl.href)) {
    const name = l.text.replace(/\s+/g, " ").trim();
    if (name.length < 2 || name.length > 60 || !/\/(product|goods|item|detail|p)[-_]?\d{2,}(\.html?)?$/i.test(l.href.split(/[?#]/)[0]!)) continue;
    add([{ name, price: null, currency: null, url: l.href, image: null }]);
  }
  const all = [...items.values()];
  const text = visibleText(html).replace(/\s+/g, " ");
  const gallery = galleryOf(html, finalUrl, new Set([res.quick.name.toLowerCase()]));
  const read = { items: all, gallery, text: text.slice(0, 40_000) };
  pages.set(url.href, read);
  pages.set(finalUrl.href, read);
  // liens utiles pour continuer : boutique, catégories, autres domaines (E-Shop, Amazon, Tmall…)
  const seen = new Set<string>();
  const nav = links(html, finalUrl.href)
    .filter((l) => l.text && l.text.length <= 40 && /^https?:/.test(l.href) && !seen.has(l.href) && seen.add(l.href))
    .map((l) => ({ text: l.text.replace(/\s+/g, " ").trim(), url: l.href }))
    .sort((a, b) => score(b) - score(a))
    .slice(0, 35);
  return JSON.stringify({
    url: finalUrl.href,
    name: res.quick.name,
    description: res.quick.description.slice(0, 200),
    location: res.quick.location,
    categories: res.quick.categories,
    prices: res.quick.prices,
    products_found: all.length,
    products: all.slice(0, 15).map((p) => ({ name: p.name, price: p.price, currency: p.currency, url: p.url })),
    gallery: gallery.slice(0, 25).map((p) => ({ name: p.name, url: p.url })),
    links: nav,
    text_excerpt: text.slice(0, 600),
  });
}

/** un lien qui mène probablement à une boutique ou à des produits passe devant */
const score = (l: { text: string; url: string }) =>
  (/shop|store|e-?shop|buy|product|collection|categor|catalog|商城|产品|商品|购买|选购|boutique|produits|kaufen/i.test(l.text + " " + l.url) ? 2 : 0) +
  (/amazon\.|tmall\.|jd\.com|taobao\.|shopify|aliexpress/i.test(l.url) ? 1 : 0);

const SubmitSchema = z.object({
  product_pages: z.array(z.string()).max(6),
  product_urls: z.array(z.string()).max(60),
  location: z.object({ city: z.string().nullable(), country: z.string().nullable(), evidence_url: z.string().nullable() }).nullable(),
  categories: z.array(z.string()).max(6),
  description: z.string().nullable(),
  note: z.string(),
});

const TOOLS: Anthropic.Beta.BetaToolUnion[] = [
  { type: "web_search_20260209", name: "web_search", max_uses: 5 },
  {
    name: "read_page",
    description:
      "Ouvre une page web avec le script du site (comme un navigateur, JavaScript compris si la page est vide) et renvoie ce qu'il y lit : nom, description, ville, rubriques, prix, les produits trouvés (nom, prix, adresse ; products_found = total), gallery = images légendées de la page (sur un site vitrine, souvent les gammes ou séries de produits : chacune a une adresse page#nom utilisable dans product_urls) et les liens utiles de la page (boutique, catégories, E-Shop, autres domaines). Seuls les produits lus par cet outil peuvent être rendus.",
    input_schema: { type: "object", properties: { url: { type: "string", description: "adresse complète (https://…)" } }, required: ["url"] },
  },
  {
    name: "submit",
    description:
      "Rend le résultat final (une seule fois, à la fin). product_pages : pages lues avec read_page dont TOUS les produits trouvés sont de vrais produits de la marque (ex. la page catalogue de l'E-Shop). product_urls : en plus, adresses de produits précis vues dans les résultats de read_page, ou fiches de places de marché (Amazon, Walmart, Tmall, JD…) apparues dans les résultats de recherche. location : ville et pays du siège, evidence_url = page lue ou résultat de recherche qui le dit. categories : rubriques de produits (≤ 6, en chinois simplifié, ex. « 毛绒玩具 »). description : une phrase en chinois simplifié sur la marque et ce qu’elle vend, ou null si celle du site va bien. note : ce que tu as fait, en une phrase.",
    input_schema: {
      type: "object",
      properties: {
        product_pages: { type: "array", items: { type: "string" } },
        product_urls: { type: "array", items: { type: "string" } },
        location: {
          type: ["object", "null"],
          properties: { city: { type: ["string", "null"] }, country: { type: ["string", "null"] }, evidence_url: { type: ["string", "null"] } },
          required: ["city", "country", "evidence_url"],
        },
        categories: { type: "array", items: { type: "string" } },
        description: { type: ["string", "null"] },
        note: { type: "string" },
      },
      required: ["product_pages", "product_urls", "location", "categories", "description", "note"],
    },
  },
];

const AGENT_SYSTEM = `Tu répares la lecture automatique du site d'une marque (souvent chinoise) qui veut vendre à l'étranger. Le script a lu le site, un contrôleur dit ce qui est faux. Ta mission : trouver les VRAIS produits que la marque vend (avec nom, et si possible prix et photo), et si besoin la ville du siège, les rubriques de produits et une description.

Méthode :
- Commence par les liens de la page d'accueil (read_page sur l'accueil si besoin) : « Shop », « E-Shop », « Products », « Store », catégories, boutique sur un autre domaine (ex. miniso.com → miniso-us.com), sous-domaine shop./store.
- Sinon cherche sur le web (« <marque> official online store », « <marque> 官方商城 »).
- Ouvre les pages catalogue / catégorie avec read_page : c'est le script du site qui lit les produits. Préfère la boutique officielle de la marque, puis une boutique officielle sur une place de marché (Amazon, Tmall…).
- Une page catalogue d'une boutique officielle à l'étranger (pays ciblé ou international) convient : on veut les produits que la marque vend vraiment.
- Site vitrine sans boutique : les gammes / séries / collections montrées en images (champ gallery d'une page « Products », « IP Collaboration », « 产品中心 »…) sont des produits valables : mets leurs adresses page#nom dans product_urls (jamais les icônes, logos, bannières, pages « franchise » ou « about »).
- Si rien n'est lisible sur les sites de la marque, cherche ses fiches produits sur les places de marché (« <marque> site:amazon.com », « <marque> 天猫 ») : les adresses de fiches (amazon …/dp/…, walmart.com/ip/…, detail.tmall.com/item…, item.jd.com/…) apparues dans les résultats de recherche peuvent aller dans product_urls (vise 8 à 20 produits variés de la marque elle-même, pas d'autres marques).
- Marque chinoise qui vend surtout en Chine (site vitrine) : ses produits sont sur JD et Tmall, qui ferment la porte aux robots. Cherche « <marque> 京东自营 » et « <marque> 天猫旗舰店 » : les fiches item.jd.com/<numéro>.html et detail.tmall.com/item.htm?id=… des résultats vont dans product_urls (le nom vient du titre du résultat).
- Ne rends jamais un produit qui n'a été ni lu par read_page ni trouvé tel quel dans les résultats de recherche. Si rien n'est trouvé, rends des listes vides et explique-le dans note.
- N'abandonne pas après une seule piste : avant de rendre une liste vide, essaie (1) la page « produits » du site d'origine et sa galerie, (2) la boutique en ligne, (3) une recherche web.
- Sois rapide : 8 appels d'outils au plus (tu peux en lancer plusieurs à la fois), puis submit.`;

const inflight = new Map<string, Promise<Rescue | null>>();

/** L'enquêteur, une fois par site (gardé 7 jours ; deux demandes en même temps partagent la même enquête).
 *  cheap (version publique) : Claude Haiku, sans recherche web (il lit seulement les pages du site) ; il profite d'une
 *  enquête complète déjà faite pour ce site, mais la sienne est rangée à part (elle ne remplace jamais la complète). */
export function rescueSite(r: SiteReading, v: Verdict, cheap = false): Promise<Rescue | null> {
  const key = originOf(r.website);
  const slot = `${cheap ? "c:" : ""}${key}`;
  let p = inflight.get(slot);
  if (!p) {
    p = (async () => {
      const hit = (await cache.get<Rescue>(`rescue:v5:${key}`, TTL)) ?? (cheap ? await cache.get<Rescue>(`rescue:v5c:${key}`, TTL) : null);
      if (hit) return hit;
      const res = await runRescue(r, v, cheap).catch((err) => {
        console.warn(`garde-fou : enquête impossible sur ${key} (${err instanceof Error ? err.message : err})`);
        return null;
      });
      if (res) await cache.set(`rescue:${cheap ? "v5c" : "v5"}:${key}`, res).catch(() => undefined);
      return res;
    })().finally(() => setTimeout(() => inflight.delete(slot), 60_000));
    inflight.set(slot, p);
  }
  return p;
}

async function runRescue(r: SiteReading, v: Verdict, cheap = false): Promise<Rescue | null> {
  if (!guardOn()) return null;
  const client = new Anthropic({ maxRetries: 3 });
  const pages = new Map<string, PageRead>();
  // résultats de la recherche web : adresse → titre (tel que le moteur de recherche le donne)
  const searched = new Map<string, string>();
  const wrong = [!v.products && "produits", !v.location && "ville du siège", !v.categories && "rubriques", !v.description && "description"].filter(Boolean).join(", ");
  // l'accueil est lu d'avance avec read_page : ses liens et sa galerie sont le meilleur point de départ
  const home = await readSlow(r.website, pages);
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    {
      role: "user",
      content: `Site : ${r.website}
Nom lu : ${r.name}
Description lue : ${r.description || "(vide)"}
Ville lue : ${r.location?.city ?? "(vide)"}, ${r.location?.country ?? "(vide)"} (source : ${r.location?.source ?? "aucune"})
Rubriques lues : ${r.categories.join(", ") || "(vides)"}
Produits lus (${r.items.length}) : ${r.items.slice(0, 12).map((p) => p.name).join(" | ") || "(aucun)"}

Le contrôleur dit que c'est faux : ${wrong}. Raison : ${v.why}
read_page sur l'accueil (déjà fait pour toi) :
${home}

Trouve les bonnes informations, puis appelle submit.`,
    },
  ];
  let micros = 0;
  /** pistes essayées (pages lues + recherches) et renvois « cherche encore » */
  let tries = 0;
  let pushBacks = 0;
  const t0 = Date.now();
  for (let turn = 0; turn < MAX_TURNS && micros < MAX_MICROS; turn++) {
    // dernier tour : il doit rendre ce qu'il a
    const last = turn === MAX_TURNS - 1 || micros > MAX_MICROS * 0.75;
    const res = await client.beta.messages.create({
      model: cheap ? CHECK_MODEL : AGENT_MODEL,
      max_tokens: 3000,
      system: cheap ? `${AGENT_SYSTEM}
- Ici, pas de recherche web : utilise seulement read_page sur les pages du site et ses liens.` : AGENT_SYSTEM,
      messages,
      tools: cheap ? TOOLS.filter((t) => !("type" in t && t.type === "web_search_20260209")) : TOOLS,
      // (pas de tool_choice forcé : l'API le refuse avec la réflexion ; le dernier tour est demandé par écrit)
      output_config: { effort: "low" as const },
    });
    micros += costMicros(cheap ? CHECK_MODEL : AGENT_MODEL, res.usage.input_tokens + (res.usage.cache_read_input_tokens ?? 0), res.usage.output_tokens, res.usage.server_tool_use?.web_search_requests ?? 0);
    tries += (res.usage.server_tool_use?.web_search_requests ?? 0) + res.content.filter((b) => b.type === "tool_use" && b.name === "read_page").length;
    for (const b of res.content as { type: string; content?: unknown }[])
      if (b.type === "web_search_tool_result" && Array.isArray(b.content)) for (const x of b.content as { url?: string; title?: string }[]) if (x.url) searched.set(x.url, x.title ?? "");
    messages.push({ role: "assistant", content: res.content });
    if (res.stop_reason === "pause_turn") continue;
    if (res.stop_reason === "refusal") return null;
    const calls = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    const submit = calls.find((c) => c.name === "submit");
    if (submit) {
      const parsed = SubmitSchema.safeParse(submit.input);
      if (!parsed.success) {
        messages.push({ role: "user", content: [{ type: "tool_result", tool_use_id: submit.id, content: `Entrée invalide : ${parsed.error.message}. Corrige et rappelle submit.`, is_error: true }] });
        continue;
      }
      const out = build(parsed.data, pages, searched, micros, [r.name, new URL(r.website).hostname.replace(/^www\./, "").split(".")[0]]);
      // presque rien trouvé alors que les produits étaient faux, et moins de 3 pistes essayées : on le renvoie chercher
      if (!v.products && out.items.length < 3 && tries < 3 && pushBacks < 2 && !last) {
        pushBacks++;
        messages.push({
          role: "user",
          content: [
            {
              type: "tool_result",
              tool_use_id: submit.id,
              is_error: true,
              content: `Refusé : ${out.items.length} produit(s) retenu(s) après seulement ${tries} piste(s). Essaie encore avant de rendre : (1) la page « produits / 产品中心 » du site et sa galerie, (2) une recherche « ${r.name} 京东自营 » ou « ${r.name} 天猫旗舰店 » (les fiches item.jd.com/… et detail.tmall.com/… des résultats de recherche sont acceptées), (3) une boutique officielle à l'étranger. Puis rappelle submit.`,
            },
          ],
        });
        continue;
      }
      console.log(`garde-fou ${originOf(r.website)} : enquête finie en ${Math.round((Date.now() - t0) / 1000)} s, ${out.items.length} produits, ville ${out.location?.city ?? "—"}, ${(micros / 1e6).toFixed(3)} $ — ${out.note}`);
      return out;
    }
    if (!calls.length) {
      if (res.stop_reason === "end_turn") messages.push({ role: "user", content: "Appelle submit avec ce que tu as trouvé." });
      continue;
    }
    const results = await Promise.all(
      calls.map(async (c) => ({
        type: "tool_result" as const,
        tool_use_id: c.id,
        content:
          c.name === "read_page"
            ? await readSlow(String((c.input as { url?: unknown }).url ?? ""), pages)
            : JSON.stringify({ error: "outil inconnu" }),
      })),
    );
    // le prochain tour est le dernier : il doit rendre ce qu'il a
    const nextLast = turn + 1 === MAX_TURNS - 1 || micros > MAX_MICROS * 0.75;
    messages.push({ role: "user", content: nextLast ? [...results, { type: "text" as const, text: "Dernier tour : appelle submit maintenant avec ce que tu as trouvé, sans autre outil." }] : results });
  }
  console.warn(`garde-fou ${originOf(r.website)} : enquête arrêtée sans résultat (${(micros / 1e6).toFixed(3)} $)`);
  return null;
}

/** adresse d'une fiche produit sur une place de marché */
const MARKET_ITEM =
  /amazon\.[a-z.]+\/(?:[^/]+\/)?(?:dp|gp\/product)\/[A-Z0-9]{10}|walmart\.com\/ip\/|target\.com\/p\/|detail\.tmall\.com\/item|item\.taobao\.com\/item|item\.(?:m\.)?jd\.(?:com|hk)\/(?:product\/)?\d+|npcitem\.jd\.hk\/\d+|aliexpress\.[a-z]+\/item\/|temu\.com\/.+-g-\d+|ebay\.[a-z.]+\/itm\/|shop\.tiktok\.com\/.+\/pdp\//i;

/** « MINISO Mini Family Plush, 9 in : Amazon.com: Toys & Games » → « MINISO Mini Family Plush, 9 in » */
const cleanTitle = (t: string) => {
  let s = t
    .replace(/\s*[:|–_-]\s*(Amazon|Walmart|Target|eBay|AliExpress|Temu|TikTok|天猫|淘宝|京东|tmall)[^]*$/i, "")
    .replace(/^Amazon\.[a-z.]+\s*:\s*/i, "")
    // JD / Tmall : « 【薇诺娜套装/礼盒】… 【行情 报价 价格 评测】 », « …【图片 价格 品牌 报价】-京东 »
    .replace(/【[^】]*(?:报价|价格|评测|图片|行情)[^】]*】/g, "")
    .replace(/^【[^】]*】/, "")
    .replace(/[【\[][^】\]]*[】\]]/g, " ")
    .replace(/(?:官方)?(?:旗舰店|专卖店|自营店?)$/, "")
    .replace(/\s+/g, " ")
    .trim();
  // titre de place de marché à rallonge (« …15g乳液面霜女保湿滋润舒缓敏感肌… ») : le premier morceau, 40 signes au plus
  if (s.length > 40) s = (s.split(/[\s,，|｜/]/).find((x) => x.length >= 4) ?? s).slice(0, 40);
  return s;
};

/** « https://www.amazon.com/MINISO-Insulated-Bottles-Stainless/dp/B0C… » → « MINISO Insulated Bottles Stainless » */
const slugName = (u: string) => {
  try {
    const parts = new URL(u).pathname.split("/").filter(Boolean);
    const slug = parts.find((p, i) => /[a-z]-[a-z]/i.test(p) && !/^(dp|gp|ip|p|item|itm|product)$/i.test(p) && i < parts.length) ?? "";
    return decodeURIComponent(slug).replace(/[-_]+/g, " ").replace(/\.html?$/, "").trim().slice(0, 80);
  } catch {
    return "";
  }
};

/** Le résultat final : seulement ce que le script a réellement lu sur les pages ouvertes, ou ce que la recherche a rendu. */
function build(s: z.infer<typeof SubmitSchema>, pages: Map<string, PageRead>, searched: Map<string, string>, micros: number, brand: string[] = []): Rescue {
  // titre réduit au nom de la marque (« WINONA ») : ce n'est pas un nom de produit
  const norm = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const brands = new Set(brand.flatMap((b) => [norm(b), ...b.split(/[\s/|·,，()（）-]+/).map(norm)]).filter((b) => b.length >= 2));
  const onlyBrand = (x: string) => !norm(x) || brands.has(norm(x)) || [...brands].some((b) => norm(x).length <= b.length + 2 && norm(x).includes(b));
  const items = new Map<string, ProductItem>();
  const put = (p: ProductItem) => items.set(p.url ?? `name:${p.name}`, p);
  for (const u of s.product_pages) pages.get(u)?.items.forEach(put);
  const byUrl = new Map<string, ProductItem>();
  for (const pr of pages.values()) for (const p of [...pr.items, ...pr.gallery]) if (p.url) byUrl.set(p.url, p);
  for (const u of s.product_urls) {
    const p = byUrl.get(u);
    if (p) put(p);
    // fiche d'une place de marché trouvée par la recherche (Amazon, Walmart, Tmall, JD…, qui ferment la porte aux
    // robots) : le nom est le titre donné par le moteur de recherche, sans le nom du site
    else if (searched.has(u) && MARKET_ITEM.test(u)) {
      const t = cleanTitle(searched.get(u) ?? "");
      // titre vide ou réduit au nom du site (« Amazon.com ») : le nom lisible de l'adresse (amazon.com/MINISO-Insulated-Bottles/dp/…)
      // titre réduit à la marque (« WINONA ») : pareil, sinon rien
      const name = t.length >= 3 && !/^(amazon|walmart|target|ebay|temu|aliexpress)(\.[a-z.]+)?$/i.test(t) && !onlyBrand(t) ? t : slugName(u);
      if (name.length >= 3 && !onlyBrand(name)) put({ name, price: null, currency: null, url: u, image: null });
    }
  }
  // ville : seulement si la page citée a été lue (et la nomme) ou fait partie des résultats de recherche
  let location: CompanyLocation | null = null;
  const loc = s.location;
  if (loc?.city && loc.evidence_url) {
    const page = pages.get(loc.evidence_url);
    if (searched.has(loc.evidence_url) || (page && page.text.includes(loc.city))) location = { city: loc.city, country: loc.country, source: "ai" };
  }
  return {
    items: realItems([...items.values()]).slice(0, 300),
    location,
    categories: s.categories.map((c) => c.trim()).filter((c) => c && c.length <= 20).slice(0, 6),
    description: s.description?.trim() || null,
    note: s.note,
    pagesRead: [...new Set([...pages.keys()])],
    micros,
  };
}

/* ---------- 3. la fiche (lecture rapide) corrigée ---------- */

/**
 * La fiche lue par le script, corrigée par l'enquêteur là où le contrôleur l'a jugée fausse. `items` : le catalogue
 * (déjà contrôlé : le verdict est réutilisé). `software` : site vendu en formules, pas d'articles à chercher.
 */
export async function guardQuick(q: QuickProfile, items: ProductItem[], software: boolean, cheap = false): Promise<QuickProfile> {
  if (!guardOn()) return q;
  const reading: SiteReading = { website: q.url, name: q.name, description: q.description, location: q.location ?? null, categories: q.categories, items };
  let v = await checkSite(reading);
  if (software) v = { ...v, products: true };
  if (!needsRescue(v)) return q;
  // public (cheap) : l'enquêteur en Haiku, sans recherche web
  const r = await rescueSite(reading, v, cheap);
  const out: QuickProfile = { ...q };
  // produits faux et rien de mieux : la fiche n'en montre aucun (plutôt que des faux)
  if (!v.products && !r?.items.length) {
    out.productList = [];
    out.products = { ...q.products, count: 0 };
  }
  if (!r) return out;
  if (!v.products && r.items.length) {
    out.productList = r.items.slice(0, 12);
    out.products = { count: r.items.length, source: "links", approx: r.items.length >= 300 };
    // fourchette de prix dans la devise la plus courante
    const cur = new Map<string, number[]>();
    r.items.forEach((p) => p.price && p.currency && cur.set(p.currency, [...(cur.get(p.currency) ?? []), p.price]));
    const [currency, ps] = [...cur.entries()].sort((a, b) => b[1].length - a[1].length)[0] ?? [];
    if (currency && ps?.length) out.prices = { min: Math.min(...ps), max: Math.max(...ps), currency };
  }
  if (!v.location && r.location) out.location = r.location;
  if (!v.categories && r.categories.length) out.categories = r.categories;
  if (!v.description && r.description) out.description = r.description;
  return out;
}
