// Banc d'essai : reporte dans results/report.json les mesures des tests ciblés du 6 décembre, refaits avec la version
// actuelle des outils, sur les mêmes 5 marques, les mêmes réponses des deux comparaisons et le même juge :
//   results/focus.json        本地化改写 (盲评) et 内容体检 (pub correcte et pub piégée)
//   results/focus-comply.json 合规清单 (faits couverts, pièges) et liens du socle des 出海须知
// Garde une copie de la notation d'origine (results/report-score.json, écrite une seule fois), puis build-site.ts.
//
//   node node_modules/tsx/dist/cli.mjs server/bench/merge-focus.ts && node node_modules/tsx/dist/cli.mjs server/bench/build-site.ts

import { access, copyFile, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { BASE_RULES } from "../src/lib/baseRules.ts";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const RES = fileURLToPath(new URL("./results/", import.meta.url));
const json = async (p: string) => JSON.parse(await readFile(`${RES}${p}`, "utf8")) as Any;

const ORIG = `${RES}report-score.json`;
await access(ORIG).catch(() => copyFile(`${RES}report.json`, ORIG));
const report = await json("report-score.json");
const focus = await json("focus.json");
const comply = await json("focus-comply.json");

const MARKET: Record<string, string> = { us: "US", gb: "UK", fr: "FR", de: "DE", in: "IN" };
const linkState = new Map<string, string>(
  (comply.links as Any[]).map((l) => [l.url, l.status === 200 ? "ok" : l.status === 202 || l.status === 403 ? "blocked" : "dead"]),
);

for (const row of report.cases as Any[]) {
  const f = (focus.rows as Any[]).find((r) => r.slug === row.slug);
  const c = (comply.rows as Any[]).find((r) => r.slug === row.slug);
  if (!f || !c) throw new Error(`pas de test ciblé pour ${row.slug}`);

  for (const o of ["raw", "web"] as const) {
    row.judge[o].localize = f.judge[`after_${o}`].res;
    row.judge[o].localizeReasons = f.judge[`after_${o}`].reasons;
  }
  const a = f.audit.after;
  row.audit.ours = { ...row.audit.ours, found: a.found, gold: a.gold, cleanHigh: a.cleanHigh.length, cleanVerdict: a.cleanVerdict };

  const urls = [...new Set((BASE_RULES[MARKET[row.market]!] ?? []).flatMap((r) => r.sources.map((s) => s.url)))];
  const st = urls.map((u) => linkState.get(u) ?? "dead");
  const l = row.comply.ours.links;
  row.comply.ours = {
    items: row.comply.ours.items + c.baseAdded,
    links: {
      total: l.total + urls.length,
      ok: l.ok + st.filter((s) => s === "ok").length,
      dead: l.dead + st.filter((s) => s === "dead").length,
      blocked: (l.blocked ?? 0) + st.filter((s) => s === "blocked").length,
    },
    check: { facts: c.facts, covered: c.after.covered, traps: row.comply.ours.check.traps, trapped: c.after.trapped, perFact: c.after.perFact },
  };
}

/* ---------- 卖点验证 : verdicts avec un lien qui s'ouvre, verdicts traçables ----------
   Même règle que « 引用链接能打开 » sur la page : un lien compte comme cassé seulement s'il est mort (404, domaine
   inexistant). Les pages qui refusent les robots mais s'ouvrent dans un navigateur (Zhihu répond 403 à tout programme)
   comptent comme ouvertes, pour les trois systèmes. Recalculé depuis les réponses gardées et results/links.json :
   aucun appel à Claude. */
const linkCache = await json("links.json").catch(() => ({}) as Any);
const linksOf = (x: Any | null): string[] =>
  [...(x?.evidence ?? []), ...(x?.sources ?? [])].map((e: Any) => e?.url).filter((u: unknown): u is string => typeof u === "string" && /^https?:\/\//.test(u));
const toolOut = (sys: string, r: Any | null, tool: string): Any | null => {
  const t = r?.tools?.[tool];
  if (!t) return null;
  if (sys === "ours") return t.status && t.status >= 400 ? null : t;
  return t.ok ? t.data : null;
};
for (const row of report.cases as Any[]) {
  for (const sys of ["ours", "raw", "web"] as const) {
    const r = await json(`${sys}/${row.slug}.json`).catch(() => null);
    const cols = ["claimRisky", "claimInvented", "claimFair"].flatMap((k) => {
      const x = toolOut(sys, r, k);
      return x ? [x.consumers, x.pros, x.rules].filter(Boolean) : [];
    });
    if (!row.claims?.[sys] || !cols.length) continue;
    const opens = (c: Any) => linksOf(c).some((u) => linkCache[u] && linkCache[u] !== "dead");
    row.claims[sys].columnsWithWorkingLink = cols.filter(opens).length;
    // traçable : un lien qui s'ouvre, ou une preuve interne gardée par notre moteur (avis lu, règle, contrôle)
    row.claims[sys].columnsTraceable = cols.filter((c) => opens(c) || (c?.evidence ?? []).length > 0).length;
  }
}

/* ---------- totaux recalculés depuis les marques ---------- */
const cases = report.cases as Any[];
const sum = (f: (r: Any) => number) => cases.reduce((s, r) => s + f(r), 0);
const t = report.totals.ours;
t.audit.found = sum((r) => r.audit.ours.found);
t.audit.cleanHigh = sum((r) => r.audit.ours.cleanHigh);
t.audit.cleanClear = cases.filter((r) => r.audit.ours.cleanVerdict === "clear").length;
t.audit.cleanHold = cases.filter((r) => r.audit.ours.cleanVerdict === "hold").length;
t.comply = {
  facts: sum((r) => r.comply.ours.check.facts),
  covered: sum((r) => r.comply.ours.check.covered),
  traps: sum((r) => r.comply.ours.check.traps),
  trapped: sum((r) => r.comply.ours.check.trapped),
  links: {
    total: sum((r) => r.comply.ours.links.total),
    ok: sum((r) => r.comply.ours.links.ok),
    dead: sum((r) => r.comply.ours.links.dead),
  },
};
for (const sys of ["ours", "raw", "web"] as const) {
  report.totals[sys].claims.withWorkingLink = sum((r) => r.claims[sys]?.columnsWithWorkingLink ?? 0);
  report.totals[sys].claims.traceable = sum((r) => r.claims[sys]?.columnsTraceable ?? 0);
}
report.totals.oursSite ={ comply: { facts: t.comply.facts, covered: t.comply.covered, trapped: t.comply.trapped } };
for (const o of ["raw", "web"] as const) {
  const loc: Any = {};
  for (const k of ["natural", "faithful", "compliant", "persuasive", "overall"]) {
    const v = cases.map((r) => r.judge[o].localize[k]);
    loc[k] = { ours: v.filter((x) => x === "ours").length, them: v.filter((x) => x === "them").length, tie: v.filter((x) => x === "tie").length };
  }
  report.totals.judge[o].localize = loc;
}
report.at = focus.at > comply.at ? focus.at : comply.at;

await writeFile(`${RES}report.json`, JSON.stringify(report, null, 1));
console.log(
  `report.json : 合规 ${t.comply.covered}/${t.comply.facts}, liens ${t.comply.links.ok} ouverts / ${t.comply.links.dead} en échec sur ${t.comply.links.total} ; 内容体检 alertes graves sur pub correcte ${t.audit.cleanHigh} ; 本地化改写 total ${JSON.stringify(report.totals.judge.raw.localize.overall)} / ${JSON.stringify(report.totals.judge.web.localize.overall)}`,
);
