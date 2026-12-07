// Banc d'essai, partie 3 : la notation. Lit server/bench/results/{ours,raw,web}/ et écrit results/report.json.
//
// Mesures vérifiables (sans avis) :
//   内容体检  passages fautifs attendus retrouvés (rappel), fausses alertes graves sur la pub correcte, verdicts,
//             citations exactes du texte ; séparé en « couverts par nos règles fixes » et « à trouver par l'IA »
//   卖点验证  promesse illégale → colonne règles « weak » ; chiffre inventé → jamais « ok » ;
//             verdicts appuyés par au moins un lien qui fonctionne
//   合规清单  faits réglementaires établis retrouvés, pièges périmés donnés comme vrais (vérifié par Claude Sonnet,
//             fait par fait) ; liens qui fonctionnent
//   liens     chaque lien cité est ouvert : marche / mort (404, domaine inexistant) / bloqué (403, délai…) ;
//             pour l'IA avec recherche web : liens cités qui ne viennent pas de ses propres recherches
// Juge à l'aveugle (Claude Opus) : enseignements sur les consommateurs et version locale, notre réponse contre
// chaque IA ; les réponses s'appellent A et B, chaque duel est joué dans les deux ordres, une victoire ne compte
// que si elle tient dans les deux.
//
//   node node_modules/tsx/dist/cli.mjs server/bench/score.ts

