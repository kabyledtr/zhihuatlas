// GET /api/img?u=<adresse d'une image> : renvoie l'image d'un site public, depuis notre adresse.
// La page peut alors la lire pixel par pixel (retirer un fond blanc, recadrer le produit), ce que le
// navigateur interdit pour une image venant d'un autre site. Mêmes protections que la lecture des
// sites : adresses publiques seulement, taille limitée, images seulement.

import { Router } from "express";
import { fetchPublic } from "../lib/fetchPage.js";

export const imgRouter = Router();

const MAX = 6_000_000;

imgRouter.get("/", async (req, res) => {
  const u = typeof req.query.u === "string" ? req.query.u : "";
  if (!/^https?:\/\//i.test(u) || u.length > 2000) {
    res.status(400).json({ error: "adresse invalide" });
    return;
  }
  try {
    const r = await fetchPublic(u, { timeoutMs: 10_000, maxBytes: MAX, accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8" });
    const type = r.type.split(";")[0]!.trim().toLowerCase();
    if (r.status < 200 || r.status >= 300 || !type.startsWith("image/") || type.includes("svg") || r.body.length >= MAX) {
      res.status(415).json({ error: "pas une image" });
      return;
    }
    res.setHeader("content-type", type);
    res.setHeader("cache-control", "public, max-age=86400");
    res.setHeader("x-content-type-options", "nosniff");
    res.send(r.body);
  } catch {
    res.status(502).json({ error: "image introuvable" });
  }
});
