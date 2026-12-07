// Banc d'essai, partie 5 : les chiffres de la rubrique « 技术报告 » du site (web/bench.html), à partir de
// results/report.json (notation), results/ours/<slug>.json (le parcours, étape par étape), results/meter.json
// (dépense Claude réelle) et results/budget.json. Écrit web/public/bench/summary.json : un fichier statique, lu
// par la page ; aucune clé, aucun identifiant d'application, seulement des résultats.
//
//   BENCH_ONLY=lining,miniso,songmics node node_modules/tsx/dist/cli.mjs server/bench/build-site.ts

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { CASES } from "./cases.ts";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const RES = fileURLToPath(new URL("./results/", import.meta.url));
const OUT = fileURLToPath(new URL("../../web/public/bench/", import.meta.url));
const json = async (p: string): Promise<Any | null> => readFile(p, "utf8").then((t) => JSON.parse(t) as Any, () => null);

const PLACE: Record<string, string> = { us: "美国", gb: "英国", fr: "法国", de: "德国", in: "印度" };
const STEP_ZH: Record<string, string> = {
  analyze: "读官网",
  deep: "品牌定位分析",
  confirm: "确认资料 · 选商品",
  compare: "比较三个国家",
  lesson: "出海课（分析引擎）",
  tools: "出海工具箱（10 个工具）",
  listing: "出海内容包",
  story: "实战演练",
};

/** un lien sans traceur (l'identifiant d'application Zhihu ne sort jamais) */
const clean = (u: unknown) => {
  if (typeof u !== "string") return u;
  try {
    const x = new URL(u);
    for (const k of [...x.searchParams.keys()]) if (/^utm_/i.test(k)) x.searchParams.delete(k);
    return x.toString();
  } catch {
    return u;
  }
};

const report = await json(`${RES}report.json`);
if (!report) throw new Error("results/report.json manquant : lancez d'abord score.ts");
const meter = await json(`${RES}meter.json`);
const budget = await json(`${RES}budget.json`);
const before = await json(`${RES}report.before-retest.json`);
// le compteur (meter.json) est remis à zéro à chaque lancement : il ne décrit le banc que s'il a compté la même dépense
// que budget.json (sinon il décrit un test plus récent, et on garde seulement le total du banc)
const meterOk = !!meter && (budget?.claudeUsd == null || Math.abs(meter.usd - budget.claudeUsd) < 0.05);

const brands = [];
for (const c of CASES) {
  const o = await json(`${RES}ours/${c.slug}.json`);
  const row = (report.cases as Any[]).find((r) => r.slug === c.slug) ?? {};
  const counts = (s: string) => {
    const k = row.comply?.[s]?.check;
    return k && !k.error ? { facts: k.facts, covered: k.covered, traps: k.traps, trapped: k.trapped } : null;
  };
  brands.push({
    slug: c.slug,
    brand: c.brand,
    url: c.url,
    market: c.market,
    place: PLACE[c.market] ?? c.market,
    ok: !!o?.ok,
    error: o?.error ?? null,
    item: o?.item ? { name: o.item.name, fromCatalog: !!o.item.url, url: clean(o.item.url) } : null,
    company: o?.company?.name ?? null,
    minutes: o?.totalMs ? Number((o.totalMs / 60_000).toFixed(1)) : null,
    cost: o?.cost ?? null,
    flow: ((o?.flow ?? []) as Any[]).map((s) => ({
      id: s.id,
      page: s.page,
      zh: STEP_ZH[s.id] ?? s.id,
      seconds: Math.round(s.ms / 1000),
      claudeUsd: Number(s.claudeUsd.toFixed(4)),
      otherUsd: Number((s.otherUsd ?? 0).toFixed(4)),
      ok: s.ok,
    })),
    engine: o?.info
      ? { product: o.info.product, productZh: o.info.productZh, voices: o.info.sample, zhihu: o.info.zhihu, insights: o.info.insights, rules: o.info.rules, coverageNoteZh: o.info.coverageNoteZh ?? null }
      : null,
    chapters: o?.lesson?.chapters ?? [],
    compare: o?.compare ?? null,
    listing: o?.listing ?? null,
    story: o?.story ?? null,
    retest: o?.retest ?? null,
    // la notation, par système : nous, Claude seul, Claude + recherche web
    score: Object.fromEntries(
      (["ours", "raw", "web"] as const).map((s) => [
        s,
        {
          audit: row.audit?.[s] ?? null,
          claims: row.claims?.[s] ? { ...row.claims[s], links: row.claims[s].links } : null,
          comply: counts(s),
          insightLinks: row.insightLinks?.[s] ?? null,
          usd: row.cost?.[s] ?? null,
        },
      ]),
    ),
    judge: row.judge ?? null,
  });
}

const summary = {
  at: report.at,
  models: { ours: "知乎出海引擎（Haiku 5.5 标注 · Sonnet 5.5 工具 · Opus 5.5 综合）", raw: "Claude Opus 5.5（无工具）", web: "Claude Opus 5.5 + 网页搜索" },
  budget: {
    limitUsd: budget?.budgetUsd ?? 5,
    claudeUsd: budget?.claudeUsd ?? meter?.usd ?? null,
    otherUsd: budget?.otherUsd ?? null,
    calls: meterOk ? meter!.calls : null,
    refused: meterOk ? meter!.refused : 0,
    byModel: meterOk ? meter!.byModel : {},
    retestUsd: meter?.retestUsd ?? null,
  },
  /** résultats avant le re-test ciblé (results/report.before-retest.json), pour montrer l'effet de l'amélioration */
  before: before ? { totals: before.totals } : null,
  totals: report.totals,
  brands,
};
await mkdir(OUT, { recursive: true });
await writeFile(`${OUT}summary.json`, JSON.stringify(summary, null, 1));
console.log(`web/public/bench/summary.json : ${brands.length} marques, Claude ${summary.budget.claudeUsd?.toFixed(2)} $ + autres ${summary.budget.otherUsd?.toFixed(2)} $`);
