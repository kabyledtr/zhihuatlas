// « 出海内容包 » (idée de lrh sur Zhihu, contrat : fil Agent Mail #225) : après le cours, les annonces prêtes à
// publier pour le marché (Amazon, TikTok Shop, site du vendeur), chaque phrase reliée à sa source.
//
//   POST  /api/listings      { analysisId?, companyId?, productUrl?, market, platforms?, lessonJobId? } → ListingKit
//   GET   /api/listings/sample  un kit d'exemple stable (au moins 1 info manquante, 1 risque, le script TikTok)
//   GET   /api/listings/:id  → ListingKit
//   PATCH /api/listings/:id  { field, value }  le vendeur complète une info manquante → kit refait
//   GET   /api/listings/:id/images/white.png   la vraie photo posée sur fond blanc (lib/whiteImage.ts)
//   GET   /api/listings/:id/export             le kit en .zip : une fiche Markdown par plateforme (sources en note),
//                                              les infos à compléter, les photos
//
// Sources : la fiche produit analysée (CompanyProfile.productDetails) et le cours du marché (lessonOfJob).
// Le texte vient de ai/listing.ts (Soso) : tout de suite la version écrite par le code (en chinois, status
// « building »), puis celle de Claude dans la langue du marché (status « ready », ~30 à 90 s). Sans clé, la version
// code est la version finale. Chaque kit est aussi écrit dans data/listings/ (<id>.json, et la photo fond blanc
// <id>.white.png) : après un redémarrage, il est relu au premier GET / PATCH / export.

import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Router } from "express";
import type { ListingClaim, ListingDraft, ListingImage, ListingKit, ListingPlatform, ProductAnalysis } from "../../../shared/types.js";
import { buildListings } from "../../../ai/listing.js";
import { fetchPublic } from "../lib/fetchPage.js";
import { whiteBackground } from "../lib/whiteImage.js";
import { zip } from "../lib/zip.js";
import { getCompany } from "../lib/companies.js";
import { lessonOfJob } from "./lessons.js";
import { scrubZhihu } from "../lib/scrub.js";

export const listingsRouter = Router();

const PLATFORMS: ListingPlatform[] = ["amazon", "tiktok", "site"];
interface Entry {
  kit: ListingKit;
  product: ProductAnalysis;
  lessonJobId: string | null;
  /** la photo fond blanc (PNG), une fois calculée */
  white: Buffer | null;
  /** numéro de la dernière écriture lancée : une réponse de Claude plus ancienne (avant un PATCH) est ignorée */
  gen: number;
}
const kits = new Map<string, Entry>();

/* ---------- sur disque : le kit survit à un redémarrage ---------- */

const DIR = fileURLToPath(new URL("../../data/listings/", import.meta.url));
const SAFE_ID = /^[\w-]{1,80}$/;
const saving = new Map<string, Promise<void>>();

/** écrit le kit tel qu'il est au moment de l'écriture (les écritures d'un même kit passent l'une après l'autre) */
function save(e: Entry, withWhite = false) {
  const id = e.kit.id;
  const next = (saving.get(id) ?? Promise.resolve())
    .then(async () => {
      await mkdir(DIR, { recursive: true });
      const tmp = `${DIR}${id}.json.tmp`;
      await writeFile(tmp, JSON.stringify({ kit: e.kit, product: e.product, lessonJobId: e.lessonJobId }));
      await rename(tmp, `${DIR}${id}.json`);
      if (withWhite && e.white) await writeFile(`${DIR}${id}.white.png`, e.white);
    })
    .catch((err) => console.warn(`出海内容包 : kit ${id} non écrit (${err instanceof Error ? err.message : err})`));
  saving.set(id, next);
}

/** le kit en mémoire, sinon celui du disque (serveur redémarré) */
async function entryOf(id: string): Promise<Entry | null> {
  const mem = kits.get(id);
  if (mem || !SAFE_ID.test(id)) return mem ?? null;
  try {
    const d = JSON.parse(await readFile(`${DIR}${id}.json`, "utf8")) as Pick<Entry, "kit" | "product" | "lessonJobId">;
    const white = await readFile(`${DIR}${id}.white.png`).catch(() => null);
    // une écriture de Claude coupée par le redémarrage : la version code reste, utilisable
    const kit: ListingKit = d.kit.status === "building" ? { ...d.kit, status: "ready", progress: 1 } : d.kit;
    if (!kits.has(id)) kits.set(id, { kit, product: d.product, lessonJobId: d.lessonJobId, white, gen: 0 });
    return kits.get(id)!;
  } catch {
    return null;
  }
}

