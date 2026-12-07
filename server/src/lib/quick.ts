// Lecture rapide d'un site (quelques secondes) : nom, description, logo, nombre de produits,
// fourchette de prix, rubriques, ville et pays, quelques produits avec leur prix.
// C'est ce qui remplit l'« affiche » montrée tout de suite.

import type { CompanyLocation, ProductItem, QuickProfile } from "../../../shared/types.js";
import { chinaLocation, chinaShopProducts, keywordCategories } from "./chinaSite.ts";
import { fetchPublic, tryFetch } from "./fetchPage.js";
import { attrs, clean, jsonLd, links, meta, tags, title, typeOf, visibleText } from "./html.js";

export interface QuickResult {
  quick: QuickProfile;
  logo: { body: Buffer; type: string } | null;
  html: string;
}

export const PRODUCT_PATH = /\/(products?|item|items|goods|p|shop\/[^/]+|produits?|detail)\/[^/?#]+/i;

/** nom du site : og:site_name, application-name, sinon le début du <title>, sinon le domaine */
function siteName(html: string, url: URL) {
  const fromMeta = meta(html, "og:site_name", "application-name");
  if (fromMeta) return fromMeta.slice(0, 60);
  const t = title(html).split(/\s+[|–—\-·:]\s+|｜|_/)[0]?.trim();
  if (t && t.length <= 40) return t;
  const base = url.hostname.replace(/^www\./, "").split(".")[0] ?? url.hostname;
  return base.length <= 4 ? base.toUpperCase() : base.charAt(0).toUpperCase() + base.slice(1);
}

/** adresses de logo possibles, de la plus sûre à la moins sûre */
function logoCandidates(html: string, base: string, ld: Record<string, unknown>[]) {
  const out: string[] = [];
  const abs = (u: string | undefined) => {
    if (!u) return;
    try {
      out.push(new URL(u, base).href);
    } catch {
      // adresse invalide
    }
  };
  for (const o of ld) {
    if (typeOf(o).some((t) => /Organization|Brand|Store/i.test(t))) {
      const l = o.logo;
      abs(typeof l === "string" ? l : (l as { url?: string } | undefined)?.url);
    }
  }
  for (const tag of tags(html, "img")) {
    const a = attrs(tag);
    const hay = `${a.class ?? ""} ${a.id ?? ""} ${a.alt ?? ""} ${a.src ?? ""}`.toLowerCase();
    if (/logo/.test(hay)) abs(a.src ?? a["data-src"]);
  }
  const icons = tags(html, "link")
    .map(attrs)
    .filter((a) => /icon/i.test(a.rel ?? "") && a.href)
    .sort((x, y) => {
      const size = (a: Record<string, string>) => (/apple-touch/i.test(a.rel ?? "") ? 180 : Number((a.sizes ?? "0").split("x")[0]) || 16);
      return size(y) - size(x);
    });
  icons.forEach((a) => abs(a.href));
  abs("/apple-touch-icon.png");
  abs("/favicon.ico");
  return [...new Set(out)];
}

async function fetchLogo(candidates: string[]) {
  for (const u of candidates.slice(0, 6)) {
    const r = await tryFetch(u, { timeoutMs: 4000, maxBytes: 1_500_000, accept: "image/*" });
    if (!r || r.body.length < 100) continue;
    const type = r.type.split(";")[0].trim() || (u.endsWith(".svg") ? "image/svg+xml" : "");
    if (!/^image\//.test(type) || type === "image/svg+xml") {
      // le SVG peut contenir du script : on ne le garde que s'il n'en contient pas
      if (type !== "image/svg+xml" || /<script|on\w+\s*=/i.test(r.body.toString("utf8"))) continue;
    }
    return { body: r.body, type };
  }
  return null;
}

/** nombre de produits : boutique Shopify, plan du site, données structurées, ou liens de la page */
async function countProducts(html: string, url: URL, ld: Record<string, unknown>[]): Promise<QuickProfile["products"]> {
  const shopify = /cdn\.shopify\.com|Shopify\.theme/i.test(html);
  if (shopify) {
    let total = 0;
    for (let page = 1; page <= 4; page++) {
      const r = await tryFetch(new URL(`/products.json?limit=250&page=${page}`, url).href, { timeoutMs: 4000, accept: "application/json" });
      if (!r) break;
      try {
        const n = (JSON.parse(r.body.toString("utf8")) as { products?: unknown[] }).products?.length ?? 0;
        total += n;
        if (n < 250) break;
      } catch {
        break;
      }
    }
    if (total) return { count: total, source: "shopify", approx: total >= 1000 };
  }

  // plan du site : on compte les adresses qui ressemblent à des fiches produit
  const sm = await tryFetch(new URL("/sitemap.xml", url).href, { timeoutMs: 4000, accept: "application/xml,text/xml" });
  if (sm) {
    const xml = sm.body.toString("utf8");
    const locs = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]);
    let products = locs.filter((l) => PRODUCT_PATH.test(l)).length;
    // index de plans : on ouvre le premier plan « produits »
    const sub = locs.find((l) => /product/i.test(l) && /\.xml/i.test(l));
    if (!products && sub) {
      const r = await tryFetch(sub, { timeoutMs: 4000, accept: "application/xml,text/xml" });
      if (r) products = [...r.body.toString("utf8").matchAll(/<loc>/gi)].length;
    }
    if (products) return { count: products, source: "sitemap", approx: false };
  }

  const list = ld.find((o) => typeOf(o).includes("ItemList"));
  const listed = list ? Number(list.numberOfItems) || (Array.isArray(list.itemListElement) ? list.itemListElement.length : 0) : 0;
  const ldProducts = ld.filter((o) => typeOf(o).includes("Product")).length;
  if (listed || ldProducts > 1) return { count: Math.max(listed, ldProducts), source: "jsonld", approx: true };

  const own = links(html, url.href).filter((l) => new URL(l.href).hostname === url.hostname && PRODUCT_PATH.test(new URL(l.href).pathname));
  const unique = new Set(own.map((l) => new URL(l.href).pathname)).size;
  if (unique) return { count: unique, source: "links", approx: true };
  return { count: null, source: null, approx: false };
}

