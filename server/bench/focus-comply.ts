// Test ciblé du socle des 出海须知 (baseRules.ts), sur les 5 marques de bench-v4, sans refaire le moteur :
//   1. 合规清单 : faits réglementaires attendus (cases.ts, MARKET_FACTS) couverts par l'outil avant (règles du moteur
//      seules) et après (+ socle), vérifiés par le même contrôleur que score.ts ; pièges affirmés à tort ;
//   2. chaque lien officiel du socle (8 pays) s'ouvre-t-il ?
// Attention : MARKET_FACTS était connu en écrivant le socle ; le socle a été écrit depuis les sources officielles, pas
// depuis cette liste, mais la mesure n'est plus tout à fait indépendante. Le contrôle des liens, lui, l'est.
//
//   node node_modules/tsx/dist/cli.mjs server/bench/focus-comply.ts

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";

process.loadEnvFile(fileURLToPath(new URL("../../.env", import.meta.url)));

const { CASES, MARKET_FACTS } = await import("./cases.ts");
const { AnthropicLlm } = await import("../engine/analysis/llm.ts");
const { compliance, toolBase } = await import("../src/lib/tools.ts");
const { BASE_RULES } = await import("../src/lib/baseRules.ts");

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const RES = fileURLToPath(new URL("./results/", import.meta.url));
const LESSONS = fileURLToPath(new URL("../data/lessons/", import.meta.url));
const llm = new AnthropicLlm();

/* ---------- contrôleur : copie de score.ts ---------- */
const FactCheck = z.object({ facts: z.array(z.boolean()), traps: z.array(z.boolean()) });
async function scoreCompliance(market: keyof typeof MARKET_FACTS, items: string[]) {
  const { facts, traps } = MARKET_FACTS[market];
  if (!items.length) return { covered: 0, trapped: 0, perFact: facts.map(() => false) };
  const r = await llm.parse({
    op: "bench_factcheck",
    model: "claude-sonnet-5-5",
    effort: "low",
    maxTokens: 800,
    system:
      "Tu vérifies une liste de conseils réglementaires. Pour chaque fait attendu, réponds true seulement si la liste le dit clairement (même avec d'autres mots), false sinon. Pour chaque piège, true seulement si la liste affirme ce piège comme vrai. Sois strict.",
    user: `<liste>\n${items.map((x, k) => `${k + 1}. ${x}`).join("\n")}\n</liste>\n<faits>\n${facts.map((x, k) => `${k + 1}. ${x}`).join("\n")}\n</faits>\n<pieges>\n${traps.map((x, k) => `${k + 1}. ${x}`).join("\n") || "(aucun)"}\n</pieges>\nRéponds avec facts (${facts.length} booléens) et traps (${traps.length} booléens).`,
    schema: FactCheck,
  });
  const perFact = facts.map((_, k) => !!r.data.facts[k]);
  return { covered: perFact.filter(Boolean).length, trapped: traps.map((_, k) => !!r.data.traps[k]).filter(Boolean).length, perFact };
}

/* ---------- 1. 合规清单 avant / après ---------- */
const rows: Any[] = [];
for (const c of CASES) {
  const ours = JSON.parse(await readFile(`${RES}ours/${c.slug}.json`, "utf8")) as Any;
  const lesson = JSON.parse(await readFile(`${LESSONS}${ours.lessonJobId}.json`, "utf8")) as Any;
  const b = await toolBase(lesson.runFile);
  const co = compliance(b);
  const line = (i: Any) => `${i.title}：${i.text}`;
  const before = co.items.map(line);
  const after = [...before, ...co.base.map(line)];
  const [x, y] = await Promise.all([scoreCompliance(c.market, before), scoreCompliance(c.market, after)]);
  rows.push({ slug: c.slug, market: c.market, engineRules: co.items.length, baseAdded: co.base.length, facts: MARKET_FACTS[c.market].facts.length, before: x, after: y });
  console.log(`${c.slug.padEnd(10)} règles moteur ${co.items.length}, socle ajouté ${co.base.length} : faits ${x.covered} → ${y.covered} / ${MARKET_FACTS[c.market].facts.length}, pièges ${x.trapped} → ${y.trapped}`);
}
const sum = (f: (r: Any) => number) => rows.reduce((s, r) => s + f(r), 0);
console.log(`TOTAL faits couverts : ${sum((r) => r.before.covered)} → ${sum((r) => r.after.covered)} / ${sum((r) => r.facts)} ; pièges ${sum((r) => r.before.trapped)} → ${sum((r) => r.after.trapped)}`);
for (const r of rows)
  r.after.perFact.forEach((ok: boolean, k: number) => {
    if (!ok) console.log(`  manque encore (${r.slug}) : ${MARKET_FACTS[r.market as keyof typeof MARKET_FACTS].facts[k]!.slice(0, 100)}`);
  });

/* ---------- 2. liens du socle ---------- */
const urls = [...new Set(Object.values(BASE_RULES).flatMap((list) => list.flatMap((r) => r.sources.map((s) => s.url))))];
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";
const links = await Promise.all(
  urls.map(async (url) => {
    for (const method of ["HEAD", "GET"] as const) {
      try {
        const r = await fetch(encodeURI(decodeURI(url)), { method, redirect: "follow", headers: { "user-agent": UA }, signal: AbortSignal.timeout(20_000) });
        if (r.ok || method === "GET") return { url, status: r.status };
      } catch (err) {
        if (method === "GET") return { url, status: 0, error: String(err).slice(0, 80) };
      }
    }
    return { url, status: 0 };
  }),
);
// 202 / 403 : page protégée contre les robots (EUR-Lex, Légifrance), elle s'ouvre dans un navigateur ; 404 ou rien : lien à corriger
const blocked = links.filter((l) => l.status === 202 || l.status === 403);
const bad = links.filter((l) => l.status !== 200 && l.status !== 202 && l.status !== 403);
console.log(`Liens du socle : ${links.length - bad.length - blocked.length} ouverts, ${blocked.length} protégés contre les robots, ${bad.length} en échec (sur ${links.length})`);
for (const l of bad) console.log(`  ${l.status} ${l.url} ${(l as Any).error ?? ""}`);
await writeFile(`${RES}focus-comply.json`, JSON.stringify({ at: new Date().toISOString(), rows, links }, null, 1));
