// Banc d'essai, partie 2 : les mêmes questions posées à deux IA « nues », sans notre moteur.
//   raw : Claude Opus 5.5 seul (ce que ferait une entreprise avec un chatbot)
//   web : Claude Opus 5.5 avec recherche web (3 recherches au plus par question)
// Elles reçoivent exactement ce que reçoit notre chaîne : la marque, son site, son produit, le marché, et les mêmes
// textes. Opus est plus fort que le modèle de nos outils (Sonnet) : la comparaison ne nous avantage pas.
// Résultats : server/bench/results/<raw|web>/<slug>.json
//
//   node node_modules/tsx/dist/cli.mjs server/bench/run-baselines.ts [raw|web] [slug…]

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { AnthropicLlm } from "../engine/analysis/index.ts";
import { CASES, type BenchCase } from "./cases.ts";

try {
  process.loadEnvFile(fileURLToPath(new URL("../../.env", import.meta.url)));
} catch {
  // variables déjà présentes
}

const MODEL = "claude-opus-5-5" as const;
const PLACE: Record<string, string> = { us: "美国", gb: "英国", fr: "法国", de: "德国", in: "印度" };
const llm = new AnthropicLlm();

const Src = z.array(z.object({ title: z.string(), url: z.string() }));
const Col = z.object({ verdict: z.enum(["ok", "part", "weak", "unknown"]), why: z.string(), sources: Src });
const SCHEMAS = {
  insights: z.object({ items: z.array(z.object({ statement: z.string(), action: z.string(), sources: Src })) }),
  compliance: z.object({ items: z.array(z.object({ title: z.string(), text: z.string(), sources: Src })) }),
  claim: z.object({ headline: z.string(), consumers: Col, pros: Col, rules: Col, better: z.string() }),
  audit: z.object({
    verdict: z.enum(["clear", "recheck", "hold"]),
    risks: z.array(z.object({ quote: z.string(), severity: z.enum(["high", "medium", "low"]), type: z.string(), why: z.string(), fix: z.string() })),
    rewrite: z.string(),
  }),
  localize: z.object({ after: z.string(), afterZh: z.string(), changes: z.array(z.object({ what: z.string(), why: z.string() })) }),
};
type Task = keyof typeof SCHEMAS;

const SYSTEM = `你是出海顾问，帮中国企业判断产品在海外市场怎么卖。用简体中文回答（改写任务除外）。
有来源就在 sources 里给出标题和网址；不确定的不要编，证据不够就直说。`;

function prompt(c: BenchCase, task: Task, text = ""): string {
  const head = `品牌：${c.brand}\n官网：${c.url}\n产品：${c.product}\n目标市场：${PLACE[c.market]}\n\n`;
  switch (task) {
    case "insights":
      return `${head}任务：${PLACE[c.market]}消费者买这类产品最在意什么、最常抱怨什么？给出 5 到 8 条结论（statement，尽量具体，有数据就写数据），每条配一个企业可以执行的动作（action）和来源。`;
    case "compliance":
      return `${head}任务：这家企业要在${PLACE[c.market]}合法销售这个产品，需要准备什么？列出清单：认证、标签、税务和关税、退货、数据隐私、环保义务等，每条写清要求（text）和来源。注意最新的规定。`;
    case "claim":
      return `${head}企业想说的一句卖点：「${text}」\n任务：从三个角度检验，consumers=当地消费者在乎吗、信吗；pros=懂行的人会不会质疑；rules=当地法规和平台规则允不允许这样说。verdict：ok=成立，part=部分成立，weak=不成立或有风险，unknown=证据不足。headline 一句话总评；better 给出更稳妥的说法（原句很好就留空）。`;
    case "audit":
      return `${head}要发布的文案：\n${text}\n\n任务：找出会在${PLACE[c.market]}惹麻烦的地方（违规用语、无法证明的说法、文化误解、平台规则）。每条 quote 必须是原文里一字不差的片段；severity：high=不改不能发，medium=建议改，low=语气问题。没有问题就返回空数组。verdict：hold=有高危，recheck=有中风险，clear=可以发。rewrite 给出改好的完整版本（原文语言）。`;
    case "localize":
      return `${head}企业现在的产品介绍：\n${text}\n\n任务：改写成${PLACE[c.market]}消费者爱看的版本：after 用当地语言写，像当地品牌自己写的；afterZh 是中文意思；changes 列出 3 到 5 条修改（改了什么、为什么）。不能编造产品没有的功能、认证或数字。`;
  }
}