/** fourchette de prix : offres des données structurées, sinon prix écrits dans la page */
function priceRange(html: string, ld: Record<string, unknown>[]): QuickProfile["prices"] {
  const found: { v: number; c: string }[] = [];
  const offer = (o: unknown) => {
    for (const x of [o].flat()) {
      if (!x || typeof x !== "object") continue;
      const r = x as Record<string, unknown>;
      const v = Number(r.price ?? r.lowPrice);
      if (v > 0) found.push({ v, c: String(r.priceCurrency ?? "") });
      if (r.highPrice) found.push({ v: Number(r.highPrice), c: String(r.priceCurrency ?? "") });
    }
  };
  ld.filter((o) => typeOf(o).includes("Product")).forEach((p) => offer(p.offers));
  if (!found.length) {
    const text = visibleText(html);
    const sym: Record<string, string> = { "¥": "CNY", "￥": "CNY", $: "USD", "€": "EUR", "£": "GBP" };
    for (const m of text.matchAll(/([¥￥$€£])\s?(\d{1,3}(?:[,.\s]\d{3})*(?:[.,]\d{1,2})?)/g)) {
      const v = Number(m[2].replace(/[,\s](?=\d{3})/g, "").replace(",", "."));
      if (v > 0 && v < 1_000_000) found.push({ v, c: sym[m[1]] });
    }
    for (const m of text.matchAll(/(\d{1,3}(?:[\s.]\d{3})*(?:,\d{1,2})?)\s?€/g)) {
      const v = Number(m[1].replace(/[\s.](?=\d{3})/g, "").replace(",", "."));
      if (v > 0 && v < 1_000_000) found.push({ v, c: "EUR" });
    }
  }
  if (!found.length) return null;
  // la devise la plus fréquente
  const counts = new Map<string, number>();
  found.forEach((f) => counts.set(f.c, (counts.get(f.c) ?? 0) + 1));
  const currency = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0] || "CNY";
  const vals = found.filter((f) => (f.c || "CNY") === currency).map((f) => f.v).sort((a, b) => a - b);
  // on écarte les extrêmes (frais de port, prix barrés aberrants)
  const lo = vals[Math.floor(vals.length * 0.05)];
  const hi = vals[Math.min(vals.length - 1, Math.ceil(vals.length * 0.95) - 1)];
  return { min: lo, max: hi, currency };
}

