// Enregistrement des analyses : un fichier JSON par analyse dans server/data/analyses/, et le logo
// à côté. Simple et lisible ; à remplacer par une vraie base de données quand il le faudra.
// Ces données servent ensuite aux rapports et à la vidéo (pays choisis, positionnement…).

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Analysis } from "../../../shared/types.js";

const DIR = fileURLToPath(new URL("../../data/analyses/", import.meta.url));
const ready = mkdir(DIR, { recursive: true });

/** identifiant sûr (pas de « ../ » qui sortirait du dossier) */
const safe = (id: string) => /^[a-f0-9-]{36}$/.test(id);

export async function saveAnalysis(a: Analysis) {
  await ready;
  await writeFile(`${DIR}${a.id}.json`, JSON.stringify(a, null, 2));
}

export async function loadAnalysis(id: string): Promise<Analysis | null> {
  if (!safe(id)) return null;
  try {
    return JSON.parse(await readFile(`${DIR}${id}.json`, "utf8")) as Analysis;
  } catch {
    return null;
  }
}

export async function saveLogo(id: string, logo: { body: Buffer; type: string }) {
  await ready;
  await writeFile(`${DIR}${id}.logo`, logo.body);
  await writeFile(`${DIR}${id}.logo.type`, logo.type);
}

export async function loadLogo(id: string): Promise<{ body: Buffer; type: string } | null> {
  if (!safe(id)) return null;
  try {
    return { body: await readFile(`${DIR}${id}.logo`), type: await readFile(`${DIR}${id}.logo.type`, "utf8") };
  } catch {
    return null;
  }
}

// une file d'attente par analyse : deux modifications en même temps ne s'écrasent pas
const queues = new Map<string, Promise<unknown>>();

/** modifie une analyse enregistrée (lecture, modification, écriture), une modification à la fois */
export function updateAnalysis(id: string, change: (a: Analysis) => void): Promise<Analysis | null> {
  const run = (queues.get(id) ?? Promise.resolve()).then(async () => {
    const a = await loadAnalysis(id);
    if (!a) return null;
    change(a);
    await saveAnalysis(a);
    return a;
  });
  queues.set(id, run.catch(() => undefined));
  return run;
}
