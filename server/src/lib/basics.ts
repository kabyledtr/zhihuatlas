// « 生意入门课 » : le cours des bases du business pour les gens qui n'ont pas encore de business (parcours 还没有生意？).
// Si la personne donne une niche, on lit d'abord ce que Zhihu en dit (« 求推荐 », « 为什么没有 », « 踩坑 ») : les exemples
// du cours sont alors de vraies discussions, citées mot pour mot (une citation qui n'est pas dans le message est retirée).
// Mêmes chapitres que le cours écrit à la main du site (web/src/ideas-data.ts BASICS), qui reste le repli.

import { fileURLToPath } from "node:url";
import { z } from "zod";
import { AnthropicLlm, callWithBudget, type LlmClient } from "../../engine/analysis/llm.ts";
import { CostLedger, createContext, FileCache, toMicros } from "../../engine/sources/index.ts";
import { zhihuSearch } from "../../engine/sources/providers/zhihu.ts";
import type { Lesson } from "./lessonFromEngine.js";

const CACHE = fileURLToPath(new URL("../../data/engine-cache/", import.meta.url));
const TTL = 7 * 24 * 3600_000;
const IDS = ["overview", "consumers", "product", "pricing", "channels"] as const;

export interface BasicsInput {
  interests?: string[];
  about?: string;
}

interface Post {
  title: string;
  text: string;
  votes: number;
  author: string | null;
  url: string | null;
}

const Output = z.object({
  title: z.string().describe("课程标题，不超过 14 个汉字，例如「宠物用品生意入门课」"),
  chapters: z
    .array(
      z.object({
        id: z.enum(IDS),
        title: z.string().describe("章节标题，不超过 8 个汉字"),
        sub: z.string().describe("一句副标题，不超过 14 个汉字"),
        scenes: z
          .array(
            z.object({
              title: z.string().describe("场景标题，不超过 14 个汉字"),
              lines: z.array(z.string()).describe("刘看山说的 3 句话，口语，每句不超过 60 个汉字"),
              visual: z.object({
                kind: z.enum(["list", "hbars"]),
                title: z.string(),
                unit: z.string().describe("hbars 的单位，例如「元」；list 填空字符串"),
                items: z.array(
                  z.object({
                    label: z.string().describe("list：要点标题（不超过 8 个汉字）；hbars：一笔钱的名字"),
                    text: z.string().describe("list：一句解释（不超过 30 个汉字）；hbars：空字符串"),
                    value: z.number().describe("hbars：金额；list：0"),
                    mine: z.boolean().describe("hbars 里「你赚到的」那一条为 true，其他 false"),
                  }),
                ),
              }),
              note: z.string().describe("黑板角落的一句话，不超过 16 个汉字"),
              points: z.array(z.string()).describe("2 条要点，每条不超过 24 个汉字"),
            }),
          )
          .describe("1 个场景，最多 2 个"),
      }),
    )
    .describe("正好 5 章，按 overview、consumers、product、pricing、channels 的顺序"),
  quotes: z
    .array(z.object({ n: z.number().describe("讨论编号"), text: z.string().describe("从那条讨论里一字不差摘出的一句话，不超过 50 个汉字") }))
    .describe("从给出的知乎讨论里挑 2 到 4 句最能说明需求的原话；没有讨论就给空数组"),
});

const SYSTEM = `你是知乎的吉祥物刘看山，给完全没做过生意的人上一堂「生意入门课」。语气亲切、口语、具体，不用术语。
五章，顺序固定：
- overview「生意是什么」：一门生意 = 一群人 + 一个问题 + 一个办法。
- consumers「找到需求」：需求藏在抱怨和求助里（知乎上的「求推荐」「为什么没有」「太难用了」）。有知乎讨论时，用它们当例子，说出有多少条讨论在说什么。
- product「小步试一试」：先做最小的版本，找 10 个真实的人试。
- pricing「算清楚账」：用 hbars 拆一件商品的钱去了哪里（成本、推广、平台和运费、退货、你赚到的），标题注明「（举例）」，金额加起来等于售价。
- channels「第一步怎么走」：从熟悉的开始，先小范围卖出第一单，最后一条是「让刘看山盯着」：知乎上出现新需求就告诉你。
如果给了想做的方向，每一章的例子都换成这个方向里的；没给就用日常例子。
只根据给出的知乎讨论说事实，不要编造数字、品牌或讨论；举例的金额要写明是举例。`;

const squash = (s: string) => s.replace(/\s+/g, "");
const anon = (a: string | null | undefined) => !a || /匿名|知乎用户|anonymous/i.test(a);
const clean = (s: string) => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

/** la niche telle que la personne l'a dite (« 宠物、露营 · 想做手工 ») ; vide = cours général */
export function nicheOf(input: BasicsInput): string {
  const interests = (input.interests ?? []).map((s) => s.trim()).filter(Boolean).slice(0, 5);
  const about = (input.about ?? "").trim().slice(0, 200);
  return [interests.join("、"), about].filter(Boolean).join(" · ");
}

