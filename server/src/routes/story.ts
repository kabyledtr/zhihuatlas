// « 实战演练 » : après le cours, une simulation de vente façon visual novel (contrat : fil Agent Mail #146).
//
//   POST /api/story   { lessonId?: string; lesson?: Lesson; companyId?: string }  → Story (ai/story.ts)
//
// Le cours vient de la fabrication (lessonId = numéro renvoyé par /api/lessons) ou, à défaut, du corps envoyé
// par le site (contenu de test). Les clients du pays opposent les vraies objections du cours (Lesson.proofs,
// prix, Lesson.rules). L'histoire d'un cours fabriqué est gardée (en mémoire et dans data/stories/<lessonId>.json) :
// Claude n'est appelé qu'une fois, même si plusieurs onglets la demandent, même après un redémarrage.

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Router } from "express";
import { buildStory, type Story } from "../../../ai/story.js";
import { getCompany } from "../lib/companies.js";
import { companyBrief } from "../lib/companyBrief.js";
import type { Lesson } from "../lib/lessonFromEngine.js";
import { lessonOfJob, productOfJob } from "./lessons.js";
import { pitchOfJob } from "./tools.js";
import { liteStory } from "../lib/liteStory.js";
import { recordLiteSpend } from "../lib/access.js";

export const storyRouter = Router();

/** forme minimale d'un cours (on ne fait pas confiance au corps envoyé par le site) */
const isLesson = (v: unknown): v is Lesson =>
  typeof v === "object" && v !== null && Array.isArray((v as { chapters?: unknown }).chapters);

/** histoires des cours fabriqués, par numéro de fabrication */
const stories = new Map<string, Promise<Story>>();

const DIR = fileURLToPath(new URL("../../data/stories/", import.meta.url));
const SAFE_ID = /^[\w-]{1,80}$/;
// version des histoires gardées : v2 = vrais avis + portes de 找准卖点 (ai 387bcf3) ; les anciennes sont refaites
const V = "v2";

async function keepStory(id: string, s: Story) {
  try {
    await mkdir(DIR, { recursive: true });
    await writeFile(`${DIR}${id}.${V}.json.tmp`, JSON.stringify(s));
    await rename(`${DIR}${id}.${V}.json.tmp`, `${DIR}${id}.${V}.json`);
  } catch (err) {
    console.warn(`实战演练 : histoire ${id} non écrite (${err instanceof Error ? err.message : err})`);
  }
}

async function storyFromDisk(id: string): Promise<Story | null> {
  if (!SAFE_ID.test(id)) return null;
  return readFile(`${DIR}${id}.${V}.json`, "utf8")
    .then((t) => JSON.parse(t) as Story)
    .catch(() => null);
}

storyRouter.post("/", async (req, res) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const lessonId = typeof b.lessonId === "string" ? b.lessonId : null;
  const fromJob = lessonId ? lessonOfJob(lessonId) : null;
  const lesson = fromJob ?? (isLesson(b.lesson) ? b.lesson : null);
  if (!lesson) {
    res.status(400).json({ error: "cours introuvable : lessonId d'une fabrication terminée, ou lesson" });
    return;
  }
  // la fiche entreprise donne le nom et le produit tels que la personne les a corrigés
  const profile = typeof b.companyId === "string" ? await getCompany(b.companyId).catch(() => null) : null;
  const brief = companyBrief(profile, lesson.company ?? "");
  const key = fromJob && lessonId ? lessonId : null;
  let story = key ? stories.get(key) : undefined;
  if (!story && key) {
    const kept = await storyFromDisk(key);
    if (kept) story = stories.get(key) ?? Promise.resolve(kept);
    if (kept && !stories.has(key)) stories.set(key, story!);
  }
  if (!story) {
    const t = Date.now();
    // la fiche produit (tailles, matières…) et les portes de 找准卖点 : les manches suivent les mêmes salles
    const detail = key ? productOfJob(key).catch(() => null) : Promise.resolve(null);
    const pitch = key && !lesson.lite ? (pitchOfJob(key)?.catch(() => null) ?? Promise.resolve(null)) : Promise.resolve(null);
    const company = brief.name || lesson.company || "";
    // cours public (lite) : ni avis ni portes, le jeu est écrit par Claude Haiku à partir du cours (lib/liteStory.ts)
    const made = lesson.lite
      ? liteStory(lesson, company, brief.product || lesson.item?.name || company).then(({ story: s, micros }) => (recordLiteSpend(micros), s))
      : Promise.all([detail, pitch]).then(([d, p]) => buildStory({ lesson, company, product: brief.product || undefined, detail: d, pitch: p }));
    story = made
      .then((s) => {
      console.log(`实战演练 ${lesson.market} : ${s.rounds.length} manches (${s.engine}, ${((Date.now() - t) / 1000).toFixed(1)} s)`);
      // la version « règles » (sans Claude) ne coûte rien à refaire : on ne la fige pas sur disque
      if (key && s.engine === "claude") void keepStory(key, s);
      return s;
    });
    if (key) {
      stories.set(key, story);
      story.catch(() => stories.delete(key)); // un échec n'est pas gardé : on retentera
    }
  }
  try {
    res.json(await story);
  } catch (err) {
    console.warn(`实战演练 : échec (${err instanceof Error ? err.message : err})`);
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});
