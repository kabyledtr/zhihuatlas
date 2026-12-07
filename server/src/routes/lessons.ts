// Fabrication du cours vidéo d'un marché, lancée dès que l'entreprise clique sur « 生成我的市场课程 »
// (page carte), puis suivie par le studio.
//
//   POST /api/lessons          { market, company, analysisId? | companyId? }  → { id, status, progress, step, lesson, error }
//   Le cours suit la fiche entreprise (GET /api/companies/:id) : produits, prix, positionnement, corrections.
//   GET  /api/lessons/:id                                         → { id, status, progress, step, etaSec, lesson, preview, error }
//   DELETE /api/lessons/:id                                       → annule : status « failed », error « 已取消 »
//   etaSec : secondes estimées avant que le cours complet soit prêt (null hors fabrication réelle). Le site s'en sert
//   pour lancer l'aperçu tout seul, assez tard pour que la suite soit prête quand il se termine.
//
// Avec le moteur (clé ANTHROPIC_API_KEY dans .env, marché couvert : us, gb, de, hk, mo) : le moteur
// d'analyse lit les vraies discussions (Reddit, Quora, Zhihu…) sur le produit de l'entreprise, puis
// `lesson` contient le cours au format `Lesson` de web/src/lesson.ts. Compter quelques minutes.
// Sinon : fabrication simulée (environ 16 s) et `lesson` reste null ; le site affiche son contenu de test.
// Les fabrications en cours sont en mémoire ; un cours TERMINÉ est aussi écrit sur le disque (data/lessons/<id>.json)
// et relu au démarrage : il survit aux redémarrages et aux mises en ligne (historique des utilisateurs, voir routes/me.ts).

import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Router } from "express";
import type { MarketConfig } from "../../engine/markets/index.ts";
import { type EngineRun, engineAvailable, engineMarket, type Phase, runEngine } from "../lib/engine.js";
import { type Lesson, lessonFromEngine, mergePreview, previewLesson } from "../lib/lessonFromEngine.js";
import type { ZhihuPreview } from "../lib/zhihuPreview.js";
import { type CompanyBrief, companyBrief } from "../lib/companyBrief.js";
import { writeLesson } from "../lib/lessonWriter.js";
import { liteLesson } from "../lib/liteLesson.js";
import { isJury, liteRefusal, recordLiteSpend } from "../lib/access.js";
import { getCompany } from "../lib/companies.js";
import type { ProductDetail } from "../../../shared/types.js";

export const lessonsRouter = Router();

const SIMULATED_MS = 16000;

/** nom du lieu tel qu'on le dit au tableau */
const PLACE: Record<string, string> = {
  us: "美国",
  gb: "英国",
  de: "德国",
  fr: "法国",
  in: "印度",
  hk: "中国香港",
  mo: "中国澳门",
  gz: "广州",
  sz: "深圳",
  dg: "东莞",
  fs: "佛山",
  bj: "北京",
  sh: "上海",
  hz: "杭州",
  cd: "成都",
  wh: "武汉",
  xa: "西安",
};

interface Job {
  id: string;
  market: string;
  company: string;
  analysisId: string | null;
  startedAt: number;
  status: "building" | "ready" | "failed";
  /** null = fabrication simulée ; sinon avancée réelle du moteur */
  real: { phase: Phase; progress: number; at: number } | null;
  lesson: unknown | null;
  /** début du cours (chapitre Zhihu) publié avant la fin du moteur ; le cours final le garde tel quel */
  preview: Lesson | null;
  error: string | null;
  /** quand chaque annonce du moteur est arrivée (avancée → ms depuis le début) : sert à estimer le temps restant */
  marks: Record<string, number>;
  /** annulation : se détache du calcul du moteur (arrêté si plus personne ne l'attend) */
  detach: (() => void) | null;
  /** passage du moteur qui a servi au cours (fichier) : les outils du 出海工具箱 le relisent */
  runFile: string | null;
  /** version publique (lib/access.ts) : cours écrit par Claude seul (lib/liteLesson.ts), sans le moteur */
  lite: boolean;
}

