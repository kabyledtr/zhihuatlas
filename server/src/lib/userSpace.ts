// L'espace de chaque utilisateur, attaché à son compte Zhihu : ce qu'il a fait sur le site, pour le retrouver quand
// il revient (autre jour, autre appareil). Voir routes/me.ts et web/src/sync.ts.
//
// Le site garde son état dans le navigateur (localStorage) ; une fois connecté avec Zhihu, les clés qui comptent
// (fiche entreprise en cours, ses entreprises, ses cours par marché, l'avancement de la feuille de route et des
// outils, le parcours 还没有生意…) sont recopiées ici, et redescendent sur tout appareil où il se connecte.
// Un fichier par utilisateur : data/users/<empreinte de l'identifiant Zhihu>.json (le dossier data est gardé
// d'une mise en ligne à l'autre). Pour chaque clé, la dernière modification gagne (horodatage du navigateur).

import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { jsonFile, type JsonFile } from "./jsonFile.js";
import type { ZhihuUser } from "./zhihuAuth.js";

const DIR = fileURLToPath(new URL("../../data/users/", import.meta.url));

/** une valeur du navigateur (null : effacée) et l'heure de sa dernière modification (ms) */
export interface Entry {
  v: unknown;
  at: number;
}

export interface Space {
  user: ZhihuUser;
  createdAt: string;
  updatedAt: number;
  kv: Record<string, Entry>;
}

/** les clés du navigateur gardées dans l'espace (même liste dans web/src/sync.ts) */
export const SYNCED = /^(company-draft|my-companies|ideas-flow|ideas-finds|ideas-radar|idea-pick|lesson-job:|roadmap:|comply:|listing:|wechat-agent:)/;

const MAX_KEYS = 400;
const MAX_VALUE = 600_000; // un logo en image intégrée peut peser quelques centaines de Ko
const MAX_TOTAL = 6_000_000;

const files = new Map<string, JsonFile<Space>>();
const fileOf = (u: ZhihuUser) => {
  let f = files.get(u.id);
  if (!f) {
    const name = createHash("sha256").update(u.id).digest("hex").slice(0, 32);
    f = jsonFile<Space>(`${DIR}${name}.json`, () => ({ user: u, createdAt: new Date().toISOString(), updatedAt: 0, kv: {} }));
    files.set(u.id, f);
  }
  return f;
};

export async function readSpace(u: ZhihuUser): Promise<Space> {
  return fileOf(u).get();
}

/**
 * fusionne ce que le navigateur envoie : pour chaque clé, la modification la plus récente gagne.
 * Rend les clés refusées (nom inconnu, trop gros) pour que le site le sache.
 */
export async function mergeSpace(u: ZhihuUser, incoming: Record<string, unknown>): Promise<{ space: Space; refused: string[] }> {
  const f = fileOf(u);
  const space = await f.get();
  const refused: string[] = [];
  let changed = false;
  for (const [k, raw] of Object.entries(incoming)) {
    const e = raw as Partial<Entry> | null;
    const at = typeof e?.at === "number" && Number.isFinite(e.at) ? Math.min(e.at, Date.now() + 60_000) : NaN;
    if (k.length > 200 || !SYNCED.test(k) || !e || !("v" in e) || Number.isNaN(at)) {
      refused.push(k);
      continue;
    }
    if (JSON.stringify(e.v ?? null).length > MAX_VALUE) {
      refused.push(k);
      continue;
    }
    const old = space.kv[k];
    if (old && old.at >= at) continue;
    if (!old && Object.keys(space.kv).length >= MAX_KEYS) {
      refused.push(k);
      continue;
    }
    space.kv[k] = { v: e.v ?? null, at };
    changed = true;
  }
  // trop lourd au total : on oublie d'abord les valeurs effacées, puis les plus anciennes
  if (changed && JSON.stringify(space.kv).length > MAX_TOTAL) {
    const byAge = Object.entries(space.kv).sort(([, a], [, b]) => (a.v === null ? -1 : b.v === null ? 1 : a.at - b.at));
    while (byAge.length && JSON.stringify(space.kv).length > MAX_TOTAL) delete space.kv[byAge.shift()![0]];
  }
  if (changed) {
    space.user = u; // nom et avatar à jour
    space.updatedAt = Date.now();
    await f.save();
  }
  return { space, refused };
}
