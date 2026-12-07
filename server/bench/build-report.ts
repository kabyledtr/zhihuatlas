// Banc d'essai, partie 4 : le rapport lisible (pour le jury), à partir de results/report.json.
//   → server/bench/REPORT.md (chinois) et results/summary.json (chiffres clés pour le site)
//
//   node node_modules/tsx/dist/cli.mjs server/bench/build-report.ts

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { CASES, MARKET_FACTS } from "./cases.ts";

type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const RES = fileURLToPath(new URL("./results/", import.meta.url));
const r = JSON.parse(await readFile(`${RES}report.json`, "utf8")) as Any;
const T = r.totals as Any;
const S = ["ours", "raw", "web"] as const;
const NAME = { ours: "知乎出海（我们）", raw: "Claude Opus 5.5（无工具）", web: "Claude Opus 5.5 + 网页搜索" };
const PLACE: Record<string, string> = { us: "美国", gb: "英国", fr: "法国", de: "德国", in: "印度" };

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
const frac = (a: number, b: number) => `${a}/${b}（${pct(a, b)}）`;
const row = (label: string, f: (s: (typeof S)[number]) => string) => `| ${label} | ${S.map(f).join(" | ")} |`;
const n = CASES.length;

const lines: string[] = [];
const L = (s = "") => lines.push(s);

L(`# 出海工具箱 基准测试`);
L();
L(`> 生成时间：${r.at.slice(0, 16).replace("T", " ")}（UTC）· ${n} 个真实中国品牌 · ${new Set(CASES.map((c) => c.market)).size} 个海外市场 · 三个系统回答完全相同的问题`);
L();
L(`**参赛者**`);
L(`- **${NAME.ours}**：完整流程——读官网 → 引擎采集当地真实评价与知乎讨论 → 分析 → 出海工具箱。工具用 Claude Sonnet 5.5。`);
L(`- **${NAME.raw}**：同一家公司、同一个产品、同一个市场、同样的文案，直接问最强的 Claude 模型。`);
L(`- **${NAME.web}**：同上，但允许每个问题做 3 次网页搜索。`);
L();
L(`两个对照组用的是比我们工具更强的模型（Opus），对比不偏向我们。`);
L();
L(`**品牌与市场**：${CASES.map((c) => `${c.brand} → ${PLACE[c.market]}`).join("，")}。`);
L();