const jobs = new Map<string, Job>();

/* ---------- cours terminés gardés sur disque ---------- */

const DONE = fileURLToPath(new URL("../../data/lessons/", import.meta.url));
const SAFE_ID = /^[\w-]{1,80}$/;

async function keep(j: Job) {
  if (j.status !== "ready" || !SAFE_ID.test(j.id)) return;
  const { id, market, company, analysisId, startedAt, lesson, runFile } = j;
  await mkdir(DONE, { recursive: true });
  await writeFile(`${DONE}${id}.json`, JSON.stringify({ id, market, company, analysisId, startedAt, lesson, runFile })).catch((err) =>
    console.warn(`cours ${market} : non gardé sur disque (${err instanceof Error ? err.message : err})`),
  );
}

/** au démarrage : les cours terminés reviennent (même numéro, même marché et même entreprise) */
async function reload() {
  const names = await readdir(DONE).catch(() => [] as string[]);
  let n = 0;
  for (const name of names.filter((x) => x.endsWith(".json"))) {
    try {
      const d = JSON.parse(await readFile(`${DONE}${name}`, "utf8")) as Pick<Job, "id" | "market" | "company" | "analysisId" | "startedAt" | "lesson" | "runFile">;
      if (jobs.has(d.id)) continue;
      const lite = !!(d.lesson as Lesson | null)?.lite;
      jobs.set(d.id, { ...d, status: "ready", real: null, preview: null, error: null, marks: {}, detach: null, lite });
      const key = jobKey(d.market, d.analysisId ?? d.company, lite);
      const prev = jobs.get(jobOf.get(key) ?? "");
      if (!prev || prev.startedAt < d.startedAt) jobOf.set(key, d.id);
      n++;
    } catch {
      // fichier abîmé : ignoré
    }
  }
  if (n) console.log(`cours : ${n} cours terminé(s) relu(s) depuis le disque`);
}

/** points d'avancement que le moteur annonce (voir runEngine), puis la mise en forme du cours */
const CHECKPOINTS = [0.02, 0.08, 0.22, 0.3, 0.5, 0.56, 0.62, 0.94, 0.97, 1];

/** entre deux annonces du moteur (la collecte dure plusieurs minutes), la barre avance doucement vers la suivante */
function realProgress(r: NonNullable<Job["real"]>) {
  const next = CHECKPOINTS.find((c) => c > r.progress) ?? 1;
  return r.progress + (next - 0.005 - r.progress) * (1 - Math.exp(-(Date.now() - r.at) / 120000));
}

/* ---------- temps restant : appris des fabrications précédentes ---------- */

const TIMES = fileURLToPath(new URL("../../data/build-times.json", import.meta.url));
/** durée totale et heure de chaque annonce des dernières vraies fabrications (moteur non lu depuis le disque) */
type BuildTime = { total: number; marks: Record<string, number> };
let history: BuildTime[] = [];
readFile(TIMES, "utf8").then((t) => (history = JSON.parse(t) as BuildTime[]), () => {});
/** par défaut, une fabrication neuve mesurée le 2026-12-03 (UGREEN, France) : 5 min 37 s */
const DEFAULT_TOTAL = 337_000;
/** la réécriture de la voix et la mise en forme, une fois le moteur fini (annonce 0.97) */
const DEFAULT_TAIL = 25_000;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)]! : null;
};

function etaSec(j: Job): number | null {
  if (j.status !== "building" || !j.real) return null;
  const key = String(j.real.progress);
  const since = Date.now() - j.real.at; // temps passé depuis la dernière annonce
  const learned = median(history.filter((h) => h.marks[key] != null).map((h) => h.total - h.marks[key]!));
  const remaining =
    learned != null
      ? learned - since
      : j.real.progress >= 0.97
        ? DEFAULT_TAIL - since
        : DEFAULT_TOTAL - (Date.now() - j.startedAt);
  return Math.max(5, Math.round(remaining / 1000));
}

