// Démo figée pour le jury (lib/demo.ts).
//   GET  /api/demo              → DemoInfo[]  les démos disponibles
//   GET  /api/demo/:slug        → DemoInfo    { slug, title, company, market, analysisId, lessonJobId, listingId }
//        Le site (studio.html?demo=<slug>) s'en sert comme d'une entreprise déjà passée par la carte : fiche
//        GET /api/companies/:analysisId, cours GET /api/lessons/:lessonJobId (déjà « ready »), kit
//        GET /api/listings/:listingId (déjà « ready »). Rien n'est recalculé, rien n'est payé.
//   POST /api/demo/:slug/snapshot { title, company, market, analysisId, lessonJobId, listingId? }
//        fige une démo dans server/demo/<slug>/ (à commiter). Seulement depuis la machine du serveur.

import { Router } from "express";
import { demoInfo, demoList, snapshotDemo } from "../lib/demo.js";

export const demoRouter = Router();

demoRouter.get("/", (_req, res) => {
  res.json(demoList());
});

demoRouter.get("/:slug", (req, res) => {
  const d = demoInfo(req.params.slug);
  if (!d) res.status(404).json({ error: "démo introuvable" });
  else res.json(d);
});

const local = (ip: string | undefined) => !!ip && /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(ip);

demoRouter.post("/:slug/snapshot", async (req, res) => {
  if (!local(req.socket.remoteAddress)) {
    res.status(403).json({ error: "seulement depuis la machine du serveur" });
    return;
  }
  const b = (req.body ?? {}) as Record<string, unknown>;
  const s = (k: string) => (typeof b[k] === "string" ? (b[k] as string) : "");
  if (!s("analysisId") || !s("lessonJobId") || !/^[a-z]{2}$/.test(s("market"))) {
    res.status(400).json({ error: "analysisId, lessonJobId et market requis" });
    return;
  }
  try {
    const info = await snapshotDemo(req.params.slug, {
      title: s("title") || s("company"),
      company: s("company"),
      market: s("market"),
      analysisId: s("analysisId"),
      lessonJobId: s("lessonJobId"),
      listingId: s("listingId") || null,
    });
    res.json(info);
  } catch (err) {
    res.status(409).json({ error: err instanceof Error ? err.message : String(err) });
  }
});
