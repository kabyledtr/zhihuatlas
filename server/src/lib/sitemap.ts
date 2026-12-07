// Le plan du site (sitemap) : la liste de toutes les pages qu'un site publie pour les moteurs de recherche.
// C'est la première chose que lisent les outils de lecture de sites (Crawl4AI « URL seeding », Firecrawl « map ») :
// beaucoup de sites vitrines chinois n'affichent leurs produits qu'au fond de menus en JavaScript, mais publient
// toutes leurs fiches dans le plan du site (百雀羚 : 34 fiches, 全棉时代 : ~200, 公牛 : ~1 400).
//
// 1. trouver les plans : robots.txt (« Sitemap: »), /sitemap.xml, /sitemap_index.xml, /wp-sitemap.xml ;
// 2. regrouper les adresses qui se ressemblent (« /product/detail/25 », « /product/detail/30 » → un modèle) ;
// 3. décider quels modèles sont des fiches produit : évident dans l'adresse (/product/, /goods/…), sinon une IA
//    pas chère (Haiku) regarde 2 pages lues de chaque modèle ;
// 4. lire le haut de 30 fiches au plus (nom, photo, prix) en 18 secondes au plus pour toute l'étape (souvent 5 à 10 s ; elle tourne pendant que la personne se connecte à Zhihu) ; les autres fiches gardent le
//    nom écrit dans leur adresse quand il y en a un.
// Aucun nom inventé : tout vient des pages du site.

import { z } from "zod";
import type { ProductItem } from "../../../shared/types.js";
import { AnthropicLlm, costMicros } from "../../engine/analysis/llm.ts";
import { tryFetch, type Fetched } from "./fetchPage.js";
import { attrs, clean, jsonLd, meta, tags, title, typeOf } from "./html.js";
import { PRODUCT_PATH } from "./quick.js";

const MAX_URLS = 5000;
const MAX_ITEMS = 300;
/** fiches lues au plus, et temps total de l'étape */
const READ = 30;
const BUDGET_MS = 18_000;
const CHECK_MODEL = "claude-haiku-5-5";

/** mots d'adresse qui disent « produit » (ou au contraire « pas produit ») */
const PRODUCT_WORD = /product|goods|item|sku|detail|shop|store\/p|chanpin|shangpin|产品|商品/i;
const NOT_PRODUCT = /news|article|blog|post|press|media|notice|announce|event|video|tag|categor|taxonom|author|user|about|contact|join|job|career|recruit|zhaopin|xinwen|zixun|dongtai|huodong|faq|help|service|support|privacy|policy|terms|legal|investor|\bir\b|report|search|login|cart|account|location|stores?\/?$|门店|新闻|资讯|招聘/i;

/** nom d'un plan, sans le domaine ni le mot « sitemap » (qui contient « item » !) */
const mapName = (s: string) => s.replace(/^https?:\/\/[^/]+/, "").replace(/sitemaps?/gi, "");
/** plan « produits » (« wp-sitemap-posts-pechoin_product-1.xml »), pas « catégories de produits » */
const productMap = (s: string) => PRODUCT_WORD.test(mapName(s)) && !/taxonom|categor|tag|group|series|collection/i.test(mapName(s));

const sameSite = (a: string, b: string) => a.replace(/^www\./, "") === b.replace(/^www\./, "");