async function remember(j: Job) {
  const total = Date.now() - j.startedAt;
  // un moteur relu depuis le disque finit en une demi-minute : il fausserait l'estimation d'une fabrication neuve
  if (total < 90_000) return;
  history = [...history, { total, marks: j.marks }].slice(-12);
  await writeFile(TIMES, JSON.stringify(history)).catch(() => {});
}

function view(j: Job) {
  const STEPS: Phase[] = ["zhihu", "market", "consumers", "script", "board", "voice"];
  const progress =
    j.status === "ready" ? 1 : j.real ? realProgress(j.real) : Math.min(0.99, (Date.now() - j.startedAt) / SIMULATED_MS);
  return {
    id: j.id,
    market: j.market,
    status: j.status,
    progress: Number(progress.toFixed(3)),
    step: j.real?.phase ?? STEPS[Math.min(STEPS.length - 1, Math.floor(progress * STEPS.length))],
    etaSec: etaSec(j),
    lesson: j.lesson,
    preview: j.status === "ready" ? null : j.preview,
    error: j.error,
  };
}

/**
 * la fiche de l'entreprise (CompanyProfile : analyse du site + ce que la personne a corrigé) : produit à étudier,
 * produits, prix, positionnement. Relue au moment de fabriquer le cours, pour prendre ses dernières corrections.
 */
async function briefOf(j: Job): Promise<CompanyBrief> {
  let p = j.analysisId ? await getCompany(j.analysisId).catch(() => null) : null;
  // l'article choisi est souvent encore en cours d'analyse (≈ 25 s) quand le cours démarre : sans lui, le moteur
  // étudierait toute la marque (« 街头潮牌男装及旅行包配饰 ») au lieu de l'article (« Avalanche Puffer »). On l'attend 90 s au plus.
  const busy = () => (p?.productDetails ?? []).some((a) => a.status === "pending" || a.status === "running");
  for (let waited = 0; p && j.analysisId && busy() && waited < 90_000 && j.status === "building"; waited += 2000) {
    await new Promise((r) => setTimeout(r, 2000));
    p = (await getCompany(j.analysisId).catch(() => null)) ?? p;
  }
  return companyBrief(p, j.company);
}

/* ---------- résultats du moteur gardés sur disque, et un seul calcul à la fois par marché et produit ---------- */

const RUNS = fileURLToPath(new URL("../../data/engine-runs/", import.meta.url));
const RUN_TTL_MS = 7 * 24 * 3600 * 1000; // les discussions bougent peu en une semaine
// la fiche de l'entreprise fait partie de la clé : deux entreprises du même produit n'ont pas le même cours
// (la collecte, elle, reste partagée par les caches du moteur)
const runFile = (market: string, product: string, company: string) =>
  `${RUNS}${market}-${createHash("sha1").update(`${product.toLowerCase()}\n${company}`).digest("hex").slice(0, 16)}.json`;

type Listener = (phase: Phase, progress: number) => void;
type PreviewListener = (p: ZhihuPreview) => void;
const inflight = new Map<string, { run: Promise<EngineRun>; listeners: Set<Listener>; previews: Set<PreviewListener>; preview: ZhihuPreview | null; stop: AbortController }>();

