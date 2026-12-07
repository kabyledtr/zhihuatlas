// La fiche entreprise (shared/types.ts → CompanyProfile) : tout ce qu'on sait d'une entreprise,
// rangé en rubriques, pour que chacun (cours, WeChat, IA…) puisse le croiser avec ses données.
//
// On garde deux fichiers par entreprise dans server/data/companies/ :
// - <id>.edits.json : ce que la personne a saisi ou validé (la seule chose qu'on « possède ») ;
// - <id>.json       : la fiche complète, reconstruite à chaque lecture à partir de l'analyse du site
//                     (server/data/analyses/<id>.json) et de ces saisies. C'est elle qu'on lit.
// Avec un site, <id> est l'identifiant de l'analyse ; sans site, un identifiant créé ici.

import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { MAX_ANALYZED_PRODUCTS } from "../../../shared/types.js";
import type { Analysis, CompanyProfile, CompanyProfileUpdate, FieldSource, OfferEdit, PositioningEdit, ProductAnalysis, ProductDetail, ProductItem } from "../../../shared/types.js";
import { getCatalog, productImage } from "./catalog.js";
import { analyzeProduct } from "./productDetail.js";
import { analyzeText } from "./deep.js";
import type { Positioning } from "../../../shared/types.js";
import { loadAnalysis } from "./store.js";

const DIR = fileURLToPath(new URL("../../data/companies/", import.meta.url));
const ready = mkdir(DIR, { recursive: true });
const safe = (id: string) => /^[a-f0-9-]{36}$/.test(id);

/** ce que la personne a saisi ou validé */
interface Edits {
  id: string;
  origin: "site" | "form";
  createdAt: string;
  updatedAt: string;
  confirmedAt: string | null;
  name?: string;
  website?: string | null;
  logoUrl?: string | null;
  city?: string | null;
  country?: string | null;
  about?: string;
  markets?: string[];
  documents?: { name: string; size: number; type: string }[];
  offer?: OfferEdit;
  positioning?: PositioningEdit;
}

async function loadEdits(id: string): Promise<Edits | null> {
  try {
    return JSON.parse(await readFile(`${DIR}${id}.edits.json`, "utf8")) as Edits;
  } catch {
    return null;
  }
}

async function saveEdits(e: Edits) {
  await ready;
  await writeFile(`${DIR}${e.id}.edits.json`, JSON.stringify(e, null, 2));
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : undefined);

