// L'espace de l'utilisateur connecté avec Zhihu (lib/userSpace.ts) : son historique, sur tous ses appareils.
//
//   GET /api/me   → { linked: false }  (pas connecté : le site garde tout dans le navigateur seulement)
//                 → { linked: true, user: { id, name, avatar }, updatedAt, kv: { [clé]: { v, at } } }
//   PUT /api/me   { kv: { [clé]: { v, at } } }  → { ok, kv, refused }   (401 si pas connecté)
//                 v : la valeur du navigateur (null : effacée) ; at : heure de la modification (ms).
//                 Pour chaque clé, la plus récente gagne ; la réponse contient l'état fusionné.

import { Router } from "express";
import { cookies } from "./auth.js";
import { sessionOf } from "../lib/zhihuAuth.js";
import { mergeSpace, readSpace } from "../lib/userSpace.js";

export const meRouter = Router();

meRouter.get("/", async (req, res) => {
  const l = await sessionOf(cookies(req).zsid);
  res.setHeader("Cache-Control", "no-store");
  if (!l) {
    res.json({ linked: false });
    return;
  }
  const s = await readSpace(l.user);
  res.json({ linked: true, user: l.user, updatedAt: s.updatedAt, kv: s.kv });
});

meRouter.put("/", async (req, res) => {
  const l = await sessionOf(cookies(req).zsid);
  if (!l) {
    res.status(401).json({ error: "pas connecté avec Zhihu" });
    return;
  }
  const kv = (req.body as { kv?: unknown } | undefined)?.kv;
  if (!kv || typeof kv !== "object" || Array.isArray(kv)) {
    res.status(400).json({ error: "kv : objet { clé: { v, at } }" });
    return;
  }
  const { space, refused } = await mergeSpace(l.user, kv as Record<string, unknown>);
  res.json({ ok: true, kv: space.kv, refused });
});
