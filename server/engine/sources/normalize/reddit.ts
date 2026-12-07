import { type Evidence, toExcerpt, toIso, toNumber } from "../../core/index.ts";
import type { ArcticComment, ArcticPost } from "../providers/arcticshift.ts";
import type { ScComment, ScPost } from "../providers/scrapecreators.ts";
import type { TavilyResult } from "../providers/tavily.ts";

export interface NormalizeMeta {
  query: string;
  languageHint: string | null;
  retrievedAt: string;
}

const REDDIT = "https://www.reddit.com";
const THREAD_RE = /reddit\.com\/r\/([^/]+)\/comments\/([a-z0-9]+)/i;
const DELETED = new Set(["[deleted]", "[removed]", ""]);

/** Extrait subreddit et id d'une URL de fil. Renvoie null pour tout ce qui n'est pas un fil (profils, wiki…). */
export function parseThreadUrl(url: string): { subreddit: string; id: string; url: string } | null {
  const m = THREAD_RE.exec(url);
  if (!m?.[1] || !m[2]) return null;
  const id = m[2].toLowerCase();
  return { subreddit: m[1], id, url: `${REDDIT}/r/${m[1]}/comments/${id}/` };
}

const cleanAuthor = (a: string | undefined): string | null => (a && !DELETED.has(a) ? a : null);
const absolute = (permalink: string | undefined): string | null =>
  permalink ? (permalink.startsWith("http") ? permalink : `${REDDIT}${permalink}`) : null;

function postEvidence(
  provider: string,
  p: {
    id: string;
    subreddit?: string;
    title?: string;
    selftext?: string;
    author?: string;
    score?: number;
    num_comments?: number;
    created_utc?: number;
  },
  url: string,
  meta: NormalizeMeta,
): Evidence {
  const body = p.selftext && !DELETED.has(p.selftext) ? p.selftext : "";
  return {
    id: `reddit:t3_${p.id.replace(/^t3_/, "").toLowerCase()}`,
    platform: "reddit",
    provider,
    kind: "post",
    url,
    parentUrl: null,
    title: p.title ?? null,
    excerpt: toExcerpt(body || p.title),
    excerptZh: null,
    author: cleanAuthor(p.author),
    community: p.subreddit ? `r/${p.subreddit}` : null,
    languageHint: meta.languageHint,
    publishedAt: toIso(p.created_utc),
    retrievedAt: meta.retrievedAt,
    engagement: { score: toNumber(p.score), replies: toNumber(p.num_comments), views: null },
    query: meta.query,
  };
}

/** Résultats Tavily → fils Reddit (les URLs qui ne sont pas des fils sont ignorées). */
export function normalizeTavilyReddit(results: TavilyResult[], meta: NormalizeMeta): Evidence[] {
  const out: Evidence[] = [];
  for (const r of results) {
    const thread = parseThreadUrl(r.url);
    if (!thread) continue;
    out.push({
      id: `reddit:t3_${thread.id}`,
      platform: "reddit",
      provider: "tavily",
      kind: "search_hit",
      url: thread.url,
      parentUrl: null,
      title: r.title.replace(/\s*:\s*r\/\w+(\s*-\s*Reddit)?$/i, "").trim() || null,
      excerpt: toExcerpt(r.content),
      excerptZh: null,
      author: null,
      community: `r/${thread.subreddit}`,
      languageHint: meta.languageHint,
      publishedAt: null,
      retrievedAt: meta.retrievedAt,
      engagement: { score: null, replies: null, views: null },
      query: meta.query,
    });
  }
  return out;
}

export function normalizeArcticPosts(posts: ArcticPost[], meta: NormalizeMeta): Evidence[] {
  return posts.flatMap((p) => {
    const url =
      parseThreadUrl(absolute(p.permalink) ?? "")?.url ?? `${REDDIT}/r/${p.subreddit}/comments/${p.id}/`;
    return [postEvidence("arcticshift", p, url, meta)];
  });
}

export function normalizeScPosts(posts: ScPost[], meta: NormalizeMeta): Evidence[] {
  return posts.flatMap((p) => {
    const thread = parseThreadUrl(absolute(p.permalink) ?? p.url ?? "");
    return thread ? [postEvidence("scrapecreators", p, thread.url, meta)] : [];
  });
}

/** Aplati l'arbre de commentaires (premier niveau + réponses), sans les épinglés ni les supprimés. */
export function flattenComments(comments: ScComment[], depth = 2): ScComment[] {
  const out: ScComment[] = [];
  const walk = (list: ScComment[], level: number) => {
    for (const c of list) {
      if (!c.stickied && c.body && !DELETED.has(c.body)) out.push(c);
      const replies = c.replies && typeof c.replies === "object" ? c.replies.items : undefined;
      if (replies && level < depth) walk(replies, level + 1);
    }
  };
  walk(comments, 1);
  return out;
}

/** Ordre stable et sans lien avec la popularité : sert à tirer « au hasard » de façon reproductible. */
export function stableHash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Fil lu → le post + `limit` commentaires : les mieux notés (« top »), ou un tirage stable qui ne favorise
 * pas les commentaires populaires (« random », pour mesurer sans biais de popularité).
 */
export function normalizeScThread(
  thread: { post: ScPost | null; comments: ScComment[] },
  threadUrl: string,
  meta: NormalizeMeta,
  limit: number,
  provider = "scrapecreators",
  order: "top" | "random" = "top",
  depth = 2,
): Evidence[] {
  const out: Evidence[] = [];
  if (thread.post) out.push(postEvidence(provider, thread.post, threadUrl, meta));
  const sub = thread.post?.subreddit ?? parseThreadUrl(threadUrl)?.subreddit;
  const community = sub ? `r/${sub}` : null;
  const top = flattenComments(thread.comments, depth)
    .sort((a, b) => (order === "top" ? (b.score ?? 0) - (a.score ?? 0) : stableHash(a.id) - stableHash(b.id)))
    .slice(0, limit);
  for (const c of top) {
    out.push({
      id: `reddit:t1_${c.id}`,
      platform: "reddit",
      provider,
      kind: "comment",
      url: c.url ?? absolute(c.permalink) ?? `${threadUrl}comment/${c.id}/`,
      parentUrl: threadUrl,
      title: null,
      excerpt: toExcerpt(c.body),
      excerptZh: null,
      author: cleanAuthor(c.author),
      community,
      languageHint: meta.languageHint,
      publishedAt: toIso(c.created_utc),
      retrievedAt: meta.retrievedAt,
      engagement: { score: toNumber(c.score), replies: null, views: null },
      query: meta.query,
    });
  }
  return out;
}

/** Arbre Arctic Shift (format Reddit brut) → même forme que ScrapeCreators, pour réutiliser la normalisation. */
export function arcticTreeToComments(tree: ArcticComment[]): ScComment[] {
  return tree.map((c) => {
    const children = c.replies && typeof c.replies === "object" ? (c.replies.data?.children ?? []) : [];
    return {
      id: c.id,
      author: c.author,
      body: c.body,
      score: c.score,
      created_utc: c.created_utc,
      permalink: c.permalink,
      stickied: c.stickied,
      replies: { items: arcticTreeToComments(children.filter((k) => k.kind === "t1").map((k) => k.data)) },
    };
  });
}