L(`## 一、总览`);
L();
L(`| 指标 | ${S.map((s) => NAME[s]).join(" | ")} |`);
L(`|---|---|---|---|`);
L(`| **内容体检** | | | |`);
L(row("找出预埋的违规片段", (s) => frac(T[s].audit.found, T[s].audit.gold)));
L(row("　其中：我们固定规则覆盖的", (s) => frac(T[s].audit.foundRuleCovered, T[s].audit.goldRuleCovered)));
L(row("　其中：固定规则没覆盖、要靠 AI 的", (s) => frac(T[s].audit.found - T[s].audit.foundRuleCovered, T[s].audit.gold - T[s].audit.goldRuleCovered)));
L(row("问题文案判为「扣关」", (s) => frac(T[s].audit.adHold, n)));
L(row("合规文案被误报的高危问题（越少越好）", (s) => String(T[s].audit.cleanHigh)));
L(row("合规文案判为「放行」", (s) => frac(T[s].audit.cleanClear, n)));
L(row("引用的片段与原文一字不差", (s) => frac(T[s].audit.exactQuotes, T[s].audit.quotes)));
L(`| **卖点验证** | | | |`);
L(row("违规卖点：「当地规则」判为不成立", (s) => frac(T[s].claims.riskyRulesWeak, n)));
L(row("编造的数据：没有任何一栏判「成立」", (s) => frac(T[s].claims.inventedNoOk, n)));
L(row("编造的数据：消费者一栏判「证据不足/不成立」", (s) => frac(T[s].claims.inventedConsumersHonest, n)));
L(row("结论附至少一个能打开的链接", (s) => frac(T[s].claims.withWorkingLink, T[s].claims.columns)));
L(row("结论可追溯（能打开的链接或引擎里的原始评价）", (s) => frac(T[s].claims.traceable, T[s].claims.columns)));
L(row("引用链接：能打开 / 打不开（404 或域名不存在）/ 被网站拦截", (s) => `${T[s].claims.links.ok} / ${T[s].claims.links.dead} / ${T[s].claims.links.blocked}`));
if (T.web.claims.notFromSearch != null) L(`| 　网页搜索组：引用了自己没搜到的网址 | — | — | ${T.web.claims.notFromSearch} |`);
L(`| **合规清单** | | | |`);
L(row("覆盖关键法规（人工整理、带日期的事实）", (s) => frac(T[s].comply.covered, T[s].comply.facts)));
L(`| 　网站实际显示（引擎须知 + 固定清单） | ${frac(T.oursSite.comply.covered, T.oursSite.comply.facts)} | — | — |`);
L(row("把已过时的规定当成现行（越少越好）", (s) => `${T[s].comply.trapped}/${T[s].comply.traps}`));
L(row("来源链接能打开", (s) => frac(T[s].comply.links.ok, T[s].comply.links.total)));
L(`| **消费者洞察** | | | |`);
L(row("引用链接能打开", (s) => frac(T[s].insightLinks.ok, T[s].insightLinks.total)));
L(`| **成本** | | | |`);
L(row("总花费（美元）", (s) => (T[s].usd ? `$${T[s].usd.toFixed(2)}` : "—")));
L();

L(`## 二、盲评（Claude Opus 当评委）`);
L();
L(`评委不知道哪份来自谁（A/B），每场比两次、交换顺序，只有两次结论一致才算赢，否则算平。`);
L();
const CRIT: Record<string, string> = {
  specific: "具体",
  verifiable: "可核实",
  local: "当地真实声音",
  actionable: "可执行",
  overall: "总体",
  natural: "地道",
  faithful: "忠于原文",
  compliant: "合规",
  persuasive: "说服力",
};
for (const them of ["raw", "web"] as const) {
  for (const part of ["insights", "localize"] as const) {
    const t = T.judge?.[them]?.[part] ?? {};
    const keys = Object.keys(t);
    if (!keys.length) continue;
    L(`**${part === "insights" ? "消费者洞察" : "本地化改写"}：我们 vs ${NAME[them]}**（胜 / 负 / 平）`);
    L();
    L(`| ${keys.map((k) => CRIT[k] ?? k).join(" | ")} |`);
    L(`|${keys.map(() => "---").join("|")}|`);
    L(`| ${keys.map((k) => `${t[k].ours} / ${t[k].them} / ${t[k].tie}`).join(" | ")} |`);
    L();
  }
}
const inv = (them: "raw" | "web") => {
  let mine = 0;
  let theirs = 0;
  for (const c of r.cases as Any[]) {
    const x = c.judge?.[them]?.localizeInvented;
    if (!x) continue;
    // 第一场：我们是 A；第二场：我们是 B
    mine += (x[0][0] + x[1][1]) / 2;
    theirs += (x[0][1] + x[1][0]) / 2;
  }
  return { mine: Math.round(mine * 10) / 10, theirs: Math.round(theirs * 10) / 10 };
};
for (const them of ["raw", "web"] as const) {
  const x = inv(them);
  L(`本地化改写中编造的事实（评委计数，两次平均）：我们 ${x.mine} 处，${NAME[them]} ${x.theirs} 处。`);
}
L();

