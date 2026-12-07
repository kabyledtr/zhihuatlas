// Le catalogue complet d'un site : tous les articles qu'on peut trouver, pour que la personne choisisse
// ceux à analyser en détail (page « 这是你的企业吗 ? » puis « 企业档案 »).
//
// Sources, de la plus riche à la plus pauvre (on fusionne par adresse) :
// 1. catalogues publics des boutiques : Shopify (/products.json), WooCommerce (/wp-json/wc/store) ;
// 2. plan du site (sitemap.ts) : les fiches produit qu'il publie, lues (nom, photo) ;
// 3. données structurées (JSON-LD) de l'accueil et de quelques pages « collection » ;
// 4. cartes produit de ces pages (nom, prix, image lus autour de chaque lien).
//    Si une page arrive presque vide (produits affichés en JavaScript), on l'ouvre dans un navigateur
//    invisible (render.ts) pour la lire une fois remplie.
// Résultat gardé dans server/data/companies/<id>.catalog.json (un jour).

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Catalog, ProductItem } from "../../../shared/types.js";
import { tryFetch } from "./fetchPage.js";
import { jsonLd, links, typeOf } from "./html.js";
import { PRODUCT_PATH, productCards } from "./quick.js";
import { siteOffer } from "./plans.js";
import { renderPage } from "./render.js";
import { checkSite, realItems, rescueSite, type SiteReading } from "./guard.ts";
import { sitemapProducts } from "./sitemap.ts";

/** textes de boutons, pas des noms de produits */
const CTA = /^(achat express|quick (buy|view|shop|add)|add to (cart|bag)|buy now|shop now|acheter|ajouter au panier|在线购买|快速购买|立即购买|立即选购|加入购物车|选购)$/i;

const DIR = fileURLToPath(new URL("../../data/companies/", import.meta.url));
const MAX = 300;
const DAY = 24 * 3600 * 1000;

/** la devise de la boutique Shopify (le panier vide la donne), sinon null */
async function shopCurrency(site: URL): Promise<string | null> {
  const r = await tryFetch(new URL("/cart.js", site).href, { timeoutMs: 5000, accept: "application/json" });
  try {
    const c = r ? (JSON.parse(r.body.toString("utf8")) as { currency?: string }).currency : null;
    return typeof c === "string" && /^[A-Z]{3}$/.test(c) ? c : null;
  } catch {
    return null;
  }
}

export async function shopify(site: URL): Promise<ProductItem[]> {
  const out: ProductItem[] = [];
  let currency: string | null | undefined;
  for (let page = 1; page <= 2; page++) {
    // Shopify refuse parfois des demandes trop rapprochées : on réessaie (deux chemins, trois essais)
    const paths = [`/products.json?limit=250&page=${page}`, `/collections/all/products.json?limit=250&page=${page}`];
    let r: Awaited<ReturnType<typeof tryFetch>> = null;
    for (let attempt = 0; attempt < (page === 1 ? 3 : 1) && !r; attempt++) {
      if (attempt) await new Promise((ok) => setTimeout(ok, attempt * 1500));
      r = await tryFetch(new URL(paths[attempt % 2], site).href, { timeoutMs: 8000, maxBytes: 6_000_000, accept: "application/json" });
    }
    if (!r) break;
    try {
      const ps = (JSON.parse(r.body.toString("utf8")) as { products?: { title?: string; handle?: string; variants?: { price?: string }[]; images?: { src?: string }[] }[] }).products ?? [];
      if (ps.length && currency === undefined) currency = await shopCurrency(site);
      for (const p of ps) {
        if (!p.title || !p.handle) continue;
        const prices = (p.variants ?? []).map((v) => Number(v.price)).filter((v) => v > 0);
        out.push({
          name: p.title.slice(0, 80),
          price: prices.length ? Math.min(...prices) : null,
          currency: currency ?? null,
          url: new URL(`/products/${p.handle}`, site).href,
          image: p.images?.[0]?.src ? new URL(p.images[0].src.startsWith("//") ? `https:${p.images[0].src}` : p.images[0].src, site).href : null,
        });
      }
      if (ps.length < 250) break;
    } catch {
      break;
    }
  }
  return out;
}