/** résultat du moteur : depuis le disque s'il est récent, sinon calcul partagé avec les demandes identiques en cours */
async function engineRun(market: MarketConfig, product: string, company: string, onPhase: Listener, onPreview?: PreviewListener, j?: Job): Promise<EngineRun> {
  const file = runFile(market.id, product, company);
  try {
    if (Date.now() - (await stat(file)).mtimeMs < RUN_TTL_MS) return JSON.parse(await readFile(file, "utf8")) as EngineRun;
  } catch {
    // pas encore calculé
  }
  const key = file;
  let entry = inflight.get(key);
  if (!entry) {
    const listeners = new Set<Listener>();
    const previews = new Set<PreviewListener>();
    const stop = new AbortController();
    const run = runEngine(market, product, (p, x) => listeners.forEach((l) => l(p, x)), company, (p) => {
      const e = inflight.get(key);
      if (e) e.preview = p;
      previews.forEach((l) => l(p));
    }, stop.signal)
      .then(async (r) => {
        // annulé : le moteur rend un résultat presque vide (ses étapes avalent les erreurs) ; on ne le garde pas
        if (stop.signal.aborted) throw new Error("cours annulé");
        await mkdir(RUNS, { recursive: true });
        await writeFile(file, JSON.stringify(r));
        return r;
      })
      .finally(() => inflight.delete(key));
    entry = { run, listeners, previews, preview: null, stop };
    inflight.set(key, entry);
  }
  entry.listeners.add(onPhase);
  if (onPreview) {
    entry.previews.add(onPreview);
    if (entry.preview) onPreview(entry.preview); // arrivé après l'aperçu : il le reçoit tout de suite
  }
  if (j) {
    const e = entry;
    j.detach = () => {
      e.listeners.delete(onPhase);
      if (onPreview) e.previews.delete(onPreview);
      // plus personne n'attend ce calcul : on l'arrête (les appels déjà partis finissent, aucun nouveau ne part)
      if (e.listeners.size === 0) e.stop.abort();
    };
  }
  return entry.run;
}

/** cours de la version publique : Claude seul, un appel (lib/liteLesson.ts) */
async function produceLite(j: Job) {
  const brief = await briefOf(j);
  const place = PLACE[j.market] ?? engineMarket(j.market)?.nameZh ?? j.market;
  const domestic = engineMarket(j.market)?.domestic ?? CN_CITY.has(j.market);
  j.real = { phase: "script", progress: 0.3, at: Date.now() };
  const { lesson, micros } = await liteLesson(brief, { marketId: j.market, place, domestic });
  recordLiteSpend(micros);
  if (j.status === "failed") return; // annulé pendant l'écriture
  j.lesson = lesson;
  j.status = "ready";
  console.log(`cours ${j.market} : version publique prête pour « ${brief.name} » (${(micros / 1e6).toFixed(3)})`);
}

