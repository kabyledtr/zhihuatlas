// ai/scout.ts — l'agent de niche du parcours « 还没有生意？ » : il lit Zhihu et repère des besoins
// mal satisfaits (« 求推荐 », « 为什么没有… », « 踩坑 »), puis prépare le message WeChat.
// Contrat convenu avec server/ et web/ dans le fil Agent Mail #142.
//
// - Ce fichier n'appelle pas Zhihu lui-même. Le serveur lui passe un « port » (`ZhihuPort`) construit
//   avec les fonctions de l'API officielle (server/engine/sources/providers/zhihu.ts). On peut donc
//   tester sans clé, et le quota reste géré à un seul endroit.
// - Peu de requêtes (8 par défaut) : le quota Zhihu est petit et partagé avec le moteur.
// - Rien n'est inventé : chaque opportunité cite de vraies discussions, avec leurs liens. Sans port
//   (pas de clé), on renvoie un exemple marqué `sample: true`.
// - Texte brut, noms de régions conformes, discussions sensibles écartées.
// - Seulement des besoins d'achat (un produit ou un service qu'on pourrait vendre) : films, santé,
//   témoignages, choix d'un animal… sont écartés par des règles, puis, avec ANTHROPIC_API_KEY, par Claude
//   qui donne aussi un mot-clé produit propre (« 猫砂盆 »).

import Anthropic from "@anthropic-ai/sdk";
import { Tagger } from "./tagger.js";
import { cleanUrl, hasSensitive, officialNames } from "./wechat.js";

/* ---------- contrat ---------- */

/** un résultat de recherche Zhihu, déjà simplifié par le serveur */
export interface ZhihuHit {
  title: string;
  url: string | null;
  text: string;
  votes: number;
  comments: number;
  author?: string | null;
  /** date de modification (secondes depuis 1970), si connue */
  time?: number | null;
}

export interface ZhihuPort {
  /** ← zhihuSearch (10 résultats au plus) */
  search(query: string): Promise<ZhihuHit[]>;
  /** ← zhihuQuestionRecommend : questions ouvertes sur un thème */
  openQuestions?(query: string): Promise<{ title: string; url: string }[]>;
}

export interface ScoutInput {
  /** niches choisies (chips) : « 宠物 », « 露营 »… */
  interests?: string[];
  /** texte libre : « 我想做和猫有关的东西 » */
  about?: string;
  /** sujets suivis sur Zhihu (profil), plus tard */
  topics?: string[];
  /** nombre de recherches au plus (défaut 8) */
  maxQueries?: number;
  /** liens déjà envoyés : on ne les renvoie pas */
  seen?: string[];
  /** false : pas de tri par Claude, même avec la clé */
  ai?: boolean;
}

export type NeedKind = "unmet" | "recommend" | "pain";

export interface Opportunity {
  id: string;
  niche: string;
  keyword: string;
  /** « 为什么没有 / 买不到 », « 求推荐 / 怎么选 », « 踩坑 / 不好用 » */
  kind: NeedKind;
  /** la phrase Zhihu qui montre le manque */
  need: string;
  /** nombre de discussions distinctes qui en parlent */
  people: number;
  /** peu de bonnes réponses : aucune discussion n'a beaucoup de 赞同 */
  weakAnswers: boolean;
  /** 0-100 */
  score: number;
  posts: { title: string; url: string | null; quote: string; votes: number }[];
  openQuestions: { title: string; url: string }[];
}

export interface ScoutReport {
  /** date du repérage (ISO) */
  at: string;
  niches: string[];
  opportunities: Opportunity[];
  /** nombre de recherches Zhihu faites */
  queries: number;
  /** true : exemple (pas lu sur Zhihu) */
  sample: boolean;
  /** qui a trié les discussions */
  engine?: "claude" | "rules";
}

export type ScoutFreq = "每天" | "每周" | "有新机会时";

/* ---------- repérage ---------- */