/** WooCommerce (très répandu sur WordPress) : le catalogue public de la boutique */
async function woocommerce(site: URL): Promise<ProductItem[]> {
  const out: ProductItem[] = [];
  for (let page = 1; page <= 3; page++) {
    const r = await tryFetch(new URL(`/wp-json/wc/store/v1/products?per_page=100&page=${page}`, site).href, { timeoutMs: 6000, accept: "application/json" });
    if (!r) break;
    try {
      const ps = JSON.parse(r.body.toString("utf8")) as { name?: string; permalink?: string; images?: { src?: string }[]; prices?: { price?: string; currency_code?: string; currency_minor_unit?: number } }[];
      if (!Array.isArray(ps)) break;
      for (const p of ps) {
        if (!p.name) continue;
        const minor = p.prices?.currency_minor_unit ?? 2;
        const price = p.prices?.price ? Number(p.prices.price) / 10 ** minor : 0;
        out.push({
          name: p.name.replace(/&#\d+;|&amp;/g, (m) => (m === "&amp;" ? "&" : String.fromCharCode(Number(m.slice(2, -1))))).slice(0, 80),
          price: price > 0 ? price : null,
          currency: p.prices?.currency_code ?? null,
          url: p.permalink ?? null,
          image: p.images?.[0]?.src ?? null,
        });
      }
      if (ps.length < 100) break;
    } catch {
      break;
    }
  }
  return out;
}

/** une page à rouvrir dans le navigateur : presque vide, ou des cartes produit sans aucun prix
 *  (le site les complète en JavaScript) */
const needsRender = (html: string, site: URL) => {
  const cards = productCards(html, site, null, 40);
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, "").replace(/\s+/g, "").length;
  return (cards.length < 3 && text < 3000) || (cards.length >= 3 && !cards.some((c) => c.price));
};

/** la page lue simplement, plus sa version ouverte dans le navigateur invisible si besoin (`render` :
 *  autorisé ou non). On garde les deux : l'une a souvent les noms et photos, l'autre les prix. */
async function readHtml(url: string, site: URL, render: boolean): Promise<string[]> {
  const html = (await tryFetch(url, { timeoutMs: 6000 }))?.body.toString("utf8") ?? "";
  if (!render || (html && !needsRender(html, site))) return [html];
  const rendered = await renderPage(url);
  return rendered ? [html, rendered] : [html];
}

/** l'accueil et quelques pages « collection / boutique » : cartes produit et données structurées */
async function pages(site: URL, home: string): Promise<ProductItem[]> {
  const homeHtmls = await readHtml(home, site, true);
  const homeHtml = homeHtmls[0] || homeHtmls[1] || "";
  const listing = links(homeHtml, home)
    .map((l) => l.href)
    .filter((h) => {
      try {
        const u = new URL(h);
        return u.hostname.replace(/^www\./, "") === site.hostname.replace(/^www\./, "") && /collection|category|categories|shop|catalog|all|products\/?$|产品|商城|分类/i.test(u.pathname) && !PRODUCT_PATH.test(u.pathname);
      } catch {
        return false;
      }
    });
  // navigateur invisible : l'accueil et la première page « collection » seulement (rester rapide)
  const htmls = [...homeHtmls, ...(await Promise.all([...new Set(listing)].slice(0, 5).map((h, i) => readHtml(h, site, i === 0)))).flat()];
  const out: ProductItem[] = [];
  for (const html of htmls) {
    if (!html) continue;
    out.push(...productCards(html, site, null, 200));
    for (const o of jsonLd(html)) {
      const items = [o, ...((([o.itemListElement].flat().filter(Boolean)) as Record<string, unknown>[]).map((e) => (e.item as Record<string, unknown>) ?? e))];
      for (const it of items) {
        if (!typeOf(it).includes("Product") || !it.name) continue;
        const offers = [it.offers].flat().filter(Boolean) as Record<string, unknown>[];
        const prices = offers.map((x) => Number(x.price ?? x.lowPrice)).filter((v) => v > 0);
        const img = Array.isArray(it.image) ? it.image[0] : it.image;
        out.push({
          name: String(it.name).slice(0, 80),
          price: prices.length ? Math.min(...prices) : null,
          currency: (offers.find((x) => x.priceCurrency)?.priceCurrency as string) ?? null,
          url: typeof it.url === "string" ? new URL(it.url, site).href : null,
          image: typeof img === "string" ? new URL(img, site).href : null,
        });
      }
    }
  }
  return out;
}

