import { createHash } from "node:crypto";
import { type Evidence, type PlatformId, toExcerpt } from "../../core/index.ts";
import type { SourceContext } from "../context.ts";
import { tavilySearch } from "../providers/tavily.ts";
import { zhihuGlobalSearch } from "../providers/zhihu.ts";
import { type Attempt, runRelay } from "../relay.ts";
import { type CollectOptions, type CollectResult, interleave, type PlatformConnector, relayOptions } from "./types.ts";

/**
 * Forums et sites d'avis LOCAUX du marché (Mumsnet, gutefrage, Dealabs, LIHKG, MouthShut…), lus par Tavily
 * (recherche limitée au domaine). Chaque résultat est un extrait de la page : utile pour entendre la voix locale et
 * pour les citations ; ce sont des résultats de recherche (sampling « search »), ils ne pèsent dans les proportions
 * que si l'échantillon aléatoire est trop petit.
 */
const QUERIES = 2;
const PER_SEARCH = 10;

const id = (url: string) => createHash("sha1").update(url).digest("hex").slice(0, 16);
/** les résultats Zhihu marquent les mots trouvés en <em> */
const plain = (s: string) => s.replace(/<\/?em>/g, "").replace(/\s+/g, " ").trim();

export const forumsConnector: PlatformConnector = {
  platform: "web",

  async collect(ctx: SourceContext, opts: CollectOptions): Promise<CollectResult> {
    const attempts: Attempt[] = [];
    const forums = opts.market.forums ?? [];
    if (opts.scout || forums.length === 0) return { platform: "web", evidence: [], attempts };
    const relay = relayOptions(ctx);
    const now = new Date(ctx.now()).toISOString();
    const queries = opts.queries.slice(0, QUERIES);
    // un forum × une requête = une recherche, toutes en même temps
    const runs = await Promise.all(
      forums.flatMap((f) =>
        queries.map(async (query) => {
          let fromCache = false;
          const hit = (url: string, title: string, content: string, extra: Partial<Evidence> = {}): Evidence => ({
            id: `${f.platform}:${id(url.split("?")[0])}`,
            platform: f.platform as PlatformId,
            provider: f.via === "zhihu" ? "zhihu" : "tavily",
            kind: "search_hit",
            url: f.via === "zhihu" ? url.split("?")[0] : url,
            parentUrl: null,
            title: title || null,
            excerpt: toExcerpt(content),
            excerptZh: null,
            author: null,
            community: f.name ?? f.domain,
            languageHint: opts.market.languages[0] ?? null,
            publishedAt: null,
            retrievedAt: now,
            engagement: { score: null, replies: null, views: null },
            query,
            sampling: "search",
            ...extra,
          });
          if (f.via === "zhihu") {
            const r = await runRelay<Evidence[]>(
              [
                {
                  provider: "zhihu",
                  op: `forum ${f.domain}`,
                  skip: ctx.env.ZHIHU_ACCESS_SECRET ? null : "ZHIHU_ACCESS_SECRET absent",
                  timeoutMs: 20_000,
                  run: async (signal) => {
                    const res = await zhihuGlobalSearch(ctx, { query, hosts: [f.domain, ...(f.hosts ?? [])], count: PER_SEARCH }, signal);
                    fromCache = res.fromCache;
                    return res.value
                      .filter((x) => x.Url && plain(x.ContentText ?? "").length > 40)
                      .map((x) =>
                        hit(x.Url!, plain(x.Title ?? ""), plain(x.ContentText ?? ""), {
                          author: x.AuthorName || null,
                          publishedAt: x.EditTime ? new Date(x.EditTime * 1000).toISOString() : null,
                          engagement: { score: x.VoteUpCount ?? null, replies: x.CommentCount ?? null, views: null },
                        }),
                      );
                  },
                  isEmpty: (v) => v.length === 0,
                  fromCache: () => fromCache,
                },
              ],
              relay,
            );
            attempts.push(...r.attempts);
            return r.value ?? [];
          }
          const r = await runRelay<Evidence[]>(
            [
              {
                provider: "tavily",
                op: `forum ${f.domain}`,
                skip: ctx.env.TAVILY_API_KEY ? null : "TAVILY_API_KEY absent",
                timeoutMs: 25_000,
                run: async (signal) => {
                  const res = await tavilySearch(ctx, { query, domains: [f.domain], maxResults: PER_SEARCH }, signal);
                  fromCache = res.fromCache;
                  return res.value
                    .filter((x) => x.content && x.content.trim().length > 40)
                    .map((x) => hit(x.url, x.title, x.content));
                },
                isEmpty: (v) => v.length === 0,
                fromCache: () => fromCache,
              },
            ],
            relay,
          );
          attempts.push(...r.attempts);
          return r.value ?? [];
        }),
      ),
    );
    const seen = new Set<string>();
    const evidence = interleave(runs).filter((e) => !seen.has(e.id) && !!seen.add(e.id));
    return { platform: "web", evidence, attempts };
  },
};