/* ---------- ville et pays ---------- */

/** pays : codes et noms anglais → nom chinois */
const COUNTRIES: Record<string, string> = {
  cn: "中国", china: "中国", "people's republic of china": "中国", hk: "中国香港", "hong kong": "中国香港", mo: "中国澳门", macau: "中国澳门", macao: "中国澳门",
  tw: "中国台湾", taiwan: "中国台湾", us: "美国", usa: "美国", "united states": "美国", "united states of america": "美国", gb: "英国", uk: "英国",
  "united kingdom": "英国", de: "德国", germany: "德国", deutschland: "德国", fr: "法国", france: "法国", jp: "日本", japan: "日本", kr: "韩国",
  korea: "韩国", "south korea": "韩国", sg: "新加坡", singapore: "新加坡", in: "印度", india: "印度", it: "意大利", italy: "意大利", es: "西班牙",
  spain: "西班牙", nl: "荷兰", netherlands: "荷兰", ca: "加拿大", canada: "加拿大", au: "澳大利亚", australia: "澳大利亚", vn: "越南", vietnam: "越南",
  th: "泰国", thailand: "泰国", my: "马来西亚", malaysia: "马来西亚", id: "印度尼西亚", indonesia: "印度尼西亚", ae: "阿联酋", ch: "瑞士", se: "瑞典",
};
const countryName = (v: string) => COUNTRIES[v.trim().toLowerCase()] ?? (/[一-鿿]/.test(v) ? v.trim() : null);

/** grandes villes (chinois et transcription) : on les cherche dans le texte du site */
const CITIES: [string, string, RegExp][] = [
  ["深圳", "中国", /深圳|shenzhen/i], ["广州", "中国", /广州|guangzhou/i], ["东莞", "中国", /东莞|dongguan/i], ["佛山", "中国", /佛山|foshan/i],
  ["珠海", "中国", /珠海|zhuhai/i], ["中山", "中国", /中山市|zhongshan/i], ["惠州", "中国", /惠州|huizhou/i], ["江门", "中国", /江门|jiangmen/i],
  ["肇庆", "中国", /肇庆|zhaoqing/i], ["香港", "中国香港", /香港|hong kong/i], ["澳门", "中国澳门", /澳门|macau|macao/i], ["上海", "中国", /上海|shanghai/i],
  ["北京", "中国", /北京|beijing/i], ["杭州", "中国", /杭州|hangzhou/i], ["宁波", "中国", /宁波|ningbo/i], ["义乌", "中国", /义乌|yiwu/i],
  ["厦门", "中国", /厦门|xiamen/i], ["苏州", "中国", /苏州|suzhou/i], ["成都", "中国", /成都|chengdu/i], ["武汉", "中国", /武汉|wuhan/i],
];