const VERSION = 12;
/** retire un prix collé au nom (« Relic Duffle Bag 149.90 € + 1 offert » → « Relic Duffle Bag ») */
const noPrice = (n: string) =>
  n
    .replace(/\s*(?:[€$£¥]\s?\d[\d.,\s]*|\d[\d.,]*\s?(?:€|EUR|USD|\$|£|元|円))(?:\s*\+.*)?$/i, "")
    .trim() || n;
const REGION = /\/products\/(kr|jp|th|vn|sa|ae|my|id|ph|tw|hk|sg|de|fr|es|it|nl|pl|uk|au|ca|mx|br|tr|ru)-/i;

/** ce qu'on sait déjà de l'entreprise (pour que le garde-fou juge le catalogue) */
export type CatalogHint = Omit<SiteReading, "website" | "items">;

const building = new Map<string, Promise<Catalog>>();

/** tous les articles du site (gardés un jour) ; deux demandes en même temps partagent la même lecture */
export function getCatalog(id: string, website: string, currency: string | null, hint?: CatalogHint): Promise<Catalog> {
  let p = building.get(id);
  if (!p) {
    p = readCatalog(id, website, currency, hint).finally(() => building.delete(id));
    building.set(id, p);
  }
  return p;
}

async function readCatalog(id: string, website: string, currency: string | null, hint?: CatalogHint): Promise<Catalog> {
  const file = `${DIR}${id}.catalog.json`;
  try {
    const cached = JSON.parse(await readFile(file, "utf8")) as Catalog & { at: number; v?: number };
    // v : version de la lecture ; une ancienne version (prix moins bien lus) est relue
    if (cached.v === VERSION && Date.now() - cached.at < DAY) return { kind: cached.kind, plans: cached.plans, offer: cached.offer, items: cached.items, sources: cached.sources, truncated: cached.truncated };
  } catch {
    // pas encore de catalogue
  }
  const site = new URL(website);
  // les formules (sites de logiciel / d'abonnement) se cherchent en même temps que les articles
  const offerP = tryFetch(website, { timeoutMs: 7000 })
    .then((r) => siteOffer(site, r?.body.toString("utf8") ?? ""))
    .catch(() => ({ plans: [], text: "", cover: null, name: null }));
  const [shop, woo, maps, found, offer] = await Promise.all([shopify(site), woocommerce(site), sitemapProducts(site), pages(site, website), offerP]);
  const plans = offer.plans;
  const byPath = new Map<string, ProductItem>();
  const officialKeys = new Set<string>();
  // « /collections/sacs/products/relic » et « /products/relic » sont le même article
  const key = (p: ProductItem) => {
    if (!p.url) return `name:${p.name.toLowerCase()}`;
    const path = new URL(p.url).pathname.replace(/\/$/, "").toLowerCase();
    return path.match(/\/products\/[^/]+$/)?.[0] ?? path;
  };
  const add = (p: ProductItem) => {
    if (!p.name) return;
    const k = key(p);
    const prev = byPath.get(k);
    // on complète ce qu'on sait déjà (nom, prix, image), sans écraser
    byPath.set(
      k,
      prev
        ? {
            // le nom du catalogue officiel est gardé ; sinon le plus complet
            name: CTA.test(prev.name) || (!officialKeys.has(k) && !CTA.test(p.name) && p.name.length > prev.name.length) ? p.name : prev.name,
            price: prev.price ?? p.price,
            currency: prev.currency ?? p.currency,
            url: prev.url ?? p.url,
            image: prev.image ?? p.image,
          }
        : p,
    );
  };
  for (const p of [...shop, ...woo]) {
    add(p);
    officialKeys.add(key(p));
  }
  // avec un catalogue officiel (Shopify, WooCommerce), les prix lus dans les pages sont moins sûrs
  // (une note « 4.8 », un nombre d'avis…) : on ne les garde pas
  const official = shop.length + woo.length > 0;
  // des fiches produit lues dans le plan du site (sans boutique officielle) : elles suffisent ; les cartes de
  // l'accueil y ajouteraient des gammes et des rubriques (« 生活电器 », « 爱眼照明 ») qui font rejeter la liste
  const fromMap = !official && maps.length >= 5;
  if (!fromMap) found.forEach((p) => add({ ...p, name: noPrice(p.name), ...(official ? { price: null, currency: null } : {}) }));
  maps.forEach(add);
  let all = [...byPath.values()].filter((p) => !CTA.test(p.name)).map((p) => ({ ...p, currency: p.currency ?? (p.price ? currency : null) }));
  // boutique qui range les catalogues d'autres pays sous des adresses « kr-… », « th-… » (ex. UGREEN) :
  // ces articles ont des prix factices et une autre langue ; on les met à la fin, sans prix
  const regional = (p: ProductItem) => !!p.url && REGION.test(new URL(p.url).pathname);
  if (all.filter(regional).length >= all.length * 0.3) {
    all = [...all.filter((p) => !regional(p)), ...all.filter(regional).map((p) => ({ ...p, price: null, currency: null }))];
  }
  // prix « bouche-trou » : quand une grande partie des articles ont exactement le même prix (ex. 1302 partout),
  // ce n'est pas un vrai prix ; on l'oublie (le prix exact est repris de la fiche produit à l'analyse)
  // (un même prix pour un même modèle en plusieurs couleurs est normal : il faut des produits très différents)
  const priced = all.filter((p) => p.price);
  if (priced.length >= 20) {
    const count = new Map<number, number>();
    priced.forEach((p) => count.set(p.price!, (count.get(p.price!) ?? 0) + 1));
    const [top, n] = [...count.entries()].sort((a, b) => b[1] - a[1])[0]!;
    const kinds = new Set(priced.filter((p) => p.price === top).map((p) => p.name.toLowerCase().split(/\s+/).slice(0, 3).join(" ")));
    if (n / priced.length >= 0.3 && kinds.size >= 12) all.forEach((p) => p.price === top && Object.assign(p, { price: null, currency: null }));
  }
  // d'abord ceux qu'on connaît le mieux (image, prix)
  const score = (p: ProductItem) => Number(!!p.image) + Number(!!p.price) - (regional(p) ? 3 : 0);
  all.sort((a, b) => score(b) - score(a));
  const sources: Catalog["sources"] = [];
  if (shop.length || woo.length) sources.push("shopify");
  if (maps.length) sources.push("sitemap");
  if (found.length && !fromMap) sources.push("pages");
  // quel genre de site ? une boutique, un logiciel vendu en formules, ou les deux
  const pricedItems = all.filter((p) => p.price).length;
  // des fiches produit publiées dans le plan du site : ce sont des articles, pas un logiciel (ex. 全棉时代)
  const kind: Catalog["kind"] = plans.length ? (official || pricedItems >= 3 || maps.length >= 5 ? "mixed" : "software") : all.length ? "shop" : "unknown";
  // un logiciel : ses pages « Product », « Features »… ne sont pas des articles
  if (kind === "software") all = [];
  const cat: Catalog = {
    kind,
    plans,
    ...(plans.length ? { offer: { name: offer.name, cover: offer.cover, pricingText: offer.text } } : {}),
    items: all.slice(0, MAX),
    sources,
    truncated: all.length > MAX,
  };
  await guard(cat, website, hint);
  // une boutique Shopify dont le catalogue n'a pas répondu cette fois : on réessaiera dans 10 minutes
  const missedShop = !official && all.some((p) => p.image?.includes("/cdn/shop/") || p.image?.includes("cdn.shopify.com"));
  const at = missedShop ? Date.now() - DAY + 10 * 60_000 : Date.now();
  await writeFile(file, JSON.stringify({ ...cat, at, v: VERSION }, null, 2)).catch(() => undefined);
  return cat;
}

