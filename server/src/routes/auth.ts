// Connexion du compte Zhihu (voir lib/zhihuAuth.ts).
//
//   GET  /api/auth/zhihu/start?returnTo=/studio?x=1   → redirige vers la page « 授权 » de Zhihu (ou le faux Zhihu)
//   GET  /api/auth/zhihu/callback?authorization_code=… → échange le code, ouvre la session (cookie zsid),
//                                                        puis renvoie la personne sur returnTo avec « zhihu=linked »
//                                                        (« zhihu=error » si Zhihu refuse)
//   GET  /api/auth/me                                  → { linked, mock, user: { id, name, avatar } | null, expired }
//   POST /api/auth/logout                              → { ok }
//
// Le site : si /api/auth/me dit linked=false au clic sur « analyser », il fait
// location.href = "/api/auth/zhihu/start?returnTo=" + encodeURIComponent(page actuelle) ; au retour, il voit
// « zhihu=linked » dans l'adresse et relance l'analyse tout seul.

import { Router, type Request, type Response } from "express";
import { authorizeUrl, forget, link, newId, oauthConfigured, SESSION_MAX_AGE_S, sessionOf, tokenAlive } from "../lib/zhihuAuth.js";
import { markExistingSeen } from "../lib/bookmarks.js";

export const authRouter = Router();

const MAX_AGE = SESSION_MAX_AGE_S; // 30 jours

export function cookies(req: Request): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

const setCookie = (res: Response, name: string, value: string, maxAge: number) =>
  res.append("Set-Cookie", `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`);

/** seulement une page du site (« /studio… ») : jamais une adresse extérieure */
const safePath = (s: unknown) => (typeof s === "string" && /^\/(?![/\\])/.test(s) ? s.slice(0, 500) : "/");

const withFlag = (path: string, value: string) => `${path}${path.includes("?") ? "&" : "?"}zhihu=${value}`;

authRouter.get("/zhihu/start", (req, res) => {
  const state = newId(12);
  // Zhihu renverra-t-il « state » ? La doc n'en parle pas : la page de retour est donc aussi gardée en cookie
  setCookie(res, "zret", safePath(req.query.returnTo), 900);
  setCookie(res, "zstate", state, 900);
  res.redirect(authorizeUrl(state));
});

authRouter.get("/zhihu/callback", async (req, res) => {
  const c = cookies(req);
  const back = safePath(c.zret);
  setCookie(res, "zret", "", 0);
  setCookie(res, "zstate", "", 0);
  const code = req.query.authorization_code ?? req.query.code;
  // si Zhihu renvoie « state », il doit être le nôtre (sinon : lien forgé par quelqu'un d'autre)
  if (typeof code !== "string" || !code || (typeof req.query.state === "string" && req.query.state !== c.zstate)) {
    res.redirect(withFlag(back, "error"));
    return;
  }
  try {
    const { sid, linked } = await link(code);
    setCookie(res, "zsid", sid, MAX_AGE);
    console.log(`知乎 : compte relié « ${linked.user.name} »${linked.mock ? " (faux Zhihu)" : ""}`);
    // ce qui était déjà en favori avant la liaison n'est pas analysé d'office (seuls les nouveaux favoris le sont)
    markExistingSeen(linked).catch((err) => console.warn(`知乎 favoris : ${err instanceof Error ? err.message : err}`));
    res.redirect(withFlag(back, "linked"));
  } catch (err) {
    console.warn(`知乎 : liaison refusée (${err instanceof Error ? err.message : err})`);
    res.redirect(withFlag(back, "error"));
  }
});

/** faux Zhihu : la page « 授权 » tant que les clés du concours ne sont pas là */
authRouter.get("/zhihu/mock-authorize", (req, res) => {
  if (oauthConfigured()) {
    res.status(404).end();
    return;
  }
  const state = typeof req.query.state === "string" ? req.query.state.replace(/[^\w-]/g, "") : "";
  const ok = `/api/auth/zhihu/callback?authorization_code=mock-${newId(8)}&state=${state}`;
  res.type("html").send(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>知乎授权（模拟）</title><style>
body{margin:0;font-family:system-ui,"PingFang SC","Microsoft YaHei",sans-serif;background:#f6f6f6;display:grid;place-items:center;min-height:100vh}
.card{background:#fff;border-radius:12px;padding:32px 28px;width:min(360px,90vw);box-shadow:0 4px 24px #0001;text-align:center}
.logo{color:#1772f6;font-size:34px;font-weight:800;letter-spacing:2px}.tag{display:inline-block;margin-top:6px;font-size:12px;color:#8590a6;background:#f0f2f7;border-radius:10px;padding:2px 8px}
p{color:#444;line-height:1.7;font-size:15px}ul{text-align:left;color:#666;font-size:14px;line-height:1.9;padding-left:20px}
a.btn{display:block;margin-top:18px;background:#1772f6;color:#fff;text-decoration:none;border-radius:6px;padding:11px;font-size:16px}
a.no{display:block;margin-top:10px;color:#8590a6;font-size:14px;text-decoration:none}</style></head><body><div class="card">
<div class="logo">知乎</div><div class="tag">模拟授权 · 比赛密钥到位后换成真实页面</div>
<p>「刘看山 · 你的 AI 出海伙伴」申请使用你的知乎账号</p>
<ul><li>获取你的公开信息（昵称、头像）</li><li>读取你的公开内容：收藏夹</li></ul>
<a class="btn" href="${ok}">同意授权</a><a class="no" href="/api/auth/zhihu/callback?error=denied">取消</a>
</div></body></html>`);
});

authRouter.get("/me", async (req, res) => {
  const l = await sessionOf(cookies(req).zsid);
  res.json({ linked: !!l, mock: l?.mock ?? !oauthConfigured(), user: l?.user ?? null, expired: l ? !tokenAlive(l) : false });
});

authRouter.post("/logout", async (req, res) => {
  const sid = cookies(req).zsid;
  if (sid) await forget(sid);
  setCookie(res, "zsid", "", 0);
  res.json({ ok: true });
});
