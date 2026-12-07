// Deux versions du site (demande de Flo, avant la publication) :
// - visiteur sans code : tout le parcours marche, mais le cours est écrit par Claude seul (lib/liteLesson.ts, quelques
//   centimes) ; WeChat, la comparaison des pays et l'envoi WeChat du 商机助手 sont fermés (403 { locked: "jury" }).
// - jury : un code d'invitation (JURY_CODE dans .env, jamais commité) ouvre tout, avec le vrai moteur.
//
//   GET    /api/access            → { jury, lite }      lite = la version publique est active (JURY_CODE présent)
//   POST   /api/access  { code }  → 200 { jury: true } | 401 { error } | 429 { error } (5 essais ratés / 10 min / adresse)
//   DELETE /api/access            → { jury: false }     (le navigateur oublie le code)
//
// Compte Zhihu : un juré connecté à Zhihu qui a le code (entré avant ou après la connexion) le garde sur son compte
// (data/jury-users.json : identifiant Zhihu → signature du code). Sur un autre appareil, il lui suffit de se connecter
// à Zhihu : le cookie « zjury » est reposé tout seul (juryFromAccount). « 退出 » (DELETE) le retire aussi du compte.
// Jamais avec le faux Zhihu (compte « mock » partagé par tous).
//
// Sans JURY_CODE dans .env (machine de dev), il n'y a pas de version publique : tout reste ouvert, comme avant.
// Le cookie « zjury » (HttpOnly, 30 jours) contient une signature tirée du code : changer le code ferme tous les
// navigateurs déjà entrés.

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { type NextFunction, type Request, type Response, Router } from "express";
import { fileURLToPath } from "node:url";
import { cookies } from "../routes/auth.js";
import { jsonFile } from "./jsonFile.js";
import { sessionOf } from "./zhihuAuth.js";

const COOKIE = "zjury";
const MAX_AGE = 30 * 24 * 3600;
const FAIL_MAX = 5;
const FAIL_WINDOW_MS = 10 * 60 * 1000;

const code = () => (process.env.JURY_CODE ?? "").trim();
/** la version publique (Claude seul) n'existe que si un code jury est configuré */
export const liteActive = () => code().length > 0;

const ticket = () => createHmac("sha256", createHash("sha256").update(`zl-jury|${code()}`).digest()).update("jury-v1").digest("hex");

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** true : ce navigateur a le code jury (ou il n'y a pas de version publique) */
export function isJury(req: Request): boolean {
  if (!liteActive()) return true;
  const c = cookies(req)[COOKIE];
  return !!c && same(c, ticket());
}

/** l'adresse du visiteur (Caddy la met dans X-Forwarded-For) */
export function clientIp(req: Request): string {
  const fwd = req.headers["x-forwarded-for"];
  const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(",")[0]?.trim();
  return first || req.socket.remoteAddress || "?";
}

export const LOCKED = { error: "评委版功能：请输入邀请码", locked: "jury" } as const;

/** route réservée au jury : 403 { locked: "jury" } pour les autres */
export function requireJury(req: Request, res: Response, next: NextFunction) {
  if (isJury(req)) return next();
  res.status(403).json(LOCKED);
}

const setCookie = (req: Request, res: Response, value: string, maxAge: number) => {
  const secure = req.secure || req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
  res.append("Set-Cookie", `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`);
};

const fails = new Map<string, number[]>();

export const accessRouter = Router();

accessRouter.get("/", (req, res) => {
  res.json({ jury: isJury(req), lite: liteActive() });
});

accessRouter.post("/", (req, res) => {
  if (!liteActive()) {
    res.json({ jury: true });
    return;
  }
  const ip = clientIp(req);
  const now = Date.now();
  const recent = (fails.get(ip) ?? []).filter((t) => now - t < FAIL_WINDOW_MS);
  if (recent.length >= FAIL_MAX) {
    res.status(429).json({ error: "试错次数太多，请 10 分钟后再试" });
    return;
  }
  const given = typeof req.body?.code === "string" ? req.body.code.trim() : "";
  if (!given || !same(createHash("sha256").update(given).digest("hex"), createHash("sha256").update(code()).digest("hex"))) {
    recent.push(now);
    fails.set(ip, recent);
    res.status(401).json({ error: "邀请码不对" });
    return;
  }
  fails.delete(ip);
  setCookie(req, res, ticket(), MAX_AGE);
  res.json({ jury: true });
});

accessRouter.delete("/", async (req, res) => {
  setCookie(req, res, "", 0);
  const id = await accountOf(req);
  if (id) {
    const all = await juryUsers.get();
    if (id in all) {
      delete all[id];
      await juryUsers.save().catch(() => undefined);
    }
  }
  res.json({ jury: !liteActive() });
});

/* ---------- le code jury suit le compte Zhihu ---------- */

const juryUsers = jsonFile<Record<string, string>>(fileURLToPath(new URL("../../data/jury-users.json", import.meta.url)), () => ({}));

/** identifiant Zhihu de ce navigateur (vrai compte seulement), sinon null */
async function accountOf(req: Request): Promise<string | null> {
  const l = await sessionOf(cookies(req).zsid);
  return l && !l.mock ? l.user.id : null;
}

/** pour toutes les routes /api : retient le code sur le compte d'un juré connecté, et le rend sur un autre appareil */
export async function juryFromAccount(req: Request, res: Response, next: NextFunction) {
  if (!liteActive() || !cookies(req).zsid) return next();
  try {
    const id = await accountOf(req);
    if (id) {
      const all = await juryUsers.get();
      const t = ticket();
      if (isJury(req)) {
        if (all[id] !== t) {
          all[id] = t;
          await juryUsers.save();
        }
      } else if (all[id] && same(all[id], t)) {
        setCookie(req, res, t, MAX_AGE);
        // la suite de CETTE demande voit déjà le code
        req.headers.cookie = `${req.headers.cookie ?? ""}; ${COOKIE}=${t}`;
      }
    }
  } catch (err) {
    console.warn(`jury par compte Zhihu : ${err instanceof Error ? err.message : err}`);
  }
  next();
}

/* ---------- limites de la version publique (cours écrits par Claude) ---------- */

const PER_HOUR = 3;
const perIp = new Map<string, number[]>();
let day = "";
let spentMicros = 0;
/** plafond de la journée pour toute la version publique, en dollars (LITE_DAILY_USD, défaut 5) */
const dailyMicros = () => Math.round((Number(process.env.LITE_DAILY_USD) || 5) * 1_000_000);
const today = () => new Date().toISOString().slice(0, 10);

/** null : ce visiteur peut lancer un cours simplifié ; sinon la raison du refus (affichée telle quelle) */
export function liteRefusal(req: Request): string | null {
  if (today() !== day) {
    day = today();
    spentMicros = 0;
  }
  if (spentMicros >= dailyMicros()) return "今天的体验额度已用完，明天再来，或输入评委邀请码";
  const ip = clientIp(req);
  const recent = (perIp.get(ip) ?? []).filter((t) => Date.now() - t < 3600_000);
  if (recent.length >= PER_HOUR) return "体验版每小时最多生成 3 门课，请稍后再试";
  recent.push(Date.now());
  perIp.set(ip, recent);
  return null;
}

/** compte ce qu'a coûté un cours simplifié dans le plafond du jour */
export function recordLiteSpend(micros: number) {
  if (today() !== day) {
    day = today();
    spentMicros = 0;
  }
  spentMicros += micros;
}
