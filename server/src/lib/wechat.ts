// Client minimal de l'API WeChat (公众号 / compte de test « 微信公众平台接口测试号 »).
// Le serveur appelle WeChat ; WeChat n'appelle jamais le serveur (pas d'adresse publique nécessaire).
//
// Clés dans .env (jamais commitées) : WECHAT_APP_ID et WECHAT_APP_SECRET.
// - access_token : demandé une fois, gardé en mémoire jusqu'à 5 min avant son expiration (2 h).
// - abonnés : /cgi-bin/user/get (le compte de test en a 20 au plus).
// - envoi : message libre (客服消息, /cgi-bin/message/custom/send), accepté seulement dans les 48 h
//   qui suivent une action de l'abonné ; sinon WeChat répond errcode 45015, qu'on renvoie tel quel.

// WECHAT_API_BASE : seulement pour les tests (faux WeChat local)
const api = () => process.env.WECHAT_API_BASE ?? "https://api.weixin.qq.com/cgi-bin";
/** codes WeChat qui veulent dire « jeton invalide ou expiré » : on en redemande un et on réessaie une fois */
const TOKEN_ERRORS = new Set([40001, 40014, 42001]);

export class WechatError extends Error {
  constructor(
    message: string,
    readonly errcode: number,
  ) {
    super(message);
  }
}

export const wechatConfigured = () => !!(process.env.WECHAT_APP_ID && process.env.WECHAT_APP_SECRET);

type Reply = { errcode?: number; errmsg?: string };

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new WechatError(`WeChat HTTP ${res.status}`, -1);
  const body = (await res.json()) as T & Reply;
  if (body.errcode) throw new WechatError(`WeChat ${body.errcode} ${body.errmsg ?? ""}`.trim(), body.errcode);
  return body;
}

let token: { value: string; until: number } | null = null;

async function accessToken(fresh = false): Promise<string> {
  if (!fresh && token && Date.now() < token.until) return token.value;
  const q = new URLSearchParams({
    grant_type: "client_credential",
    appid: process.env.WECHAT_APP_ID ?? "",
    secret: process.env.WECHAT_APP_SECRET ?? "",
  });
  const r = await call<{ access_token: string; expires_in: number }>(`${api()}/token?${q}`);
  token = { value: r.access_token, until: Date.now() + (r.expires_in - 300) * 1000 };
  return token.value;
}

/** appel avec jeton ; s'il a expiré entre-temps, un nouveau jeton et un second essai */
async function withToken<T>(build: (t: string) => [string, RequestInit?]): Promise<T> {
  try {
    return await call<T>(...build(await accessToken()));
  } catch (err) {
    if (!(err instanceof WechatError && TOKEN_ERRORS.has(err.errcode))) throw err;
    return call<T>(...build(await accessToken(true)));
  }
}

/** tous les abonnés (openid), page par page */
export async function followers(): Promise<string[]> {
  const all: string[] = [];
  let next = "";
  for (let page = 0; page < 20; page++) {
    const r = await withToken<{ total: number; count: number; data?: { openid: string[] }; next_openid?: string }>((t) => [
      `${api()}/user/get?access_token=${encodeURIComponent(t)}&next_openid=${encodeURIComponent(next)}`,
    ]);
    all.push(...(r.data?.openid ?? []));
    if (!r.next_openid || r.count === 0 || all.length >= r.total) break;
    next = r.next_openid;
  }
  return all;
}

/**
 * message modèle (模板消息) : part à tout moment, sans la limite des 48 h du message libre. Le modèle se crée
 * sur la page du compte de test (« 模板消息接口 ») ; son id va dans WECHAT_TEMPLATE_ID. `data` : un texte par
 * champ du modèle ({{title.DATA}} → data.title).
 */
export async function sendTemplate(openid: string, templateId: string, data: Record<string, string>): Promise<void> {
  await withToken((t) => [
    `${api()}/message/template/send?access_token=${encodeURIComponent(t)}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ touser: openid, template_id: templateId, data: Object.fromEntries(Object.entries(data).map(([k, value]) => [k, { value }])) }),
    },
  ]);
}

/** envoie un message texte à un abonné ; lève WechatError (ex. 45015 : hors des 48 h) */
export async function sendText(openid: string, content: string): Promise<void> {
  await withToken((t) => [
    `${api()}/message/custom/send?access_token=${encodeURIComponent(t)}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      // WeChat lit le JSON en UTF-8 : le chinois passe tel quel
      body: JSON.stringify({ touser: openid, msgtype: "text", text: { content } }),
    },
  ]);
}
