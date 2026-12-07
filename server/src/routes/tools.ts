// 出海工具箱 (lib/tools.ts) : les outils du studio, calculés sur le passage du moteur qui a fabriqué le cours.
//
//   GET  /api/tools/:lessonJobId               → { available, market, product, productZh, at, sample, zhihu, llm, coverageNoteZh, costUsd, insights, rules }
//        available=false : cours simulé ou passage du moteur perdu → le site garde ses règles locales
//   GET  /api/tools/:lessonJobId/comply        合规清单  { items[{id,cat,title,text,sources}], openQuestions, source }
//   GET  /api/tools/:lessonJobId/radar         选品雷达  { ideas[{aspect,need,heat,pain,score,authors,fragile,pains,action,zhihuQuery}], coverageNoteZh, openQuestions, source }
//   GET  /api/tools/:lessonJobId/insights      引擎结论  { insights[{id,type,statementZh,actionZh,confidence,quote,quoteZh,evidence[]}], coverageNoteZh, source }
//   GET  /api/tools/:lessonJobId/profit        利润计算  { prices{currency,n,min,p25,median,p75,max}|null, costRules[], source }
//   GET  /api/tools/:lessonJobId/pitch       找准卖点  { rooms[{label,adj,pct,negative,authors,of,quote,doors[{kind good|meh|trap|gap,text,why?,instead?,source?}]}], roof, proofs[], source }
//        un appel à Claude par cours (gardé en mémoire) ; 404 : pas de cours prêt / pas de thèmes → le web garde son calcul
//   POST /api/tools/:lessonJobId/claim    { text }  卖点验证  { headline, consumers|pros|rules{verdict ok|part|weak|unknown, why, evidence[]}, score|null, better, source }
//   POST /api/tools/:lessonJobId/localize { text }  本地化改写 { lang, after, afterZh, changes[{what,why,evidence[]}], source }
//   POST /api/tools/:lessonJobId/ask      { text }  刘看山助手 { answer, points[{text,evidence[]}], followUps[], grounded, source }
//   POST /api/tools/:lessonJobId/adcheck  { text?, images?: dataUrl[] (4 au plus), info? (infos ajoutées par l'entreprise) }  检查我的广告 (lib/adCheck.ts, jury)
//        { verdict, images[{index,readText,description,risks[{where,quote,severity,type,why,fix,evidence[]}],edit{replacements[{from,to}],instruction}|null}],
//          text{checked,risks[],rewrite,toneTips}, localized{lang,after,afterZh,changes[]}|null, imageEdit, source }
//   POST /api/tools/:lessonJobId/adcheck/edit  { image: dataUrl, instruction }  → { image: dataUrl }  (lib/imageEdit.ts ; 503 sans clé)
//   GET  /api/tools/:lessonJobId/landed       到岸成本 (jury)  { hs{code,nameZh,why}, line{code,description,rateText,rate|null,source,why}|null, extra[{text,url}],
//        lookup{title,url}|null, dutyBase goods|goods+freight, vat{rate|null,name,note,source}|null, market_price{currency,n,p25,median,p75}|null,
//        fx{at,currency,perCny,source}|null, fba (voir /fba)|null, fbaLookup{title,url}|null, weight, dimensions, checkedAt }
//        — le site calcule avec le prix de revient et le transport tapés
//   GET  /api/tools/fba?market=gb&weight=850g&dims=40x30x8cm&kind=外套   Amazon FBA 配送费, grille officielle UK/DE/FR, sans Claude
//        { currency, source, checkedAt, surchargePct, peak{from,to}|null, estimate{tier,tierZh,unitG,dimG,shipG,weightRule,fee,feeWithSurcharge}|null,
//          missing[], note? }  ; null (200) pour un pays sans grille publique
//   POST /api/tools/:lessonJobId/audit    { text }  内容体检  { verdict clear|recheck|hold, risks[{quote,severity,type,why,fix,by,evidence[]}], rewrite, toneTips, source }
//
// evidence[] = { id, platform, title, url, text } : vérifiés par le serveur (une preuve citée qui n'existe pas est retirée).
// source = { kind engine|live|rules, at, sample, zhihu, live, ads } : d'où vient le résultat (badge 实时 / 引擎 / 规则).
// Les POST appellent Claude : 20 par 10 minutes et par adresse (sauf la machine du serveur), mêmes questions servies depuis la mémoire.

import { Router } from "express";
import { brandOfJob, lessonOfJob, productOfJob, runFileOfJob } from "./lessons.js";
import { createHash } from "node:crypto";
import { clientIp, requireJury } from "../lib/access.js";
import { adCheck, type AdImage, imageOf, MAX_IMAGES } from "../lib/adCheck.js";
import { editImage, ImageEditError, imageEditAvailable } from "../lib/imageEdit.js";
import { landedCost } from "../lib/landedCost.js";
import { fbaFee } from "../lib/fbaFees.js";
import { answerQuestion, audit, buildPitch, type Pitch, cachedAnswer, compliance, insights, localize, profit, radar, toolBase, toolsLlmAvailable, verifyClaim } from "../lib/tools.js";

export const toolsRouter = Router();