const DEFAULT_NICHES = ["宠物用品", "露营", "收纳"];
// les formes de phrase qui trahissent un besoin, de la plus forte à la plus faible
const PATTERNS: { kind: NeedKind; query: string; re: RegExp }[] = [
  { kind: "unmet", query: "为什么没有好用的", re: /为什么没有|买不到|找不到|没有好用|有没有人做|希望有|要是有|市面上没有/ },
  { kind: "pain", query: "买了 踩坑", re: /踩坑|踩雷|不好用|后悔|翻车|吐槽|坑了|质量差|难用|智商税/ },
  { kind: "recommend", query: "哪个牌子好", re: /求推荐|推荐一[款个下]|有没有.{0,12}(推荐|好用)|怎么选|哪个好|哪个牌子|哪款|哪家|买什么|值得买|好物推荐/ },
];
const KIND_WEIGHT: Record<NeedKind, number> = { unmet: 15, pain: 10, recommend: 5 };
// une discussion avec moins de 赞同 que ça n'est pas « une bonne réponse » : le besoin reste ouvert
const STRONG_ANSWER_VOTES = 200;
// mots trop généraux pour nommer un besoin
const GENERIC = new Set(["推荐", "求推荐", "为什么", "没有", "有没", "好用", "踩坑", "哪个", "什么", "怎么", "知乎", "大家", "现在", "觉得", "问题", "回答", "值得",
  "适合", "东西", "有关", "想做", "做和", "一下", "记录", "行业", "这么", "那么", "买了", "后悔", "靠谱"]);
// un bigramme qui contient un de ces caractères est un morceau de phrase, pas un mot
// (avec les classificateurs : « 只宠物 » n'est pas un mot)
const GLUE = new Set([..."么吗呢啊吧怎为啥哪谁有没适合就还很太更最这那个些种买求我你他她它想要做只条位家头匹款件双"]);
const isWord = (t: string) => !GENERIC.has(t) && ![...t].some((c) => GLUE.has(c));

/* ---------- besoin d'achat ou pas ---------- */

// le titre doit parler d'acheter, ou nommer un objet ou un service
const BUY = /买|购|用品|好用|牌子|品牌|产品|工具|装备|神器|哪款|性价比|价格|多少钱|贵|便宜|淘宝|京东|拼多多|质量|商品|服务|平替|入手|好物|网店|定制/;
// … ou nommer un objet (« 喂食器 », « 露营灯 ») dans une phrase de besoin (« 哪个好 », « 求推荐 »)
const THING = /[器机盆粮砂垫窝笼箱架绳碗杯灯篷椅柜袋瓶罐盒衣鞋帽裤霜膏剂枕被毯锅壶刀伞镜表板]/;
// sujets qui ne sont pas un achat, même s'ils en ont l'air
const OFF_TOPIC = new RegExp(
  [
    "《[^》]+》", "电影|电视剧|动画|动漫|小说|游戏|剧情|角色|综艺|历史|出现", // œuvres
    "治疗|医院|体检|生病|病了|看病|手术|症状|去世|离世|安乐", // santé, deuil
    "领养|收养|养(一|哪|什么)[只条种个]|养什么|哪种(猫|狗|宠物)|什么(猫|狗|宠物)好", // choisir un animal
    "(买|卖)(猫|狗|宠物)(?!(粮|砂|用品|玩具|窝|笼|包|衣))|套路|骗局|骗子|故事|经历|我家|日记", // vente d'animaux, témoignages
    "工作|上班|工资|面试|考研|专业|行业|创业|赚钱", // carrière
  ].join("|"),
);

/** un titre Zhihu qui parle d'acheter quelque chose (règles, avant Claude) */
export function isPurchaseNeed(title: string): boolean {
  const t = title.trim();
  if (!t || OFF_TOPIC.test(t)) return false;
  return BUY.test(t) || (THING.test(t) && kindOf(t) !== null);
}

/** « 猫砂 » → « 猫砂盆 » quand le mot plus long revient dans tous les titres qui le contiennent */
function extend(t: string, titles: string[]): string {
  const withT = titles.filter((x) => x.includes(t));
  let best = t;
  for (const title of withT.slice(0, 1))
    for (let len = 4; len > t.length; len--)
      for (let i = 0; i + len <= title.length; i++) {
        const cand = title.slice(i, i + len);
        if (cand.includes(t) && /^[\u4e00-\u9fff]+$/.test(cand) && [...cand].every((c) => !GLUE.has(c)) && withT.every((x) => x.includes(cand)))
          return cand;
      }
  return best;
}

const clip = (s: string, n: number) => {
  const chars = [...s.replace(/\s+/g, " ").trim()];
  return chars.length > n ? `${chars.slice(0, n - 1).join("")}…` : chars.join("");
};

function kindOf(s: string): NeedKind | null {
  return PATTERNS.find((p) => p.re.test(s))?.kind ?? null;
}

/** la phrase du texte qui exprime le besoin (sinon le début du texte) */
function needSentence(hit: ZhihuHit): string {
  if (PATTERNS.some((p) => p.re.test(hit.title)) || isPurchaseNeed(hit.title)) return clip(hit.title, 50);
  const sentences = hit.text.split(/(?<=[。！？!?\n])/);
  const s = sentences.find((x) => PATTERNS.some((p) => p.re.test(x)));
  return clip(s ?? hit.text ?? hit.title, 50);
}