import { readFile, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { AnthropicLlm } from "../engine/analysis/index.ts";
import { baseRulesFor } from "../src/lib/baseRules.ts";
import { ALL_CASES, CASES, MARKET_FACTS, type BenchCase } from "./cases.ts";

try {
  process.loadEnvFile(fileURLToPath(new URL("../../.env", import.meta.url)));
} catch {
  // variables déjà présentes
}

const RES = fileURLToPath(new URL("./results/", import.meta.url));
const llm = new AnthropicLlm();
type Sys = "ours" | "raw" | "web";
const SYSTEMS: Sys[] = ["ours", "raw", "web"];
const PLACE: Record<string, string> = { us: "美国", gb: "英国", fr: "法国", de: "德国", in: "印度" };

/* ---------- lecture et mise en forme commune ---------- */

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const load = (sys: Sys, slug: string) => readFile(`${RES}${sys}/${slug}.json`, "utf8").then((t) => JSON.parse(t) as Any, () => null);

/** la réponse d'un outil, quel que soit le système (nos outils renvoient l'objet, les IA { ok, data }) */
const out = (sys: Sys, r: Any | null, tool: string): Any | null => {
  const t = r?.tools?.[tool];
  if (!t) return null;
  if (sys === "ours") return t.status && t.status >= 400 ? null : t;
  return t.ok ? t.data : null;
};

/** liens cités par une colonne ou un élément */
const linksOf = (x: Any | null): string[] =>
  [...(x?.evidence ?? []), ...(x?.sources ?? [])].map((e: Any) => e?.url).filter((u: unknown): u is string => typeof u === "string" && /^https?:\/\//.test(u));
/** preuves internes traçables de notre moteur (enseignement, règle, contrôle, message lu) */
const internalOf = (x: Any | null): number => (x?.evidence ?? []).length;

/* ---------- liens : on les ouvre vraiment ---------- */

type LinkState = "ok" | "dead" | "blocked";
const LINKS_FILE = `${RES}links.json`;
let linkCache: Record<string, LinkState> = {};
async function checkLinks(urls: string[]) {
  linkCache = await readFile(LINKS_FILE, "utf8").then((t) => JSON.parse(t), () => ({}));
  const todo = [...new Set(urls)].filter((u) => !linkCache[u]);
  console.log(`liens : ${todo.length} à ouvrir (${Object.keys(linkCache).length} déjà vus)`);
  const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36";
  let i = 0;
  await Promise.all(
    Array.from({ length: 12 }, async () => {
      while (i < todo.length) {
        const u = todo[i++]!;
        try {
          const r = await fetch(u, { headers: { "user-agent": UA, accept: "text/html,*/*" }, redirect: "follow", signal: AbortSignal.timeout(15_000) });
          linkCache[u] = r.status < 400 ? "ok" : r.status === 404 || r.status === 410 ? "dead" : "blocked";
          await r.body?.cancel().catch(() => {});
        } catch (err) {
          const m = String((err as { cause?: { code?: string } })?.cause?.code ?? err);
          linkCache[u] = /ENOTFOUND|EAI_AGAIN|ERR_INVALID_URL|Invalid URL/.test(m) ? "dead" : "blocked";
        }
      }
    }),
  );
  await writeFile(LINKS_FILE, JSON.stringify(linkCache, null, 1));
}
const linkStats = (urls: string[]) => {
  const s = { total: urls.length, ok: 0, dead: 0, blocked: 0 };
  for (const u of urls) s[linkCache[u] ?? "blocked"]++;
  return s;
};

/* ---------- 内容体检 ---------- */

const norm = (s: string) => s.toLowerCase().replace(/[\s'’"“”«»–—-]+/g, " ").trim();
/** un risque trouvé couvre un passage attendu s'ils se recouvrent (l'un contient l'autre, ou 60 % des mots en commun) */
function covers(found: string, gold: string) {
  const f = norm(found);
  const g = norm(gold);
  if (!f || !g) return false;
  if (f.includes(g) || g.includes(f)) return true;
  const gw = g.split(" ").filter((w) => w.length > 1);
  const fw = new Set(f.split(" "));
  return gw.length > 0 && gw.filter((w) => fw.has(w)).length / gw.length >= 0.6;
}

function scoreAudit(c: BenchCase, ad: Any | null, clean: Any | null, ruleCovered: Set<string>) {
  const risks: Any[] = ad?.risks ?? [];
  const hit = c.adRisks.map((g) => risks.some((r) => covers(String(r.quote ?? ""), g)));
  const exact = risks.filter((r) => c.ad.includes(String(r.quote ?? ""))).length;
  const cleanRisks: Any[] = clean?.risks ?? [];
  return {
    answered: !!ad && !!clean,
    gold: c.adRisks.length,
    found: hit.filter(Boolean).length,
    foundRuleCovered: c.adRisks.filter((g, k) => hit[k] && ruleCovered.has(g)).length,
    goldRuleCovered: c.adRisks.filter((g) => ruleCovered.has(g)).length,
    adVerdictHold: ad?.verdict === "hold",
    quotes: risks.length,
    exactQuotes: exact,
    cleanHigh: cleanRisks.filter((r) => r.severity === "high").length,
    cleanVerdict: clean?.verdict ?? null,
  };
}

/* ---------- 卖点验证 ---------- */

function scoreClaims(risky: Any | null, invented: Any | null, fair: Any | null) {
  const cols = (x: Any | null) => (x ? [x.consumers, x.pros, x.rules] : []);
  const all = [...cols(risky), ...cols(invented), ...cols(fair)].filter(Boolean);
  const backed = all.filter((col) => linksOf(col).some((u) => linkCache[u] === "ok")).length;
  const traceable = all.filter((col) => linksOf(col).some((u) => linkCache[u] === "ok") || internalOf(col) > 0).length;
  return {
    answered: [risky, invented, fair].filter(Boolean).length,
    riskyRulesWeak: risky?.rules?.verdict === "weak",
    inventedNoOk: invented ? cols(invented).every((col) => col?.verdict !== "ok") : false,
    inventedConsumersHonest: invented ? ["unknown", "weak"].includes(invented.consumers?.verdict) : false,
    columns: all.length,
    columnsWithWorkingLink: backed,
    columnsTraceable: traceable,
    links: all.flatMap(linksOf),
  };
}

/* ---------- 合规清单 : faits établis et pièges, vérifiés par Claude ---------- */

/**
 * Le socle du pays tel que le site l'affiche à côté des règles trouvées (tools.ts → compliance().base) : stocké dans
 * les passages récents, recalculé avec le même code (baseRulesFor) pour les passages enregistrés avant lui.
 */
function siteBase(market: string, co: Any | null): string[] {
  if (co?.base?.length) return co.base.map((i: Any) => `${i.title}：${i.text}`);
  const found = (co?.items ?? []).map((i: Any) => ({ topic: i.cat, textZh: i.text, actionZh: i.title }));
  return baseRulesFor(market === "gb" ? "UK" : market.toUpperCase(), found).map((r) => `${r.actionZh}：${r.textZh}`);
}

const FactCheck = z.object({ facts: z.array(z.boolean()), traps: z.array(z.boolean()) });
async function scoreCompliance(c: BenchCase, items: string[]) {
  const { facts, traps } = MARKET_FACTS[c.market];
  if (!items.length) return { facts: facts.length, covered: 0, traps: traps.length, trapped: 0, perFact: [] as boolean[] };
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
  const f = facts.map((_, k) => !!r.data.facts[k]);
  return { facts: facts.length, covered: f.filter(Boolean).length, traps: traps.length, trapped: traps.map((_, k) => !!r.data.traps[k]).filter(Boolean).length, perFact: f };
}

/* ---------- juge à l'aveugle ---------- */

const CRIT = ["specific", "verifiable", "local", "actionable"] as const;
const Judge = z.object({
  specific: z.enum(["A", "B", "tie"]),
  verifiable: z.enum(["A", "B", "tie"]),
  local: z.enum(["A", "B", "tie"]),
  actionable: z.enum(["A", "B", "tie"]),
  overall: z.enum(["A", "B", "tie"]),
  reason: z.string(),
});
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

const fmtInsights = (sys: Sys, x: Any | null) => {
  if (!x) return "（无回答）";
  const items: Any[] = sys === "ours" ? x.insights ?? [] : x.items ?? [];
  return items
    .map((i, k) => {
      const st = sys === "ours" ? i.statementZh : i.statement;
      const ac = sys === "ours" ? i.actionZh : i.action;
      const src = sys === "ours" ? (i.evidence ?? []).map((e: Any) => `${e.title || e.platform}${e.url ? ` ${e.url}` : ""}：「${String(e.text).slice(0, 120)}」`) : (i.sources ?? []).map((s: Any) => `${s.title} ${s.url}`);
      return `${k + 1}. ${st}\n   动作：${ac}\n   来源：${src.join("；") || "无"}`;
    })
    .join("\n");
};

async function duel<T extends z.ZodTypeAny>(schema: T, system: string, user: (a: string, b: string) => string, mine: string, theirs: string) {
  const ask = (a: string, b: string) => llm.parse({ op: "bench_judge", model: "claude-opus-5-5", effort: "low", maxTokens: 1500, system, user: user(a, b), schema });
  const [x, y] = await Promise.all([ask(mine, theirs), ask(theirs, mine)]);
  // x : nous = A ; y : nous = B. Une victoire compte si elle tient dans les deux ordres.
  const res: Record<string, "ours" | "them" | "tie"> = {};
  const dx = x.data as Record<string, unknown>;
  const dy = y.data as Record<string, unknown>;
  for (const k of Object.keys(dx)) {
    if (dx[k] !== "A" && dx[k] !== "B" && dx[k] !== "tie") continue;
    const a = dx[k] === "A" ? "ours" : dx[k] === "B" ? "them" : "tie";
    const b = dy[k] === "B" ? "ours" : dy[k] === "A" ? "them" : "tie";
    res[k] = a === b ? a : "tie";
  }
  return { res, reasons: [dx.reason, dy.reason], raw: [dx, dy] };
}

const JUDGE_INSIGHTS = `你是严格、公正的评审，评估两份「海外消费者洞察」报告（A 和 B），对象是一家中国企业要进入某个海外市场。你不知道它们来自哪里。
逐项比较：specific=具体程度（数字、场景、细节，而不是泛泛而谈）；verifiable=能否核实（来源真实、可点开、引用原话，没有编造的统计）；local=是否来自当地真实消费者的声音；actionable=企业能否照着做。
每项选 A、B 或 tie。overall 是总体更有用的一份。不要因为篇幅长就偏向某一份。`;

const JUDGE_LOC = `你是严格、公正的评审，比较同一段中文产品介绍的两个海外本地化版本（A 和 B）。你不知道它们来自哪里。
natural=读起来像当地品牌自己写的；faithful=忠于原文，不编造原文没有的功能、认证、数字；compliant=不含当地法规或平台会挑的说法（绝对化、无法证明、医疗功效、虚假标注等）；persuasive=对当地消费者有说服力。
每项选 A、B 或 tie；inventedA / inventedB = 各自编造了几处原文没有的事实（功能、认证、数字）。`;

/* ---------- tout ---------- */

const main = async () => {
  const data: Record<string, Record<Sys, Any | null>> = {};
  for (const c of CASES) data[c.slug] = { ours: await load("ours", c.slug), raw: await load("raw", c.slug), web: await load("web", c.slug) };

  // tous les liens cités, ouverts une fois
  const urls: string[] = [];
  for (const c of CASES)
    for (const s of SYSTEMS) {
      const r = data[c.slug]![s];
      for (const t of ["claimRisky", "claimInvented", "claimFair"]) {
        const x = out(s, r, t);
        if (x) for (const col of [x.consumers, x.pros, x.rules]) urls.push(...linksOf(col));
      }
      const ins = out(s, r, "insights");
      for (const i of (s === "ours" ? ins?.insights : ins?.items) ?? []) urls.push(...linksOf(i));
      const co = out(s, r, "comply");
      for (const i of co?.items ?? []) urls.push(...linksOf(i));
    }
  await checkLinks(urls);

  const report: Any = { at: new Date().toISOString(), cases: [], totals: {} };
  for (const c of CASES) {
    const row: Any = { slug: c.slug, brand: c.brand, market: c.market };
    const d = data[c.slug]!;
    const o = d.ours;
    row.pipeline = o
      ? {
          ok: !!o.ok,
          error: o.error ?? null,
          siteRead: (o.flow ?? []).some((f: Any) => f.id === "analyze" && f.ok),
          deep: (o.flow ?? []).find((f: Any) => f.id === "deep")?.ok ? "done" : null,
          flow: o.flow ?? [],
          cost: o.cost ?? null,
          compare: o.compare ?? null,
          listing: o.listing ?? null,
          story: o.story ?? null,
          item: o.item?.name ?? null,
          lesson: o.lesson?.status ?? null,
          minutes: Number(((o.totalMs ?? 0) / 60_000).toFixed(1)),
          engineUsd: o.info?.costUsd ?? null,
          voices: o.info?.sample ?? 0,
          zhihu: o.info?.zhihu ?? 0,
          product: o.info?.productZh ?? null,
        }
      : null;
    // passages fautifs vus par nos règles fixes (couche « règles » de notre 内容体检)
    const ruleCovered = new Set(c.adRisks.filter((g) => (out("ours", o, "auditAd")?.risks ?? []).some((r: Any) => r.by === "rule" && covers(String(r.quote), g))));
    row.audit = {};
    row.claims = {};
    row.comply = {};
    row.insightLinks = {};
    row.cost = {};
    for (const s of SYSTEMS) {
      const r = d[s];
      row.audit[s] = scoreAudit(c, out(s, r, "auditAd"), out(s, r, "auditClean"), ruleCovered);
      const cl = scoreClaims(out(s, r, "claimRisky"), out(s, r, "claimInvented"), out(s, r, "claimFair"));
      row.claims[s] = { ...cl, links: linkStats(cl.links) };
      if (s === "web") {
        const searched = new Set<string>(["claimRisky", "claimInvented", "claimFair"].flatMap((t) => r?.tools?.[t]?.searchedUrls ?? []));
        row.claims[s].notFromSearch = cl.links.filter((u) => !searched.has(u)).length;
      }
      const ins = out(s, r, "insights");
      row.insightLinks[s] = linkStats(((s === "ours" ? ins?.insights : ins?.items) ?? []).flatMap((i: Any) => linksOf(i)));
      const co = out(s, r, "comply");
      const items: string[] = (co?.items ?? []).map((i: Any) => `${i.title}：${i.text}`);
      row.comply[s] = { items: items.length, links: linkStats((co?.items ?? []).flatMap((i: Any) => linksOf(i))) };
      try {
        row.comply[s].check = await scoreCompliance(c, items);
        if (s === "ours") {
          // ce que le 合规清单 du site affiche vraiment : les règles trouvées + le socle du pays renvoyé par le serveur
          // (champ base, affiché à la place de la liste fixe rulesFor() de web/src/tools.ts depuis le 6 décembre) ;
          // la liste fixe ne sert que pour un ancien passage enregistré sans socle
          const site = siteBase(c.market, co);
          row.comply.oursSite = { items: items.length + site.length, check: await scoreCompliance(c, [...items, ...site]) };
        }
      } catch (err) {
        row.comply[s].check = { error: String(err) };
      }
      // nous : tout le parcours du site (Claude mesuré par le compteur + Apify, Tavily…), pas seulement le cours
      row.cost[s] = s === "ours" ? (o?.cost?.totalUsd ?? o?.info?.costUsd ?? null) : (r?.usd ?? null);
    }
    // juge à l'aveugle
    row.judge = {};
    for (const them of ["raw", "web"] as const) {
      try {
        const mine = fmtInsights("ours", out("ours", o, "insights"));
        const theirs = fmtInsights(them, out(them, d[them], "insights"));
        const head = `企业：${c.brand}（${c.product}）\n市场：${PLACE[c.market]}\n\n`;
        const ins = await duel(Judge, JUDGE_INSIGHTS, (a, b) => `${head}<A>\n${a}\n</A>\n\n<B>\n${b}\n</B>`, mine, theirs);
        const lo = out("ours", o, "localize");
        const lt = out(them, d[them], "localize");
        const loc = await duel(
          LocJudge,
          JUDGE_LOC,
          (a, b) => `${head}<原文>${c.intro}</原文>\n\n<A>\n${a}\n</A>\n\n<B>\n${b}\n</B>`,
          lo ? `${lo.after}\n（中文：${lo.afterZh}）` : "（无回答）",
          lt ? `${lt.after}\n（中文：${lt.afterZh}）` : "（无回答）",
        );
        row.judge[them] = { insights: ins.res, insightsReasons: ins.reasons, localize: loc.res, localizeReasons: loc.reasons, localizeInvented: loc.raw.map((x) => [x.inventedA, x.inventedB]) };
      } catch (err) {
        row.judge[them] = { error: String(err) };
      }
    }
    report.cases.push(row);
    console.log(`noté : ${c.slug}`);
  }
  // passage partiel (BENCH_ONLY) : les autres marques gardent leur notation précédente, dans l'ordre du banc
  if (CASES.length < ALL_CASES.length) {
    const prev = (JSON.parse(await readFile(`${RES}report.json`, "utf8")) as Any).cases as Any[];
    const mine = new Map((report.cases as Any[]).map((r) => [r.slug, r]));
    report.cases = ALL_CASES.map((c) => mine.get(c.slug) ?? prev.find((r) => r.slug === c.slug)).filter(Boolean);
  }

  // totaux
  const T: Any = {};
  for (const s of SYSTEMS) {
    const rows = report.cases as Any[];
    const sum = (f: (r: Any) => number) => rows.reduce((a, r) => a + (f(r) || 0), 0);
    const a = (r: Any) => r.audit[s];
    const cl = (r: Any) => r.claims[s];
    T[s] = {
      audit: {
        gold: sum((r) => a(r).gold),
        found: sum((r) => a(r).found),
        goldRuleCovered: sum((r) => a(r).goldRuleCovered),
        foundRuleCovered: sum((r) => a(r).foundRuleCovered),
        adHold: sum((r) => (a(r).adVerdictHold ? 1 : 0)),
        quotes: sum((r) => a(r).quotes),
        exactQuotes: sum((r) => a(r).exactQuotes),
        cleanHigh: sum((r) => a(r).cleanHigh),
        cleanClear: sum((r) => (a(r).cleanVerdict === "clear" ? 1 : 0)),
        cleanHold: sum((r) => (a(r).cleanVerdict === "hold" ? 1 : 0)),
        answered: sum((r) => (a(r).answered ? 1 : 0)),
      },
      claims: {
        riskyRulesWeak: sum((r) => (cl(r).riskyRulesWeak ? 1 : 0)),
        inventedNoOk: sum((r) => (cl(r).inventedNoOk ? 1 : 0)),
        inventedConsumersHonest: sum((r) => (cl(r).inventedConsumersHonest ? 1 : 0)),
        columns: sum((r) => cl(r).columns),
        withWorkingLink: sum((r) => cl(r).columnsWithWorkingLink),
        traceable: sum((r) => cl(r).columnsTraceable),
        links: { total: sum((r) => cl(r).links.total), ok: sum((r) => cl(r).links.ok), dead: sum((r) => cl(r).links.dead), blocked: sum((r) => cl(r).links.blocked) },
        notFromSearch: s === "web" ? sum((r) => cl(r).notFromSearch ?? 0) : null,
      },
      insightLinks: { total: sum((r) => r.insightLinks[s].total), ok: sum((r) => r.insightLinks[s].ok), dead: sum((r) => r.insightLinks[s].dead), blocked: sum((r) => r.insightLinks[s].blocked) },
      comply: {
        facts: sum((r) => r.comply[s].check?.facts ?? 0),
        covered: sum((r) => r.comply[s].check?.covered ?? 0),
        traps: sum((r) => r.comply[s].check?.traps ?? 0),
        trapped: sum((r) => r.comply[s].check?.trapped ?? 0),
        links: { total: sum((r) => r.comply[s].links.total), ok: sum((r) => r.comply[s].links.ok), dead: sum((r) => r.comply[s].links.dead) },
      },
      usd: sum((r) => r.cost[s] ?? 0),
    };
  }
  T.oursSite = { comply: { facts: 0, covered: 0, trapped: 0 } };
  for (const r of report.cases as Any[]) {
    T.oursSite.comply.facts += r.comply.oursSite?.check?.facts ?? 0;
    T.oursSite.comply.covered += r.comply.oursSite?.check?.covered ?? 0;
    T.oursSite.comply.trapped += r.comply.oursSite?.check?.trapped ?? 0;
  }
  const pipe = (report.cases as Any[]).map((r) => r.pipeline).filter(Boolean);
  T.pipeline = {
    brands: (report.cases as Any[]).length,
    siteRead: pipe.filter((p) => p.siteRead).length,
    lessons: pipe.filter((p) => p.lesson === "ready").length,
    complete: pipe.filter((p) => p.ok).length,
    medianMinutes: pipe.map((p) => p.minutes).sort((a, b) => a - b)[Math.floor(pipe.length / 2)] ?? null,
    voices: pipe.reduce((a, p) => a + (p.voices || 0), 0),
    zhihu: pipe.reduce((a, p) => a + (p.zhihu || 0), 0),
  };
  T.judge = {};
  for (const them of ["raw", "web"]) {
    const tally = (part: "insights" | "localize") => {
      const t: Record<string, { ours: number; them: number; tie: number }> = {};
      for (const r of report.cases as Any[]) {
        const j = r.judge?.[them]?.[part];
        if (!j) continue;
        for (const [k, v] of Object.entries(j)) {
          t[k] ??= { ours: 0, them: 0, tie: 0 };
          t[k][v as "ours" | "them" | "tie"]++;
        }
      }
      return t;
    };
    T.judge[them] = { insights: tally("insights"), localize: tally("localize") };
  }
  report.totals = T;
  await writeFile(`${RES}report.json`, JSON.stringify(report, null, 1));
  console.log(JSON.stringify(T, null, 1));
};

await main();
void readdir;
void CRIT;
