// Essai sans crédit : quel article le banc choisirait pour chaque marque (lit seulement le catalogue du site).
//   node node_modules/tsx/dist/cli.mjs server/bench/try-pick.ts
import { readFile } from "node:fs/promises";
import { CASES } from "./cases.ts";
import { chooseItem } from "./run-ours.ts";

await Promise.all(
  CASES.map(async (c) => {
    const r = JSON.parse(await readFile(new URL(`./results/ours/${c.slug}.json`, import.meta.url), "utf8").catch(() => "{}")) as { analysisId?: string };
    if (!r.analysisId) return console.log(c.slug.padEnd(10), "pas encore d'analyse du site");
    const t = Date.now();
    const it = await chooseItem(c, r.analysisId).catch((e) => ({ name: `ERREUR ${e}`, url: null }));
    console.log(c.slug.padEnd(10), `${((Date.now() - t) / 1000).toFixed(0)} s`.padEnd(6), it.url ? "catalogue" : "à la main", "|", it.name.slice(0, 70));
  }),
);
