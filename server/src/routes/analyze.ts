import { randomUUID } from "node:crypto";
import { Router } from "express";
import type { Analysis, CompanyInfo } from "../../../shared/types.js";
import { analyzePositioning } from "../lib/deep.js";
import { engineAvailable, engineMarket } from "../lib/engine.js";
import { startLesson } from "./lessons.js";
import { isJury } from "../lib/access.js";
import { quickProfile } from "../lib/quick.js";
import { getCatalog } from "../lib/catalog.js";
import { guardQuick } from "../lib/guard.js";
import { loadAnalysis, loadLogo, saveAnalysis, saveLogo, updateAnalysis } from "../lib/store.js";

// Analyse d'une entreprise à partir de son site. Contrat complet : shared/types.ts (Analysis).
// 1. POST /api/analyze : lecture rapide (quelques secondes) → réponse tout de suite ;
//    l'analyse de fond (positionnement) continue en arrière-plan et s'enregistre.
// 2. GET /api/analyze/:id : pour suivre l'analyse de fond.
// 3. PATCH /api/analyze/:id : fiche confirmée par la personne, marchés choisis sur la carte.

export const analyzeRouter = Router();

/** « dji.com », « www.x.fr/shop » → adresse complète ; null si ce n'est pas une adresse web */
function normalizeUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const value = raw.trim();
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`);
    if (!/^https?:$/.test(url.protocol) || !url.hostname.includes(".")) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** lance l'analyse de fond sans la faire attendre ; son résultat est enregistré quand elle finit */
function runDeep(id: string, html: string, cheap = false) {
  void (async () => {
    const a = await updateAnalysis(id, (x) => {
      x.deep.status = "running";
      x.deep.startedAt = new Date().toISOString();
    });
    if (!a) return;
    try {
      // le catalogue se lit tout de suite (la page 确认 le demandera : même lecture partagée), puis le garde-fou
      // corrige la fiche là où le script s'est trompé (produits, ville, rubriques), avant l'analyse de fond
      const q = a.quick;
      // 2 min au plus : un site qui ne répond pas ne bloque jamais l'analyse de fond
      const cat = await within(120_000, getCatalog(id, q.url, q.prices?.currency ?? null, {
        name: q.name,
        description: q.description,
        location: q.location ?? null,
        categories: q.categories,
      })).catch(() => null);
      const quick = (await within(120_000, guardQuick(q, cat?.items ?? q.productList ?? [], cat?.kind === "software", cheap)).catch(() => null)) ?? q;
      if (quick !== q) await updateAnalysis(id, (x) => void (x.quick = quick));
      const { engine, pagesRead, result } = await analyzePositioning(quick, html, cheap);
      await updateAnalysis(id, (x) => {
        Object.assign(x.deep, { status: "done", engine, pagesRead, result, finishedAt: new Date().toISOString() });
      });
    } catch (err) {
      await updateAnalysis(id, (x) => {
        Object.assign(x.deep, { status: "failed", error: err instanceof Error ? err.message : String(err), finishedAt: new Date().toISOString() });
      });
    }
  })();
}

analyzeRouter.post("/", async (req, res) => {
  const url = normalizeUrl((req.body ?? {}).url);
  if (!url) {
    res.status(400).json({ error: "url est obligatoire (adresse web)" });
    return;
  }
  try {
    const { quick, logo, html } = await quickProfile(url);
    const analysis: Analysis = {
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      quick,
      deep: { status: "pending", engine: null, startedAt: null, finishedAt: null, pagesRead: 0, result: null, error: null },
      company: null,
      markets: [],
    };
    await saveAnalysis(analysis);
    if (logo) await saveLogo(analysis.id, logo);
    // public (sans code jury) : analyse par Claude Haiku, sans recherche web (lib/deep.ts)
    runDeep(analysis.id, html, !isJury(req));
    res.status(201).json(analysis);
  } catch (err) {
    // site injoignable, adresse interdite, trop lent…
    res.status(422).json({ error: err instanceof Error ? err.message : "lecture du site impossible" });
  }
});

analyzeRouter.get("/:id", async (req, res) => {
  const a = await loadAnalysis(req.params.id);
  if (!a) {
    res.status(404).json({ error: "analyse introuvable" });
    return;
  }
  res.json(a);
});

analyzeRouter.get("/:id/logo", async (req, res) => {
  const logo = await loadLogo(req.params.id);
  if (!logo) {
    res.status(404).end();
    return;
  }
  res.setHeader("content-type", logo.type);
  res.setHeader("cache-control", "public, max-age=86400");
  // une image ne doit jamais être interprétée comme une page
  res.setHeader("content-security-policy", "default-src 'none'; style-src 'unsafe-inline'");
  res.setHeader("x-content-type-options", "nosniff");
  res.send(logo.body);
});

analyzeRouter.patch("/:id", async (req, res) => {
  const body = (req.body ?? {}) as { company?: Partial<CompanyInfo>; markets?: unknown };
  const company = body.company;
  if (company !== undefined && (typeof company !== "object" || company === null || typeof company.name !== "string")) {
    res.status(400).json({ error: "company.name est obligatoire" });
    return;
  }
  if (body.markets !== undefined && !(Array.isArray(body.markets) && body.markets.every((m) => typeof m === "string"))) {
    res.status(400).json({ error: "markets doit être une liste de textes" });
    return;
  }
  const a = await updateAnalysis(req.params.id, (x) => {
    if (company)
      x.company = {
        name: company.name!.trim().slice(0, 100),
        city: typeof company.city === "string" ? company.city.slice(0, 40) : null,
        about: typeof company.about === "string" ? company.about.slice(0, 4000) : "",
      };
    if (Array.isArray(body.markets)) x.markets = (body.markets as string[]).slice(0, 30).map((m) => m.slice(0, 40));
  });
  if (!a) {
    res.status(404).json({ error: "analyse introuvable" });
    return;
  }
  // marchés choisis : le cours de chacun commence à se fabriquer tout de suite (3 au plus, ENGINE_PRESTART=0 pour couper)
  // (jury seulement : la version publique écrit son cours avec Claude seul quand on clique, lib/access.ts)
  if (Array.isArray(body.markets) && process.env.ENGINE_PRESTART !== "0" && engineAvailable() && isJury(req))
    for (const m of a.markets.filter((x) => engineMarket(x)).slice(0, 3)) startLesson(m, a.company?.name ?? a.quick.name, a.id);
  res.json(a);
});

/** la promesse, ou null si elle n'a pas fini à temps */
function within<T>(ms: number, p: Promise<T>): Promise<T | null> {
  return Promise.race([p, new Promise<null>((ok) => setTimeout(() => ok(null), ms).unref())]);
}