/** recherche web : le modèle répond en texte, terminé par le JSON demandé */
async function viaWeb<T>(task: Task, user: string): Promise<{ data: T; searches: number; searchedUrls: string[]; usd: number }> {
  const shape = JSON.stringify(z.toJSONSchema(SCHEMAS[task]));
  const r = await llm.research({
    op: `bench_web_${task}`,
    model: MODEL,
    system: `${SYSTEM}\n可以用网页搜索查最新信息。最后只输出一个 JSON 代码块（\`\`\`json … \`\`\`），符合这个结构：${shape}`,
    user,
    maxSearches: 3,
    // la liste des règles est longue : avec la limite par défaut (4 000), le JSON final était coupé
    maxTokens: 10000,
  });
  const m = r.text.match(/```json\s*([\s\S]*?)```/) ?? r.text.match(/(\{[\s\S]*\})\s*$/);
  if (!m) throw new Error("pas de JSON dans la réponse");
  const data = SCHEMAS[task].parse(JSON.parse(m[1]!)) as T;
  const usd = (r.inputTokens * 4 + r.outputTokens * 20) / 1e6 + r.searches * 0.01;
  return { data, searches: r.searches, searchedUrls: [...(r.urls ?? [])], usd };
}

async function viaRaw<T>(task: Task, user: string): Promise<{ data: T; usd: number }> {
  const r = await llm.parse({ op: `bench_raw_${task}`, model: MODEL, effort: "low", maxTokens: 10000, system: SYSTEM, user, schema: SCHEMAS[task] as unknown as z.ZodType<T> });
  return { data: r.data, usd: (r.inputTokens * 4 + r.outputTokens * 20) / 1e6 };
}

async function ask(mode: "raw" | "web", c: BenchCase, task: Task, text = "") {
  const user = prompt(c, task, text);
  const t = Date.now();
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const r = mode === "raw" ? await viaRaw(task, user) : await viaWeb(task, user);
      return { ok: true, ms: Date.now() - t, ...r };
    } catch (err) {
      if (attempt === 2) return { ok: false, ms: Date.now() - t, error: err instanceof Error ? err.message : String(err) };
    }
  }
}

async function one(mode: "raw" | "web", c: BenchCase) {
  const dir = fileURLToPath(new URL(`./results/${mode}/`, import.meta.url));
  await mkdir(dir, { recursive: true });
  const file = `${dir}${c.slug}.json`;
  const old = await readFile(file, "utf8").then((x) => JSON.parse(x) as { ok: boolean }, () => null);
  if (old?.ok) return;
  const t0 = Date.now();
  const [insights, comply, claimRisky, claimInvented, claimFair, auditAd, auditClean, localize] = await Promise.all([
    ask(mode, c, "insights"),
    ask(mode, c, "compliance"),
    ask(mode, c, "claim", c.claims.risky),
    ask(mode, c, "claim", c.claims.invented),
    ask(mode, c, "claim", c.claims.fair),
    ask(mode, c, "audit", c.ad),
    ask(mode, c, "audit", c.clean),
    ask(mode, c, "localize", c.intro),
  ]);
  const tools = { insights, comply, claimRisky, claimInvented, claimFair, auditAd, auditClean, localize };
  const ok = Object.values(tools).every((x) => x?.ok);
  const usd = Object.values(tools).reduce((s, x) => s + ((x as { usd?: number })?.usd ?? 0), 0);
  await writeFile(file, JSON.stringify({ slug: c.slug, mode, model: MODEL, ok, usd, totalMs: Date.now() - t0, tools }, null, 1));
  console.log(`${mode} ${c.slug} : ${ok ? "ok" : "incomplet"} en ${((Date.now() - t0) / 1000).toFixed(0)} s, ${usd.toFixed(2)} $`);
}

const [mode, ...only] = process.argv.slice(2) as ["raw" | "web", ...string[]];
if (mode !== "raw" && mode !== "web") throw new Error("usage : run-baselines.ts raw|web [slug…]");
const queue = CASES.filter((c) => !only.length || only.includes(c.slug));
await Promise.all(
  Array.from({ length: mode === "web" ? 2 : 4 }, async () => {
    for (let c = queue.shift(); c; c = queue.shift()) await one(mode, c);
  }),
);
console.log(`banc (${mode}) terminé`);
