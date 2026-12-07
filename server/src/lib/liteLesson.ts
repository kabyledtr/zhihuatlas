// Cours de la version publique (lib/access.ts) : écrit par Claude Haiku seul (le modèle le moins cher), en un appel
// (≈ 15 s, moins d'un centime), sans
// le moteur d'analyse (pas de collecte d'avis, pas de règles officielles, pas de comptage). Il montre le parcours
// complet ; le site affiche un bandeau « 简化版 » grâce à `lite: true`.
//
// Même format que le vrai cours (Lesson, lessonFromEngine.ts) : 6 chapitres, scènes en listes de conseils. Pas de
// tableau chiffré ni de citation : sans données vérifiées, on n'affiche ni pourcentage ni « avis d'acheteur ».

import { z } from "zod";
import { AnthropicLlm, callWithBudget, type LlmClient } from "../../engine/analysis/index.ts";
import { costMicros } from "../../engine/analysis/llm.ts";
import { CostLedger, toMicros } from "../../engine/sources/index.ts";
import type { CompanyBrief } from "./companyBrief.js";
import type { Lesson } from "./lessonFromEngine.js";

const MODEL = "claude-haiku-5-5";

const CHAPTERS = [
  { id: "zhihu", title: "知乎上怎么说" },
  { id: "overview", title: "市场概况" },
  { id: "consumers", title: "消费者洞察" },
  { id: "product", title: "产品与包装" },
  { id: "pricing", title: "定价策略" },
  { id: "channels", title: "竞争与落地" },
] as const;

const SceneOut = z.object({
  title: z.string(),
  lines: z.array(z.string()),
  items: z.array(z.object({ title: z.string(), text: z.string() })),
  note: z.string(),
});
const LiteOut = z.object({
  title: z.string(),
  chapters: z.array(
    z.object({
      id: z.enum(["zhihu", "overview", "consumers", "product", "pricing", "channels"]),
      sub: z.string(),
      scenes: z.array(SceneOut),
    }),
  ),
  question: z.string(),
});

let client: LlmClient | null = null;
const llm = () => (client ??= new AnthropicLlm());

export interface LiteResult {
  lesson: Lesson;
  micros: number;
}

export async function liteLesson(brief: CompanyBrief, opts: { marketId: string; place: string; domestic: boolean }): Promise<LiteResult> {
  const go = opts.domestic ? `进入${opts.place}市场` : `出海到${opts.place}`;
  const product = brief.item?.name || brief.product || brief.name;
  const ledger = new CostLedger(toMicros(0.1));
  const res = await callWithBudget(
    llm(),
    ledger,
    {
      op: "lite_lesson",
      model: MODEL,
      effort: "low",
      maxTokens: 6_000,
      system: `你是「刘看山」，知乎的北极狐，给中国中小企业讲一门「${go}」的入门课。
这是体验版：你没有调研数据，只能凭常识讲。所以：
- 不写任何具体数字、百分比、价格区间、市场规模、排名或人数；不编造网友原话、答主名字、法规条号或报告名称。
- 讲方向、讲要核实什么、讲第一步做什么。不确定的地方直接说「需要核实」。
- 语气口语、亲切、具体到这家企业和这个商品。
输出 6 个章节，顺序和 id 固定：${CHAPTERS.map((c) => `${c.id}「${c.title}」`).join("、")}。
每章 1 到 2 个场景；每个场景：title（≤ 14 字）、lines（刘看山说的 3 到 5 句，每句 ≤ 40 字）、items（3 到 4 条要点，title ≤ 10 字，text ≤ 50 字）、note（一句提醒，≤ 30 字）。
sub：章节副标题（≤ 20 字）。title：整门课的标题（≤ 16 字）。question：一个适合发到知乎、向做过这个市场的人请教的问题（≤ 40 字）。`,
      user: `<company>${brief.name}</company>
<product>${product}</product>
<market>${opts.place}</market>
<brief>\n${brief.text || "（没有更多资料）"}\n${brief.details || ""}\n</brief>`,
      schema: LiteOut,
    },
    5_000,
  );
  const out = res.data;
  const byId = new Map(out.chapters.map((c) => [c.id, c]));
  const item = brief.item
    ? { name: brief.item.name, image: brief.item.image, price: brief.item.price != null ? `${brief.item.currency ?? ""}${brief.item.price}` : null }
    : null;
  const lesson: Lesson = {
    market: opts.marketId,
    place: opts.place,
    company: brief.name,
    title: out.title || `${opts.place}市场入门`,
    landmark: opts.marketId,
    item,
    lite: true,
    zhihu: out.question ? { experts: [], question: out.question, openQuestions: [], beliefs: [] } : null,
    chapters: CHAPTERS.map((c) => {
      const got = byId.get(c.id);
      const scenes = (got?.scenes ?? []).slice(0, 2).map((s) => ({
        title: s.title,
        lines: s.lines.slice(0, 5),
        visual: { kind: "list" as const, title: s.title, items: s.items.slice(0, 4) },
        note: s.note,
        points: s.items.slice(0, 4).map((x) => `${x.title}：${x.text}`),
      }));
      return {
        id: c.id,
        title: c.title,
        sub: got?.sub ?? "",
        scenes: scenes.length
          ? scenes
          : [{ title: c.title, lines: ["这一部分需要真实调研数据，体验版先跳过。"], visual: { kind: "list" as const, title: c.title, items: [] }, note: "评委版由分析引擎生成", points: [] }],
        kpis: [],
        quotes: [],
      };
    }),
  };
  return { lesson, micros: costMicros(res.model, res.inputTokens, res.outputTokens) };
}