/** ville et pays : données structurées (adresse), sinon le texte de la page (« 地址 »…), sinon le domaine */
function findLocation(rawHtml: string, url: URL, ld: Record<string, unknown>[]): CompanyLocation {
  // on retire les sélecteurs de pays / langue (« 中國香港 · 繁體中文 »…) : ils ne disent pas où est l'entreprise
  const html = rawHtml.replace(/<(\w+)\b[^>]*\b(class|id)="[^"]*(country|region|locale|language|lang-|i18n)[^"]*"[^>]*>[\s\S]*?<\/\1>/gi, "")
  // 1. données structurées : Organization / LocalBusiness → address
  for (const o of ld) {
    const addr = (o.address ?? (o.location as Record<string, unknown> | undefined)?.address) as Record<string, unknown> | string | undefined
    if (!addr) continue;
    if (typeof addr === "string") {
      const c = CITIES.find(([, , re]) => re.test(addr));
      if (c) return { city: c[0], country: c[1], source: "jsonld" };
      continue;
    }
    const city = String(addr.addressLocality ?? addr.addressRegion ?? "").trim() || null;
    const rawCountry = addr.addressCountry;
    const country = rawCountry ? countryName(typeof rawCountry === "string" ? rawCountry : String((rawCountry as { name?: unknown }).name ?? "")) : null;
    const known = city ? CITIES.find(([, , re]) => re.test(city)) : undefined;
    if (city || country) return { city: known?.[0] ?? city, country: country ?? known?.[1] ?? null, source: "jsonld" };
  }
  const text = visibleText(html);
  // 2. site chinois : 公安备案, nom légal, indicatif téléphonique (chinaSite.ts) ; seulement pour une page
  // vraiment en chinois (un « Tel: 020… » londonien n'est pas Guangzhou)
  const china = (text.match(/[一-鿿]/g) ?? []).length >= 80 ? chinaLocation(rawHtml, text) : null;
  if (china && !china.how.startsWith("ICP")) return { city: china.city, country: "中国", source: "page" };
  // 3. le texte : d'abord autour de « 地址 / Address / 总部 », puis le bas de page, puis toute la page
  const near = [...text.matchAll(/(地址|总部|公司地址|address|headquarter[s]?|located in)[:：\s]{0,3}(.{0,60})/gi)].map((m) => m[2]).join(" ");
  const footer = visibleText(html.match(/<footer\b[\s\S]*?<\/footer>/i)?.[0] ?? "");
  // le nom officiel contient souvent la ville (« 珠海格力电器股份有限公司 »), comme la ligne © du bas de page
  const named = `${title(html)} ${meta(html, "og:site_name", "application-name") ?? ""} ${text.match(/(©|copyright)[^\n]{0,80}/i)?.[0] ?? ""}`
  // une zone qui cite plusieurs villes (choix de région, liste de magasins) ne dit pas où est l'entreprise
  for (const zone of [near, footer, named]) {
    const hits = CITIES.filter(([, , re]) => re.test(zone));
    if (hits.length === 1) return { city: hits[0][0], country: hits[0][1], source: "page" };
  }
  // une ville citée plusieurs fois dans la page
  const counted = CITIES.map((c) => [c, (text.match(new RegExp(c[2].source, "gi")) ?? []).length] as const).sort((x, y) => y[1] - x[1])[0]
  const others = CITIES.filter(([, , re]) => re.test(text)).length
  if (counted && counted[1] >= 3 && others <= 2) return { city: counted[0][0], country: counted[0][1], source: "page" };
  // 4. ICP : la province seulement, faute de mieux
  if (china) return { city: china.city, country: "中国", source: "page" };
  // 5. le domaine (.cn, .de…) ou la langue de la page
  const tld = url.hostname.split(".").pop() ?? "";
  const byTld = tld.length === 2 ? countryName(tld === "uk" ? "gb" : tld) : null;
  if (byTld) return { city: null, country: byTld, source: "domain" };
  const lang = (attrs(tags(html, "html")[0] ?? "").lang ?? "").toLowerCase();
  if (/^zh(-cn|-hans)?$/.test(lang)) return { city: null, country: "中国", source: "domain" };
  return { city: null, country: null, source: null };
}

/** grandes villes étrangères : nom chinois */
const WORLD_CITIES: Record<string, string> = {
  paris: "巴黎", london: "伦敦", "new york": "纽约", "los angeles": "洛杉矶", "san francisco": "旧金山", berlin: "柏林", munich: "慕尼黑",
  hamburg: "汉堡", tokyo: "东京", osaka: "大阪", seoul: "首尔", milan: "米兰", milano: "米兰", rome: "罗马", madrid: "马德里", barcelona: "巴塞罗那",
  amsterdam: "阿姆斯特丹", sydney: "悉尼", melbourne: "墨尔本", toronto: "多伦多", vancouver: "温哥华", singapore: "新加坡", lyon: "里昂",
  marseille: "马赛", stockholm: "斯德哥尔摩", copenhagen: "哥本哈根", zurich: "苏黎世", dubai: "迪拜", chicago: "芝加哥", seattle: "西雅图", austin: "奥斯汀",
};

