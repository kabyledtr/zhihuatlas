// « 实战演练 » de la version publique (décision de Flo) : le cours public (lib/liteLesson.ts) n'a ni avis comptés, ni
// règles, ni portes. Le jeu est donc écrit par Claude Haiku (le modèle le moins cher, un appel, sans recherche web) à
// partir des conseils du cours lui-même. Même format `Story` que ai/story.ts : le site n'y voit aucune différence.
// Pas de chiffres, pas d'avis inventés : le client parle en son nom (« 我担心… »), la preuve est le passage du cours.

import { z } from "zod";
import { AnthropicLlm, callWithBudget, type LlmClient } from "../../engine/analysis/index.ts";
import { costMicros } from "../../engine/analysis/llm.ts";
import { CostLedger, toMicros } from "../../engine/sources/index.ts";
import type { Story, StoryChoice, StoryLine } from "../../../ai/story.js";
import { officialNames } from "../../../ai/wechat.js";
import type { Lesson } from "./lessonFromEngine.js";

const MODEL = "claude-haiku-5-5";

const Answer = z.object({ text: z.string(), reaction: z.string(), tip: z.string() });
const Out = z.object({
  customers: z.array(z.object({ name: z.string(), age: z.number(), gender: z.enum(["f", "m"]), city: z.string(), look: z.string(), want: z.string() })),
  opening: z.array(z.string()),
  rounds: z.array(
    z.object({
      topic: z.string(),
      customer: z.number(),
      hello: z.string(),
      objection: z.string(),
      point: z.number(),
      good: Answer,
      ok: Answer,
      bad: Answer,
    }),
  ),
  takeaways: z.array(z.string()),
});

let client: LlmClient | null = null;
const llm = () => (client ??= new AnthropicLlm());

/** les conseils du cours, numérotés (chapitres utiles au jeu) */
function pointsOf(l: Lesson): { chapter: string; scene: string; text: string }[] {
  const out: { chapter: string; scene: string; text: string }[] = [];
  for (const c of l.chapters) {
    if (c.id === "overview") continue;
    for (const s of c.scenes) {
      const items = s.visual && "items" in s.visual && Array.isArray(s.visual.items) ? (s.visual.items as { title?: string; text?: string }[]) : [];
      for (const it of items) if (it.text) out.push({ chapter: c.title, scene: s.title, text: `${it.title ? `${it.title}：` : ""}${it.text}` });
    }
  }
  return out.slice(0, 30);
}