async function baseOf(jobId: string) {
  const file = runFileOfJob(jobId);
  if (!file) return null;
  try {
    return { file, base: await toolBase(file) };
  } catch {
    return null;
  }
}

toolsRouter.get("/fba", (req, res) => {
  const q = (k: string) => (typeof req.query[k] === "string" ? (req.query[k] as string).slice(0, 80) : "");
  res.json(fbaFee(q("market"), q("weight") || null, q("dims") || null, q("kind")));
});

toolsRouter.get("/:job", async (req, res) => {
  const b = await baseOf(req.params.job);
  if (!b) {
    res.json({ available: false });
    return;
  }
  const x = b.base;
  res.json({
    available: true,
    market: x.market.id,
    product: x.product,
    productZh: x.productZh,
    at: x.at,
    sample: x.market_voices.length,
    zhihu: x.zhihu.length,
    llm: toolsLlmAvailable(),
    coverageNoteZh: x.coverageNoteZh,
    costUsd: x.costUsd ?? null,
    insights: x.insights.length,
    rules: x.rules.length,
  });
});

/* ---------- 找准卖点 : les salles du jeu des portes (une seule fabrication par cours) ---------- */
const pitches = new Map<string, Promise<Pitch | null>>();
/** les salles du cours (fabriquées une fois, gardées) : aussi utilisées par 实战演练 (routes/story.ts) */
export function pitchOfJob(job: string): Promise<Pitch | null> | null {
  const lesson = lessonOfJob(job);
  if (!lesson || !toolsLlmAvailable()) return null;
  let p = pitches.get(job);
  if (!p) {
    p = baseOf(job).then((b) => productOfJob(job).then((d) => buildPitch(lesson, d, b?.base.productZh ?? lesson.item?.name ?? "")));
    pitches.set(job, p);
    p.then((out) => out || pitches.delete(job), () => pitches.delete(job));
  }
  return p;
}
toolsRouter.get("/:job/pitch", async (req, res) => {
  const job = req.params.job;
  const lesson = lessonOfJob(job);
  if (!lesson) {
    res.status(404).json({ error: "cours introuvable ou pas encore prêt" });
    return;
  }
  if (!toolsLlmAvailable()) {
    res.status(503).json({ error: "IA indisponible" });
    return;
  }
  if (!pitches.has(job) && !allowed(clientIp(req))) {
    res.status(429).json({ error: "trop de demandes, réessayez dans quelques minutes" });
    return;
  }
  const p = pitchOfJob(job)!;
  try {
    const out = await p;
    if (!out) {
      res.status(404).json({ error: "pas assez de thèmes dans ce cours" });
      return;
    }
    res.json(out);
  } catch (err) {
    console.warn(`outils : pitch impossible (${err instanceof Error ? err.message : err})`);
    res.status(502).json({ error: "préparation impossible pour le moment" });
  }
});

/* ---------- 到岸成本 : code HS, droit officiel, TVA, change BCE, prix du marché (lib/landedCost.ts, jury) ---------- */
const landed = new Map<string, Promise<unknown>>();
toolsRouter.get("/:job/landed", requireJury, async (req, res) => {
  const job = String(req.params.job);
  let p = landed.get(job);
  if (!p) {
    if (!toolsLlmAvailable()) {
      res.status(503).json({ error: "IA indisponible" });
      return;
    }
    const b = await baseOf(job);
    if (!b) {
      res.status(404).json({ error: "pas de passage du moteur pour ce cours" });
      return;
    }
    if (!allowed(clientIp(req))) {
      res.status(429).json({ error: "trop de demandes, réessayez dans quelques minutes" });
      return;
    }
    p = productOfJob(job).then((d) => landedCost(b.base, d));
    landed.set(job, p);
    p.catch(() => landed.delete(job));
  }
  try {
    res.json(await p);
  } catch (err) {
    console.warn(`outils : 到岸成本 impossible (${err instanceof Error ? err.message : err})`);
    res.status(502).json({ error: "calcul impossible pour le moment" });
  }
});

const FREE = { comply: compliance, radar, profit, insights } as const;

toolsRouter.get("/:job/:tool", async (req, res) => {
  const make = FREE[req.params.tool as keyof typeof FREE];
  if (!make) {
    res.status(404).json({ error: "outil inconnu" });
    return;
  }
  const b = await baseOf(req.params.job);
  if (!b) {
    res.status(404).json({ error: "pas de données du moteur pour ce cours" });
    return;
  }
  res.json(make(b.base));
});

/* ---------- limite par adresse pour les outils qui appellent Claude ---------- */

const WINDOW_MS = 10 * 60 * 1000;
const MAX_CALLS = 20;
const calls = new Map<string, number[]>();
// une limite par visiteur (adresse donnée par Caddy, clientIp) : req.ip serait celle de Caddy, la même pour tous
// la machine du serveur elle-même (banc d'essai server/bench) n'est pas limitée
const local = (ip: string) => /^(::1|127.0.0.1|::ffff:127.0.0.1)$/.test(ip);
function allowed(ip: string) {
  if (local(ip)) return true;
  const now = Date.now();
  const list = (calls.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= MAX_CALLS) {
    calls.set(ip, list);
    return false;
  }
  list.push(now);
  calls.set(ip, list);
  if (calls.size > 5000) calls.clear();
  return true;
}