/** nettoie une modification envoyée par le site (types et longueurs) */
export function cleanUpdate(body: unknown): CompanyProfileUpdate {
  const b = (body ?? {}) as Record<string, unknown>;
  const out: CompanyProfileUpdate = {};
  if (typeof b.name === "string") out.name = str(b.name, 100);
  if (b.website === null || typeof b.website === "string") out.website = b.website === null ? null : str(b.website, 300);
  if (b.logoUrl === null || (typeof b.logoUrl === "string" && /^(https?:\/\/|\/api\/companies\/media\/)/.test(b.logoUrl))) out.logoUrl = b.logoUrl === null ? null : str(b.logoUrl, 300);
  if (b.city === null || typeof b.city === "string") out.city = b.city === null ? null : str(b.city, 40) || null;
  if (b.country === null || typeof b.country === "string") out.country = b.country === null ? null : str(b.country, 40) || null;
  if (typeof b.about === "string") out.about = str(b.about, 4000);
  if (Array.isArray(b.markets) && b.markets.every((m) => typeof m === "string")) out.markets = (b.markets as string[]).slice(0, 30).map((m) => m.slice(0, 40));
  if (Array.isArray(b.documents))
    out.documents = (b.documents as Record<string, unknown>[])
      .filter((d) => d && typeof d.name === "string")
      .slice(0, 20)
      .map((d) => ({ name: String(d.name).slice(0, 200), size: Number(d.size) || 0, type: String(d.type ?? "").slice(0, 100) }));
  // corrections de l'offre : produits, gammes, secteur, rubriques
  const o = (b.offer ?? null) as Record<string, unknown> | null;
  if (o && typeof o === "object") {
    const offer: OfferEdit = {};
    if (o.category === null || typeof o.category === "string") offer.category = o.category === null ? null : str(o.category, 60) || null;
    if (isStrings(o.categories)) offer.categories = strings(o.categories, 12, 30);
    if (o.priceTier === null || TIERS.includes(o.priceTier as string)) offer.priceTier = (o.priceTier ?? null) as OfferEdit["priceTier"];
    if (Array.isArray(o.products))
      offer.products = (o.products as Record<string, unknown>[])
        .filter((p) => p && typeof p.name === "string" && p.name.trim())
        .slice(0, 40)
        .map((p): ProductItem => ({
          name: String(p.name).trim().slice(0, 80),
          price: Number(p.price) > 0 ? Number(p.price) : null,
          currency: typeof p.currency === "string" && p.currency ? p.currency.slice(0, 6) : null,
          url: typeof p.url === "string" && /^https?:\/\//.test(p.url) ? p.url.slice(0, 500) : null,
          image: typeof p.image === "string" && /^https?:\/\//.test(p.image) ? p.image.slice(0, 500) : null,
        }));
    if (Array.isArray(o.productLines))
      offer.productLines = (o.productLines as Record<string, unknown>[])
        .filter((l) => l && typeof l.name === "string" && l.name.trim())
        .slice(0, 12)
        .map((l) => ({ name: String(l.name).trim().slice(0, 40), priceRange: String(l.priceRange ?? "").slice(0, 40), note: String(l.note ?? "").slice(0, 80) }));
    out.offer = offer;
  }
  // corrections du positionnement
  const ps = (b.positioning ?? null) as Record<string, unknown> | null;
  if (ps && typeof ps === "object") {
    const pos: PositioningEdit = {};
    if (typeof ps.summary === "string") pos.summary = str(ps.summary, 1000);
    if (typeof ps.tone === "string") pos.tone = str(ps.tone, 120);
    for (const k of ["targetCustomers", "valueProps", "strengths", "risks", "competitors", "keywords"] as const)
      if (isStrings(ps[k])) pos[k] = strings(ps[k], 15, 120);
    out.positioning = pos;
  }
  if (b.confirm === true) out.confirm = true;
  return out;
}

/** « /collections/x/products/y » et « /products/y » : la même adresse d'article */
const pathKey = (u: string) => {
  try {
    const p = new URL(u).pathname.replace(/\/$/, "").toLowerCase();
    return p.match(/\/products\/[^/]+$/)?.[0] ?? p;
  } catch {
    return u;
  }
};
async function loadCatalogItems(id: string): Promise<ProductItem[]> {
  try {
    return (JSON.parse(await readFile(`${DIR}${id}.catalog.json`, "utf8")) as { items?: ProductItem[] }).items ?? [];
  } catch {
    return [];
  }
}

const TIERS = ["平价", "中端", "中高端", "高端", "未知"];
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
const strings = (v: string[], n: number, max: number) => v.map((x) => x.trim().slice(0, max)).filter(Boolean).slice(0, n);