/** le corps d'une réponse en texte (les sites chinois anciens écrivent encore en GBK) */
function text(r: Fetched): string {
  const head = r.body.subarray(0, 2048).toString("latin1");
  const cs = (r.type.match(/charset=([\w-]+)/i)?.[1] ?? head.match(/charset=["']?([\w-]+)/i)?.[1] ?? "utf-8").toLowerCase();
  try {
    return new TextDecoder(/gb/.test(cs) ? "gbk" : cs === "big5" ? "big5" : "utf-8").decode(r.body);
  } catch {
    return r.body.toString("utf8");
  }
}

const xmlText = (t: string) =>
  t.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim();

interface Entry {
  url: string;
  /** plan d'où vient l'adresse (« …pechoin_product… » dit déjà « produit ») */
  from: string;
  image: string | null;
  imageTitle: string | null;
}

/* ---------- 1. les plans du site ---------- */

async function entries(site: URL, deadline: number): Promise<Entry[]> {
  const out = new Map<string, Entry>();
  const seen = new Set<string>();

  const read = async (u: string, depth: number): Promise<void> => {
    if (seen.has(u) || out.size >= MAX_URLS || Date.now() > deadline) return;
    seen.add(u);
    const r = await tryFetch(u, { timeoutMs: Math.max(1000, deadline - Date.now()), maxBytes: 10_000_000, accept: "application/xml,text/xml,*/*" });
    if (!r) return;
    const xml = text(r);
    if (!/<(urlset|sitemapindex)\b/i.test(xml)) return;
    // index de plans : d'abord les plans « produits », puis les autres sauf actualités, catégories, auteurs…
    const subs = [...xml.matchAll(/<sitemap>[\s\S]*?<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => xmlText(m[1]));
    for (const block of xml.matchAll(/<url>([\s\S]*?)<\/url>/gi)) {
      const loc = block[1].match(/<loc>\s*([^<\s]+)\s*<\/loc>/i)?.[1];
      if (!loc || out.size >= MAX_URLS) continue;
      try {
        // « show-74-1380-1.html&mid=3 » : la même page qu'avec « show-74-1380-1.html »
        const raw = xmlText(loc).replace(/&.*$/, "");
        // « www.purcotton.com/store/1.html » : adresse écrite sans « https:// »
        const url = new URL(/^[\w-]+(\.[\w-]+)+\//.test(raw) ? `https://${raw}` : raw, site);
        if (!/^https?:$/.test(url.protocol) || !sameSite(url.hostname, site.hostname)) continue;
        url.hash = "";
        const img = block[1].match(/<image:loc>\s*([^<]+?)\s*<\/image:loc>/i)?.[1];
        const ttl = block[1].match(/<image:title>\s*([^<]+?)\s*<\/image:title>/i)?.[1];
        if (!out.has(url.href)) out.set(url.href, { url: url.href, from: u, image: img ? xmlText(img) : null, imageTitle: ttl ? xmlText(ttl).slice(0, 80) : null });
      } catch {
        // adresse illisible
      }
    }
    if (depth >= 2 || !subs.length) return;
    const product = subs.filter(productMap);
    const others = subs.filter((s) => !PRODUCT_WORD.test(mapName(s)) && !NOT_PRODUCT.test(mapName(s)));
    const pick = [...product.slice(0, 6), ...others.slice(0, Math.max(0, 6 - product.length))];
    await Promise.all(pick.map((s) => read(s, depth + 1)));
  };
  // plans habituels et robots.txt en même temps (certains serveurs mettent plusieurs secondes à répondre)
  const declared = tryFetch(new URL("/robots.txt", site).href, { timeoutMs: 4000, maxBytes: 200_000, accept: "text/plain" }).then((r) =>
    Promise.all((r ? [...text(r).matchAll(/^\s*sitemap:\s*(\S+)/gim)].map((m) => m[1]) : []).map((u) => read(u, 0))),
  );
  await Promise.all([...["/sitemap.xml", "/sitemap_index.xml", "/wp-sitemap.xml"].map((p) => read(new URL(p, site).href, 0)), declared]);
  return [...out.values()];
}

/* ---------- 2. les modèles d'adresses ---------- */

/**
 * « /product/detail/25 » → « /product/detail/N » ; « /show-74-1380-1.html » → « /show-74-N-N.html » (le premier
 * nombre est souvent la rubrique : on le garde) ; « /products/百雀羚精华液/ » → « /products/* ».
 */
export function template(u: string): string {
  // adresse décodée : « %e7%99%be… » (百雀羚…) n'est pas un numéro
  let path = new URL(u).pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    // adresse mal encodée : telle quelle
  }
  path = path.replace(/\/+$/, "") || "/";
  const segs = path.split("/");
  const leaf = segs.pop() ?? "";
  if (/\d/.test(leaf)) {
    const runs = path.match(/\d+/g)?.length ?? 0;
    let i = 0;
    return path.replace(/\d+/g, (d) => (runs >= 2 && i++ === 0 ? d : "N"));
  }
  return `${segs.join("/")}/*`;
}

interface Group {
  key: string;
  entries: Entry[];
  /** produit évident (adresse ou nom du plan) : pas besoin de demander à l'IA */
  obvious: boolean;
}

function groups(list: Entry[]): Group[] {
  const by = new Map<string, Entry[]>();
  for (const e of list) {
    const k = template(e.url);
    by.set(k, [...(by.get(k) ?? []), e]);
  }
  return [...by.entries()]
    .filter(([k, es]) => es.length >= 3 && k !== "/*" && !NOT_PRODUCT.test(k))
    .map(([key, es]) => ({
      key,
      entries: es,
      // peu d'adresses « /product/… » : souvent des rubriques (« 生活电器 »), l'IA juge sur pièce
      obvious: (es.length >= 15 && PRODUCT_PATH.test(new URL(es[0].url).pathname)) || es.every((e) => productMap(e.from)),
    }))
    .sort((a, b) => Number(b.obvious) - Number(a.obvious) || Number(PRODUCT_WORD.test(b.key)) - Number(PRODUCT_WORD.test(a.key)) || b.entries.length - a.entries.length)
    .slice(0, 8);
}

/* ---------- 3. lire une fiche ---------- */

interface Page {
  url: string;
  names: { ld: string; og: string; h1: string; title: string };
  image: string | null;
  price: number | null;
  currency: string | null;
}

function readPage(url: string, html: string): Page {
  const ld = jsonLd(html).find((o) => typeOf(o).includes("Product"));
  const offers = ([ld?.offers].flat().filter(Boolean) as Record<string, unknown>[]) ?? [];
  const prices = offers.map((x) => Number(x.price ?? x.lowPrice)).filter((v) => v > 0);
  const ldImg = ld ? (Array.isArray(ld.image) ? ld.image[0] : ld.image) : null;
  const h1 = clean((html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "").replace(/<[^>]+>/g, " "));
  const og = meta(html, "og:image", "twitter:image") || (typeof ldImg === "string" ? ldImg : "");
  // sans og:image : l'image dont le texte « alt » ressemble au nom de la page
  const t = title(html);
  const alt = !og
    ? tags(html, "img")
        .map(attrs)
        .find((a) => a.alt && a.alt.length >= 2 && (t.includes(a.alt) || h1.includes(a.alt)) && !/logo|icon/i.test(a.src ?? ""))
    : undefined;
  const img = og || alt?.["data-src"] || alt?.src || "";
  let image: string | null = null;
  try {
    image = img ? new URL(img, url).href : null;
  } catch {
    image = null;
  }
  return {
    url,
    names: { ld: ld?.name ? clean(String(ld.name)) : "", og: meta(html, "og:title"), h1, title: t },
    image,
    price: prices.length ? Math.min(...prices) : null,
    currency: (offers.find((x) => x.priceCurrency)?.priceCurrency as string) ?? null,
  };
}

const GENERIC = /^(产品详情|商品详情|详情|详情页|产品中心|产品介绍|产品展示|product details?|products?|home|首页|404|页面出错了?|not found|error)$/i;

/** les morceaux d'un titre (« Nom – Marque 官网 ») */
const parts = (t: string) => t.split(/\s+[-|_–—｜·]\s+|[|｜_]|\s*-\s*(?=[^-]*$)/).map((s) => s.trim()).filter(Boolean);

/**
 * Le nom des fiches d'un même modèle : la source (JSON-LD, og:title, h1, <title>) qui donne le plus de noms
 * différents ; les morceaux communs à toutes les fiches (« 公牛集团官网 ») sont retirés.
 */
function names(pages: Page[]): Map<string, string> {
  const out = new Map<string, string>();
  if (!pages.length) return out;
  const common = new Set<string>();
  if (pages.length >= 2) {
    const count = new Map<string, number>();
    pages.forEach((p) => new Set(parts(p.names.title)).forEach((s) => count.set(s, (count.get(s) ?? 0) + 1)));
    count.forEach((n, s) => n >= Math.max(2, pages.length * 0.6) && common.add(s));
  }
  const pick = (p: Page, f: keyof Page["names"]) => {
    const raw = f === "title" ? parts(p.names.title).filter((s) => !common.has(s))[0] ?? "" : (f === "og" ? parts(p.names.og).filter((s) => !common.has(s))[0] ?? p.names.og : p.names[f]);
    const n = raw.replace(/\s+/g, " ").trim().slice(0, 80);
    return n.length >= 2 && !GENERIC.test(n) ? n : "";
  };
  let best: keyof Page["names"] | null = null;
  let bestScore = 0;
  for (const f of ["ld", "og", "h1", "title"] as const) {
    const vals = pages.map((p) => pick(p, f)).filter(Boolean);
    const distinct = new Set(vals).size;
    // un nom identique sur la plupart des fiches est le nom du site, pas du produit
    const score = (pages.length >= 3 && distinct < pages.length * 0.5) || (pages.length >= 2 && distinct === 1) ? 0 : distinct;
    if (score > bestScore) [best, bestScore] = [f, score];
  }
  if (best) pages.forEach((p) => {
    const n = pick(p, best!);
    if (n) out.set(p.url, n);
  });
  return out;
}

/** nom écrit dans l'adresse (« /products/百雀羚多效蛋白修护精华液/ »), seulement s'il dit quelque chose */
function slugName(u: string, loose = false): string {
  let leaf = "";
  try {
    leaf = decodeURIComponent(new URL(u).pathname.replace(/\/+$/, "").split("/").pop() ?? "");
  } catch {
    return "";
  }
  const n = leaf.replace(/\.(html?|php|aspx?|jsp)$/i, "").replace(/[-_+]+/g, " ").replace(/\b\d{4,}\b/g, "").trim();
  const meaningful = (loose && /\p{L}{2}/u.test(n)) || (n.match(/[\p{Script=Han}]/gu)?.length ?? 0) >= 2 || (n.match(/[a-z]{3,}/gi)?.length ?? 0) >= 2;
  return meaningful ? (/[\p{Script=Han}]/u.test(n) ? n : n.replace(/\b\w/g, (c) => c.toUpperCase())).slice(0, 80) : "";
}

/** lit des fiches en parallèle (16 à la fois), seulement le haut de la page, jusqu'à l'heure limite */
async function readAll(urls: string[], deadline: number): Promise<Page[]> {
  const out: Page[] = [];
  let next = 0;
  const worker = async () => {
    while (next < urls.length && Date.now() < deadline - 500) {
      const u = urls[next++];
      const r = await tryFetch(u, { timeoutMs: Math.max(1000, Math.min(5000, deadline - Date.now())), maxBytes: 150_000 });
      if (r && /html/i.test(r.type || "text/html")) out.push(readPage(r.url, text(r)));
    }
  };
  await Promise.all(Array.from({ length: 16 }, worker));
  return out;
}

/* ---------- 4. quels modèles sont des fiches produit ? ---------- */

const Choice = z.object({ product_templates: z.array(z.number()), why: z.string() });

const SYSTEM = `你在帮一个程序识别网站上的"单个产品详情页"。给你一个网站的几组网址模板，每组附两三个页面读到的标题。
请选出：每个页面介绍一件具体产品（或一个具体型号/单品）的模板。
不要选：新闻、文章、门店、活动、视频、招聘、分类/系列列表页、品牌介绍、读不到标题的模板。拿不准就不选。只回答模板编号。`;

async function productGroups(site: URL, gs: Group[], samples: Map<string, Page[]>, deadline: number): Promise<Set<string>> {
  const ok = new Set(gs.filter((g) => g.obvious).map((g) => g.key));
  const unsure = gs.filter((g) => !g.obvious);
  if (!unsure.length) return ok;
  const aiOn = process.env.GUARD !== "0" && !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_BASE_URL);
  if (!aiOn || Date.now() > deadline - 1500) {
    // sans IA : seulement les modèles dont l'adresse dit « produit »
    unsure.filter((g) => PRODUCT_WORD.test(g.key)).forEach((g) => ok.add(g.key));
    return ok;
  }
  const user = `网站：${site.origin}\n` + unsure
    .map((g, i) => {
      const s = (samples.get(g.key) ?? []).map((p) => `   - ${[p.names.ld, p.names.og, p.names.h1, p.names.title].filter(Boolean).join(" / ").slice(0, 160) || "（读不到标题）"}`).join("\n");
      return `${i + 1}. ${g.key}（${g.entries.length} 个网址，例：${new URL(g.entries[0].url).pathname}）\n${s}`;
    })
    .join("\n");
  try {
    const res = await Promise.race([
      new AnthropicLlm().parse({ op: "sitemap.templates", model: CHECK_MODEL, system: SYSTEM, user, schema: Choice, maxTokens: 800, effort: "low" }),
      new Promise<never>((_, no) => setTimeout(() => no(new Error("trop lent")), Math.max(1500, deadline - Date.now()))),
    ]);
    res.data.product_templates.forEach((n) => unsure[n - 1] && ok.add(unsure[n - 1].key));
    console.log(`plan du site ${site.hostname} : fiches produit = ${[...ok].join(", ") || "aucune"} — ${res.data.why} (${(costMicros(res.model, res.inputTokens, res.outputTokens) / 1e6).toFixed(4)} $)`);
  } catch (err) {
    console.warn(`plan du site ${site.hostname} : tri impossible (${err instanceof Error ? err.message : err})`);
    unsure.filter((g) => PRODUCT_WORD.test(g.key)).forEach((g) => ok.add(g.key));
  }
  return ok;
}

/* ---------- l'étape complète ---------- */

/** regroupe des fiches lues par modèle d'adresse */
const byKey = (ps: Page[]) => {
  const m = new Map<string, Page[]>();
  ps.forEach((p) => m.set(template(p.url), [...(m.get(template(p.url)) ?? []), p]));
  return m;
};

/** les produits que le plan du site permet de trouver (liste vide si le site n'en publie pas) */
export async function sitemapProducts(site: URL): Promise<ProductItem[]> {
  const start = Date.now();
  const deadline = start + BUDGET_MS;
  const list = await entries(site, start + 10_000);
  const gs = groups(list);

  if (!gs.length) return [];

  // plan qui donne déjà le nom de chaque fiche (Shopify : <image:title>) : rien à lire
  const needsRead = (g: Group) => g.entries.filter((e) => e.imageTitle).length < g.entries.length * 0.8;
  // 2 fiches lues par modèle : pour que l'IA juge sur pièce, et pour voir si les noms sont dans la page
  const sampled = await readAll(gs.filter(needsRead).flatMap((g) => g.entries.slice(0, 2).map((e) => e.url)), Math.min(deadline, Date.now() + 5000));
  const samples = byKey(sampled);
  // un modèle pas évident dont aucune page ne s'ouvre (pages d'erreur, lenteur) : rien à juger, on l'écarte
  const judged = gs.filter((g) => g.obvious || (samples.get(g.key) ?? []).some((p) => p.names.title || p.names.h1 || p.names.og));
  const chosen = await productGroups(site, judged, samples, Math.min(deadline, Date.now() + 4000));
  const keep = judged.filter((g) => chosen.has(g.key));
  if (!keep.length) return [];

  // fiches affichées en JavaScript (ex. 九阳) : la page lue simplement n'a que le nom du site. Les ouvrir dans le
  // navigateur invisible a été essayé : trop lent et sans résultat ; on laisse ce modèle (le garde-fou prend le relais)
  const plain = keep.filter((g) => needsRead(g) && !((samples.get(g.key)?.length ?? 0) >= 2 && !names(samples.get(g.key)!).size));
  const already = new Set(sampled.map((p) => p.url));
  const queue: string[] = [];
  for (let i = 0; queue.length < READ && plain.some((g) => i < g.entries.length); i++) {
    for (const g of plain) if (g.entries[i] && queue.length < READ && !already.has(g.entries[i].url)) queue.push(g.entries[i].url);
  }
  const read = [...sampled.filter((p) => plain.some((g) => g.key === template(p.url))), ...(await readAll(queue, deadline))];

  const named = new Map<string, string>();
  for (const ps of byKey(read).values()) names(ps).forEach((v, u) => named.set(u, v));

  const pageOf = new Map(read.map((p) => [p.url, p]));
  const items: ProductItem[] = [];
  const seenNames = new Set<string>();
  // le modèle qui a le plus de fiches d'abord (公牛 : les fiches « show-74… » avant les rubriques « /product/… »)
  for (const g of [...keep].sort((a, b) => b.entries.length - a.entries.length)) {
    for (const e of g.entries) {
      const p = pageOf.get(e.url);
      const name = named.get(e.url) || e.imageTitle || slugName(e.url, g.obvious);
      if (!name || seenNames.has(`${g.key}|${name}`)) continue;
      seenNames.add(`${g.key}|${name}`);
      items.push({ name, price: p?.price ?? null, currency: p?.currency ?? null, url: e.url, image: p?.image ?? e.image ?? null });
      if (items.length >= MAX_ITEMS) break;
    }
  }
  console.log(`plan du site ${site.hostname} : ${list.length} adresses, ${keep.length} modèle(s) produit, ${items.length} produits (${((Date.now() - start) / 1000).toFixed(1)} s)`);
  return items;
}
