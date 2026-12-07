// Démo figée pour le jury : un lien (studio.html?demo=beneunder) qui ouvre tout de suite une vraie entreprise, déjà
// analysée, avec son vrai cours et son 出海内容包, sans compte ni attente ni appel payant.
//
// Une démo = un dossier commité server/demo/<slug>/ :
//   demo.json            { slug, title, company, market, analysisId, lessonJobId, listingId }
//   analyses/<id>.*      l'analyse du site et le logo (copiés dans server/data/analyses/ au démarrage)
//   companies/<id>.*     la fiche entreprise et ses saisies (copiées dans server/data/companies/)
//   lesson.json          le cours terminé (inscrit sous lessonJobId, lessons.ts)
//   listing.json         le 出海内容包 { kit, product, lessonJobId } (inscrit sous listingId, listings.ts)
//   white.png            la photo fond blanc du kit, s'il y en a une
//   engine-run.json      le passage du moteur réduit (lib/tools.ts) : les outils du 出海工具箱 marchent sur la démo
//
// Au démarrage, chaque démo est remise à neuf : ce qu'un visiteur a modifié (企业档案, 补充…) disparaît au
// redémarrage suivant. POST /api/demo/:slug/snapshot (depuis la machine elle-même seulement) fabrique le dossier à
// partir d'une entreprise, d'un cours et d'un kit en mémoire.

import { copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { lessonOfJob, registerReadyLesson, runFileOfJob } from "../routes/lessons.js";
import { toolBase } from "./tools.js";
import { kitEntry, registerKit } from "../routes/listings.js";

const DEMO = fileURLToPath(new URL("../../demo/", import.meta.url));
const DATA = fileURLToPath(new URL("../../data/", import.meta.url));
const SUBDIRS = ["analyses", "companies"] as const;

export interface DemoInfo {
  slug: string;
  /** « 蕉下 Beneunder · 美国 » */
  title: string;
  company: string;
  market: string;
  analysisId: string;
  lessonJobId: string;
  listingId: string | null;
}

const demos = new Map<string, DemoInfo>();
const SLUG = /^[a-z0-9-]{2,40}$/;

export const demoInfo = (slug: string) => demos.get(slug) ?? null;
export const demoList = () => [...demos.values()];

async function loadOne(slug: string) {
  const dir = `${DEMO}${slug}/`;
  const info = JSON.parse(await readFile(`${dir}demo.json`, "utf8")) as DemoInfo;
  for (const sub of SUBDIRS) {
    await mkdir(`${DATA}${sub}`, { recursive: true });
    const files = await readdir(`${dir}${sub}`).catch(() => [] as string[]);
    for (const f of files) await copyFile(`${dir}${sub}/${f}`, `${DATA}${sub}/${f}`);
  }
  const run = `${dir}engine-run.json`;
  const hasRun = await readFile(run).then(() => true, () => false);
  registerReadyLesson(info.lessonJobId, info.market, info.company, info.analysisId, JSON.parse(await readFile(`${dir}lesson.json`, "utf8")), hasRun ? run : null);
  if (info.listingId) {
    const l = JSON.parse(await readFile(`${dir}listing.json`, "utf8"));
    const white = await readFile(`${dir}white.png`).catch(() => null);
    registerKit(l.kit, l.product, info.lessonJobId, white);
  }
  demos.set(slug, info);
}

/** au démarrage du serveur : toutes les démos de server/demo/ */
export async function loadDemos() {
  const slugs = await readdir(DEMO).catch(() => [] as string[]);
  for (const slug of slugs.filter((s) => SLUG.test(s))) {
    try {
      await loadOne(slug);
      console.log(`démo « ${slug} » prête : /studio.html?demo=${slug}`);
    } catch (err) {
      console.warn(`démo « ${slug} » illisible : ${err instanceof Error ? err.message : err}`);
    }
  }
}

/** fige une entreprise, son cours (terminé) et son kit en une démo commitable ; les numéros deviennent fixes */
export async function snapshotDemo(slug: string, o: { title: string; company: string; market: string; analysisId: string; lessonJobId: string; listingId: string | null }) {
  if (!SLUG.test(slug)) throw new Error("slug invalide (a-z, 0-9, -)");
  const lesson = lessonOfJob(o.lessonJobId);
  if (!lesson) throw new Error("cours introuvable ou pas terminé");
  const kit = o.listingId ? kitEntry(o.listingId) : null;
  if (o.listingId && (!kit || kit.kit.status !== "ready")) throw new Error("出海内容包 introuvable ou pas terminé");
  const dir = `${DEMO}${slug}/`;
  const info: DemoInfo = { slug, title: o.title, company: o.company, market: o.market, analysisId: o.analysisId, lessonJobId: `demo-${slug}`, listingId: kit ? `demo-${slug}` : null };
  for (const sub of SUBDIRS) {
    await mkdir(`${dir}${sub}`, { recursive: true });
    const files = (await readdir(`${DATA}${sub}`)).filter((f) => f.startsWith(o.analysisId));
    for (const f of files) await copyFile(`${DATA}${sub}/${f}`, `${dir}${sub}/${f}`);
  }
  await writeFile(`${dir}lesson.json`, JSON.stringify(lesson, null, 1));
  const runFile = runFileOfJob(o.lessonJobId);
  if (runFile) await writeFile(`${dir}engine-run.json`, JSON.stringify(await toolBase(runFile)));
  if (kit && info.listingId) {
    const id = info.listingId;
    const images = kit.kit.images.map((im) => (im.kind === "white" ? { ...im, url: `/api/listings/${id}/images/white.png` } : im));
    await writeFile(`${dir}listing.json`, JSON.stringify({ kit: { ...kit.kit, id, images }, product: kit.product }, null, 1));
    if (kit.white) await writeFile(`${dir}white.png`, kit.white);
  }
  await writeFile(`${dir}demo.json`, JSON.stringify(info, null, 2));
  await loadOne(slug);
  return info;
}