/**
 * Garde-fou (guard.ts) : une IA relit les articles trouvés ; s'ils sont faux (liens de menu, rien du tout),
 * l'enquêteur va chercher la vraie boutique et ses articles remplacent ceux du script. Les logiciels (formules)
 * ne sont pas concernés.
 */
async function guard(cat: Catalog, website: string, hint?: CatalogHint) {
  if (cat.kind === "software") return;
  const reading: SiteReading = {
    website,
    name: hint?.name ?? new URL(website).hostname,
    description: hint?.description ?? "",
    location: hint?.location ?? null,
    categories: hint?.categories ?? [],
    items: cat.items,
  };
  const v = await checkSite(reading);
  // prix seuls, tailles, mots de menu : jamais montrés comme des articles
  cat.items = realItems(cat.items);
  if (v.products) return;
  const r = await rescueSite(reading, v);
  if (!r?.items.length) {
    // liste jugée fausse et rien de mieux trouvé : aucun article plutôt que des faux (la page propose alors
    // « 导入商品清单 »)
    cat.items = [];
    cat.kind = cat.plans?.length ? "software" : "unknown";
    return;
  }
  cat.items = r.items.slice(0, MAX);
  cat.kind = cat.plans?.length ? "mixed" : "shop";
  if (!cat.sources.includes("pages")) cat.sources.push("pages");
  cat.truncated = r.items.length > MAX;
}