/** la fiche complète, à partir de l'analyse du site (si elle existe) et des saisies de la personne */
function build(id: string, a: Analysis | null, e: Edits | null, details: ProductAnalysis[], form: FormAnalysis | null = null, docs: StoredDoc[] = [], catalog: ProductItem[] = []): CompanyProfile {
  // le catalogue complet (s'il a été lu) a les prix justes : il corrige ceux de la lecture rapide
  const byPath = new Map(catalog.filter((x) => x.url && x.price).map((x) => [pathKey(x.url!), x]));
  const q = a?.quick;
  // sans site, l'analyse du positionnement se fait sur ce que la personne a écrit et envoyé
  const deep = a?.deep.status === "done" ? a.deep.result : (form?.result ?? null);
  // ce que la page « 这是你的企业吗 ? » a validé (enregistré dans l'analyse) compte comme une saisie
  const confirmed = a?.company ?? null;
  const pick = <T>(user: T | undefined | null, site: T | undefined | null, ai: T | undefined | null, siteSource: FieldSource = "site"): [T | null, FieldSource] =>
    user != null && user !== "" ? [user, "user"] : site != null && site !== "" ? [site, siteSource] : ai != null && ai !== "" ? [ai, "ai"] : [null, null];

  const [name, nameSrc] = pick(e?.name ?? confirmed?.name, q?.name, null);
  const locQuick = q?.location;
  const [city, citySrc] = pick(e?.city ?? confirmed?.city, locQuick?.city, deep?.location?.city, locQuick?.source === "domain" ? "domain" : "site");
  const [country, countrySrc] = pick(e?.country, locQuick?.country, deep?.location?.country, locQuick?.source === "domain" ? "domain" : "site");
  const [about, aboutSrc] = pick(e?.about ?? confirmed?.about, q?.description, deep?.summary);
  const now = new Date().toISOString();
  const eo = e?.offer ?? {};
  const ep = e?.positioning ?? {};
  const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
  const edited = [
    ...Object.keys(eo).map((k) => `offer.${k}`),
    ...Object.keys(ep).map((k) => `positioning.${k}`),
    ...(["name", "website", "city", "country", "about", "markets"] as const).filter((k) => e?.[k] !== undefined).map((k) => (k === "markets" ? "markets.chosen" : `identity.${k}`)),
  ];
  const posBase = deep
    ? {
        summary: deep.summary,
        targetCustomers: deep.targetCustomers,
        valueProps: deep.valueProps,
        tone: deep.tone,
        strengths: deep.strengths,
        risks: deep.risks,
        competitors: deep.competitors,
        keywords: deep.keywords,
      }
    : null;
  const hasPosEdit = Object.keys(ep).length > 0;

  return {
    id,
    schema: 1,
    origin: e?.origin ?? (a ? "site" : "form"),
    createdAt: e?.createdAt ?? a?.createdAt ?? now,
    updatedAt: e?.updatedAt ?? now,
    confirmedAt: e?.confirmedAt ?? (confirmed ? (e?.updatedAt ?? a?.createdAt ?? now) : null),
    identity: {
      name: name ?? "",
      website: e?.website ?? q?.url ?? null,
      logoUrl: e?.logoUrl ?? (q?.hasLogo ? `/api/analyze/${id}/logo` : null),
      city,
      country,
      language: q?.language ?? null,
      about: about ?? "",
    },
    offer: {
      category: has(eo, "category") ? (eo.category ?? null) : deep?.category || null,
      categories: eo.categories ?? q?.categories ?? [],
      productCount: eo.products ? Math.max(eo.products.length, q?.products.count ?? 0) : (q?.products.count ?? null),
      priceRange: q?.prices ?? null,
      priceTier: has(eo, "priceTier") ? (eo.priceTier ?? null) : (deep?.priceTier ?? null),
      // un prix resté collé au nom sur la page (« Relic Duffle Bag 149.90 € + 1 offert ») est retiré
      products: eo.products ?? (q?.productList ?? []).map((x) => ({ ...x, ...(x.url && byPath.get(pathKey(x.url)) ? { price: byPath.get(pathKey(x.url))!.price, currency: byPath.get(pathKey(x.url))!.currency } : {}), name: x.name.replace(/\s*(?:[€$£¥]\s?\d[\d.,\s]*|\d[\d.,]*\s?(?:€|EUR|USD|\$|£|元|円))(?:\s*\+.*)?$/i, "").trim() || x.name })),
      productLines: eo.productLines ?? deep?.productLines ?? [],
    },
    positioning:
      posBase || hasPosEdit
        ? {
            summary: ep.summary ?? posBase?.summary ?? "",
            targetCustomers: ep.targetCustomers ?? posBase?.targetCustomers ?? [],
            valueProps: ep.valueProps ?? posBase?.valueProps ?? [],
            tone: ep.tone ?? posBase?.tone ?? "",
            strengths: ep.strengths ?? posBase?.strengths ?? [],
            risks: ep.risks ?? posBase?.risks ?? [],
            competitors: ep.competitors ?? posBase?.competitors ?? [],
            keywords: ep.keywords ?? posBase?.keywords ?? [],
            engine: a?.deep.engine ?? form?.engine ?? null,
          }
        : null,
    markets: {
      chosen: e?.markets ?? a?.markets ?? [],
      suggestedHome: deep?.homeMarkets ?? [],
      suggestedAbroad: deep?.abroadMarkets ?? [],
    },
    // les documents gardés par le serveur (avec leur texte), puis ceux dont on n'a que le nom
    documents: [...docs, ...(e?.documents ?? []).filter((d) => !docs.some((x) => x.name === d.name))],
    provenance: { name: nameSrc, city: citySrc, country: countrySrc, about: aboutSrc },
    productDetails: details,
    edited,
  };
}

