// Contrôles sans IA des corrections du 6 décembre : alerte « 100 % » et nom de marque. Gratuit, instantané.
//   node node_modules/tsx/dist/cli.mjs server/bench/focus-unit.ts
import { CASES } from "./cases.ts";
import { fixBrand, latinOf, ruleRisks } from "../src/lib/tools.ts";

const id = { fr: "FR", gb: "UK", in: "IN", us: "US", de: "DE" } as const;
let bad = 0;
const check = (ok: boolean, what: string) => {
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "RATÉ"} ${what}`);
};
for (const c of CASES) {
  const m = id[c.market];
  const clean = ruleRisks(c.clean, m).filter((r) => r.severity === "high");
  check(!clean.length, `${c.slug} pub correcte : ${clean.length} alerte(s) grave(s) ${clean.map((r) => r.quote).join(", ")}`);
  const found = ruleRisks(c.ad, m).map((r) => r.quote.toLowerCase());
  const caught = c.adRisks.filter((q) => found.some((f) => q.toLowerCase().includes(f)));
  console.log(`     ${c.slug} pub piégée : ${caught.length}/${c.adRisks.length} passages repérés par les règles seules`);
}
for (const [t, want] of [
  ["100% cotton gauze", 0],
  ["100 % coton bio", 0],
  ["100% organic", 1],
  ["100% BIS certified", 1],
  ["100%纯棉", 0],
  ["100%有机棉", 1],
  ["100% sans risque", 1],
  ["100 % sans risque", 1],
] as const)
  check(ruleRisks(t, "UK").filter((r) => r.type === "绝对承诺").length === want, `« ${t} » → ${want ? "signalé" : "pas signalé"}`);
for (const [t, url, want] of [
  ["MAOGEPIN Goddess Highlighter", "https://www.maogeping.com/", "MAOGEPING Goddess Highlighter"],
  ["Maogepin highlighter", "https://www.maogeping.com/", "Maogeping highlighter"],
  ["The Joyoung maker for young families", "https://www.joyoung.com/", "The Joyoung maker for young families"],
  ["Pechion sérum", "https://www.pechoin.com/", "Pechoin sérum"],
  ["WINONA Creme", "https://www.winona.cn/", "WINONA Creme"],
  ["Signé pechoin, une maison", "https://www.pechoin.com/", "Signé Pechoin, une maison"],
] as const)
  check(fixBrand(t, latinOf(url)) === want, `« ${t} » → « ${fixBrand(t, latinOf(url))} »`);
console.log(bad ? `${bad} contrôle(s) raté(s)` : "tout est bon");
process.exit(bad ? 1 : 0);