/** langue du site → pays probable (seulement quand la langue le dit assez clairement) */
const LANG_COUNTRY: Record<string, string> = {
  fr: "法国", de: "德国", ja: "日本", ko: "韩国", it: "意大利", es: "西班牙", nl: "荷兰", sv: "瑞典", da: "丹麦", pl: "波兰", vi: "越南", th: "泰国",
  "en-gb": "英国", "en-us": "美国", "en-au": "澳大利亚", "en-ca": "加拿大", "zh-hk": "中国香港", "zh-tw": "中国台湾", "zh-cn": "中国", zh: "中国",
};
const CURRENCY_COUNTRY: Record<string, string> = { CNY: "中国", HKD: "中国香港", TWD: "中国台湾", GBP: "英国", JPY: "日本", KRW: "韩国", AUD: "澳大利亚", CAD: "加拿大", CHF: "瑞士", SEK: "瑞典", USD: "美国" };

/** « PARIS 13 » → « 巴黎 » ; « Beverly Hills » reste tel quel */
function cityName(raw: string): string | null {
  const c = raw.replace(/\b(cedex|arrondissement)\b/gi, "").replace(/\d+/g, "").replace(/\s+/g, " ").trim();
  if (!c) return null;
  const known = CITIES.find(([, , re]) => re.test(c));
  if (known) return known[0];
  return WORLD_CITIES[c.toLowerCase()] ?? (/[一-鿿]/.test(c) ? c : c.toLowerCase().replace(/\b\w/g, (x) => x.toUpperCase()));
}

/**
 * Complète la ville et le pays : une boutique Shopify publie son adresse (/meta.json) ;
 * sinon on garde au moins un pays, deviné par la langue du site ou sa devise.
 */
async function betterLocation(found: CompanyLocation, html: string, url: URL, currency: string | null): Promise<CompanyLocation> {
  if (found.city && found.country) return found;
  if (/cdn\.shopify\.com|Shopify\.theme|\/cdn\/shop\//i.test(html)) {
    const r = await tryFetch(new URL("/meta.json", url).href, { timeoutMs: 4000, accept: "application/json" });
    try {
      const m = r ? (JSON.parse(r.body.toString("utf8")) as { city?: string; country?: string; province?: string }) : null;
      const city = m?.city ? cityName(m.city) : null;
      const country = m?.country ? countryName(m.country) : null;
      if (city || country) return { city: found.city ?? city, country: found.country ?? country, source: "shop" };
    } catch {
      // pas d'adresse publiée
    }
  }
  if (found.country) return found;
  const lang = (attrs(tags(html, "html")[0] ?? "").lang ?? "").toLowerCase();
  const byLang = LANG_COUNTRY[lang] ?? LANG_COUNTRY[lang.slice(0, 2)];
  if (byLang) return { city: found.city, country: byLang, source: found.source ?? "domain" };
  const byCur = currency ? CURRENCY_COUNTRY[currency] : undefined;
  if (byCur) return { city: found.city, country: byCur, source: found.source ?? "domain" };
  return found;
}

/* ---------- quelques produits avec leur prix ---------- */

const absUrl = (u: unknown, base: string) => {
  if (typeof u !== "string" || !u) return null;
  try {
    return new URL(u.startsWith("//") ? `https:${u}` : u, base).href;
  } catch {
    return null;
  }
};