/** lit la fiche (et l'enregistre à jour sur le disque, pour qu'elle soit lisible par tous) */
export async function getCompany(id: string): Promise<CompanyProfile | null> {
  if (!safe(id)) return null;
  const [a, e, details, form, docs, catalog] = await Promise.all([loadAnalysis(id), loadEdits(id), loadDetails(id), loadForm(id), loadDocs(id), loadCatalogItems(id)]);
  if (!a && !e) return null;
  // analyses interrompues (serveur redémarré) : on les relance
  const stale = details.filter((x) => (x.status === "pending" || x.status === "running") && !active.has(`${id}:${x.url ?? x.name}`));
  if (stale.length) void runAnalyses(id, stale);
  const p = build(id, a, e, details, form, docs, catalog);
  await ready;
  await writeFile(`${DIR}${id}.json`, JSON.stringify(p, null, 2));
  return p;
}

// une modification à la fois par entreprise
const queues = new Map<string, Promise<unknown>>();

/** applique une modification (et la validation) ; crée la fiche si besoin */
export function updateCompany(id: string, change: CompanyProfileUpdate, origin: "site" | "form" = "site"): Promise<CompanyProfile | null> {
  const run = (queues.get(id) ?? Promise.resolve()).then(async () => {
    if (!safe(id)) return null;
    const now = new Date().toISOString();
    const e: Edits = (await loadEdits(id)) ?? { id, origin, createdAt: now, updatedAt: now, confirmedAt: null };
    const { confirm, offer, positioning, ...fields } = change;
    for (const [k, v] of Object.entries(fields)) if (v !== undefined) (e as unknown as Record<string, unknown>)[k] = v;
    if (offer) e.offer = { ...e.offer, ...offer };
    if (positioning) e.positioning = { ...e.positioning, ...positioning };
    e.updatedAt = now;
    if (confirm) e.confirmedAt = now;
    await saveEdits(e);
    if (e.origin === "form" && (fields.about !== undefined || fields.name !== undefined)) refreshForm(id);
    return getCompany(id);
  });
  queues.set(id, run.catch(() => undefined));
  return run;
}

/** parcours sans site : une nouvelle fiche à partir du formulaire (puis son analyse, en arrière-plan) */
export async function createCompany(change: CompanyProfileUpdate) {
  const p = await updateCompany(randomUUID(), change, "form");
  if (p) refreshForm(p.id);
  return p;
}

/* ---------- parcours sans site : photos, documents et analyse du texte ---------- */

interface FormAnalysis {
  engine: "claude" | "heuristic";
  at: string;
  result: Positioning;
}
interface StoredDoc {
  name: string;
  size: number;
  type: string;
  url: string;
  text: string | null;
}

const MEDIA = `${DIR}media/`;
const mediaReady = mkdir(MEDIA, { recursive: true });

async function loadForm(id: string): Promise<FormAnalysis | null> {
  try {
    return JSON.parse(await readFile(`${DIR}${id}.form.json`, "utf8")) as FormAnalysis;
  } catch {
    return null;
  }
}
async function loadDocs(id: string): Promise<StoredDoc[]> {
  try {
    return JSON.parse(await readFile(`${DIR}${id}.docs.json`, "utf8")) as StoredDoc[];
  } catch {
    return [];
  }
}

