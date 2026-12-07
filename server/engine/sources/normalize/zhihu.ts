import { type Evidence, toExcerpt, toIso, toNumber } from "../../core/index.ts";
import type { ZhihuAnswerItem, ZhihuSearchItem } from "../providers/zhihu.ts";
import type { NormalizeMeta } from "./reddit.ts";

/** Texte brut : sans balises (<em> de surlignage compris), sans entités HTML courantes. */
export function zhihuText(html: string | undefined): string {
  return (html ?? "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** URL sans les paramètres utm_* (ils portent l'identifiant de l'application, qui ne doit pas sortir) */
export function cleanZhihuUrl(url: string | undefined): string | undefined {
  const u = url?.trim();
  if (!u || !u.includes("utm_")) return u;
  try {
    const x = new URL(u);
    for (const k of [...x.searchParams.keys()]) if (k.startsWith("utm_")) x.searchParams.delete(k);
    return x.toString();
  } catch {
    return u.replace(/[?&]utm_[a-z]+=[^&#]*/g, "");
  }
}

/** URL de la question d'une réponse (`/question/123/answer/456` → `/question/123`), sinon null. */
export function zhihuQuestionUrl(url: string | undefined): string | null {
  const m = /zhihu\.com\/question\/(\d+)/.exec(url ?? "");
  return m ? `https://www.zhihu.com/question/${m[1]}` : null;
}

const KIND: Record<string, Evidence["kind"]> = {
  answer: "answer",
  question: "question",
  article: "post",
};
/** Pseudonyme affiché par Zhihu pour un auteur anonyme : ce n'est pas un auteur identifiable. */
const ANONYMOUS = new Set(["知乎用户", "匿名用户", ""]);

/**
 * Résultat de recherche Zhihu → preuve. Les commentaires sélectionnés renvoyés avec le résultat deviennent des
 * preuves à part (d'autres voix, gratuites). `authority` (1 à 4) vient de l'AuthorityLevel de Zhihu.
 */
export function normalizeZhihuSearch(items: ZhihuSearchItem[], meta: NormalizeMeta): Evidence[] {
  const out: Evidence[] = [];
  for (const it of items) {
    const url = cleanZhihuUrl(it.Url);
    const text = zhihuText(it.ContentText);
    if (!url?.startsWith("https://") || !it.ContentID || !(text || it.Title)) continue;
    const kind = KIND[(it.ContentType ?? "").toLowerCase()] ?? "answer";
    const authority = Math.round(Number(it.AuthorityLevel));
    const author = (it.AuthorName ?? "").trim();
    const base = {
      platform: "zhihu" as const,
      provider: "zhihu",
      languageHint: "zh",
      retrievedAt: meta.retrievedAt,
      query: meta.query,
      community: null,
      excerptZh: null,
      sampling: "search" as const,
    };
    out.push({
      ...base,
      id: `zhihu:${kind}:${it.ContentID}`,
      kind,
      url,
      parentUrl: kind === "answer" ? zhihuQuestionUrl(url) : null,
      title: zhihuText(it.Title).replace(/\s*-\s*知乎$/, "") || null,
      excerpt: toExcerpt(text || zhihuText(it.Title)),
      author: ANONYMOUS.has(author) ? null : author,
      publishedAt: it.EditTime ? toIso(it.EditTime) : null,
      engagement: {
        score: toNumber(it.VoteUpCount),
        replies: toNumber(it.CommentCount),
        views: null,
      },
      ...(authority >= 1 && authority <= 4 ? { authority } : {}),
    });
    (it.CommentInfoList ?? []).forEach((c, i) => {
      const body = zhihuText(c.Content);
      if (body.length < 8) return;
      out.push({
        ...base,
        id: `zhihu:comment:${it.ContentID}:${i}`,
        kind: "comment",
        url,
        parentUrl: url,
        title: null,
        excerpt: toExcerpt(body),
        author: null,
        publishedAt: null,
        engagement: { score: null, replies: null, views: null },
      });
    });
  }
  return out;
}

/** Réponses d'une question (l'API ne renvoie qu'un résumé, sans auteur ni votes). */
export function normalizeZhihuAnswers(
  items: ZhihuAnswerItem[],
  questionUrl: string,
  title: string | null,
  meta: NormalizeMeta,
): Evidence[] {
  const out: Evidence[] = [];
  for (const it of items) {
    const summary = zhihuText(it.Summary);
    const url = cleanZhihuUrl(it.Url);
    if (!summary || !url?.startsWith("https://") || !it.ContentToken) continue;
    out.push({
      id: `zhihu:answer:${it.ContentToken}`,
      platform: "zhihu",
      provider: "zhihu",
      kind: "answer",
      url,
      parentUrl: questionUrl,
      title,
      excerpt: toExcerpt(summary),
      excerptZh: null,
      author: null,
      community: null,
      languageHint: "zh",
      publishedAt: null,
      retrievedAt: meta.retrievedAt,
      engagement: { score: null, replies: null, views: null },
      query: meta.query,
      // Toutes les réponses de la question, dans l'ordre de l'API : ce n'est pas un tri par popularité choisi par nous.
      sampling: "search",
    });
  }
  return out;
}
