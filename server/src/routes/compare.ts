// « 不知道去哪？帮我比较 » (carte des marchés) : comparatif rapide de toutes les destinations (lib/compare.ts).
//
//   POST /api/compare      { analysisId? | companyId?, company?, markets?: string[] }  → { id }
//        markets : identifiants de la carte (us, fr…) ; défaut : les 5 pays à l'étranger
//   GET  /api/compare/:id  → { status: "running" | "done" | "error", progress 0..1, result?, error? }
//        result = { product, mine{price,currency}|null, best, summaryZh, costUsd,
//                   markets[{ id, nameZh, score|null, rank, confidence ok|low,
//                             demand{reviews,products,query,url}|null, price{median,low,high,currency,n,medianUsd}|null,
//                             top3Share|null, lowRated|null, zhihu{votes,count,items[{title,url,votes}]}|null, pros[], cons[] }] }
// Le même produit et les mêmes pays dans les 6 h : on rend le même comparatif (pas de nouvelle dépense).
// Un comparatif terminé est aussi écrit sur le disque (data/compares/<id>.json) : GET /:id le retrouve après un
// redémarrage (historique des utilisateurs).

import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Router } from "express";
import { companyBrief } from "../lib/companyBrief.js";
import { getCompany } from "../lib/companies.js";
import { ABROAD, type CompareResult, compareMarkets } from "../lib/compare.js";
import { engineMarket } from "../lib/engine.js";

export const compareRouter = Router();

interface Job {
  id: string;
  key: string;
  status: "running" | "done" | "error";
  progress: number;
  result?: CompareResult;
  error?: string;
  at: number;
}
const jobs = new Map<string, Job>();
const byKey = new Map<string, string>();
const KEEP_MS = 6 * 60 * 60 * 1000;
const DIR = fileURLToPath(new URL("../../data/compares/", import.meta.url));
const SAFE_ID = /^[\w-]{1,80}$/;
const keep = async (j: Job) => {
  await mkdir(DIR, { recursive: true });
  await writeFile(`${DIR}${j.id}.json`, JSON.stringify({ id: j.id, key: j.key, at: j.at, result: j.result })).catch(() => {});
};
async function fromDisk(id: string): Promise<Job | null> {
  if (!SAFE_ID.test(id)) return null;
  try {
    const d = JSON.parse(await readFile(`${DIR}${id}.json`, "utf8")) as Pick<Job, "id" | "key" | "at" | "result">;
    return { ...d, status: "done", progress: 1 };
  } catch {
    return null;
  }
}

compareRouter.post("/", async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const id = typeof body.analysisId === "string" ? body.analysisId : typeof body.companyId === "string" ? body.companyId : null;
  const markets = (Array.isArray(body.markets) ? body.markets : ABROAD).filter((m): m is string => typeof m === "string" && !!engineMarket(m)).slice(0, 12);
  if (!markets.length) {
    res.status(400).json({ error: "markets : aucun marché connu" });
    return;
  }
  const profile = id ? await getCompany(id).catch(() => null) : null;
  const brief = companyBrief(profile, typeof body.company === "string" ? body.company : "");
  if (!profile && !brief.name) {
    res.status(400).json({ error: "analysisId ou company requis" });
    return;
  }
  const product = brief.product.trim();
  // sans produit, la recherche Amazon ne mesure rien (et coûte quand même)
  if (!product) {
    res.status(400).json({ error: "produit inconnu : analyse d'abord le site de l'entreprise" });
    return;
  }
  // le prix de l'article étudié, sinon le premier prix du site
  const mine = brief.item?.price && brief.item.currency ? { price: brief.item.price, currency: brief.item.currency } : brief.prices[0] ? { price: brief.prices[0].price, currency: brief.prices[0].currency } : null;
  const key = `${product}|${mine?.price ?? ""}${mine?.currency ?? ""}|${[...markets].sort().join(",")}`;
  const known = jobs.get(byKey.get(key) ?? "");
  if (known && known.status !== "error" && Date.now() - known.at < KEEP_MS) {
    res.json({ id: known.id });
    return;
  }
  const job: Job = { id: randomUUID(), key, status: "running", progress: 0, at: Date.now() };
  jobs.set(job.id, job);
  byKey.set(key, job.id);
  res.status(201).json({ id: job.id });
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 4 * 60 * 1000);
  compareMarkets({ product, mine, markets }, (p) => (job.progress = Math.max(job.progress, Math.min(0.95, p))), stop.signal)
    .then((result) => {
      job.result = result;
      job.status = "done";
      job.progress = 1;
      void keep(job);
      console.log(`comparatif « ${product} » : ${result.markets.map((m) => `${m.id} ${m.score ?? "—"}`).join(", ")} (${result.costUsd.toFixed(2)} $)`);
    })
    .catch((e: unknown) => {
      job.status = "error";
      job.error = "暂时没法完成比较，请稍后再试。";
      console.warn(`comparatif « ${product} » : ${(e as Error).message}`);
    })
    .finally(() => clearTimeout(timer));
  // ménage : les vieux comparatifs
  for (const [k, j] of jobs) if (Date.now() - j.at > KEEP_MS) jobs.delete(k);
});

compareRouter.get("/:id", async (req, res) => {
  const j = jobs.get(req.params.id) ?? (await fromDisk(req.params.id));
  if (!j) {
    res.status(404).json({ error: "comparatif introuvable" });
    return;
  }
  res.json({ status: j.status, progress: j.progress, result: j.result, error: j.error });
});
