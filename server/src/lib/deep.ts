// Analyse de fond (en arrière-plan, après la lecture rapide) : on lit quelques pages de plus du site
// (à propos, produits, collections…), puis on en tire le positionnement de la marque.
//
// - Avec l'IA : Claude Opus 5.5 analyse le site et répond en JSON. Il peut faire 2 recherches web rapides
//   pour compléter ce que le site ne dit pas (ville du siège, concurrents, avis, discussions sur 知乎).
//   Effort « medium » : assez profond, mais rapide. Il faut une clé (ANTHROPIC_API_KEY dans .env, ou
//   `ant auth login`). Si Claude refuse une demande, le serveur d'Anthropic la relance automatiquement
//   sur un autre modèle (« fallbacks »).
// - Sans clé, ou si l'IA échoue : une analyse simple sans IA (gamme de prix, mots qui reviennent),
//   pour que la suite du parcours fonctionne quand même. Le champ `engine` dit laquelle a été utilisée.

import Anthropic from "@anthropic-ai/sdk";

import type { Positioning, QuickProfile } from "../../../shared/types.js";
import { extractTags } from "../../../ai/tagger.js";
import { tryFetch } from "./fetchPage.js";
import { links, title, visibleText } from "./html.js";

/** pages à lire en priorité (à propos, produits…) */
const INTERESTING = /about|story|brand|our-|company|contact|product|collection|shop|catalog|关于|品牌|产品|故事|商城|系列|联系|公司/i;
/** les plus utiles d'abord : à propos / contact (siège, histoire), puis produits et collections */
const rank = (s: string) => (/about|story|company|关于|公司|故事/i.test(s) ? 3 : /contact|联系/i.test(s) ? 2 : INTERESTING.test(s) ? 1 : 0);

export async function readMorePages(home: string, html: string, max = 8) {
  const origin = new URL(home).origin;
  const seen = new Set<string>([new URL(home).pathname]);
  const picks = links(html, home)
    .filter((l) => l.href.startsWith(origin) && !/\.(jpe?g|png|gif|webp|pdf|zip|svg)(\?|$)/i.test(l.href))
    .map((l) => ({ ...l, path: new URL(l.href).pathname }))
    .filter((l) => (seen.has(l.path) ? false : (seen.add(l.path), true)))
    .sort((a, b) => rank(b.path + b.text) - rank(a.path + a.text))
    .slice(0, max);
  const pages = await Promise.all(
    picks.map(async (p) => {
      const r = await tryFetch(p.href, { timeoutMs: 4500 });
      if (!r || !/html/i.test(r.type)) return null;
      const h = r.body.toString("utf8");
      return { url: p.href, title: title(h), text: visibleText(h).slice(0, 4000) };
    }),
  );
  return [{ url: home, title: title(html), text: visibleText(html).slice(0, 6000) }, ...pages.filter((p) => p !== null)];
}

type Page = Awaited<ReturnType<typeof readMorePages>>[number];

/* ---------- avec l'IA ---------- */

const PROMPT = `你是一名资深的品牌与市场分析师，服务对象是粤港澳大湾区的企业。
下面是一家企业官网的若干页面内容。请分析这家企业的定位，并判断它在中国国内哪些城市、以及海外哪些国家最有机会。
先根据官网页面判断。官网看不出来的关键信息（公司所在城市、主要竞争对手、市场口碑、知乎等平台上的讨论），可以用 web_search 快速查证，最多查 2 次，查不到就写保守的结论，绝不编造。
所有文字用简体中文，简洁、具体，不要空话。

只输出一个 JSON 对象，不要输出任何其他文字，格式如下：
{
  "summary": "2~3 句话说清楚定位：卖什么、卖给谁、凭什么",
  "category": "所属行业或品类",
  "priceTier": "平价 | 中端 | 中高端 | 高端 | 未知 之一",
  "targetCustomers": ["目标客户画像，2~4 条"],
  "valueProps": ["核心卖点，2~4 条"],
  "tone": "品牌调性，一句话",
  "strengths": ["优势，2~4 条"],
  "risks": ["进入新市场时的风险或短板，2~4 条"],
  "competitors": ["可能的竞争对手或参照品牌，0~5 个"],
  "keywords": ["关键词，5~10 个"],
  "homeMarkets": [{"name": "国内城市或地区", "why": "一句话理由"}],
  "abroadMarkets": [{"name": "国家", "why": "一句话理由"}],
  "location": {"city": "企业所在城市（如 深圳），看不出来写 null", "country": "企业所在国家或地区（如 中国、中国香港），看不出来写 null"},
  "productLines": [{"name": "主要产品线或品类", "priceRange": "价格区间，带货币符号（如 ¥199–399、$49），看不出来写 未知", "note": "一句话：主打款、入门款、配件等"}]
}
homeMarkets 和 abroadMarkets 各给 3~5 个，按机会从大到小排序。
location：优先看地址、公司简介、页脚、备案信息；快速读取结果里已有的位置可以参考，但如果页面内容更准确就以页面为准。
productLines：2~5 条，按重要性排序，价格只写页面上真的出现过的。`;

