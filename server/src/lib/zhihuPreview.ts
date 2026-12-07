// Aperçu Zhihu : ce que disent les 答主 sur le produit et le marché, tiré dès que la collecte Zhihu est finie
// (environ 1 min), pour que le cours commence pendant que le moteur lit encore les consommateurs du marché.
// Un seul appel rapide ; chaque citation est vérifiée mot pour mot dans le message d'origine (sinon retirée).
// Le cours final garde cette scène telle quelle (routes/lessons.ts) : ce qui a été vu ne change pas.

import { z } from "zod";
import { callWithBudget, type LlmClient, MODELS } from "../../engine/analysis/llm.ts";
import type { Evidence } from "../../engine/core/index.ts";
import type { CostLedger } from "../../engine/sources/index.ts";

export interface PreviewClaim {
  claim: string;
  quote: string | null;
  author: string | null;
  votes: number;
  url: string | null;
}

export interface ZhihuPreview {
  /** messages Zhihu lus */
  count: number;
  claims: PreviewClaim[];
}

const Output = z.object({
  claims: z.array(
    z.object({
      claimZh: z.string().describe("看法，一句话，不超过 40 个汉字"),
      n: z.number().nullable().describe("最能代表这个看法的那条讨论的编号；没有就 null"),
      quote: z.string().nullable().describe("从那条讨论里原样摘出的一句话（不超过 40 个汉字），必须一字不差"),
    }),
  ),
});

const SYSTEM = `你在帮一个中国品牌了解知乎上的人怎么看某个市场。读下面的知乎讨论（和知乎直答的总结），
整理出 3 到 5 个大家最常说、对这个品牌最有用的看法（关于当地消费者在意什么、抱怨什么、怎么卖）。
每个看法尽量配一句讨论里的原话（一字不差地摘录）和它的编号。只根据给出的内容，不要自己补充。`;

const anon = (a: string | null | undefined) => !a || /匿名|知乎用户|anonymous/i.test(a);
const squash = (s: string) => s.replace(/\s+/g, "");

export async function zhihuPreview(
  llm: LlmClient,
  ledger: CostLedger,
  input: { product: string; placeZh: string; zhihu: Evidence[]; zhida: string | null },
): Promise<ZhihuPreview> {
  // les messages les plus appréciés d'abord : ce sont eux que les gens lisent
  const items = [...input.zhihu]
    .filter((e) => (e.excerpt ?? "").trim().length > 30)
    .sort((a, b) => (b.engagement.score ?? 0) - (a.engagement.score ?? 0))
    .slice(0, 60);
  if (!items.length && !input.zhida) return { count: input.zhihu.length, claims: [] };
  const res = await callWithBudget(
    llm,
    ledger,
    {
      op: "zhihu_preview",
      model: MODELS.crosscheck,
      effort: "low",
      maxTokens: 2_000,
      system: SYSTEM,
      user: `产品：「${input.product}」。市场：${input.placeZh}。\n\n${input.zhida ? `<知乎直答>\n${input.zhida.slice(0, 3_000)}\n</知乎直答>\n\n` : ""}${items
        .map((e, i) => `${i + 1}. [${Math.round(e.engagement.score ?? 0)} 赞同] ${(e.title ? `${e.title}：` : "") + (e.excerpt ?? "")}`.replace(/\s+/g, " ").slice(0, 400))
        .join("\n")}`,
      schema: Output,
    },
    800,
  );
  const claims = res.data.claims.slice(0, 5).map((c): PreviewClaim => {
    const e = c.n != null ? items[c.n - 1] : undefined;
    // citation gardée seulement si elle est vraiment dans le message (pas d'invention)
    const real = !!(e && c.quote && squash(`${e.title ?? ""}${e.excerpt ?? ""}`).includes(squash(c.quote)));
    return {
      claim: c.claimZh.trim(),
      quote: real ? c.quote!.trim() : null,
      author: real && !anon(e!.author) ? e!.author : null,
      votes: real ? Math.max(0, Math.round(e!.engagement.score ?? 0)) : 0,
      url: real ? (e!.url ?? null) : null,
    };
  });
  return { count: input.zhihu.length, claims: claims.filter((c) => c.claim) };
}