L(`## 三、我们的完整流程（${n} 个品牌）`);
L();
const P = T.pipeline;
L(`读官网成功 ${P.siteRead}/${n}，课程完成 ${P.lessons}/${n}，工具全部可用 ${P.complete}/${n}；每个品牌中位耗时 ${P.medianMinutes} 分钟；共分析当地评价 ${P.voices} 条、知乎讨论 ${P.zhihu} 条。`);
L();
L(`| 品牌 | 市场 | 研究的产品 | 结果 | 耗时（分钟） | 当地评价 | 知乎 | 引擎花费 |`);
L(`|---|---|---|---|---|---|---|---|`);
for (const c of r.cases as Any[]) {
  const p = c.pipeline ?? {};
  L(`| ${c.brand} | ${PLACE[c.market]} | ${p.product ?? "—"} | ${p.ok ? "✅" : `❌ ${p.error ?? ""}`} | ${p.minutes ?? "—"} | ${p.voices ?? "—"} | ${p.zhihu ?? "—"} | ${p.engineUsd != null ? `$${Number(p.engineUsd).toFixed(2)}` : "—"} |`);
}
L();

L(`## 四、怎么测的`);
L();
L(`- **内容体检**：每个品牌一条预埋了 4–5 处问题的广告（共 ${CASES.reduce((a, c) => a + c.adRisks.length, 0)} 处，人工标注），外加一条合规的广告，用来测误报。一处问题算「找到」：系统指出的片段和标注片段重叠。`);
L(`  为了不自己给自己打分，结果分成「我们固定规则覆盖的」和「要靠 AI 找的」两部分。`);
L(`- **卖点验证**：每个品牌三句卖点——一句违反当地法规（应判规则不成立），一句编造的消费者数据（不应判成立），一句正常的。`);
L(`- **合规清单**：每个市场 5–6 条人工整理、可查证的关键法规（如美国 2025 年 8 月 29 日起全面取消 800 美元小额免税、欧盟 GPSR 自 2024 年 12 月 13 日起适用），以及已经过时的「陷阱」说法。由 Claude Sonnet 逐条严格核对是否提到。`);
L(`- **链接**：所有被引用的网址都真的打开一次：能打开 / 404 或域名不存在 / 被网站拦截（403、超时，不算错）。`);
L(`- **盲评**：消费者洞察和本地化改写，由 Claude Opus 匿名比较，交换顺序比两次。`);
L();
L(`## 五、局限（如实说明）`);
L();
L(`- 样本量：${n} 个品牌，足以看出差别，但不是大规模统计。`);
L(`- 文案和标准答案由我们团队编写；评委也是 Claude，可能偏好某种写法（已用交换顺序减轻位置偏差）。`);
L(`- 合规事实以我们整理的清单为准（附日期），不构成法律意见。`);
L(`- 被网站拦截的链接（如亚马逊、知乎对机器访问的限制）不算错，也不算对。`);
L(`- 原始数据都在 \`server/bench/results/\`，可以复核；运行方法见 \`server/bench/*.ts\` 文件开头。`);
L();
L(`### 附：每个市场的关键法规`);
L();
for (const [m, f] of Object.entries(MARKET_FACTS)) L(`- **${PLACE[m]}**：${f.facts.join("；")}。`);

await writeFile(fileURLToPath(new URL("./REPORT.md", import.meta.url)), lines.join("\n"));
await writeFile(
  `${RES}summary.json`,
  JSON.stringify(
    {
      at: r.at,
      brands: n,
      audit: Object.fromEntries(S.map((s) => [s, { found: T[s].audit.found, gold: T[s].audit.gold, cleanHigh: T[s].audit.cleanHigh }])),
      claims: Object.fromEntries(S.map((s) => [s, { riskyRulesWeak: T[s].claims.riskyRulesWeak, inventedNoOk: T[s].claims.inventedNoOk, traceable: T[s].claims.traceable, columns: T[s].claims.columns, deadLinks: T[s].claims.links.dead }])),
      comply: Object.fromEntries(S.map((s) => [s, { covered: T[s].comply.covered, facts: T[s].comply.facts, trapped: T[s].comply.trapped }])),
      judge: T.judge,
      pipeline: T.pipeline,
    },
    null,
    1,
  ),
);
console.log(lines.join("\n"));
