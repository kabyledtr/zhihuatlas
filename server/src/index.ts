import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import { analyzeRouter } from "./routes/analyze.js";
import { lessonsRouter } from "./routes/lessons.js";
import { ttsRouter } from "./routes/tts.js";
import { sttRouter } from "./routes/stt.js";
import { questionsRouter } from "./routes/questions.js";
import { wechatRouter } from "./routes/wechat.js";
import { companiesRouter } from "./routes/companies.js";
import { imgRouter } from "./routes/img.js";
import { basicsRouter } from "./routes/basics.js";
import { scoutRouter } from "./routes/scout.js";
import { startScoutTimer } from "./lib/scout.js";
import { storyRouter } from "./routes/story.js";
import { authRouter } from "./routes/auth.js";
import { bookmarksRouter } from "./routes/bookmarks.js";
import { listingsRouter } from "./routes/listings.js";
import { startBookmarksTimer } from "./lib/bookmarks.js";
import { startWatchTimer } from "./lib/watch.js";
import { demoRouter } from "./routes/demo.js";
import { loadDemos } from "./lib/demo.js";
import { toolsRouter } from "./routes/tools.js";
import { compareRouter } from "./routes/compare.js";
import { meRouter } from "./routes/me.js";
import { accessRouter, juryFromAccount, requireJury } from "./lib/access.js";
import { scrubZhihu } from "./lib/scrub.js";

// secrets (clé Anthropic…) lus dans le fichier .env à la racine, s'il existe (jamais commité)
try {
  process.loadEnvFile(fileURLToPath(new URL("../../.env", import.meta.url)));
} catch {
  // pas de .env : on garde les variables d'environnement déjà présentes
}

const app = express();
app.disable("x-powered-by");
// l'espace de l'utilisateur connecté (son historique) : peut dépasser 1 Mo (logos en image intégrée), d'où son
// propre lecteur JSON, placé avant celui de tout le site
app.use("/api/me", express.json({ limit: "8mb" }), meRouter);
// 检查我的广告 : la pub en images (4 × 5 Mo au plus), d'où son propre lecteur JSON avant celui du site
app.use(/^\/api\/tools\/[^/]+\/adcheck(\/edit)?$/, express.json({ limit: "30mb" }));
// 1 Mo : le site peut envoyer un cours entier (message WeChat avec le contenu de test)
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

// version publique / version jury (code d'invitation) : lib/access.ts ; le code suit le compte Zhihu d'un juré connecté
app.use("/api", juryFromAccount);
// aucune réponse ne laisse sortir l'identifiant d'application Zhihu (utm_source des liens Zhihu, lib/scrub.ts)
app.use("/api", (_req, res, next) => {
  const json = res.json.bind(res);
  res.json = (body) => json(scrubZhihu(body));
  next();
});
app.use("/api/access", accessRouter);
// réservé au jury : WeChat (sauf l'état), l'abonnement WeChat du 商机助手, les favoris Zhihu (ils lancent le moteur),
// la comparaison des pays (recherches payantes). Le reste du site marche pour tous.
app.use("/api/wechat", (req, res, next) => (req.method === "GET" && req.path === "/status" ? next() : requireJury(req, res, next)));
app.post("/api/scout", requireJury);
app.use("/api/bookmarks", requireJury);
app.post("/api/compare", requireJury);
app.use("/api/questions", questionsRouter);
app.use("/api/analyze", analyzeRouter);
app.use("/api/lessons", lessonsRouter);
app.use("/api/tts", ttsRouter);
app.use("/api/stt", sttRouter);
app.use("/api/wechat", wechatRouter);
app.use("/api/companies", companiesRouter);
app.use("/api/img", imgRouter);
app.use("/api/basics", basicsRouter);
app.use("/api/scout", scoutRouter);
startScoutTimer();
app.use("/api/story", storyRouter);
app.use("/api/auth", authRouter);
app.use("/api/bookmarks", bookmarksRouter);
app.use("/api/listings", listingsRouter);
// démos figées pour le jury (server/demo/<slug>/) : studio.html?demo=<slug>
app.use("/api/demo", demoRouter);
// 出海工具箱 : 卖点验证, 本地化改写, 合规清单, 内容体检, 选品雷达, 利润计算 sur le passage du moteur d'un cours
app.use("/api/tools", toolsRouter);
// « 不知道去哪？» : comparatif rapide de toutes les destinations (carte des marchés)
app.use("/api/compare", compareRouter);
void loadDemos();
startBookmarksTimer();
startWatchTimer();

// toute réponse de /api est du JSON, même en cas d'erreur : route inconnue, JSON mal formé, exception d'une route
// (sinon Express renvoie une page HTML avec la pile d'appels, illisible pour le site)
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "route introuvable" });
});

// en ligne : le site construit (npx vite build web → web/dist) est servi par ce même serveur.
// En développement, c'est Vite qui sert le site : web/dist n'existe pas et rien ne change.
const site = fileURLToPath(new URL("../../web/dist/", import.meta.url));
if (existsSync(site)) {
  // studio.html, map.html… : l'adresse sans « .html » marche aussi ; les fichiers aux noms hachés gardés un an
  app.use(express.static(site, { extensions: ["html"], setHeaders: (res, p) => /[\\/]assets[\\/]/.test(p) && res.setHeader("Cache-Control", "public, max-age=31536000, immutable") }));
  console.log(`site servi depuis ${site}`);
}
app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) return next(err);
  const e = err as { status?: number; statusCode?: number; type?: string; message?: string };
  const status = e.status ?? e.statusCode ?? 500;
  if (status >= 500) console.warn(`erreur serveur : ${e.message ?? err}`);
  const error = e.type === "entity.parse.failed" ? "JSON invalide" : e.type === "entity.too.large" ? "envoi trop gros (1 Mo au plus)" : status >= 500 ? "erreur du serveur" : (e.message ?? "requête invalide");
  res.status(status).json({ error });
});

const port = Number(process.env.PORT) || 3000;

app.listen(port, () => {
  console.log(`server: http://localhost:${port}`);
});