/** un kit déjà fait (la démo figée, lib/demo.ts), inscrit tel quel sous son numéro */
export function registerKit(kit: ListingKit, product: ProductAnalysis, lessonJobId: string | null, white: Buffer | null) {
  kits.set(kit.id, { kit, product, lessonJobId, white, gen: 0 });
}

/** un kit en mémoire, pour le figer en démo */
export function kitEntry(id: string) {
  const e = kits.get(id);
  return e ? { kit: e.kit, product: e.product, white: e.white } : null;
}

/** l'article à décrire : celui de l'URL demandée, sinon le premier article analysé (pas une formule logicielle) */
function pickProduct(list: ProductAnalysis[], url: string | null): ProductAnalysis | null {
  const done = list.filter((a) => a.status === "done" && a.detail);
  return (url ? done.find((a) => a.url === url) : null) ?? done.find((a) => !/方案$/.test(a.name.trim())) ?? done[0] ?? null;
}

const imagesOf = (e: Entry): ListingImage[] => [
  ...(e.kit.product.image ? [{ kind: "original", url: e.kit.product.image } satisfies ListingImage] : []),
  ...(e.white ? [{ kind: "white", url: `/api/listings/${e.kit.id}/images/white.png` } satisfies ListingImage] : []),
];

/** (re)fait les annonces : la version code tout de suite, puis celle de Claude quand elle arrive */
async function write(e: Entry) {
  const gen = ++e.gen;
  const lesson = e.lessonJobId ? lessonOfJob(e.lessonJobId) : null;
  const platforms = e.kit.drafts.length ? e.kit.drafts.map((d) => d.platform) : PLATFORMS;
  const input = { product: e.product, lesson, market: e.kit.market, platforms };
  const quick = await buildListings({ ...input, ai: false });
  const withAi = !!process.env.ANTHROPIC_API_KEY;
  e.kit = { ...e.kit, ...quick, status: withAi ? "building" : "ready", progress: withAi ? 0.3 : 1, error: null, images: imagesOf(e) };
  save(e);
  if (!withAi) return;
  const t = Date.now();
  void buildListings(input)
    .then((r) => {
      if (gen !== e.gen) return;
      e.kit = { ...e.kit, ...r, status: "ready", progress: 1, images: imagesOf(e) };
      save(e);
      console.log(`出海内容包 ${e.kit.market} : annonces ${r.engine} en ${((Date.now() - t) / 1000).toFixed(1)} s, ${r.missing.length} infos à compléter`);
    })
    .catch((err) => {
      if (gen !== e.gen) return;
      // la version code reste affichée : le kit est utilisable, on le dit seulement
      e.kit = { ...e.kit, status: "ready", progress: 1, error: err instanceof Error ? err.message : String(err) };
      save(e);
    });
}

function newEntry(market: string, platforms: ListingPlatform[], product: ProductAnalysis, lessonJobId: string | null): Entry {
  const image = product.image?.startsWith("https://") ? product.image : null;
  const kit: ListingKit = {
    id: randomUUID(),
    status: "building",
    progress: 0,
    error: null,
    market,
    product: {
      name: product.detail?.name || product.name,
      image,
      price: product.price != null ? `${product.currency ?? ""} ${product.price}`.trim() : null,
    },
    drafts: platforms.map((platform) => ({ platform }) as ListingDraft),
    missing: [],
    images: [],
    engine: "code",
  };
  return { kit, product, lessonJobId, white: null, gen: 0 };
}

listingsRouter.post("/", async (req, res) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const market = typeof b.market === "string" && /^[a-z]{2}$/.test(b.market) ? b.market : null;
  const companyId = typeof b.analysisId === "string" ? b.analysisId : typeof b.companyId === "string" ? b.companyId : null;
  if (!market || !companyId) {
    res.status(400).json({ error: "market (2 lettres) et analysisId ou companyId requis" });
    return;
  }
  const asked = Array.isArray(b.platforms) ? PLATFORMS.filter((p) => (b.platforms as unknown[]).includes(p)) : [];
  const profile = await getCompany(companyId).catch(() => null);
  const product = pickProduct(profile?.productDetails ?? [], typeof b.productUrl === "string" ? b.productUrl : null);
  if (!product) {
    res.status(409).json({ error: "aucun article analysé : choisissez d'abord un produit (确认 / 企业档案)" });
    return;
  }
  // copie : les compléments du vendeur (PATCH) ne touchent pas la fiche enregistrée
  const e = newEntry(market, asked.length ? asked : PLATFORMS, structuredClone(product), typeof b.lessonJobId === "string" ? b.lessonJobId : null);
  kits.set(e.kit.id, e);
  await write(e);
  // fond blanc en arrière-plan (quelques secondes) : il apparaît dans images au prochain GET
  if (e.kit.product.image)
    void whiteBackground(e.kit.product.image).then((png) => {
      if (!png) return;
      e.white = png;
      e.kit = { ...e.kit, images: imagesOf(e) };
      save(e, true);
    });
  console.log(`出海内容包 ${market} : « ${e.kit.product.name} », ${e.kit.drafts.length} annonces, ${e.kit.missing.length} infos à compléter`);
  res.json(e.kit);
});