/** quelques produits : catalogue Shopify, sinon données structurées, sinon liens « produit » de la page */
async function listProducts(html: string, url: URL, ld: Record<string, unknown>[], currency: string | null): Promise<ProductItem[]> {
  // Shopify : le catalogue public donne nom, prix, image et adresse de chaque produit
  if (/cdn\.shopify\.com|Shopify\.theme/i.test(html)) {
    const r = await tryFetch(new URL("/products.json?limit=12", url).href, { timeoutMs: 4000, accept: "application/json" });
    try {
      const shopCur = html.match(/Shopify\.currency\s*=\s*\{[^}]*"active"\s*:\s*"([A-Z]{3})"/)?.[1] ?? meta(html, "og:price:currency") ?? currency;
      const items = r
        ? ((JSON.parse(r.body.toString("utf8")) as { products?: { title?: string; handle?: string; variants?: { price?: string }[]; images?: { src?: string }[] }[] }).products ?? [])
        : [];
      const out = items
        .filter((p) => p.title)
        .map((p) => {
          const prices = (p.variants ?? []).map((v) => Number(v.price)).filter((v) => v > 0);
          return {
            name: String(p.title).slice(0, 80),
            price: prices.length ? Math.min(...prices) : null,
            currency: shopCur || null,
            url: p.handle ? new URL(`/products/${p.handle}`, url).href : null,
            image: absUrl(p.images?.[0]?.src, url.href),
          };
        });
      if (out.length) return out.slice(0, 12);
    } catch {
      // catalogue illisible : on passe à la suite
    }
  }
  // données structurées : chaque Product avec son offre
  const fromLd: ProductItem[] = [];
  const pushLd = (o: Record<string, unknown>) => {
    if (!typeOf(o).includes("Product") || !o.name) return;
    const offers = [o.offers].flat().filter(Boolean) as Record<string, unknown>[];
    const prices = offers.map((x) => Number(x.price ?? x.lowPrice)).filter((v) => v > 0);
    const img = Array.isArray(o.image) ? o.image[0] : typeof o.image === "object" && o.image ? (o.image as { url?: unknown }).url : o.image;
    fromLd.push({
      name: String(o.name).slice(0, 80),
      price: prices.length ? Math.min(...prices) : null,
      currency: offers.map((x) => x.priceCurrency).find(Boolean) ? String(offers.map((x) => x.priceCurrency).find(Boolean)) : currency,
      url: absUrl(o.url, url.href),
      image: absUrl(img, url.href),
    });
  };
  for (const o of ld) {
    pushLd(o);
    // listes de produits : ItemList → itemListElement → item
    for (const el of [o.itemListElement].flat().filter(Boolean) as Record<string, unknown>[]) pushLd((el.item as Record<string, unknown>) ?? el);
  }
  if (fromLd.length) return fromLd.slice(0, 12);
  // sinon : les cartes « produit » de la page. Pour chaque lien vers une fiche produit, on lit autour
  // (la carte) : le nom (texte, alt de l'image, titre), le prix et l'image les plus proches.
  const cards = productCards(html, url, currency);
  if (cards.length) return cards;
  // site chinois : les fiches de sa boutique 天猫 / 京东 / 淘宝
  return chinaShopProducts(html, url.href).map((p) => ({ name: p.name, price: null, currency, url: p.url, image: null }));
}

const CTA = /^(buy|buy now|shop|shop now|add to cart|add to bag|quick (buy|view|shop|add)|learn more|more|details|view|see more|acheter|achat express|ajouter au panier|découvrir|en savoir plus|kaufen|jetzt kaufen|mehr|购买|立即购买|快速购买|立即选购|了解更多|查看详情|详情|加入购物车|去购买|立即抢购)$/i;
const SYM: Record<string, string> = { "¥": "CNY", "￥": "CNY", $: "USD", "€": "EUR", "£": "GBP", "HK$": "HKD", "US$": "USD" };