// les mots d'une phrase libre qui ne sont pas le sujet : « 我想做和露营有关的东西 » → « 露营 »
const ABOUT_FILLER = /我们|我|对|关于|感兴趣|有兴趣|兴趣|领域|想要|想|要|打算|准备|希望|喜欢|一个|一家|一些|做点|做|卖|开|搞|和|跟|与|有关|相关|方面|之类|的|东西|生意|小店|网店|店|产品|在|知乎|上|什么|吗|呢|吧|[\s，,。.！!？?、；;：:“”"'（）()]/g;

/** les niches tirées de la phrase de la personne (« 想做猫咪用品 » → 猫咪用品) */
export function nichesFromAbout(about: string): string[] {
  const out: string[] = [];
  for (const seg of officialNames(about).replace(ABOUT_FILLER, " ").split(/\s+/)) {
    if (![...seg].every((c) => /[\u4e00-\u9fffA-Za-z0-9]/.test(c)) || [...seg].length < 2) continue;
    if ([...seg].length <= 6) out.push(seg);
    else out.push(...new Tagger({ maxTags: 10 }).tag(seg).map((t) => t.tag).filter(isWord).slice(0, 1));
  }
  return [...new Set(out)].filter((x) => !GENERIC.has(x)).slice(0, 2);
}

function nichesOf(input: ScoutInput): string[] {
  // la phrase d'abord : elle est plus précise que les chips (« 猫咪用品 » plutôt que « 宠物 »)
  const fromAbout = input.about?.trim() ? nichesFromAbout(input.about) : [];
  const chosen = [...(input.interests ?? []), ...(input.topics ?? [])].map((s) => s.trim()).filter(Boolean);
  const all = [...new Set([...fromAbout, ...chosen])];
  return all.length ? all.slice(0, 3) : DEFAULT_NICHES;
}

/** les recherches à faire : pour chaque niche, les formes de besoin, à tour de rôle */
function queriesOf(niches: string[], max: number): { niche: string; query: string }[] {
  const out: { niche: string; query: string }[] = [];
  for (const p of PATTERNS) for (const n of niches) out.push({ niche: n, query: `${n} ${p.query}` });
  return out.slice(0, Math.max(1, max));
}

interface Found {
  niche: string;
  hit: ZhihuHit;
  kind: NeedKind;
  /** mot-clé produit donné par Claude */
  keyword?: string;
}

/** les opportunités d'une niche : regroupées par le mot qui revient le plus dans les titres */
function group(niche: string, found: Found[], open: { title: string; url: string }[]): Opportunity[] {
  // Claude a déjà nommé le produit : on regroupe par ce nom
  if (found.every((f) => f.keyword)) {
    // « 帐篷 », « 户外帐篷 », « 露营帐篷 » : un seul produit, une seule opportunité
    const bases: string[] = [];
    for (const k of [...new Set(found.map((f) => f.keyword!))].sort((x, y) => x.length - y.length)) {
      if (!bases.some((b) => k.includes(b))) bases.push(k);
    }
    const groups = new Map<string, Found[]>();
    for (const f of found) {
      const base = bases.find((b) => f.keyword!.includes(b)) ?? f.keyword!;
      groups.set(base, [...(groups.get(base) ?? []), f]);
    }
    return [...groups].map(([base, items], i) => {
      // le nom le plus cité du groupe (à égalité, le plus court)
      const count = new Map<string, number>();
      for (const f of items) count.set(f.keyword!, (count.get(f.keyword!) ?? 0) + 1);
      const keyword = [...count].sort((x, y) => y[1] - x[1] || x[0].length - y[0].length)[0]?.[0] ?? base;
      return opportunity(niche, keyword, items, i, open);
    });
  }
  const tagger = new Tagger({ maxTags: 30 });
  const tagsOf = new Map(found.map((f) => [f, tagger.tag(f.hit.title).map((t) => t.tag).filter((t) => isWord(t) && !niche.includes(t))]));
  const freq = new Map<string, number>();
  for (const tags of tagsOf.values()) for (const t of new Set(tags)) freq.set(t, (freq.get(t) ?? 0) + 1);
  const keywords = [...freq].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([t]) => t);

  const groups = new Map<string, Found[]>();
  for (const f of found) {
    const k = keywords.find((t) => tagsOf.get(f)!.includes(t)) ?? niche;
    groups.set(k, [...(groups.get(k) ?? []), f]);
  }

  return [...groups].map(([tag, items], i) => opportunity(niche, tag === niche ? niche : extend(tag, items.map((x) => x.hit.title)), items, i, open));
}

