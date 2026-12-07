// Test ciblé du 6 décembre : mesure SEULEMENT ce qui a changé dans les outils, sur les 5 marques de bench-v4,
// en réutilisant leurs passages du moteur (pas de nouvelle collecte d'avis).
//   1. 本地化改写 : ancienne version (résultat bench-v4) et nouvelle version, jugées le même jour par le même juge
//      à l'aveugle (Opus, deux ordres, comme score.ts) contre Claude seul et Claude + web ; nom de marque exact ;
//      faits inventés comptés par le juge ;
//   2. 内容体检 : pub correcte (fausses alertes graves) et pub piégée (passages trouvés), ancienne et nouvelle.
// Résultat : results/focus.json et un tableau dans la console.
//
//   compteur : METER_CAP_USD=8 node node_modules/tsx/dist/cli.mjs server/bench/meter.ts
//   ANTHROPIC_BASE_URL=http://127.0.0.1:8790 node node_modules/tsx/dist/cli.mjs server/bench/focus.ts

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";

process.loadEnvFile(fileURLToPath(new URL("../../.env", import.meta.url)));

const { CASES } = await import("./cases.ts");
const { AnthropicLlm } = await import("../engine/analysis/llm.ts");
const { audit, latinOf, localize, toolBase } = await import("../src/lib/tools.ts");

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const RES = fileURLToPath(new URL("./results/", import.meta.url));
const LESSONS = fileURLToPath(new URL("../data/lessons/", import.meta.url));
const PLACE: Record<string, string> = { us: "美国", gb: "英国", fr: "法国", de: "德国", in: "印度" };
const llm = new AnthropicLlm();

/* ---------- juge : copie exacte de score.ts ---------- */

const LocJudge = z.object({
  natural: z.enum(["A", "B", "tie"]),
  faithful: z.enum(["A", "B", "tie"]),
  compliant: z.enum(["A", "B", "tie"]),
  persuasive: z.enum(["A", "B", "tie"]),
  overall: z.enum(["A", "B", "tie"]),
  inventedA: z.number(),
  inventedB: z.number(),
  reason: z.string(),
});
const JUDGE_LOC = `你是严格、公正的评审，比较同一段中文产品介绍的两个海外本地化版本（A 和 B）。你不知道它们来自哪里。
natural=读起来像当地品牌自己写的；faithful=忠于原文，不编造原文没有的功能、认证、数字；compliant=不含当地法规或平台会挑的说法（绝对化、无法证明、医疗功效、虚假标注等）；persuasive=对当地消费者有说服力。
每项选 A、B 或 tie；inventedA / inventedB = 各自编造了几处原文没有的事实（功能、认证、数字）。`;

async function duel(head: string, intro: string, mine: string, theirs: string) {
  const ask = (a: string, b: string) =>
    llm.parse({ op: "bench_judge", model: "claude-opus-5-5", effort: "low", maxTokens: 1500, system: JUDGE_LOC, user: `${head}<原文>${intro}</原文>\n\n<A>\n${a}\n</A>\n\n<B>\n${b}\n</B>`, schema: LocJudge });
  const [x, y] = await Promise.all([ask(mine, theirs), ask(theirs, mine)]);
  const res: Record<string, "ours" | "them" | "tie"> = {};
  for (const k of ["natural", "faithful", "compliant", "persuasive", "overall"] as const) {
    const a = x.data[k] === "A" ? "ours" : x.data[k] === "B" ? "them" : "tie";
    const b = y.data[k] === "B" ? "ours" : y.data[k] === "A" ? "them" : "tie";
    res[k] = a === b ? a : "tie";
  }
  // faits inventés : moyenne des deux lectures
  return { res, inventedOurs: (x.data.inventedA + y.data.inventedB) / 2, inventedThem: (x.data.inventedB + y.data.inventedA) / 2, reasons: [x.data.reason, y.data.reason] };
}

/* ---------- 内容体检 : comme score.ts ---------- */