let client: Anthropic | null = null;

/** un appel à Claude : effort moyen (profond mais rapide), 2 recherches web au plus.
 *  cheap (version publique, lib/access.ts) : Claude Haiku, le modèle le moins cher, sans recherche web ni réflexion :
 *  il lit seulement les pages du site déjà téléchargées. */
function ask(messages: Anthropic.Beta.BetaMessageParam[], cheap = false) {
  client ??= new Anthropic();
  if (cheap)
    return client.beta.messages
      .stream({ model: "claude-haiku-5-5", max_tokens: 8000, output_config: { effort: "low" }, system: PROMPT, messages })
      .finalMessage();
  return client.beta.messages
    .stream({
      model: "claude-opus-5-5",
      max_tokens: 32000,
      thinking: { type: "adaptive" },
      output_config: { effort: "medium" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 2 }],
      system: PROMPT,
      messages,
    })
    .finalMessage();
}

async function withClaude(quick: QuickProfile, pages: Page[], cheap = false): Promise<Positioning | null> {
  const site = pages.map((p, i) => `【页面 ${i + 1}】${p.title}\n${p.url}\n${p.text}`).join("\n\n");
  const facts = JSON.stringify({
    名称: quick.name,
    简介: quick.description,
    商品数量: quick.products.count,
    价格: quick.prices,
    栏目: quick.categories,
    位置: quick.location ?? null,
    部分商品: (quick.productList ?? []).slice(0, 12).map((p) => `${p.name}${p.price ? ` ${p.currency ?? ""}${p.price}` : ""}`),
  });
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: `快速读取的结果：${facts}\n\n官网内容：\n${site}` }];
  const t0 = Date.now();
  let response = await ask(messages, cheap);
  // une recherche web longue peut mettre le tour en pause : on le laisse reprendre (2 fois au plus)
  for (let i = 0; response.stop_reason === "pause_turn" && i < 2; i++) {
    messages.push({ role: "assistant", content: response.content });
    response = await ask(messages, cheap);
  }
  const searches = response.usage.server_tool_use?.web_search_requests ?? 0;
  console.log(`analyse IA : ${Math.round((Date.now() - t0) / 1000)} s, ${pages.length} pages lues, ${searches} recherche(s) web`);
  if (response.stop_reason === "refusal") return null;
  const text = response.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  return normalize(JSON.parse(json) as Partial<Positioning>);
}

const list = (v: unknown, n = 6) => (Array.isArray(v) ? v.map(String).filter(Boolean).slice(0, n) : []);
const markets = (v: unknown) =>
  Array.isArray(v)
    ? v
        .map((m) => ({ name: String((m as { name?: unknown }).name ?? ""), why: String((m as { why?: unknown }).why ?? "") }))
        .filter((m) => m.name)
        .slice(0, 6)
    : [];