export async function liteStory(l: Lesson, company: string, product: string): Promise<{ story: Story; micros: number }> {
  const place = l.place || "当地";
  const points = pointsOf(l);
  if (points.length < 3) throw new Error("cours trop court pour le jeu");
  const res = await callWithBudget(
    llm(),
    new CostLedger(toMicros(0.1)),
    {
      op: "lite_story",
      model: MODEL,
      effort: "low",
      maxTokens: 5_000,
      system: `你在给中国中小企业做一个「实战演练」小游戏：${place}的顾客来问问题，玩家（卖家）选回答。
只能根据 <course> 里的要点出题，不写任何数字、百分比、价格，不编造网友原话、评价、法规条号。顾客用自己的话说担心（「我担心……」），不要说「我看到评价说」。
- customers：2 位${place}当地顾客（当地常见的名字，city 是${place}的城市，look 一句外貌职业 ≤ 12 字，want 一句想买什么 ≤ 20 字）。
- opening：刘看山说的 2 句开场（≤ 40 字），说明要把「${product}」卖给${place}顾客。
- rounds：正好 4 轮，话题各不相同。topic ≤ 6 字；customer 为 0 或 1（两位轮流）；hello：顾客的开场一句（≤ 30 字）；objection：顾客的担心（≤ 50 字）；point：出题依据的 <course> 要点编号。
  good：真正回应担心、照课程要点说的回答；ok：说的是真话但没回应担心（比如只讲优惠）；bad：敷衍或夸大的回答（比如「完全没问题」「所有人都满意」）。
  每个回答：text ≤ 50 字，reaction 顾客的反应 ≤ 30 字，tip 刘看山的点评 ≤ 50 字（good 说为什么对，ok 说少了什么，bad 说为什么会丢单、该怎么说）。
- takeaways：3 条带走的要点（≤ 40 字）。
全部简体中文，口语，具体到这家企业和这个商品。`,
      user: `<company>${company}</company>\n<product>${product}</product>\n<market>${place}</market>\n<course>\n${points.map((p, i) => `[${i}] ${p.chapter}·${p.scene}：${p.text}`).join("\n")}\n</course>`,
      schema: Out,
    },
    3_000,
  );
  const o = res.data;
  const customers = o.customers.slice(0, 2).map((c, i) => ({
    id: `c${i + 1}`,
    name: c.name,
    age: Math.min(70, Math.max(18, Math.round(c.age) || 30)),
    gender: c.gender,
    city: c.city,
    look: c.look,
    want: c.want,
    mood: (i ? "doubt" : "neutral") as "doubt" | "neutral",
  }));
  if (customers.length < 2 || o.rounds.length < 3) throw new Error("jeu incomplet");
  const rounds = o.rounds.slice(0, 4).map((r, i) => {
    const c = customers[r.customer === 1 ? 1 : 0];
    const p = points[r.point];
    const proof = p ? { label: r.topic, text: p.text, where: `本课程 · ${p.chapter}` } : undefined;
    const make = (q: "good" | "ok" | "bad", a: z.infer<typeof Answer>, k: string): StoryChoice => ({
      id: `r${i + 1}${k}`,
      text: a.text,
      quality: q,
      points: q === "good" ? 3 : q === "ok" ? 1 : 0,
      reaction: [{ who: "customer", text: a.reaction, mood: q === "good" ? "happy" : q === "ok" ? "doubt" : "angry" }],
      tip: a.tip,
      ...(proof ? { proof } : {}),
    });
    const all = [make("good", r.good, "a"), make("ok", r.ok, "b"), make("bad", r.bad, "c")];
    // mélange fixe, différent à chaque manche (la bonne réponse ne tombe pas toujours au même endroit)
    const choices = [0, 1, 2].map((j) => all[(j + i * 2) % 3]!);
    const intro: StoryLine[] = [
      { who: "narrator", text: `${c.city}，${c.name}（${c.age}岁，${c.look}）走了过来。` },
      { who: "customer", text: r.hello, mood: c.mood },
    ];
    return { id: `r${i + 1}`, customerId: c.id, topic: r.topic, intro, objection: { who: "customer" as const, text: r.objection, mood: "doubt" as const }, choices };
  });
  const maxScore = rounds.length * 3;
  const story: Story = {
    schema: 1,
    market: l.market,
    place,
    company,
    product,
    title: `实战演练 · ${place}`,
    customers,
    opening: o.opening.slice(0, 2).map((t) => ({ who: "liu" as const, text: t, mood: "happy" as const })),
    rounds,
    endings: [
      { min: 0, title: "还需练习", text: "顾客的顾虑还没被打消。回头看看课程里的要点，再来一次吧！" },
      { min: Math.ceil(maxScore / 2), title: "渐入佳境", text: "你已经抓住了一半的要点。把剩下的顾虑也回应好，就能稳稳成交。" },
      { min: maxScore - 2, title: "金牌销售", text: `太棒了！你懂${place}的顾客了。评委版还会用当地真实评价来出题。` },
    ],
    takeaways: o.takeaways.slice(0, 3),
    maxScore,
    engine: "claude",
  };
  return { story: JSON.parse(officialNames(JSON.stringify(story))) as Story, micros: costMicros(MODEL, res.inputTokens, res.outputTokens) };
}