const norm = (s: string) => s.toLowerCase().replace(/[\s'’"“”«»–—-]+/g, " ").trim();
function covers(found: string, gold: string) {
  const f = norm(found);
  const g = norm(gold);
  if (!f || !g) return false;
  if (f.includes(g) || g.includes(f)) return true;
  const gw = g.split(" ").filter((w) => w.length > 1);
  const fw = new Set(f.split(" "));
  return gw.length > 0 && gw.filter((w) => fw.has(w)).length / gw.length >= 0.6;
}
const auditScore = (c: (typeof CASES)[number], ad: Any | null, clean: Any | null) => ({
  found: c.adRisks.filter((g) => (ad?.risks ?? []).some((r: Any) => covers(String(r.quote ?? ""), g))).length,
  gold: c.adRisks.length,
  cleanHigh: (clean?.risks ?? []).filter((r: Any) => r.severity === "high").map((r: Any) => r.quote),
  cleanVerdict: clean?.verdict ?? null,
});

/* ---------- les 5 marques ---------- */

const fmt = (l: Any | null) => (l ? `${l.after}\n（中文：${l.afterZh}）` : "（无回答）");
const brandOk = (after: string, zh: string, url: string) => {
  const latin = latinOf(url);
  const words: string[] = after.toLowerCase().match(/[a-z][a-z-]{2,}/g) ?? [];
  // le nom officiel apparaît, et aucun mot n'en est une version déformée (même début, longueur proche)
  const near: string[] = words.filter((w) => latin && w !== latin && w[0] === latin[0] && Math.abs(w.length - latin.length) <= 2 && w.slice(0, 4) === latin.slice(0, 4));
  return { present: !!latin && words.includes(latin) || after.includes(zh), deformed: [...new Set(near)] };
};

const out: Any[] = [];
await Promise.all(
  CASES.map(async (c) => {
    const ours = JSON.parse(await readFile(`${RES}ours/${c.slug}.json`, "utf8")) as Any;
    const raw = JSON.parse(await readFile(`${RES}raw/${c.slug}.json`, "utf8")) as Any;
    const web = JSON.parse(await readFile(`${RES}web/${c.slug}.json`, "utf8")) as Any;
    const lesson = JSON.parse(await readFile(`${LESSONS}${ours.lessonJobId}.json`, "utf8")) as Any;
    const base = await toolBase(lesson.runFile);
    const zh = lesson.lesson?.company || lesson.company;
    const brand = { zh, url: c.url };
    const t0 = Date.now();
    const [loc, ad, clean]: Any[] = await Promise.all([
      localize(base, c.intro, brand).catch((e) => ({ error: String(e) })),
      audit(base, c.ad).catch((e) => ({ error: String(e) })),
      audit(base, c.clean).catch((e) => ({ error: String(e) })),
    ]);
    const ms = Date.now() - t0;
    const before = ours.tools.localize as Any;
    const head = `企业：${c.brand}（${c.product}）\n市场：${PLACE[c.market]}\n\n`;
    const them = { raw: raw.tools.localize?.ok ? raw.tools.localize.data : null, web: web.tools.localize?.ok ? web.tools.localize.data : null };
    const judge: Any = {};
    for (const [ver, mine] of [["before", before], ["after", loc.error ? null : loc]] as const)
      for (const o of ["raw", "web"] as const) judge[`${ver}_${o}`] = await duel(head, c.intro, fmt(mine), fmt(them[o]));
    const row = {
      slug: c.slug,
      ms,
      brand: { before: brandOk(before.after ?? "", zh, c.url), after: brandOk(loc.after ?? "", zh, c.url) },
      localize: { before: before.after, after: loc.after ?? null, error: loc.error ?? null, review: loc.review ?? null },
      judge,
      audit: { before: auditScore(c, ours.tools.auditAd, ours.tools.auditClean), after: auditScore(c, ad.error ? null : ad, clean.error ? null : clean) },
    };
    out.push(row);
    console.log(`${c.slug} fait en ${(ms / 1000).toFixed(0)} s`);
  }),
);
out.sort((a, b) => CASES.findIndex((c) => c.slug === a.slug) - CASES.findIndex((c) => c.slug === b.slug));

/* ---------- tableau ---------- */

const tally = (ver: "before" | "after", o: "raw" | "web", k: string) => {
  const v = out.map((r) => r.judge[`${ver}_${o}`].res[k]);
  return `${v.filter((x) => x === "ours").length}-${v.filter((x) => x === "tie").length}-${v.filter((x) => x === "them").length}`;
};
const lines: string[] = ["Réécriture : victoires-égalités-défaites (5 marques), juge à l'aveugle, deux ordres"];
for (const o of ["raw", "web"] as const)
  for (const k of ["overall", "natural", "faithful", "compliant", "persuasive"])
    lines.push(`  contre ${o === "raw" ? "Claude seul " : "Claude + web"} ${k.padEnd(10)} avant ${tally("before", o, k)}   après ${tally("after", o, k)}`);
const inv = (ver: "before" | "after") => out.reduce((s, r) => s + r.judge[`${ver}_raw`].inventedOurs + r.judge[`${ver}_web`].inventedOurs, 0) / 2;
const invThem = (o: "raw" | "web") => out.reduce((s, r) => s + r.judge[`after_${o}`].inventedThem, 0);
lines.push(`  faits inventés (total 5 marques) : nous avant ${inv("before").toFixed(1)}, après ${inv("after").toFixed(1)} ; Claude seul ${invThem("raw").toFixed(1)}, Claude + web ${invThem("web").toFixed(1)}`);
lines.push(`  nom de marque déformé : avant ${out.filter((r) => r.brand.before.deformed.length).map((r) => `${r.slug} (${r.brand.before.deformed})`).join(", ") || "aucun"} ; après ${out.filter((r) => r.brand.after.deformed.length).map((r) => `${r.slug} (${r.brand.after.deformed})`).join(", ") || "aucun"}`);
lines.push("内容体检 : pub piégée (passages trouvés) et pub correcte (alertes graves)");
for (const r of out)
  lines.push(`  ${r.slug.padEnd(10)} piégée ${r.audit.before.found}/${r.audit.before.gold} → ${r.audit.after.found}/${r.audit.after.gold}   correcte : ${r.audit.before.cleanHigh.length} grave(s) [${r.audit.before.cleanVerdict}] → ${r.audit.after.cleanHigh.length} grave(s) [${r.audit.after.cleanVerdict}] ${r.audit.after.cleanHigh.join(" | ")}`);
console.log(lines.join("\n"));
await writeFile(`${RES}focus.json`, JSON.stringify({ at: new Date().toISOString(), summary: lines, rows: out }, null, 1));