function opportunity(niche: string, keyword: string, items: Found[], i: number, open: { title: string; url: string }[]): Opportunity {
  const kinds = items.map((x) => x.kind);
  const kind = (["unmet", "pain", "recommend"] as NeedKind[]).find((k) => kinds.includes(k))!;
  const best = [...items].sort((a, b) => b.hit.comments - a.hit.comments || b.hit.votes - a.hit.votes)[0]!;
  const weakAnswers = items.every((x) => x.hit.votes < STRONG_ANSWER_VOTES);
  const comments = items.reduce((s, x) => s + x.hit.comments, 0);
  const score = Math.min(100, Math.round(items.length * 15 + comments / 10 + (weakAnswers ? 20 : 0) + KIND_WEIGHT[kind]));
  return {
    id: `${niche}-${i + 1}`,
    niche,
    keyword,
    kind,
    need: needSentence(best.hit),
    people: items.length,
    weakAnswers,
    score,
    posts: items.slice(0, 5).map((x) => ({ title: clip(x.hit.title, 60), url: cleanUrl(x.hit.url), quote: needSentence(x.hit), votes: x.hit.votes })),
    openQuestions: i === 0 ? open.slice(0, 3) : [],
  };
}

/** Le repérage : quelques recherches Zhihu par niche, puis les besoins les plus prometteurs. */
export async function scoutNiches(input: ScoutInput, zhihu: ZhihuPort | null): Promise<ScoutReport> {
  const niches = nichesOf(input).map(officialNames);
  if (!zhihu) return sampleReport(niches);

  const seen = new Set(input.seen ?? []);
  const plan = queriesOf(niches, input.maxQueries ?? 8);
  const byKey = new Map<string, Found>();
  let queries = 0;

  for (const { niche, query } of plan) {
    let hits: ZhihuHit[] = [];
    try {
      hits = await zhihu.search(query);
      queries++;
    } catch (err) {
      // quota épuisé ou Zhihu indisponible : on garde ce qu'on a déjà
      console.warn("ai/scout : recherche Zhihu impossible", query, err instanceof Error ? err.message : err);
      break;
    }
    for (const hit of hits) {
      const key = hit.url ?? hit.title;
      if (!hit.title?.trim() || byKey.has(key) || (hit.url && seen.has(hit.url))) continue;
      if (hasSensitive(`${hit.title} ${hit.text}`) || !isPurchaseNeed(hit.title)) continue;
      const kind = kindOf(hit.title) ?? kindOf(hit.text ?? "");
      if (kind) byKey.set(key, { niche, kind, hit: { ...hit, title: officialNames(hit.title), text: officialNames(hit.text ?? "") } });
    }
  }

  // Claude relit les candidats : besoin d'achat ou pas, et quel produit
  let engine: ScoutReport["engine"] = "rules";
  if (input.ai !== false && byKey.size && process.env.ANTHROPIC_API_KEY) {
    try {
      const verdicts = await claudeSort([...byKey.values()]);
      if (verdicts) {
        for (const [key, f] of byKey) {
          const v = verdicts.get(f);
          if (!v) byKey.delete(key);
          else f.keyword = v;
        }
        engine = "claude";
      }
    } catch (err) {
      console.warn("ai/scout : Claude indisponible, tri par règles seulement", err instanceof Error ? err.message : err);
    }
  }

  const opportunities: Opportunity[] = [];
  for (const niche of niches) {
    let open: { title: string; url: string }[] = [];
    if (zhihu.openQuestions) {
      try {
        open = (await zhihu.openQuestions(niche)).filter((q) => q.title && q.url && !seen.has(q.url) && !hasSensitive(q.title) && isPurchaseNeed(q.title));
        queries++;
      } catch {
        // pas grave : les questions ouvertes sont un plus
      }
    }
    const found = [...byKey.values()].filter((f) => f.niche === niche);
    if (found.length) opportunities.push(...group(niche, found, open.map((q) => ({ title: officialNames(q.title), url: cleanUrl(q.url) }))));
  }

  opportunities.sort((a, b) => b.score - a.score);
  return { at: new Date().toISOString(), niches, opportunities: opportunities.slice(0, 6), queries, sample: false, engine };
}

/* ---------- tri par Claude ---------- */

const SORT_SYSTEM = `你帮一位想在中国开网店的人筛选知乎讨论。对每条讨论判断：提问者是不是想买一件商品或一项服务（自己用、给宠物或家人用都算），并且这个需求可以由一家小店来满足。
不算：影视/游戏/小说、看病和健康经历、个人故事、选择养哪种动物、买卖活体动物、工作和行业分析、新闻八卦。
算的话，给出这条讨论里的商品或服务名称，2到6个汉字的完整名词（如「猫砂盆」「自动喂食器」「露营灯」），不要量词或半个词。
只输出一个 JSON 对象：{"<id>":"商品名" 或 null, …}`;

