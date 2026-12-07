// Compte Zhihu relié (知乎 OAuth, doc : developer.zhihu.com/docs?key=zhihu_oauth_integrated).
//
// Clés dans .env (jamais commitées), données par la page du concours (à partir du 5/12) :
//   ZHIHU_OAUTH_APP_ID, ZHIHU_OAUTH_APP_KEY
//   ZHIHU_OAUTH_REDIRECT_URI : l'adresse de retour déclarée chez Zhihu, au caractère près
//     (par défaut http://localhost:5173/api/auth/zhihu/callback : le site, qui relaie /api au serveur)
//   ZHIHU_OAUTH_USER_URL : l'adresse « 获取用户信息 », absente de la doc (par défaut https://openapi.zhihu.com/user)
// Sans ZHIHU_OAUTH_APP_ID : faux Zhihu (page « 授权 » simulée servie par le serveur), le reste du parcours est identique.
//
// Le jeton Zhihu (valable 1 h) reste sur le serveur : le navigateur n'a qu'un cookie de session (zsid).

import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { jsonFile } from "./jsonFile.js";

const FILE = fileURLToPath(new URL("../../data/zhihu-users.json", import.meta.url));
const OPENAPI = "https://openapi.zhihu.com";

export interface ZhihuUser {
  id: string;
  name: string;
  avatar: string | null;
}

export interface Linked {
  user: ZhihuUser;
  /** jeton OAuth de l'utilisateur ; null avec le faux Zhihu */
  token: string | null;
  expiresAt: number | null;
  mock: boolean;
  linkedAt: string;
}

export const oauthConfigured = () => !!(process.env.ZHIHU_OAUTH_APP_ID && process.env.ZHIHU_OAUTH_APP_KEY);
export const redirectUri = () => process.env.ZHIHU_OAUTH_REDIRECT_URI ?? "http://localhost:5173/api/auth/zhihu/callback";

export const newId = (n = 18) => randomBytes(n).toString("base64url");

/** page où envoyer la personne : la vraie page Zhihu, ou le faux Zhihu */
export function authorizeUrl(state: string): string {
  if (!oauthConfigured()) return `/api/auth/zhihu/mock-authorize?state=${encodeURIComponent(state)}`;
  const q = new URLSearchParams({ redirect_uri: redirectUri(), app_id: process.env.ZHIHU_OAUTH_APP_ID!, response_type: "code", state });
  return `${OPENAPI}/authorize?${q}`;
}

/* ---------- sessions gardées sur disque (survivent au redémarrage du serveur) ---------- */

/** durée du cookie de session (30 jours) : au-delà, la session n'a plus de navigateur et est effacée */
export const SESSION_MAX_AGE_S = 30 * 24 * 3600;

const store = jsonFile<Record<string, Linked>>(FILE, () => ({}), (all) => {
  const old = Date.now() - SESSION_MAX_AGE_S * 1000;
  for (const [sid, l] of Object.entries(all)) if (!(Date.parse(l.linkedAt) > old)) delete all[sid];
});

export async function sessionOf(sid: string | undefined): Promise<Linked | null> {
  if (!sid) return null;
  return (await store.get())[sid] ?? null;
}

export async function allLinked(): Promise<Linked[]> {
  // une personne reliée deux fois (deux navigateurs) ne compte qu'une fois : sa liaison la plus récente
  const byUser = new Map<string, Linked>();
  const all = Object.values(await store.get()).sort((x, y) => x.linkedAt.localeCompare(y.linkedAt));
  for (const l of all) byUser.set(l.user.id, l);
  return [...byUser.values()];
}

export async function forget(sid: string) {
  const s = await store.get();
  delete s[sid];
  await store.save();
}

/** Zhihu a refusé le jeton (révoqué, ou expiré plus tôt que prévu) : la personne devra se reconnecter */
export async function expire(l: Linked) {
  if (l.mock || l.expiresAt === 0) return;
  l.expiresAt = 0;
  await store.save();
}

/* ---------- échange du code contre le jeton, puis profil ---------- */

/** authorization_code → session ; renvoie l'identifiant de session à mettre en cookie */
export async function link(code: string): Promise<{ sid: string; linked: Linked }> {
  const linked = oauthConfigured() ? await realLink(code) : mockLink();
  const sid = newId();
  (await store.get())[sid] = linked;
  await store.save();
  return { sid, linked };
}