/** ce que Zhihu dit de la niche : demandes, manques et déceptions, les plus appréciés d'abord */
async function zhihuSignals(keyword: string, ledger: CostLedger): Promise<Post[]> {
  const ctx = createContext({ env: process.env, ledger, cache: new FileCache(`${CACHE}sources`) });
  const queries = [`${keyword} 求推荐`, `${keyword} 为什么没有`, `${keyword} 踩坑`];
  const lists = await Promise.all(queries.map((query) => zhihuSearch(ctx, { query, count: 10 }).then((r) => r.value, () => [])));
  const seen = new Set<string>();
  const posts: Post[] = [];
  for (const it of lists.flat()) {
    const text = clean(it.ContentText ?? "");
    const key = it.Url ?? `${it.Title}${text.slice(0, 40)}`;
    if (text.length < 20 || seen.has(key)) continue;
    seen.add(key);
    posts.push({ title: clean(it.Title ?? ""), text, votes: it.VoteUpCount ?? 0, author: it.AuthorName ?? null, url: it.Url ?? null });
  }
  return posts.sort((a, b) => b.votes - a.votes).slice(0, 24);
}

const cache = new FileCache(`${CACHE}basics`);
const inflight = new Map<string, Promise<Lesson>>();

/** le cours des bases, gardé 7 jours par niche ; plusieurs onglets pour la même niche partagent un seul appel */
export function basicsLesson(input: BasicsInput, llm: LlmClient = new AnthropicLlm()): Promise<Lesson> {
  const niche = nicheOf(input);
  const key = `basics:v1:${niche.toLowerCase()}`;
  let job = inflight.get(key);
  if (!job) {
    job = (async () => {
      const hit = await cache.get<Lesson>(key, TTL);
      if (hit) return hit;
      const lesson = await makeBasics(niche, input, llm);
      await cache.set(key, lesson);
      return lesson;
    })().finally(() => inflight.delete(key));
    inflight.set(key, job);
  }
  return job;
}

async function makeBasics(niche: string, input: BasicsInput, llm: LlmClient): Promise<Lesson> {
  const ledger = new CostLedger(toMicros(Number(process.env.BASICS_BUDGET_USD) || 0.3));
  // le mot à chercher sur Zhihu : le premier intérêt, sinon le texte libre (court)
  const keyword = (input.interests ?? []).map((s) => s.trim()).find(Boolean) ?? (input.about ?? "").trim().slice(0, 12);
  const posts = keyword ? await zhihuSignals(keyword, ledger) : [];
  const res = await callWithBudget(
    llm,
    ledger,
    {
      op: "basics_lesson",
      model: "claude-sonnet-5-5",
      effort: "low",
      maxTokens: 5_000,
      system: SYSTEM,
      user: `想做的方向：${niche || "（没说，讲通用的）"}\n\n${
        posts.length
          ? `<知乎讨论 关键词="${keyword}" 条数="${posts.length}">\n${posts
              .map((p, i) => `${i + 1}. [${p.votes} 赞同] ${p.title ? `${p.title}：` : ""}${p.text}`.slice(0, 300))
              .join("\n")}\n</知乎讨论>`
          : "（没有知乎讨论）"
      }`,
      schema: Output,
    },
    2_500,
  );
  const out = res.data;
  const chapters = IDS.map((id) => out.chapters.find((c) => c.id === id));
  if (chapters.some((c) => !c || !c.scenes.length)) throw new Error("cours incomplet");

  // citations gardées seulement si elles sont vraiment dans la discussion
  const quotes = out.quotes.flatMap((q) => {
    const p = posts[q.n - 1];
    if (!p || !q.text.trim() || !squash(`${p.title}${p.text}`).includes(squash(q.text))) return [];
    return [{ user: anon(p.author) ? "知乎网友" : p.author!, text: q.text.trim(), votes: p.votes, ...(p.url ? { url: p.url } : {}) }];
  });

  return {
    market: "sz",
    place: "创业",
    company: "你",
    title: out.title.trim() || "生意入门课",
    landmark: "sz",
    zhihu: null,
    chapters: chapters.map((c) => ({
      id: c!.id,
      title: c!.title,
      sub: c!.sub,
      kpis: c!.id === "consumers" && posts.length ? [{ label: `知乎上「${keyword}」的相关讨论`, value: `${posts.length} 条` }] : [],
      quotes: c!.id === "consumers" ? quotes : [],
      scenes: c!.scenes.slice(0, 2).map((s) => ({
        title: s.title,
        lines: s.lines.slice(0, 3),
        note: s.note,
        points: s.points.slice(0, 2),
        visual:
          s.visual.kind === "hbars"
            ? { kind: "hbars" as const, title: s.visual.title, unit: s.visual.unit || "元", items: s.visual.items.map((i) => ({ label: i.label, value: i.value, ...(i.mine ? { mine: true } : {}) })) }
            : { kind: "list" as const, title: s.visual.title, items: s.visual.items.map((i) => ({ title: i.label, text: i.text })) },
      })),
    })),
  };
}
