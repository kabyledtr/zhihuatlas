// Petit stockage JSON sur disque, sûr avec plusieurs personnes en même temps (comptes Zhihu, favoris).
// - une seule lecture du fichier, même si dix requêtes arrivent ensemble au démarrage (sinon chacune lisait sa copie
//   et la dernière effaçait ce que les autres venaient d'ajouter) ;
// - écritures l'une après l'autre, jamais deux en même temps sur le même fichier (sinon contenu mélangé) ;
// - écriture dans un fichier temporaire puis remplacement : un arrêt du serveur en pleine écriture ne laisse jamais
//   un fichier à moitié écrit (au pire, l'état d'avant) ;
// - plusieurs demandes d'enregistrement rapprochées ne font qu'une écriture.

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export interface JsonFile<T> {
  /** le contenu (toujours le même objet : le modifier puis appeler save) */
  get(): Promise<T>;
  /** enregistre l'état actuel ; se résout quand il est sur le disque */
  save(): Promise<void>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function jsonFile<T>(file: string, empty: () => T, clean?: (data: T) => void): JsonFile<T> {
  let loading: Promise<T> | null = null;
  let writing: Promise<void> = Promise.resolve();
  let pending: Promise<void> | null = null;

  const get = () =>
    (loading ??= readFile(file, "utf8").then(
      (t) => {
        const data = JSON.parse(t) as T;
        clean?.(data);
        return data;
      },
      (err: NodeJS.ErrnoException) => {
        // fichier absent : on part de zéro ; fichier illisible : on ne l'écrase pas en silence
        if (err.code === "ENOENT") return empty();
        throw err;
      },
    ));

  async function write() {
    const data = await get();
    await mkdir(dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(data, null, 2));
    // Windows : le remplacement échoue parfois si un autre programme (antivirus, éditeur) lit le fichier à cet instant
    for (let i = 0; ; i++) {
      try {
        await rename(tmp, file);
        return;
      } catch (err) {
        if (i >= 4 || !["EPERM", "EBUSY", "EACCES"].includes((err as NodeJS.ErrnoException).code ?? "")) throw err;
        await sleep(50 * (i + 1));
      }
    }
  }

  function save(): Promise<void> {
    // une écriture déjà en attente enregistrera aussi ce changement : pas besoin d'une de plus
    if (pending) return pending;
    pending = writing.then(() => {
      pending = null;
      return write();
    });
    writing = pending.catch(() => {});
    return pending;
  }

  return { get, save };
}