function mockLink(): Linked {
  return {
    user: { id: "mock-zhihu-user", name: "知乎用户（模拟）", avatar: null },
    token: null,
    expiresAt: null,
    mock: true,
    linkedAt: new Date().toISOString(),
  };
}

async function realLink(code: string): Promise<Linked> {
  const body = new URLSearchParams({
    app_id: process.env.ZHIHU_OAUTH_APP_ID!,
    app_key: process.env.ZHIHU_OAUTH_APP_KEY!,
    grant_type: "authorization_code",
    redirect_uri: redirectUri(),
    code,
  });
  const res = await fetch(`${OPENAPI}/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body,
    signal: AbortSignal.timeout(10_000),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const data = (json.data ?? json.Data ?? json) as Record<string, unknown>;
  const token = typeof data.access_token === "string" ? data.access_token : null;
  if (!res.ok || !token) throw new Error(`Zhihu access_token refusé (HTTP ${res.status}${json.message ? ` : ${String(json.message).slice(0, 80)}` : ""})`);
  const expiresIn = Number(data.expires_in) || 3600;
  return { user: await profile(token), token, expiresAt: Date.now() + expiresIn * 1000, mock: false, linkedAt: new Date().toISOString() };
}

/**
 * en-têtes d'un appel « utilisateur » de Zhihu (/user, /api/v1/user/*), d'après l'exemple officiel du Skill du concours
 * (assets/hello-world-oauth/lib/oauth.mjs) : la clé du développeur en Bearer, TOUJOURS, et le jeton OAuth de la
 * personne dans X-OAuth-Token. Sans jeton (faux Zhihu) : la clé seule, donc le compte de l'équipe.
 */
export function userHeaders(oauthToken: string | null): Record<string, string> {
  const h: Record<string, string> = { "X-Request-Timestamp": String(Math.floor(Date.now() / 1000)), "Content-Type": "application/json", Accept: "application/json" };
  const secret = process.env.ZHIHU_ACCESS_SECRET;
  if (secret) h.Authorization = `Bearer ${secret}`;
  if (oauthToken) {
    h["X-OAuth-Token"] = oauthToken;
    if (!secret) h.Authorization = `Bearer ${oauthToken}`; // pas de clé développeur : on tente l'ancien appel
  }
  return h;
}

/** Zhihu répond « 20000 » (ou 0) quand tout va bien */
export const zhihuOk = (code: unknown) => code == null || code === 0 || code === 20000;

/** profil de l'utilisateur (format non fixé par la doc : lecture tolérante, et un profil minimal sinon) */
async function profile(token: string): Promise<ZhihuUser> {
  try {
    // /user attend le jeton OAuth de la personne SEUL en Bearer (essayé en ligne le 7 décembre : avec la clé du
    // développeur + X-OAuth-Token, Zhihu répond code 20005 sans profil). Réponse : { uid, fullname, avatar_path,
    // hash_id, headline… } sans enveloppe « data ». On ne garde que l'identifiant, le nom et la photo.
    const res = await fetch(process.env.ZHIHU_OAUTH_USER_URL ?? `${OPENAPI}/user`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await res.json()) as Record<string, unknown>;
    const u = (json.data ?? json.Data ?? json) as Record<string, unknown>;
    const pick = (...keys: string[]) => keys.map((k) => u[k]).find((v) => typeof v === "string" || typeof v === "number");
    const id = pick("uid", "Uid", "id", "Id", "url_token", "UrlToken", "hash_id", "HashId");
    if (res.ok && zhihuOk(json.code ?? json.Code) && id != null) {
      return {
        id: String(id),
        name: String(pick("name", "Name", "fullname", "Fullname", "nickname") ?? "知乎用户"),
        avatar: (pick("avatar_url", "AvatarUrl", "avatar_path", "avatar") as string | undefined) ?? null,
      };
    }
    console.warn(`知乎 profil : réponse inattendue (HTTP ${res.status}) — vérifier ZHIHU_OAUTH_USER_URL`);
  } catch (err) {
    console.warn(`知乎 profil : ${err instanceof Error ? err.message : err} — vérifier ZHIHU_OAUTH_USER_URL`);
  }
  // sans profil lisible, une personne = un jeton (la liaison marche quand même)
  return { id: `zhihu-${token.slice(-10)}`, name: "知乎用户", avatar: null };
}

/** jeton encore valable ? (1 h : ensuite il faut se reconnecter, la doc ne parle pas de refresh_token) */
export const tokenAlive = (l: Linked) => l.mock || (!!l.token && (l.expiresAt ?? 0) > Date.now() + 30_000);