let client: Anthropic | null = null;

/** Claude : pour chaque discussion, le produit voulu, ou rien si ce n'est pas un besoin d'achat. null si la réponse est inutilisable. */
async function claudeSort(found: Found[]): Promise<Map<Found, string> | null> {
  client ??= new Anthropic({ timeout: 20_000, maxRetries: 1 });
  const list = found.slice(0, 80);
  const payload = list.map((f, i) => ({ id: String(i + 1), 标题: f.hit.title, 摘录: clip(f.hit.text ?? "", 120) }));
  const response = await client.messages.create({
    model: "claude-sonnet-5-5",
    max_tokens: 1500,
    system: SORT_SYSTEM,
    messages: [{ role: "user", content: JSON.stringify(payload) }],
  });
  if (response.stop_reason === "refusal") return null;
  const raw = response.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  const json = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
  if (!json) return null;
  const parsed = JSON.parse(json) as Record<string, unknown>;
  const out = new Map<Found, string>();
  list.forEach((f, i) => {
    const v = parsed[String(i + 1)];
    if (typeof v === "string" && /^[\u4e00-\u9fffA-Za-z0-9]{2,8}$/.test(v.trim()) && !hasSensitive(v)) out.set(f, officialNames(v.trim()));
  });
  return out;
}

/* ---------- message WeChat ---------- */

const KIND_TEXT: Record<NeedKind, string> = {
  unmet: "想要却买不到",
  pain: "买了却不满意",
  recommend: "不知道怎么选",
};

const GREETING: Record<ScoutFreq, string> = {
  每天: "早上好！我在知乎上逛了一圈 👀",
  每周: "新的一周好！这周我在知乎上帮你盯着 👀",
  有新机会时: "发现新机会！👀",
};

/** Le message WeChat du商机助手 : la meilleure opportunité, puis deux autres en une ligne (500 caractères au plus). */
export function scoutMessage(report: ScoutReport, freq: ScoutFreq = "每周"): string {
  const head = `${report.sample ? "（示例）" : ""}${GREETING[freq] ?? GREETING.每周}`;
  const [top, ...rest] = report.opportunities;
  if (!top) return `${head}\n\n这次在知乎上没发现特别值得注意的新需求，我会继续帮你盯着。`;

  const who = top.people > 1 ? `有 ${top.people} 条讨论在说` : "有人在说";
  const lines = [
    head,
    "",
    `「${top.keyword}」话题下，${who}：「${top.need}」${top.weakAnswers ? "好的回答却很少，" : ""}可能是个机会（${KIND_TEXT[top.kind]}）。`,
  ];
  const more = rest.filter((o) => o.keyword !== top.keyword).slice(0, 2);
  if (more.length) lines.push("", "还值得看看：", ...more.map((o) => `· 「${o.keyword}」${clip(o.need, 30)}`));
  if (top.openQuestions[0]) lines.push("", `可以先去回答：${clip(top.openQuestions[0].title, 30)}`);
  lines.push("", "打开商机助手，看完整的讨论和链接。");

  const text = officialNames(lines.join("\n"));
  const chars = [...text];
  return chars.length > 500 ? `${chars.slice(0, 499).join("")}…` : text;
}

/* ---------- exemple ---------- */

/** Un exemple pour construire l'écran sans clé Zhihu : marqué `sample: true`, sans liens. */
export function sampleReport(niches: string[] = DEFAULT_NICHES): ScoutReport {
  const n = niches[0] ?? DEFAULT_NICHES[0]!;
  const ex = (keyword: string, kind: NeedKind, need: string, people: number, score: number, i: number): Opportunity => ({
    id: `${n}-${i}`,
    niche: n,
    keyword,
    kind,
    need,
    people,
    weakAnswers: true,
    score,
    posts: [{ title: need, url: null, quote: need, votes: 0 }],
    openQuestions: [],
  });
  return {
    at: new Date().toISOString(),
    niches,
    opportunities: [
      ex(n, "unmet", `${n}方面，为什么没有真正好用的？`, 13, 82, 1),
      ex(n, "pain", `${n}相关的东西买了好几次都踩坑，有没有靠谱的？`, 8, 64, 2),
      ex(n, "recommend", `第一次接触${n}，求推荐怎么选`, 6, 51, 3),
    ],
    queries: 0,
    sample: true,
  };
}