const IMG_TYPES: Record<string, string> = { "image/webp": "webp", "image/png": "png", "image/jpeg": "jpg" };
/** une photo de produit envoyée par la personne (« data:image/webp;base64,… », 3 Mo au plus) → son adresse */
export async function saveImage(id: string, dataUrl: string): Promise<string | null> {
  if (!safe(id) || !(await loadEdits(id))) return null;
  const m = dataUrl.match(/^data:(image\/(?:webp|png|jpeg));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return null;
  const buf = Buffer.from(m[2], "base64");
  if (buf.length > 3_000_000) return null;
  const file = `${id}-${randomUUID().slice(0, 8)}.${IMG_TYPES[m[1]]}`;
  await mediaReady;
  await writeFile(`${MEDIA}${file}`, buf);
  return `/api/companies/media/${file}`;
}
export const mediaPath = (file: string) => (/^[a-f0-9-]{36}-[a-f0-9]{8}\.(webp|png|jpg|pdf|txt|csv|md|json|docx?|xlsx?|pptx?|bin)$/.test(file) ? `${MEDIA}${file}` : null);

const TEXT_DOC = /\.(txt|md|csv|tsv|json)$/i;
/** un document envoyé par la personne : gardé tel quel ; son texte est lu quand c'est un fichier texte */
export async function saveDocument(id: string, name: string, type: string, buf: Buffer) {
  const e = await loadEdits(id);
  if (!safe(id) || !e) return null;
  const ext = (name.match(/\.([a-z0-9]{1,5})$/i)?.[1] ?? "bin").toLowerCase();
  const file = `${id}-${randomUUID().slice(0, 8)}.${/^(pdf|txt|csv|md|json|docx?|xlsx?|pptx?)$/.test(ext) ? ext : "bin"}`;
  await mediaReady;
  await writeFile(`${MEDIA}${file}`, buf);
  const doc: StoredDoc = {
    name: name.slice(0, 120),
    size: buf.length,
    type: type.slice(0, 80),
    url: `/api/companies/media/${file}`,
    text: TEXT_DOC.test(name) ? buf.toString("utf8").slice(0, 20000) : null,
  };
  const key = `${id}:docs`;
  const run = (queues.get(key) ?? Promise.resolve()).then(async () => {
    const list = (await loadDocs(id)).filter((d) => d.name !== doc.name);
    list.push(doc);
    await writeFile(`${DIR}${id}.docs.json`, JSON.stringify(list.slice(-20), null, 2));
  });
  queues.set(key, run.catch(() => undefined));
  await run;
  refreshForm(id);
  return getCompany(id);
}

/**
 * Relance l'analyse du positionnement d'une fiche sans site (présentation, produits, texte des
 * documents), un peu après la dernière modification. Une fiche venue d'un site a déjà la sienne.
 */
const formTimers = new Map<string, ReturnType<typeof setTimeout>>();
export function refreshForm(id: string) {
  clearTimeout(formTimers.get(id));
  formTimers.set(
    id,
    setTimeout(() => {
      formTimers.delete(id);
      void (async () => {
        if (await loadAnalysis(id)) return;
        const p = await getCompany(id);
        if (!p) return;
        const docs = await loadDocs(id);
        const priced = p.productDetails.filter((x) => x.price);
        const quick = {
          url: p.identity.website ?? "",
          name: p.identity.name,
          description: p.identity.about,
          hasLogo: false,
          language: "zh-CN",
          products: { count: p.productDetails.length || null, source: null, approx: false },
          prices: priced.length ? { min: Math.min(...priced.map((x) => x.price!)), max: Math.max(...priced.map((x) => x.price!)), currency: priced[0].currency ?? "CNY" } : null,
          categories: [],
          location: { city: p.identity.city, country: p.identity.country ?? "中国", source: null },
          productList: p.productDetails.map((x) => ({ name: x.name, price: x.price, currency: x.currency, url: x.url, image: x.image })),
        };
        const r = await analyzeText(quick, [
          { title: "企业介绍", text: p.identity.about },
          { title: "商品", text: p.productDetails.map((x) => `${x.name}${x.price ? `（${x.price}${x.currency === "CNY" || !x.currency ? " 元" : ` ${x.currency}`}）` : ""}${x.note ? `：${x.note}` : ""}`).join("\n") },
          ...docs.filter((d) => d.text).map((d) => ({ title: "资料", text: d.text! })),
        ]);
        await writeFile(`${DIR}${id}.form.json`, JSON.stringify({ engine: r.engine, at: new Date().toISOString(), result: r.result }, null, 2));
        await getCompany(id);
      })().catch((err) => console.warn("analyse de la fiche sans site impossible :", err instanceof Error ? err.message : err));
    }, 1500),
  );
}

/* ---------- articles choisis et leur analyse détaillée (<id>.products.json) ---------- */

async function loadDetails(id: string): Promise<ProductAnalysis[]> {
  try {
    return JSON.parse(await readFile(`${DIR}${id}.products.json`, "utf8")) as ProductAnalysis[];
  } catch {
    return [];
  }
}

/** modifie la liste des articles analysés (une modification à la fois, comme la fiche) */
function changeDetails(id: string, change: (list: ProductAnalysis[]) => void) {
  const key = `${id}:products`;
  const run = (queues.get(key) ?? Promise.resolve()).then(async () => {
    const list = await loadDetails(id);
    change(list);
    await ready;
    await writeFile(`${DIR}${id}.products.json`, JSON.stringify(list, null, 2));
    return list;
  });
  queues.set(key, run.catch(() => undefined));
  return run;
}

const sameItem = (a: { url: string | null; name: string }, b: { url: string | null; name: string }) =>
  a.url && b.url ? a.url.replace(/\/$/, "") === b.url.replace(/\/$/, "") : a.name === b.name;

/** une adresse d'article comparable : décodée, en minuscules, sans « www. », barre finale, ni paramètres */
const urlKey = (u: string) => {
  try {
    const x = new URL(u);
    return `${x.hostname.replace(/^www\./, "")}${decodeURIComponent(x.pathname).replace(/\/$/, "")}`.toLowerCase();
  } catch {
    return u.toLowerCase();
  }
};

/**
 * La photo d'un article choisi sans photo (démo 百雀羚 : l'adresse de l'article était encodée en majuscules, celle du
 * catalogue en minuscules, et la photo du catalogue n'avait pas suivi). D'abord le catalogue déjà lu (même adresse ou
 * même nom), sinon la page de l'article (lib/catalog.ts → productImage). null si le site ne donne rien.
 */
export async function imageFor(id: string, it: { url: string | null; name: string }): Promise<string | null> {
  const p = await getCompany(id).catch(() => null);
  if (!p?.identity.website) return null;
  const cat = await Promise.race([companyCatalog(id).catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), 8000))]);
  const key = it.url ? urlKey(it.url) : null;
  const name = it.name.trim().toLowerCase();
  const hit = cat?.items.find((c) => c.image && ((key && c.url && urlKey(c.url) === key) || c.name.trim().toLowerCase() === name));
  if (hit?.image) return hit.image;
  return it.url ? productImage(p.identity.website, it.url).catch(() => null) : null;
}