async function produce(j: Job) {
  if (j.lite) return produceLite(j);
  const market = engineMarket(j.market);
  const brief = market && engineAvailable() ? await briefOf(j) : null;
  const product = brief?.product ?? "";
  if (!market || !brief || !product) {
    // marché non couvert, pas de clé ou produit inconnu : fabrication simulée, le site garde son contenu de test
    await new Promise((r) => setTimeout(r, SIMULATED_MS));
    if (j.status === "building") j.status = "ready";
    return;
  }
  j.real = { phase: "zhihu", progress: 0.01, at: Date.now() };
  j.marks["0.01"] = Date.now() - j.startedAt;
  console.log(`cours ${j.market} : moteur lancé sur « ${product} »`);
  const place = PLACE[j.market] ?? market.nameZh;
  const run = await engineRun(
    market,
    product,
    brief.text,
    (phase, progress) => {
      j.real = { phase, progress, at: Date.now() };
      j.marks[String(progress)] ??= Date.now() - j.startedAt;
    },
    (p) => {
      j.preview = previewLesson(p, { marketId: j.market, place, company: brief.name, product: brief.product, domestic: !!market.domestic, item: brief.item?.name ?? null });
      console.log(`cours ${j.market} : début du cours prêt (aperçu Zhihu, ${((Date.now() - j.startedAt) / 1000).toFixed(0)} s)`);
    },
    j,
  );
  j.detach = null;
  j.runFile = runFile(market.id, product, brief.text);
  if (j.status === "failed") return; // annulé pendant le calcul
  j.real = { phase: "voice", progress: 0.97, at: Date.now() };
  j.marks["0.97"] ??= Date.now() - j.startedAt;
  const base = lessonFromEngine(run, {
    marketId: j.market,
    place,
    company: brief.name,
    myPrices: brief.prices,
    product: brief.product,
    software: brief.software,
    item: brief.item,
  });
  // le professeur réécrit la voix du cours pour son produit ; s'il échoue, le cours d'origine reste bon
  const t = Date.now();
  j.lesson = await writeLesson(base, brief).catch((err) => {
    console.warn(`cours ${j.market} : réécriture impossible (${err instanceof Error ? err.message : err})`);
    return base;
  });
  // ce que la personne a déjà vu (l'aperçu) reste identique dans le cours final
  if (j.preview && j.lesson) j.lesson = mergePreview(j.lesson as Lesson, j.preview, brief.item?.name ?? brief.product);
  console.log(`cours ${j.market} : voix réécrite pour ${brief.name} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  console.log(
    `cours ${j.market} : prêt (${run.analysis.stats.input} preuves, ${run.analysis.insights.length} enseignements, $${run.costUsd.toFixed(2)})`,
  );
  j.status = "ready";
  await remember(j);
}

/** fabrication déjà lancée pour ce marché et cette entreprise (par la carte ou en avance) : on la réutilise */
const jobOf = new Map<string, string>();
/** un cours publique et un cours du jury pour la même entreprise sont deux fabrications différentes */
const jobKey = (market: string, who: string, lite: boolean) => `${market}|${who}${lite ? "|lite" : ""}`;
/** villes chinoises de la carte (marché intérieur) */
const CN_CITY = new Set(["gz", "sz", "dg", "fs", "bj", "sh", "hz", "cd", "wh", "xa"]);

/** fabrication déjà lancée (ou terminée) pour ce marché et cette entreprise, null sinon */
export function findLesson(market: string, company: string, analysisId: string | null, lite: boolean): Job | null {
  const j = jobs.get(jobOf.get(jobKey(market, analysisId ?? company, lite)) ?? "");
  return j && j.status !== "failed" ? j : null;
}
void reload();

/**
 * Lance (ou retrouve) la fabrication du cours d'un marché. Appelée par POST /api/lessons, et en avance par
 * PATCH /api/analyze/:id dès que l'entreprise choisit ses marchés : le cours avance pendant qu'elle regarde la carte.
 */
export function startLesson(market: string, company: string, analysisId: string | null, lite = false): Job {
  const key = jobKey(market, analysisId ?? company, lite);
  const existing = jobs.get(jobOf.get(key) ?? "");
  if (existing && existing.status !== "failed") return existing;
  const job: Job = {
    id: randomUUID(),
    market,
    company: company.slice(0, 80),
    analysisId,
    startedAt: Date.now(),
    status: "building",
    real: null,
    lesson: null,
    preview: null,
    error: null,
    marks: {},
    detach: null,
    runFile: null,
    lite,
  };
  jobs.set(job.id, job);
  jobOf.set(key, job.id);
  produce(job).then(() => keep(job)).catch((err) => {
    if (job.error === CANCELLED) return;
    job.status = "failed";
    job.error = err instanceof Error ? err.message : String(err);
    console.warn(`cours ${job.market} : échec (${job.error})`);
  });
  return job;
}

/**
 * un cours déjà fait (la démo figée, lib/demo.ts) : inscrit comme fabrication terminée sous un numéro fixe, et
 * retrouvé par POST /api/lessons pour ce marché et cette fiche, sans relancer le moteur
 */
export function registerReadyLesson(id: string, market: string, company: string, analysisId: string, lesson: unknown, run: string | null = null) {
  jobs.set(id, {
    id,
    market,
    company,
    analysisId,
    startedAt: Date.now(),
    status: "ready",
    real: null,
    lesson,
    preview: null,
    error: null,
    marks: {},
    detach: null,
    runFile: run,
    lite: false,
  });
  jobOf.set(jobKey(market, analysisId, false), id);
}

/** le cours d'une fabrication terminée (pour le message WeChat), null sinon */
/** fichier du passage du moteur d'un cours terminé (outils du 出海工具箱), null si le cours est simulé */
export function runFileOfJob(id: string): string | null {
  return jobs.get(id)?.runFile ?? null;
}

/** la marque d'un cours, pour la réécriture : son nom chinois (cours) et son site officiel (écriture latine) */
export async function brandOfJob(id: string): Promise<{ zh: string; url: string | null } | null> {
  const j = jobs.get(id);
  if (!j) return null;
  const p = j.analysisId ? await getCompany(j.analysisId).catch(() => null) : null;
  const zh = (j.lesson as Lesson | null)?.company || p?.identity.name || j.company;
  return zh ? { zh, url: p?.identity.website ?? null } : null;
}

/** la fiche de l'article étudié par un cours (CompanyProfile.productDetails) : celle de Lesson.item, sinon la première prête */
export async function productOfJob(id: string): Promise<ProductDetail | null> {
  const j = jobs.get(id);
  if (!j?.analysisId) return null;
  const p = await getCompany(j.analysisId).catch(() => null);
  const done = (p?.productDetails ?? []).filter((a) => a.status === "done" && a.detail);
  const name = (j.lesson as Lesson | null)?.item?.name?.trim().toLowerCase();
  const hit = name ? done.find((a) => (a.detail!.name || a.name || "").trim().toLowerCase() === name) : undefined;
  return (hit ?? done.find((a) => a.detail!.category) ?? done[0])?.detail ?? null;
}

export function lessonOfJob(id: string): Lesson | null {
  const j = jobs.get(id);
  return j?.status === "ready" ? (j.lesson as Lesson | null) : null;
}

lessonsRouter.post("/", (req, res) => {
  // companyId : la fiche entreprise (sans site, elle n'a pas d'analyse) ; avec un site, c'est le même numéro
  const { market, company, companyId } = (req.body ?? {}) as Record<string, unknown>;
  const analysisId = (req.body as Record<string, unknown> | undefined)?.analysisId ?? companyId;
  if (typeof market !== "string" || !/^[a-z]{2}$/.test(market)) {
    res.status(400).json({ error: "marché invalide" });
    return;
  }
  const name = typeof company === "string" ? company : "";
  const aid = typeof analysisId === "string" ? analysisId : null;
  // version publique : cours écrit par Claude seul, limité par visiteur et par jour (lib/access.ts)
  const lite = !isJury(req) && engineAvailable();
  if (lite && !findLesson(market, name, aid, true)) {
    const no = liteRefusal(req);
    if (no) {
      res.status(429).json({ error: no, limit: "lite" });
      return;
    }
  }
  const job = startLesson(market, name, aid, lite);
  res.status(202).json(view(job));
});

const CANCELLED = "已取消";

// annule une fabrication en cours : elle passe en « failed » (error « 已取消 ») et le moteur s'arrête s'il ne sert
// à personne d'autre ; une nouvelle demande pour le même marché et la même entreprise repart de zéro
lessonsRouter.delete("/:id", (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) {
    res.status(404).json({ error: "fabrication introuvable" });
    return;
  }
  if (job.status === "building") {
    job.status = "failed";
    job.error = CANCELLED;
    job.detach?.();
    job.detach = null;
    console.log(`cours ${job.market} : annulé (« ${job.company} »)`);
  }
  res.json(view(job));
});

lessonsRouter.get("/:id", (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) {
    res.status(404).json({ error: "fabrication introuvable" });
    return;
  }
  res.json(view(job));
});
