// Téléchargement prudent d'une page ou d'une image d'un site web public.
// - seulement http(s), jamais d'adresse privée ou locale (le serveur ne doit pas servir de passerelle
//   vers le réseau interne) ;
// - délai maximal et taille maximale ;
// - au plus 5 redirections, chacune revérifiée.

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36";

/** « ::ffff:7f00:1 » (forme que donne new URL pour [::ffff:127.0.0.1]) → « 127.0.0.1 » ; sinon null */
function mappedV4(v: string): string | null {
  const m = /^(?:0{0,4}:){0,5}:?ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(v);
  if (!m) return null;
  const hi = parseInt(m[1]!, 16);
  const lo = parseInt(m[2]!, 16);
  return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
}

export function isPrivate(ip: string): boolean {
  if (ip.includes(":")) {
    const v = ip.toLowerCase();
    // IPv4 cachée dans une IPv6 : « ::ffff:127.0.0.1 », « ::ffff:7f00:1 » (faille vue le 7 décembre : le serveur
    // lisait ses propres adresses internes), NAT64 « 64:ff9b::… », 6to4 « 2002:… », ancienne forme « ::7f00:1 »
    const tail = v.match(/(\d+\.\d+\.\d+\.\d+)$/)?.[1];
    if (tail) return true; // une IPv6 qui finit en IPv4 n'a rien à faire dans un lien de site public
    if (mappedV4(v)) return true;
    if (v.startsWith("64:ff9b:") || v.startsWith("2002:") || v.startsWith("::")) return true;
    return v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb") || v.startsWith("ff");
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224 ||
    !(a! >= 0 && a! <= 255)
  );
}

export async function assertPublic(url: URL) {
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("adresse non autorisée");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) throw new Error("adresse non autorisée");
  const ips = isIP(host) ? [host] : (await lookup(host, { all: true })).map((r) => r.address);
  if (!ips.length || ips.some(isPrivate)) throw new Error("adresse non autorisée");
}

export interface Fetched {
  url: string; // adresse finale
  status: number;
  type: string; // content-type
  body: Buffer;
}

/** Télécharge `raw` (5 redirections au plus). Lève une erreur si l'adresse est interdite ou trop lente. */
export async function fetchPublic(raw: string, { timeoutMs = 8000, maxBytes = 3_000_000, accept = "text/html,*/*" } = {}): Promise<Fetched> {
  let url = new URL(raw);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    for (let hop = 0; hop <= 5; hop++) {
      await assertPublic(url);
      const res = await fetch(url, {
        redirect: "manual",
        signal: ctrl.signal,
        headers: { "user-agent": UA, accept, "accept-language": "zh-CN,zh;q=0.9,en;q=0.8" },
      });
      const loc = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && loc) {
        url = new URL(loc, url);
        continue;
      }
      // lecture limitée en taille
      const chunks: Buffer[] = [];
      let size = 0;
      if (res.body) {
        for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
          size += chunk.length;
          if (size > maxBytes) break;
          chunks.push(Buffer.from(chunk));
        }
      }
      return { url: url.href, status: res.status, type: res.headers.get("content-type") ?? "", body: Buffer.concat(chunks) };
    }
    throw new Error("trop de redirections");
  } finally {
    clearTimeout(timer);
  }
}

/** Comme fetchPublic, mais renvoie null au lieu de lever une erreur. */
export async function tryFetch(raw: string, opts?: Parameters<typeof fetchPublic>[1]): Promise<Fetched | null> {
  try {
    const r = await fetchPublic(raw, opts);
    return r.status >= 200 && r.status < 300 ? r : null;
  } catch {
    return null;
  }
}