/** le catalogue complet du site de l'entreprise */
export async function companyCatalog(id: string) {
  const p = await getCompany(id);
  if (!p?.identity.website) return null;
  const { name, about, city, country } = p.identity;
  return getCatalog(id, p.identity.website, p.offer.priceRange?.currency ?? null, {
    name,
    description: about,
    location: city || country ? { city: city ?? null, country: country ?? null, source: "page" } : null,
    categories: p.offer.categories,
  });
}

/** ajoute des articles à analyser (MAX_ANALYZED_PRODUCTS au plus en tout) et lance leur analyse (2 à la fois) */
export async function addProducts(id: string, items: ProductItem[], cheap = false) {
  if (!(await getCompany(id))) return null;
  const now = new Date().toISOString();
  const added: ProductAnalysis[] = [];
  await changeDetails(id, (list) => {
    for (const it of items) {
      // 5 articles au plus par entreprise : au-delà, on ignore
      if (list.length >= MAX_ANALYZED_PRODUCTS) break;
      if (!it.name || list.some((x) => sameItem(x, it))) continue;
      const pa: ProductAnalysis = { url: it.url, name: it.name, image: it.image, price: it.price, currency: it.currency, status: "pending", engine: null, detail: null, error: null, ...(it.note ? { note: it.note } : {}), addedAt: now, analyzedAt: null };
      list.push(pa);
      // article importé sans page web : rien à lire, la fiche reprend ce que la personne a donné
      if (!it.url) Object.assign(pa, { status: "done", engine: "import", detail: importedDetail(it), analyzedAt: now });
      else added.push(pa);
    }
  });
  void runAnalyses(id, added, cheap);
  // sans site : les produits enrichissent l'analyse du positionnement
  refreshForm(id);
  return getCompany(id);
}