/* ---------- kit d'exemple pour l'éditeur (Amir) : stable, sans IA ni réseau ---------- */

const SAMPLE_PRODUCT: ProductAnalysis = {
  url: null,
  name: "折叠笔记本电脑支架",
  image: null,
  price: 129,
  currency: "CNY",
  status: "done",
  engine: "import",
  error: null,
  addedAt: "2026-12-04T00:00:00.000Z",
  analyzedAt: "2026-12-04T00:00:00.000Z",
  detail: {
    name: "折叠笔记本电脑支架",
    category: "电脑配件 / 笔记本支架",
    materials: ["铝合金"],
    manufacturing: null,
    origin: "中国深圳",
    dimensions: "26 × 22 × 6 cm（折叠后）",
    weight: null,
    capacity: null,
    colors: ["银色", "深空灰"],
    sizes: [],
    specs: [{ label: "高度调节", value: "6 档" }],
    features: ["6 档高度可调", "可折叠收纳"],
    care: null,
    certifications: [],
    useCases: ["居家办公", "咖啡馆移动办公"],
    sellingPoints: ["铝合金机身，散热好", "6 档高度可调，改善低头姿势", "折叠后可放进电脑包"],
    exportNotes: [],
    summary: "一款可折叠的铝合金笔记本电脑支架，6 档高度可调，适合居家和移动办公。",
  },
};

listingsRouter.get("/sample", async (_req, res) => {
  const r = await buildListings({ product: SAMPLE_PRODUCT, lesson: null, market: "us", platforms: PLATFORMS, ai: false });
  // tous les cas d'affichage : une phrase sans source avec un risque bloquant (le « 承重 20 kg » inventé de lrh)
  const invented: ListingClaim = {
    text: "稳稳承重 20 kg",
    textZh: "稳稳承重 20 kg",
    source: null,
    risk: { level: "block", why: "商品资料里没有承重数据：没有依据不能写" },
  };
  const drafts = r.drafts.map((d, i) => (i === 0 ? { ...d, bullets: [...d.bullets, invented] } : d));
  const missing = r.missing.some((m) => m.field === "承重") ? r.missing : [...r.missing, { field: "承重", ask: "请补充承重", why: "买家常问能承多重" }];
  const kit: ListingKit = {
    id: "sample",
    status: "ready",
    progress: 1,
    error: null,
    market: "us",
    product: { name: SAMPLE_PRODUCT.name, image: null, price: "CNY 129" },
    drafts,
    missing,
    images: [],
    engine: r.engine,
  };
  res.json(kit);
});

listingsRouter.get("/:id", async (req, res) => {
  const k = await entryOf(req.params.id);
  if (!k) res.status(404).json({ error: "contenu introuvable (serveur redémarré ?)" });
  else res.json(k.kit);
});

/** le vendeur complète une info (« 重量 » → « 680 g ») : elle entre dans la fiche du kit, et le kit est refait */
listingsRouter.patch("/:id", async (req, res) => {
  const k = await entryOf(req.params.id);
  const { field, value } = (req.body ?? {}) as Record<string, unknown>;
  if (!k) {
    res.status(404).json({ error: "contenu introuvable" });
    return;
  }
  if (typeof field !== "string" || typeof value !== "string" || !value.trim() || value.length > 200 || field.length > 40) {
    res.status(400).json({ error: "field et value (texte, 200 caractères au plus) requis" });
    return;
  }
  const d = k.product.detail;
  if (d) {
    const v = value.trim();
    const list = () => v.split(/[,，、;；]+/).map((x) => x.trim()).filter(Boolean);
    if (field === "材质") d.materials = list();
    else if (field === "尺寸") d.dimensions = v;
    else if (field === "重量") d.weight = v;
    else if (field === "保养方法") d.care = v;
    else if (field === "尺码表") d.sizes = list();
    else if (field === "使用场景") d.useCases = list();
    else if (field === "认证证书") d.certifications = list();
    // le reste (承重, 防水等级, 保修政策, une preuve demandée…) devient une caractéristique au nom du champ
    else d.specs = [...d.specs.filter((s) => s.label !== field), { label: field, value: v }];
  }
  await write(k);
  res.json(k.kit);
});
listingsRouter.get("/:id/images/white.png", async (req, res) => {
  const k = await entryOf(req.params.id);
  if (!k?.white) {
    res.status(404).json({ error: "pas de photo fond blanc" });
    return;
  }
  res.setHeader("content-type", "image/png");
  res.setHeader("cache-control", "private, max-age=3600");
  res.send(k.white);
});

