// Banc d'essai : le gel du moteur. Le banc mesure UNE version du code, connue et vérifiable :
//   - l'étiquette git (BENCH_TAG, « bench-v4 » par défaut) fixe la version ;
//   - l'empreinte = SHA-256 de la liste des fichiers du moteur à cette version (server/** et ai/**, hors banc
//     d'essai et données), telle que git les range : un seul caractère changé dans un seul fichier la change ;
//   - avant chaque cas, assertFrozen() vérifie que le moteur du dossier qui fait tourner le serveur a la même
//     empreinte que l'étiquette, sans modification locale ; sinon le banc s'arrête (le code du banc, lui, peut
//     encore changer : la notation se fixe à part, avant de voir les résultats).
// L'empreinte est écrite dans results/freeze.json et affichée sur la page du rapport.
//
//   node node_modules/tsx/dist/cli.mjs server/bench/freeze.ts        (affiche l'état du gel)

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const TAG = process.env.BENCH_TAG ?? "bench-v4";
/** dossier du code qui fait tourner le serveur du banc (la copie à part, à l'étiquette) */
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const OUT = fileURLToPath(new URL("./results/", import.meta.url));
/** ce qui n'est pas le moteur : le banc lui-même, les données et caches */
const OUTSIDE = /^server\/(bench|data)\//;

const git = (...args: string[]) => execFileSync("git", ["-C", ROOT, ...args], { encoding: "utf8" });

export interface Freeze {
  tag: string;
  commit: string;
  fingerprint: string;
  files: number;
  at: string;
}

/** empreinte du moteur à une version donnée (étiquette ou commit) */
export function fingerprint(rev: string): { fingerprint: string; files: number } {
  const lines = git("ls-tree", "-r", rev, "--", "server", "ai")
    .split("\n")
    .filter((l) => l && !OUTSIDE.test(l.split("\t")[1] ?? ""));
  return { fingerprint: createHash("sha256").update(lines.join("\n")).digest("hex"), files: lines.length };
}

/** Lève une erreur si le code qui tourne n'est pas exactement la version gelée. */
export function assertFrozen(): Freeze {
  // le banc lui-même (server/bench) peut encore évoluer ; le moteur, non : même empreinte que l'étiquette
  const commit = git("rev-parse", `${TAG}^{commit}`).trim();
  const head = git("rev-parse", "HEAD").trim();
  const dirty = git("status", "--porcelain", "--", "server", "ai")
    .split("\n")
    .filter((l) => l && !OUTSIDE.test(l.slice(3)));
  if (dirty.length) throw new Error(`gel rompu : fichiers du moteur modifiés localement (${dirty.slice(0, 3).join(", ")})`);
  const f = fingerprint(commit);
  if (f.fingerprint !== fingerprint(head).fingerprint)
    throw new Error(`gel rompu : le moteur à ${head.slice(0, 7)} n'est pas celui de ${TAG} (${commit.slice(0, 7)})`);
  return { tag: TAG, commit, ...f, at: new Date().toISOString() };
}

/** vérifie et écrit results/freeze.json */
export function recordFreeze(): Freeze {
  const f = assertFrozen();
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}freeze.json`, JSON.stringify(f, null, 1));
  return f;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const f = recordFreeze();
    console.log(`moteur gelé : ${f.tag} = ${f.commit.slice(0, 7)}, ${f.files} fichiers, empreinte ${f.fingerprint.slice(0, 16)}…`);
  } catch (err) {
    console.error(String(err));
    process.exit(1);
  }
}