/**
 * Fiche d'un article sans page à lire (liste importée, ou formule d'un logiciel lue sur sa page de
 * tarifs). La note « 价格：…｜phrase｜包含：a、b » est rangée : prix, résumé, inclusions.
 */
function importedDetail(it: ProductItem): ProductDetail {
  const parts = (it.note ?? "").split("｜").map((x) => x.trim()).filter(Boolean);
  const price = parts.find((x) => x.startsWith("价格："))?.slice(3) ?? null;
  // un logiciel : une ligne par formule « 方案 Plus（€9.50 per seat / month）：phrase；包含：a、b »
  const plans = parts.filter((x) => x.startsWith("方案 "));
  const planSpecs = plans.map((x) => ({ label: x.slice(3).split("（")[0]!.trim(), value: x.match(/（([^）]*)）/)?.[1] ?? "" }));
  const features = parts.find((x) => x.startsWith("包含："))?.slice(3).split("、").map((x) => x.trim()).filter(Boolean) ?? [];
  const summary = plans.length
    ? `${plans.length} 种方案：${planSpecs.map((p) => `${p.label}（${p.value}）`).join("、")}。完整的方案内容和价格页面原文保存在 note 里。`
    : parts.filter((x) => !x.startsWith("价格：") && !x.startsWith("包含：")).join(" ");
  const isPlan = plans.length > 0;
  return {
    name: it.name,
    category: isPlan ? "软件 / 订阅方案" : null,
    materials: [], manufacturing: null, origin: null, dimensions: null, weight: null, capacity: null, colors: [], sizes: [],
    specs: [...(price ? [{ label: "价格", value: price }] : []), ...planSpecs],
    features,
    care: null, certifications: [], useCases: [], sellingPoints: [], exportNotes: [],
    summary: summary || (it.note ?? ""),
  };
}

/** analyses en cours dans CE processus (pour reconnaître celles qu'un redémarrage a interrompues) */
const active = new Set<string>();

async function runAnalyses(id: string, items: ProductAnalysis[], cheap = false) {
  const todo = items.filter((x) => !active.has(`${id}:${x.url ?? x.name}`));
  todo.forEach((x) => active.add(`${id}:${x.url ?? x.name}`));
  const worker = async () => {
    for (let it = todo.shift(); it; it = todo.shift()) {
      const target = it;
      const set = (patch: Partial<ProductAnalysis>) => changeDetails(id, (list) => {
        const x = list.find((y) => sameItem(y, target));
        if (x) Object.assign(x, patch);
      });
      if (!target.url) {
        await set({ status: "failed", error: "没有商品页面地址" });
        continue;
      }
      await set({ status: "running" });
      try {
        // la photo manquante est cherchée pendant l'analyse : elle suit ensuite dans le cours et 上架文案
        const [{ engine, detail, price, currency }, image] = await Promise.all([
          analyzeProduct(target.url, target.name, cheap),
          target.image ? Promise.resolve(null) : imageFor(id, target).catch(() => null),
        ]);
        // les coloris vus dans le catalogue (un article par modèle) complètent la fiche
        const seen = target.note?.match(/现有(?:颜色|款式)：(.+)/)?.[1]?.split("、").map((c) => c.trim()).filter(Boolean) ?? [];
        if (seen.length) detail.colors = [...new Set([...detail.colors, ...seen])];
        // le prix de la fiche produit est le plus sûr : il remplace celui du catalogue quand on l'a
        await set({ status: "done", engine, detail, error: null, analyzedAt: new Date().toISOString(), ...(price ? { price, currency: currency ?? target.currency } : {}), ...(image ? { image } : {}) });
      } catch (err) {
        await set({ status: "failed", error: err instanceof Error ? err.message : String(err) });
      } finally {
        active.delete(`${id}:${target.url ?? target.name}`);
      }
    }
  };
  await Promise.all([worker(), worker()]);
}

/** retire un article analysé */
export async function removeProduct(id: string, url: string | null, name: string | null) {
  if (!(await getCompany(id))) return null;
  await changeDetails(id, (list) => {
    const i = list.findIndex((x) => (url ? x.url === url : x.name === name));
    if (i >= 0) list.splice(i, 1);
  });
  return getCompany(id);
}
