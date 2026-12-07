// Liens vérifiés avant d'être montrés : chaque lien qu'une page affiche (sources des 出海须知, avis cités par les
// enseignements, questions Zhihu ouvertes) est ouvert une fois, comme un navigateur, puis rangé :
//   ok       la page répond ;
//   login    page Zhihu : elle existe, mais Zhihu demande de se connecter pour la lire (aucune requête envoyée) ;
//   blocked  le site refuse les robots ou ne répond pas à temps (403, 429, 5xx, délai) : on le garde, le lien
//            marche presque toujours dans un vrai navigateur ;
//   dead     page introuvable (404, 410) ou domaine inexistant, deux fois de suite : on le retire.
// Méthode : « urlhealth » (Rao et al., 2026, arXiv 2604.03173), qui fait passer les liens cassés des IA sous 1 %.
// Résultats gardés 7 jours (data/engine-cache/links) : une page déjà vue n'est pas rouverte.

import { fileURLToPath } from "node:url";
import { FileCache } from "../../engine/sources/index.ts";
import { assertPublic } from "./fetchPage.js";

export type LinkState = "ok" | "login" | "blocked" | "dead";

const cache = new FileCache(fileURLToPath(new URL("../../data/engine-cache/links", import.meta.url)));
const TTL = 7 * 24 * 3600 * 1000;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
/** pages Zhihu : publiques mais derrière la connexion pour un robot ; on ne les ouvre pas */
const LOGIN_HOSTS = /(^|\.)zhihu\.com$/i;

async function openOnce(url: string): Promise<LinkState> {
  try {
    const r = await fetch(url, {
      headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml,*/*;q=0.8", "accept-language": "en,zh;q=0.8" },
      redirect: "follow",
      signal: AbortSignal.timeout(12_000),
    });
    await r.body?.cancel().catch(() => {});
    if (r.status < 400) return "ok";
    return r.status === 404 || r.status === 410 ? "dead" : "blocked";
  } catch (err) {
    const code = String((err as { cause?: { code?: string } })?.cause?.code ?? err);
    return /ENOTFOUND|ERR_INVALID_URL|Invalid URL/.test(code) ? "dead" : "blocked";
  }
}

export async function linkState(url: string): Promise<LinkState> {
  let host: string;
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return "dead";
    host = u.hostname;
  } catch {
    return "dead";
  }
  if (LOGIN_HOSTS.test(host)) return "login";
  // jamais une adresse interne (même protection que la lecture des sites, fetchPage.ts)
  try {
    await assertPublic(new URL(url));
  } catch {
    return "dead";
  }
  const hit = await cache.get<LinkState>(`link:${url}`, TTL);
  if (hit) return hit;
  let state = await openOnce(url);
  // une page « morte » est rouverte une fois, 2 s plus tard (serveur lent, coupure passagère)
  if (state === "dead") {
    await new Promise((r) => setTimeout(r, 2_000));
    state = await openOnce(url);
  }
  await cache.set(`link:${url}`, state);
  return state;
}

/** Vérifie une liste de liens (8 à la fois). Ne lève jamais : un lien impossible à juger compte comme « blocked ». */
export async function checkLinks(urls: Iterable<string>): Promise<Record<string, LinkState>> {
  const todo = [...new Set(urls)].filter(Boolean);
  const out: Record<string, LinkState> = {};
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(8, todo.length) }, async () => {
      while (i < todo.length) {
        const u = todo[i++]!;
        out[u] = await linkState(u).catch((): LinkState => "blocked");
      }
    }),
  );
  return out;
}