/* ---------- la photo d'un article qui n'en a pas dans le catalogue ---------- */

const imageCache = new Map<string, Promise<string | null>>();

/**
 * Cherche la photo d'un article sur sa propre page : fiche Shopify (« <adresse>.js »), sinon
 * l'image de partage (og:image) ou celle des données structurées. Seulement sur le site de l'entreprise.
 */
export function productImage(website: string, productUrl: string): Promise<string | null> {
  let key: string;
  try {
    const u = new URL(productUrl);
    if (u.hostname.replace(/^www\./, "") !== new URL(website).hostname.replace(/^www\./, "")) return Promise.resolve(null);
    key = u.href;
  } catch {
    return Promise.resolve(null);
  }
  let p = imageCache.get(key);
  if (!p) {
    p = findImage(key).catch(() => null);
    imageCache.set(key, p);
  }
  return p;
}

async function findImage(url: string): Promise<string | null> {
  const abs = (v: unknown) => {
    if (typeof v !== "string" || !v) return null;
    try {
      return new URL(v.startsWith("//") ? `https:${v}` : v, url).href;
    } catch {
      return null;
    }
  };
  // Shopify : la fiche du produit en JSON
  if (/\/products\/[^/]+\/?$/.test(new URL(url).pathname)) {
    const r = await tryFetch(`${url.replace(/\/$/, "")}.js`, { timeoutMs: 5000, accept: "application/json" });
    if (r) {
      try {
        const j = JSON.parse(r.body.toString("utf8")) as { featured_image?: string; images?: string[] };
        const img = abs(j.featured_image ?? j.images?.[0]);
        if (img) return img;
      } catch {
        // pas une boutique Shopify
      }
    }
  }
  const page = await tryFetch(url, { timeoutMs: 6000 });
  if (!page) return null;
  const html = page.body.toString("utf8");
  const og = html.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]*content=["']([^"']+)["']/i)?.[1] ?? html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']og:image["']/i)?.[1];
  if (og) return abs(og.replace(/&amp;/g, "&"));
  const ld = html.match(/"image"\s*:\s*(?:\[\s*)?"([^"]+)"/)?.[1];
  return abs(ld);
}