function normalize(p: Partial<Positioning>): Positioning {
  const tiers = ["平价", "中端", "中高端", "高端", "未知"] as const;
  return {
    summary: String(p.summary ?? ""),
    category: String(p.category ?? ""),
    priceTier: tiers.includes(p.priceTier as (typeof tiers)[number]) ? (p.priceTier as Positioning["priceTier"]) : "未知",
    targetCustomers: list(p.targetCustomers),
    valueProps: list(p.valueProps),
    tone: String(p.tone ?? ""),
    strengths: list(p.strengths),
    risks: list(p.risks),
    competitors: list(p.competitors),
    keywords: list(p.keywords, 10),
    homeMarkets: markets(p.homeMarkets),
    abroadMarkets: markets(p.abroadMarkets),
    location: place(p.location),
    productLines: Array.isArray(p.productLines)
      ? p.productLines
          .map((x) => ({ name: str((x as { name?: unknown }).name), priceRange: str((x as { priceRange?: unknown }).priceRange) || "未知", note: str((x as { note?: unknown }).note) }))
          .filter((x) => x.name)
          .slice(0, 6)
      : [],
  };
}

/** texte propre ; « null », « 未知 » vides → "" */
const str = (v: unknown) => {
  const t = v == null ? "" : String(v).trim();
  return /^(null|undefined|none|n\/a)$/i.test(t) ? "" : t;
};
const place = (v: unknown): Positioning["location"] => {
  const o = (v ?? {}) as { city?: unknown; country?: unknown };
  const city = str(o.city).replace(/^未知$/, "") || null;
  const country = str(o.country).replace(/^未知$/, "") || null;
  return { city, country, source: city || country ? "ai" : null };
};

/* ---------- sans IA ---------- */

const TO_CNY: Record<string, number> = { CNY: 1, USD: 7.2, EUR: 7.8, GBP: 9.1, HKD: 0.92 };

function heuristic(quick: QuickProfile, pages: Page[]): Positioning {
  let priceTier: Positioning["priceTier"] = "未知";
  if (quick.prices) {
    const mid = ((quick.prices.min + quick.prices.max) / 2) * (TO_CNY[quick.prices.currency] ?? 1);
    priceTier = mid < 100 ? "平价" : mid < 500 ? "中端" : mid < 2000 ? "中高端" : "高端";
  }
  const keywords = extractTags(pages.map((p) => `${p.title} ${p.text}`).join(" "), { maxTags: 8 }).map((t) => t.tag);
  return {
    summary: quick.description,
    category: quick.categories[0] ?? "",
    priceTier,
    targetCustomers: [],
    valueProps: [],
    tone: "",
    strengths: [],
    risks: [],
    competitors: [],
    keywords,
    homeMarkets: [],
    abroadMarkets: [],
    location: quick.location,
    productLines: [],
  };
}

/** lit quelques pages de plus et renvoie le positionnement (IA si possible, sinon analyse simple) */
export async function analyzePositioning(quick: QuickProfile, html: string, cheap = false) {
  const pages = await readMorePages(quick.url, html);
  try {
    const ai = await withClaude(quick, pages, cheap);
    if (ai) return { engine: "claude" as const, pagesRead: pages.length, result: ai };
  } catch (err) {
    // pas de clé, quota, réponse illisible… : on passe à l'analyse simple
    const why =
      err instanceof Anthropic.AuthenticationError
        ? "clé Anthropic absente ou invalide"
        : err instanceof Anthropic.RateLimitError
          ? "trop de demandes (quota)"
          : err instanceof Anthropic.APIError
            ? `erreur API ${err.status}`
            : err instanceof Error
              ? err.message
              : String(err);
    console.warn(`analyse IA impossible (${why}), analyse simple à la place`);
  }
  return { engine: "heuristic" as const, pagesRead: pages.length, result: heuristic(quick, pages) };
}

/**
 * Même analyse, sans site : à partir de ce que la personne a écrit (présentation, produits, texte de
 * ses documents). Utilisée par le parcours « 完善你的企业资料 », pour une fiche aussi bien rangée.
 */
export async function analyzeText(quick: QuickProfile, sections: { title: string; text: string }[]) {
  const pages = sections.filter((s) => s.text.trim()).map((s) => ({ url: quick.url || "（无官网）", title: s.title, text: s.text.slice(0, 6000) }));
  try {
    const ai = await withClaude(quick, pages);
    if (ai) return { engine: "claude" as const, pagesRead: pages.length, result: ai };
  } catch (err) {
    console.warn(`analyse IA (sans site) impossible (${err instanceof Error ? err.message : String(err)}), analyse simple à la place`);
  }
  return { engine: "heuristic" as const, pagesRead: pages.length, result: heuristic(quick, pages) };
}