/* ---------- export .zip ---------- */

const PLATFORM_NAME: Record<ListingPlatform, string> = { amazon: "Amazon 商品详情", tiktok: "TikTok Shop 短视频脚本", site: "独立站商品页" };
const SOURCE_NAME = { product: "商品资料", market: "当地买家评价", rule: "出海须知" } as const;

/** une phrase en Markdown : le texte, sa source en note, le risque en avertissement */
function line(c: ListingClaim, notes: string[]): string {
  let out = c.text;
  if (c.textZh && c.textZh !== c.text) out += `（${c.textZh}）`;
  if (c.source) {
    notes.push(`${SOURCE_NAME[c.source.kind]} · ${c.source.ref}：「${c.source.quote}」`);
    out += ` [^${notes.length}]`;
  } else out += " ⚠️ 无出处，发布前请核实或删除";
  if (c.risk) out += ` ⚠️ ${c.risk.why}`;
  return out;
}

function draftMd(d: ListingDraft, kit: ListingKit): string {
  const notes: string[] = [];
  const md = [
    `# ${PLATFORM_NAME[d.platform]} · ${kit.product.name}`,
    "",
    `语言：${d.language === "zh" ? "中文（尚未翻译）" : d.language}`,
    "",
    "## 标题",
    line(d.title, notes),
    "",
    "## 卖点",
    ...d.bullets.map((b) => `- ${line(b, notes)}`),
    "",
    ...(d.script ? ["## 视频脚本", ...d.script.map((x, i) => `${i + 1}. **${x.shot}**：${line(x.line, notes)}`), ""] : []),
    "## 描述",
    ...d.description.map((x) => line(x, notes) + "\n"),
    ...(d.keywords.length ? ["## 关键词", d.keywords.join("、"), ""] : []),
    "---",
    ...notes.map((n, i) => `[^${i + 1}]: ${n}`),
  ];
  return md.join("\n");
}

const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/avif": "avif", "image/gif": "gif" };

listingsRouter.get("/:id/export", async (req, res) => {
  const k = await entryOf(req.params.id);
  if (!k) {
    res.status(404).json({ error: "contenu introuvable (serveur redémarré ?)" });
    return;
  }
  const kit = scrubZhihu(k.kit); // le .zip ne passe pas par res.json : liens Zhihu nettoyés ici
  const files: { name: string; data: Buffer | string }[] = [
    {
      name: "说明.md",
      data: [
        `# 出海内容包 · ${kit.product.name}`,
        "",
        `目标市场：${kit.market}　价格：${kit.product.price ?? "未填"}`,
        "",
        "每一句都标了出处（脚注）。没有出处、或标了 ⚠️ 的句子，发布前请再核实。",
        "本内容包只辅助审核，不能保证自动满足各平台和各市场的全部要求。",
        "",
        ...kit.drafts.map((d) => `- ${PLATFORM_NAME[d.platform]}：${d.platform}.md`),
        ...(kit.missing.length ? ["", "## 还需要你补充", ...kit.missing.map((m) => `- **${m.field}**：${m.ask}（${m.why}）`)] : []),
      ].join("\n"),
    },
    ...kit.drafts.map((d) => ({ name: `${d.platform}.md`, data: draftMd(d, kit) })),
  ];
  if (k.white) files.push({ name: "图片/白底图.png", data: k.white });
  if (kit.product.image) {
    const r = await fetchPublic(kit.product.image, { timeoutMs: 10_000, maxBytes: 6_000_000, accept: "image/*" }).catch(() => null);
    const type = r?.type.split(";")[0]!.trim().toLowerCase() ?? "";
    if (r && r.status >= 200 && r.status < 300 && EXT[type]) files.push({ name: `图片/原图.${EXT[type]}`, data: Buffer.from(r.body) });
  }
  const name = `出海内容包-${kit.market}.zip`;
  res.setHeader("content-type", "application/zip");
  res.setHeader("content-disposition", `attachment; filename="listing-${kit.market}.zip"; filename*=UTF-8''${encodeURIComponent(name)}`);
  res.send(zip(files));
});
