import { PRICES } from "../budget.ts";
import { TTL } from "../cache.ts";
import { type Cached, cached, type SourceContext } from "../context.ts";
import { ProviderError } from "../errors.ts";
import { fetchJson, requireKey } from "../http.ts";

/**
 * 小红书 (Xiaohongshu / RedNote) via Apify : acteur socialdatax/socialdatax-xhs-data-api (≈ 17 700 utilisateurs).
 * Recherche de notes par mot-clé : titre, résumé, 赞 / 收藏 / 评论, auteur, et deux drapeaux précieux :
 * `is_ad` (publicité) et `is_cooperation_note` (note sponsorisée, 种草 payé), écartées ici.
 * Mesuré : ≈ 15 s par run, 0,005 $ par note. Ni la localisation (IP属地) ni les commentaires ne sont fournis.
 * (L'ancien acteur zen-studio/rednote-search-scraper limite les comptes Apify gratuits à 3 lancements.)
 */
const API = "https://api.apify.com/v2";
const ACTOR = "socialdatax~socialdatax-xhs-data-api";

interface RawRow {
  note_id?: string;
  note_url?: string;
  note_type?: string;
  title?: string;
  summary?: string;
  like_count?: number;
  comment_count?: number;
  collect_count?: number;
  share_count?: number;
  publish_time?: number;
  author_name?: string;
  is_ad?: boolean;
  is_cooperation_note?: boolean;
  /** ligne d'erreur renvoyée par certains acteurs à la place des données (quota, plan gratuit) */
  limit_reached?: boolean;
  message?: string;
  error?: string;
}

export interface XhsNoteRow {
  id?: string;
  type?: string;
  title?: string;
  desc?: string;
  body?: string | null;
  url?: string;
  timestamp?: number;
  engagement?: { liked_count?: number; comments_count?: number; collected_count?: number; shared_count?: number };
  author?: { nickname?: string };
}

/** Notes 小红书 d'un mot-clé ; `newest` : les plus récentes d'abord (sinon : les plus pertinentes). Sans les notes sponsorisées. */
export async function xhsSearch(
  ctx: SourceContext,
  params: { keywords: string[]; perKeyword: number; newest: boolean },
  signal: AbortSignal,
): Promise<Cached<XhsNoteRow[]>> {
  const sortType = params.newest ? "time_descending" : "general";
  return cached(
    ctx,
    `apify:xhs2:${sortType}:${params.perKeyword}:${params.keywords.join("|")}`,
    TTL.search,
    async () => {
      const token = requireKey(ctx.env, "APIFY_TOKEN");
      const out: XhsNoteRow[] = [];
      // un run par mot-clé (l'acteur n'en prend qu'un), en parallèle
      await Promise.all(
        params.keywords.map(async (keyword) => {
          ctx.ledger.reserve("apify", PRICES.apifyXhsNote * params.perKeyword);
          const rows = await fetchJson<RawRow[]>(
            `${API}/acts/${ACTOR}/run-sync-get-dataset-items?timeout=150`,
            {
              method: "POST",
              headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
              body: JSON.stringify({
                operation: "search_notes",
                keyword,
                sort_type: sortType,
                note_type: "all",
                publish_time_range: "all",
                max_items: params.perKeyword,
                auto_paginate: true,
              }),
            },
            { fetch: ctx.fetch, signal },
          );
          const list = Array.isArray(rows) ? rows : [];
          const bad = list.find((r) => r.limit_reached || (!r.note_id && (r.message || r.error)));
          if (bad) throw new ProviderError("http", `xhs : ${bad.message ?? bad.error ?? "limite atteinte"}`);
          ctx.ledger.record({ provider: "apify", op: "xhs_search", micros: PRICES.apifyXhsNote * list.length, units: `${list.length} notes` });
          for (const r of list) {
            if (!r.note_id || r.is_ad || r.is_cooperation_note) continue;
            out.push({
              id: r.note_id,
              type: r.note_type,
              title: r.title,
              desc: r.summary,
              url: r.note_url?.split("?")[0],
              timestamp: r.publish_time,
              engagement: { liked_count: r.like_count, comments_count: r.comment_count, collected_count: r.collect_count, shared_count: r.share_count },
              author: { nickname: r.author_name },
            });
          }
        }),
      );
      return out;
    },
    (v) => v.length === 0,
  );
}
