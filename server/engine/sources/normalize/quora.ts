import { type Evidence, toExcerpt, toIso, toNumber } from "../../core/index.ts";
import type { QuoraRow } from "../providers/apify.ts";
import type { TavilyResult } from "../providers/tavily.ts";
import type { NormalizeMeta } from "./reddit.ts";

const NOT_A_QUESTION = /^\/(profile|topic|search|spaces?|q|unanswered|about|contact|careers|press)(\/|$)/i;

/** Ramène une URL Quora à celle de sa question (sans /answer/…, sans paramètres). Null si ce n'est pas une question. */
export function questionUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (!/(^|\.)quora\.com$/i.test(u.hostname)) return null;
  const path = u.pathname.split("/answer/")[0] ?? "";
  if (path === "/" || path === "" || NOT_A_QUESTION.test(path)) return null;
  return `https://${u.hostname}${path.replace(/\/$/, "")}`;
}

const slug = (url: string): string => new URL(url).pathname.replace(/^\//, "").toLowerCase();

/** Titre lisible tiré de l'URL : /Are-air-fryers-a-scam → « Are air fryers a scam ». */
export function titleFromUrl(url: string): string | null {
  const path = new URL(url).pathname.split("/answer/")[0]?.replace(/^\//, "") ?? "";
  const text = decodeURIComponent(path).replace(/-\d+$/, "").replace(/-/g, " ").trim();
  return text || null;
}

/** L'acteur Apify coupe les titres qui contiennent des guillemets (ex. « Are \ ») : on retombe alors sur l'URL. */
function cleanTitle(title: string | undefined, url: string): string | null {
  const t = title?.trim();
  if (t && t.length >= 8 && !/[\\"]$/.test(t)) return t;
  return titleFromUrl(url);
}

/** Réponses renvoyées par Apify memo23. Les réponses générées par IA (isMachineAnswer) sont exclues. */
export function normalizeQuoraRows(rows: QuoraRow[], meta: NormalizeMeta): Evidence[] {
  const out: Evidence[] = [];
  for (const r of rows) {
    const url = r.permaUrl ?? r.url;
    if (!url || !r.content || r.isMachineAnswer) continue;
    const parent = r.questionUrl ? questionUrl(r.questionUrl) : null;
    out.push({
      id: `quora:answer_${r.aid ?? r.id ?? slug(url)}`,
      platform: "quora",
      provider: "apify",
      kind: "answer",
      url,
      parentUrl: parent,
      title: cleanTitle(r.questionTitle, parent ?? url),
      excerpt: toExcerpt(r.content),
      excerptZh: null,
      author: r.authorName ?? null,
      community: r.topics?.[0] ?? null,
      languageHint: meta.languageHint,
      publishedAt: toIso(r.creationTime),
      retrievedAt: meta.retrievedAt,
      engagement: {
        score: toNumber(r.numUpvotes),
        replies: toNumber(r.numComments),
        views: toNumber(r.numViews),
      },
      query: r.searchQuery ?? meta.query,
    });
  }
  return out;
}

/** Résultats Tavily sur quora.com → questions (extrait de la page de recherche). */
export function normalizeTavilyQuora(results: TavilyResult[], meta: NormalizeMeta): Evidence[] {
  const seen = new Set<string>();
  const out: Evidence[] = [];
  for (const r of results) {
    const q = questionUrl(r.url);
    if (!q || seen.has(q)) continue;
    seen.add(q);
    out.push({
      id: `quora:q_${slug(q)}`,
      platform: "quora",
      provider: "tavily",
      kind: "search_hit",
      url: q,
      parentUrl: null,
      title: r.title.replace(/\s*-\s*Quora$/i, "").trim() || null,
      excerpt: toExcerpt(r.content),
      excerptZh: null,
      author: null,
      community: null,
      languageHint: meta.languageHint,
      publishedAt: null,
      retrievedAt: meta.retrievedAt,
      engagement: { score: null, replies: null, views: null },
      query: meta.query,
    });
  }
  return out;
}