/* ---------- 检查我的广告 : la pub telle quelle (images + texte), réservé au jury (lib/access.ts) ---------- */

const MAX_IMAGE_CHARS = 7_000_000; // ≈ 5 Mo d'image

toolsRouter.post("/:job/adcheck", requireJury, async (req, res) => {
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  // infos ajoutées par l'entreprise (prix, contenance, tests…) pour remplir les cases 【待填】 de la pub refaite
  const info = typeof req.body?.info === "string" ? req.body.info.trim().slice(0, 1000) : "";
  const raw: unknown[] = Array.isArray(req.body?.images) ? req.body.images : [];
  if (text.length > 2000 || raw.length > MAX_IMAGES) {
    res.status(400).json({ error: `texte de 2 000 caractères et ${MAX_IMAGES} images au plus` });
    return;
  }
  const images = raw.map((x) => (typeof x === "string" && x.length <= MAX_IMAGE_CHARS ? imageOf(x) : null));
  if (images.some((x) => !x)) {
    res.status(400).json({ error: "images : PNG, JPEG, WebP ou GIF en data URL, 5 Mo au plus chacune" });
    return;
  }
  if (!text && !images.length) {
    res.status(400).json({ error: "déposez une image ou un texte" });
    return;
  }
  const b = await baseOf(String(req.params.job));
  if (!b) {
    res.status(404).json({ error: "pas de données du moteur pour ce cours" });
    return;
  }
  if (!toolsLlmAvailable()) {
    res.status(503).json({ error: "IA indisponible" });
    return;
  }
  if (!allowed(clientIp(req))) {
    res.status(429).json({ error: "trop de demandes, réessayez dans quelques minutes" });
    return;
  }
  try {
    const brand = await brandOfJob(String(req.params.job));
    const key = createHash("sha1").update(JSON.stringify([text, raw, info])).digest("hex");
    res.json(await cachedAnswer<unknown>("adcheck4", b.file, key, async () => adCheck(b.base, { text, images: images as AdImage[], info }, brand, await productOfJob(String(req.params.job)).catch(() => null))));
  } catch (err) {
    console.warn(`outils : adcheck impossible (${err instanceof Error ? err.message : err})`);
    res.status(502).json({ error: "analyse impossible pour le moment" });
  }
});

toolsRouter.post("/:job/adcheck/edit", requireJury, async (req, res) => {
  const image = typeof req.body?.image === "string" ? req.body.image : "";
  const instruction = typeof req.body?.instruction === "string" ? req.body.instruction.trim() : "";
  if (!image || image.length > MAX_IMAGE_CHARS || !imageOf(image) || !instruction || instruction.length > 800) {
    res.status(400).json({ error: "image (data URL, 5 Mo au plus) et consigne (800 caractères au plus) requises" });
    return;
  }
  if (!imageEditAvailable()) {
    res.status(503).json({ error: "图片修改服务未开通" });
    return;
  }
  if (!allowed(clientIp(req))) {
    res.status(429).json({ error: "trop de demandes, réessayez dans quelques minutes" });
    return;
  }
  try {
    res.json({ image: await editImage(image, instruction) });
  } catch (err) {
    console.warn(`outils : retouche impossible (${err instanceof Error ? err.message : err})`);
    res.status(err instanceof ImageEditError ? err.status : 502).json({ error: "图片修改失败，请稍后再试" });
  }
});

const PAID = { claim: verifyClaim, localize, audit, ask: answerQuestion } as const;

toolsRouter.post("/:job/:tool", async (req, res) => {
  const tool = req.params.tool as keyof typeof PAID;
  const run = PAID[tool];
  if (!run) {
    res.status(404).json({ error: "outil inconnu" });
    return;
  }
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (!text || text.length > 2000) {
    res.status(400).json({ error: "texte requis (2 000 caractères au plus)" });
    return;
  }
  const b = await baseOf(req.params.job);
  if (!b) {
    res.status(404).json({ error: "pas de données du moteur pour ce cours" });
    return;
  }
  // 内容体检 marche aussi sans IA (règles seules) ; les deux autres ont besoin de Claude
  if (tool !== "audit" && !toolsLlmAvailable()) {
    res.status(503).json({ error: "IA indisponible" });
    return;
  }
  if (!allowed(clientIp(req))) {
    res.status(429).json({ error: "trop de demandes, réessayez dans quelques minutes" });
    return;
  }
  try {
    // la réécriture garde le nom officiel de la marque (sinon Claude le réinvente : « MAOGEPIN », banc du 6 décembre)
    const brand = tool === "localize" ? await brandOfJob(req.params.job) : null;
    res.json(await cachedAnswer<unknown>(tool, b.file, text, () => (tool === "localize" ? localize(b.base, text, brand) : run(b.base, text))));
  } catch (err) {
    console.warn(`outils : ${tool} impossible (${err instanceof Error ? err.message : err})`);
    res.status(502).json({ error: "analyse impossible pour le moment" });
  }
});