export function productCards(html: string, url: URL, currency: string | null, limit = 12): ProductItem[] {
  const byPath = new Map<string, ProductItem>();
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]{0,2000}?)<\/a>/gi)) {
    const a = attrs(`<a ${m[1]}>`);
    const href = absUrl(a.href, url.href);
    if (!href) continue;
    const u = new URL(href);
    if (u.hostname.replace(/^www\./, "") !== url.hostname.replace(/^www\./, "") || !PRODUCT_PATH.test(u.pathname)) continue;
    const inner = m[2];
    const img = tags(inner, "img").map(attrs)[0];
    const text = clean(visibleText(inner)).replace(/\s+/g, " ").trim();
    const nameCands = [a["aria-label"], a.title, text, img?.alt].map((x) => (x ?? "").trim()).filter((x) => x.length >= 2 && x.length <= 80 && !CTA.test(x) && !/^[\d\s.,¥￥$€£]+$/.test(x));
    // la carte : un peu avant et après le lien
    const at = m.index ?? 0;
    const card = html.slice(Math.max(0, at - 400), at + m[0].length + 900);
    const pm = visibleText(card).match(/(HK\$|US\$|[¥￥$€£])\s?(\d{1,3}(?:[,\s]\d{3})*(?:\.\d{1,2})?)|(\d{1,3}(?:[\s.]\d{3})*(?:,\d{1,2})?)\s?€/);
    const price = pm ? Number((pm[2] ?? pm[3]).replace(/[,\s](?=\d{3})/g, "").replace(/\.(?=\d{3})/g, "").replace(",", ".")) : null;
    const cardImg = img ?? tags(card, "img").map(attrs)[0];
    const image = absUrl(cardImg?.src ?? cardImg?.["data-src"] ?? cardImg?.srcset?.split(/[\s,]/)[0], url.href);
    const prev = byPath.get(u.pathname) ?? { name: "", price: null, currency: null, url: href, image: null };
    byPath.set(u.pathname, {
      name: prev.name || nameCands[0] || "",
      price: prev.price ?? (price && price > 0 && price < 1_000_000 ? price : null),
      currency: prev.currency ?? (pm ? (pm[1] ? SYM[pm[1]] ?? currency : "EUR") : null),
      url: href,
      image: prev.image ?? image,
    });
  }
  const all = [...byPath.values()].filter((p) => p.name)
  // d'abord ceux qui ont un prix, puis une image
  return all.sort((x, y) => Number(!!y.price) - Number(!!x.price) || Number(!!y.image) - Number(!!x.image)).slice(0, limit);
}

/** rubriques du menu principal */
function categories(html: string, base: string) {
  const nav = html.match(/<(nav|header)\b[\s\S]*?<\/\1>/i)?.[0] ?? "";
  const skip = /^(home|首页|login|登录|注册|sign|account|cart|购物车|search|搜索|menu|菜单|contact|联系|en|中文|english|\W+)$/i;
  const names = links(nav, base)
    .map((l) => l.text)
    .filter((t) => t && t.length >= 2 && t.length <= 14 && !skip.test(t));
  const fromNav = [...new Set(names)].slice(0, 6);
  // menu vide ou illisible (souvent sur les sites chinois) : les mots-clés de la page
  return fromNav.length ? fromNav : keywordCategories(html);
}

export async function quickProfile(rawUrl: string): Promise<QuickResult> {
  const page = await fetchPublic(rawUrl, { timeoutMs: 9000 });
  if (page.status >= 400) throw new Error(`le site a répondu ${page.status}`);
  const html = page.body.toString("utf8");
  const url = new URL(page.url);
  const ld = jsonLd(html);

  const description =
    meta(html, "description", "og:description", "twitter:description") ||
    (visibleText(html).split(/\n|(?<=[。.!?！？])\s/).find((s) => s.length > 40) ?? "").slice(0, 240);

  const prices = priceRange(html, ld);
  const [logo, products, productList] = await Promise.all([
    fetchLogo(logoCandidates(html, url.href, ld)),
    countProducts(html, url, ld),
    listProducts(html, url, ld, prices?.currency ?? null),
  ]);

  return {
    html,
    logo,
    quick: {
      url: url.href,
      name: siteName(html, url),
      description: clean(description).slice(0, 300),
      hasLogo: !!logo,
      language: attrs(tags(html, "html")[0] ?? "").lang ?? null,
      products,
      prices,
      categories: categories(html, url.href),
      location: await betterLocation(findLocation(html, url, ld), html, url, prices?.currency ?? null),
      productList,
    },
  };
}
