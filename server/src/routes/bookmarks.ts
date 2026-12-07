// « 收藏 → 出海课 » (voir lib/bookmarks.ts). Toutes les routes demandent un compte Zhihu relié (cookie zsid) : 401 sinon.
//
//   GET  /api/bookmarks          → { items: BookmarkItem[], checkedAt, expired }
//        BookmarkItem : { url, title, text, detectedAt, status: "analyzing"|"found"|"started"|"skipped"|"failed",
//                         product, brand, company, direction: "export"|"import", market, reason, jobId, error }
//        jobId : suivre la fabrication du cours avec GET /api/lessons/:jobId (comme le bouton « 生成我的市场课程 »)
//   GET  /api/bookmarks/favorites → { favorites: [{ url, title, text }] } : favoris pas encore analysés (d’avant la connexion)
//   POST /api/bookmarks/check    → regarde les favoris tout de suite (sinon tous les 3 jours) → { items: nouveaux }
//   POST /api/bookmarks/analyze  { url, title?, text? } → un contenu Zhihu précis (favori ancien ou lien collé) → { item }
//        L'IA repère seulement le produit (status "found") : aucun cours n'est lancé d'office.
//   POST /api/bookmarks/start    { url, market? } → la personne a choisi ce produit : son cours se lance → { item }

import { Router } from "express";
import type { Response } from "express";
import { analyzeFavorite, bookmarksOf, checkUser, readFavorites, startFavorite, ZhihuExpired } from "../lib/bookmarks.js";
import { sessionOf, tokenAlive } from "../lib/zhihuAuth.js";
import { cookies } from "./auth.js";

export const bookmarksRouter = Router();

bookmarksRouter.use(async (req, res, next) => {
  const l = await sessionOf(cookies(req).zsid);
  if (!l) {
    res.status(401).json({ error: "compte Zhihu non relié", login: "/api/auth/zhihu/start" });
    return;
  }
  res.locals.linked = l;
  next();
});

/**
 * Échec de lecture des favoris. Jeton expiré : 401 avec expired=true (le site affiche « 重新登录 ») ; autre panne :
 * 502 avec un message en chinois pour la personne (le détail reste dans le journal du serveur).
 */
function readFailed(res: Response, err: unknown) {
  if (err instanceof ZhihuExpired) {
    res.status(401).json({ error: err.message, expired: true, login: "/api/auth/zhihu/start" });
    return;
  }
  console.warn(`知乎收藏 : ${err instanceof Error ? err.message : err}`);
  res.status(502).json({ error: "暂时读不到你的知乎收藏，请稍后再试。" });
}

bookmarksRouter.get("/", async (_req, res) => {
  const l = res.locals.linked;
  const st = await bookmarksOf(l);
  res.json({ items: st.items, checkedAt: st.checkedAt, expired: !tokenAlive(l) });
});

// les favoris pas encore analysés (ceux d'avant la connexion), à analyser un par un avec /analyze
bookmarksRouter.get("/favorites", async (_req, res) => {
  const l = res.locals.linked;
  try {
    const done = new Set((await bookmarksOf(l)).items.map((i) => i.url));
    res.json({ favorites: (await readFavorites(l)).filter((f) => !done.has(f.url)).slice(0, 30) });
  } catch (err) {
    readFailed(res, err);
  }
});

bookmarksRouter.post("/check", async (_req, res) => {
  try {
    res.json({ items: await checkUser(res.locals.linked) });
  } catch (err) {
    readFailed(res, err);
  }
});

bookmarksRouter.post("/analyze", async (req, res) => {
  const { url, title, text } = (req.body ?? {}) as Record<string, unknown>;
  if (typeof url !== "string" || !/^https?:\/\/([\w-]+\.)*zhihu\.com\//.test(url)) {
    res.status(400).json({ error: "lien Zhihu attendu" });
    return;
  }
  const item = await analyzeFavorite(res.locals.linked.user.id, {
    url,
    title: typeof title === "string" ? title.slice(0, 200) : "",
    text: typeof text === "string" ? text.slice(0, 3_000) : "",
  });
  res.json({ item });
});

// la personne choisit un produit repéré dans ses favoris : son cours se lance (market facultatif, même sens)
bookmarksRouter.post("/start", async (req, res) => {
  const { url, market } = (req.body ?? {}) as Record<string, unknown>;
  if (typeof url !== "string") {
    res.status(400).json({ error: "url attendue" });
    return;
  }
  const item = await startFavorite(res.locals.linked.user.id, url, typeof market === "string" ? market : null);
  if (!item) {
    res.status(404).json({ error: "这条收藏还没有找到产品" });
    return;
  }
  res.json({ item });
});
