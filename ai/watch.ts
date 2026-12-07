// ai/watch.ts — la veille hebdomadaire du 微信智能体 (l'assistant WeChat du studio).
//
// Une fois par semaine, l'assistant surveille le marché de l'entreprise et lui envoie un rapport sur WeChat :
//   📜 规则变化  règles qui changent (douane, normes, lois sur la vente en ligne)
//   📰 行业动态  actualité du secteur et du produit
//   🏪 竞争对手  ce que font les concurrents
//   💬 知乎热议  ce qui se dit sur Zhihu
// Contrat convenu avec server/ et web/ dans le fil Agent Mail #177.
//
// - Ce fichier ne fait pas de recherche lui-même : le serveur lui passe un « port » (`WatchPort`) branché sur
//   Tavily (actualités des 7 derniers jours) et sur l'API Zhihu. Le quota reste géré à un seul endroit.
// - Rien n'est inventé : chaque ligne du rapport résume un article ou une discussion lue cette semaine.
//   Avec ANTHROPIC_API_KEY, Claude résume en chinois ce qui a été lu et propose une action. Sans clé, on
//   reprend les titres. Sans port, on renvoie un exemple marqué « （示例） ».
// - Le message a la forme d'un vrai rapport d'assistant : ce qu'il a fait (recherches, lectures), ce qu'il a
//   retenu par rubrique, un conseil, puis le prochain rendez-vous. Texte brut, 600 caractères au plus.
// - Noms de régions conformes (中国香港…), contenus sensibles écartés.

import Anthropic from "@anthropic-ai/sdk";
import { cleanUrl, hasSensitive, officialNames, type WechatTone } from "./wechat.js";

/* ---------- contrat ---------- */

export type WatchTopic = "rules" | "news" | "competitors" | "zhihu";

/** un résultat de recherche, déjà simplifié par le serveur */
export interface WebHit {
  title: string;
  url: string;
  content: string;
  /** date de publication (ISO ou texte), si connue */
  date?: string | null;
  /** nom du site, si connu (sinon on prend le domaine) */
  source?: string | null;
}

export interface WatchPort {
  /** ← Tavily, actualités des `days` derniers jours */
  web(query: string, opts: { days: number }): Promise<WebHit[]>;
  /** ← zhihuSearch (titre, lien, texte) */
  zhihu?(query: string): Promise<WebHit[]>;
}

export interface WatchInput {
  company: string;
  /** identifiant de la carte : de, us, gz… */
  market: string;
  /** nom du marché tel qu'on le dit : « 德国 » */
  marketName: string;
  /** le produit en anglais (EngineRun.product), pour chercher l'actualité étrangère */
  product: string;
  /** le produit en chinois : « 旅行包 » */
  productZh?: string;
  /** concurrents connus (CompanyProfile.positioning.competitors) */
  competitors?: string[];
  topics: WatchTopic[];
  agentName: string;
  tone: WechatTone;
  /** prochain envoi, pour la fin du message : « 周一 08:00 » */
  nextSend?: string;
  /** liens déjà envoyés : on ne les renvoie pas */
  seen?: string[];
  /** nombre de recherches au plus (défaut 8) */
  maxQueries?: number;
  /** false : jamais d'appel à Claude */
  ai?: boolean;
}

export interface WatchItem {
  id: string;
  topic: WatchTopic;
  title: string;
  url: string;
  source: string;
  date: string | null;
  /** extrait lu (pour le résumé) */
  content: string;
}

export interface WatchReport {
  at: string;
  /** « 12月第1周 » */
  week: string;
  items: WatchItem[];
  /** recherches faites */
  searched: number;
  /** articles et discussions parcourus (avant tri) */
  read: number;
  sample: boolean;
}

export interface WeeklyBrief {
  /** message WeChat prêt à envoyer (600 caractères au plus) */
  text: string;
  /** version très courte (20 caractères au plus), pour un modèle de message */
  short: string;
  engine: "claude" | "rules";
  /** liens des éléments cités : à ajouter à `seen` */
  links: string[];
  /**
   * le même周报 découpé pour un message « modèle » WeChat (模板消息, /cgi-bin/message/template/send),
   * qui part à tout moment, sans la limite des 48 h du message libre. Modèle à créer sur la page du
   * compte de test :
   *   {{title.DATA}}
   *   {{points.DATA}}
   *   💡 {{advice.DATA}}
   *   {{next.DATA}}
   * Chaque champ fait 200 caractères au plus.
   */
  card: { title: string; points: string; advice: string; next: string };
}

/* ---------- aides ---------- */

const DAYS = 7;
// une discussion Zhihu reste utile longtemps : on accepte jusqu'à un an (les plus récentes d'abord)
const ZHIHU_DAYS = 365;
const MAX_ITEMS = 6;
const MAX_TEXT = 600;
const TOPICS: WatchTopic[] = ["rules", "competitors", "news", "zhihu"];

const clip = (s: string, n: number) => {
  const chars = [...s.replace(/\s+/g, " ").trim()];
  return chars.length > n ? `${chars.slice(0, n - 1).join("")}…` : chars.join("");
};

/** coupe à `n` caractères en gardant les retours à la ligne (pour le message entier) */
const cutText = (s: string, n: number) => {
  const chars = [...s.trim()];
  return chars.length > n ? `${chars.slice(0, n - 1).join("")}…` : chars.join("");
};

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

/** « 12月第1周 » */
export function weekLabel(d = new Date()): string {
  return `${d.getMonth() + 1}月第${Math.ceil(d.getDate() / 7)}周`;
}

// marchés étrangers : on cherche l'actualité en anglais, avec le nom du pays
const COUNTRY: Record<string, string> = {
  us: "United States",
  gb: "UK",
  de: "Germany",
  fr: "France",
  in: "India",
  kr: "South Korea",
  hk: "Hong Kong",
  mo: "Macau",
};
const EU = new Set(["de", "fr"]);

/* ---------- les recherches ---------- */

interface Query {
  topic: WatchTopic;
  q: string;
  zhihu?: boolean;
}

function queriesOf(input: WatchInput): Query[] {
  const year = new Date().getFullYear();
  const country = COUNTRY[input.market];
  const zh = input.productZh || input.product;
  const rivals = (input.competitors ?? []).filter(Boolean).slice(0, 2);
  const by: Record<WatchTopic, Query[]> = country
    ? {
        rules: [
          { topic: "rules", q: `${country} new regulation ${input.product} ${year}` },
          { topic: "rules", q: EU.has(input.market) ? `EU product safety rules e-commerce ${year}` : `${country} import tariff change ${year}` },
        ],
        news: [
          { topic: "news", q: `${input.product} market ${country}` },
          { topic: "news", q: `${input.product} consumer trend ${country}` },
        ],
        competitors: rivals.length
          ? rivals.map((c) => ({ topic: "competitors" as const, q: `${c} ${country}` }))
          : [{ topic: "competitors", q: `${input.product} brand launch ${country}` }],
        zhihu: [{ topic: "zhihu", q: `${input.marketName} ${zh}`, zhihu: true }],
      }
    : {
        // marché chinois (ville) : actualité en chinois
        rules: [
          { topic: "rules", q: `${zh} 新规 ${year}` },
          { topic: "rules", q: `电商 新规 消费者 ${year}` },
        ],
        news: [{ topic: "news", q: `${input.marketName} ${zh} 市场` }],
        competitors: rivals.length
          ? rivals.map((c) => ({ topic: "competitors" as const, q: `${c} 新品` }))
          : [{ topic: "competitors", q: `${zh} 品牌 新品` }],
        zhihu: [{ topic: "zhihu", q: `${input.marketName} ${zh}`, zhihu: true }],
      };
  // à tour de rôle entre les rubriques choisies, pour que chacune ait au moins une recherche
  const chosen = TOPICS.filter((t) => input.topics.includes(t));
  const lists = chosen.map((t) => [...by[t]]);
  const out: Query[] = [];
  while (lists.some((l) => l.length)) for (const l of lists) if (l.length) out.push(l.shift()!);
  return out.slice(0, Math.max(1, input.maxQueries ?? 8));
}

/** l'article parle-t-il vraiment du sujet ? (Tavily renvoie parfois des articles hors sujet) */
function relevant(hit: WebHit, q: Query, input: WatchInput): boolean {
  if (q.zhihu) return true;
  const hay = `${hit.title} ${hit.content}`.toLowerCase();
  const words = [
    ...input.product.toLowerCase().split(/\s+/).filter((w) => w.length > 3),
    ...(input.productZh ? [input.productZh] : []),
    ...(input.competitors ?? []).map((c) => c.toLowerCase()),
    ...(COUNTRY[input.market] ? [COUNTRY[input.market]!.toLowerCase()] : [input.marketName]),
    ...(EU.has(input.market) ? ["eu", "european"] : []),
  ];
  return words.some((w) => hay.includes(w));
}

// pages de boutique (fiche produit, place de marché) : ni une règle ni une actualité
const SHOP = /(^|\.)(taobao|tmall|jd|1688|pinduoduo|alibaba|aliexpress|amazon|ebay|temu|shein|walmart|etsy|otto|cdiscount|rakuten|idealo|mediamarkt|bestbuy|target|coupang|gmarket|flipkart|lazada|shopee|zalando)\./i;
const SHOP_PATH = /\/dp\/|\/gp\/product|\/itm\/|item\.htm|\/product\/|\/products\/|\/p\/[\w-]+\.html|[?&](sku|item_?id)=/i;
// une « règle » doit parler de loi, de norme, de douane…
const RULE_WORDS = /regulat|law|legal|directive|rule|ban|tariff|customs|duty|duties|vat|tax|compliance|standard|certif|recall|requirement|gdpr|\bce\b|ukca|fcc|fda|epr|规定|法规|法律|条例|关税|海关|税|标准|认证|召回|合规|禁止|政策|监管|新规|备案|许可/i;

/** la page a-t-elle sa place dans cette rubrique ? */
function fits(hit: WebHit, topic: WatchTopic): boolean {
  if (topic !== "rules" && topic !== "news") return true;
  let host = "";
  try {
    host = new URL(hit.url).hostname.replace(/^www\./, "");
  } catch {
    // adresse illisible : on juge sur le reste
  }
  if (SHOP.test(host) || SHOP_PATH.test(hit.url)) return false;
  return topic !== "rules" || RULE_WORDS.test(`${hit.title} ${hit.content}`);
}

function recent(hit: WebHit, now: Date, days = DAYS): boolean {
  if (!hit.date) return true;
  const t = Date.parse(hit.date);
  return Number.isNaN(t) || now.getTime() - t <= (days + 1) * 86_400_000;
}

const timeOf = (h: WebHit) => {
  const t = h.date ? Date.parse(h.date) : NaN;
  return Number.isNaN(t) ? 0 : t;
};

/** La veille de la semaine : quelques recherches par rubrique, puis les éléments les plus utiles. */
export async function weeklyWatch(input: WatchInput, port: WatchPort | null): Promise<WatchReport> {
  const now = new Date();
  if (!port) return sampleReport(input);

  const seen = new Set(input.seen ?? []);
  const picked = new Map<string, WatchItem>();
  const perTopic = new Map<WatchTopic, number>();
  let searched = 0;
  let read = 0;

  const queries = queriesOf(input);
  // au moins une discussion Zhihu : si la première recherche ne donne rien, une seconde plus large
  const zhihuWanted = input.topics.includes("zhihu") && !!port.zhihu;
  const zhihuBackup: Query = { topic: "zhihu", q: input.productZh || input.product, zhihu: true };
  const todo = [...queries];
  let backupDone = queries.some((x) => x.zhihu && x.q === zhihuBackup.q);
  const backup = () => (!backupDone && zhihuWanted && !perTopic.get("zhihu") ? ((backupDone = true), zhihuBackup) : undefined);
  for (let q = todo.shift() ?? backup(); q; q = todo.shift() ?? backup()) {
    let hits: WebHit[] = [];
    try {
      if (q.zhihu) {
        if (!port.zhihu) continue;
        hits = await port.zhihu(q.q);
        hits = [...hits].sort((a, b) => timeOf(b) - timeOf(a));
      } else hits = await port.web(q.q, { days: DAYS });
      searched++;
    } catch (err) {
      // quota ou source indisponible : on garde ce qu'on a déjà lu
      console.warn("ai/watch : recherche impossible", q.q, err instanceof Error ? err.message : err);
      continue;
    }
    read += hits.length;
    for (const h of hits) {
      if (!h.url || !h.title?.trim() || picked.has(h.url) || seen.has(h.url)) continue;
      if (hasSensitive(`${h.title} ${h.content}`) || !recent(h, now, q.zhihu ? ZHIHU_DAYS : DAYS) || !relevant(h, q, input) || !fits(h, q.topic)) continue;
      // deux articles du même site dans la même rubrique se répètent souvent (et se contredisent) : un seul
      const host = hostOf(h.url);
      if (!q.zhihu && host && [...picked.values()].some((p) => p.topic === q.topic && hostOf(p.url) === host)) continue;
      if ((perTopic.get(q.topic) ?? 0) >= 2) break;
      perTopic.set(q.topic, (perTopic.get(q.topic) ?? 0) + 1);
      picked.set(h.url, {
        id: `w${picked.size + 1}`,
        topic: q.topic,
        title: officialNames(clip(h.title, 90)),
        url: cleanUrl(h.url),
        source: h.source?.trim() || (q.zhihu ? "知乎" : hostOf(h.url)),
        date: h.date ?? null,
        content: officialNames(clip(h.content ?? "", 400)),
      });
    }
  }

  // ordre du rapport : règles, concurrents, actualité, Zhihu ; la place de Zhihu est gardée
  const all = [...picked.values()].sort((a, b) => TOPICS.indexOf(a.topic) - TOPICS.indexOf(b.topic));
  const firstZhihu = all.find((i) => i.topic === "zhihu");
  const others = all.filter((i) => i !== firstZhihu).slice(0, firstZhihu ? MAX_ITEMS - 1 : MAX_ITEMS);
  const items = (firstZhihu ? [...others, firstZhihu] : others).sort((a, b) => TOPICS.indexOf(a.topic) - TOPICS.indexOf(b.topic));
  return { at: now.toISOString(), week: weekLabel(now), items, searched, read, sample: false };
}

/* ---------- le message ---------- */

const SECTION: Record<WatchTopic, string> = {
  rules: "📜 规则变化",
  competitors: "🏪 竞争对手",
  news: "📰 行业动态",
  zhihu: "💬 知乎热议",
};

const OPEN: Record<WechatTone, (m: string, r: WatchReport, n: number) => string> = {
  pro: (m, r, n) => `您好，本周${m}市场情报如下。我共检索 ${r.searched} 次、阅读 ${r.read} 篇资料，筛选出 ${n} 条重点：`,
  friendly: (m, r, n) => `老板好呀～这周我一直帮你盯着${m}市场：搜了 ${r.searched} 次，翻了 ${r.read} 篇新闻和讨论，挑出最值得看的 ${n} 条👇`,
  fun: (m, r, n) => `叮！周报来啦📮 这周我在${m}市场跑断了腿：搜了 ${r.searched} 次、啃了 ${r.read} 篇，精选 ${n} 条👇`,
};

const QUIET: Record<WechatTone, (m: string, r: WatchReport) => string> = {
  pro: (m, r) => `您好，本周${m}市场整体平稳：我检索 ${r.searched} 次、阅读 ${r.read} 篇资料，暂未发现需要您立即处理的变化。`,
  friendly: (m, r) => `老板好呀～这周${m}市场挺平静的：我搜了 ${r.searched} 次、翻了 ${r.read} 篇，没发现需要你马上处理的变化，放心～`,
  fun: (m, r) => `叮！这周${m}市场风平浪静🌊 我搜了 ${r.searched} 次、啃了 ${r.read} 篇，暂时没有大新闻。`,
};

const CLOSE: Record<WechatTone, (next: string) => string> = {
  pro: (n) => `下次汇报：${n}。`,
  friendly: (n) => `${n}，我再来汇报，有事随时找我～`,
  fun: (n) => `${n}，不见不散！我继续去蹲点了🕵️`,
};

// conseil sans IA : selon la rubrique la plus importante trouvée
const ADVICE: Record<WatchTopic, string> = {
  rules: "先核对规则变化，确认产品标签、认证和退货说明都合规。",
  competitors: "看看对手的新动作，检查你的价格和卖点还有没有优势。",
  news: "留意行业新动向，考虑在商品介绍里回应这些新需求。",
  zhihu: "去知乎相关讨论下回答，让潜在买家先认识你。",
};

interface Written {
  /** résumé en une ligne, par id d'élément */
  lines: Record<string, string>;
  /** éléments que Claude juge hors de leur rubrique : on ne les montre pas */
  drop?: string[];
  advice: string;
}

function rulesWritten(report: WatchReport): Written {
  const lines: Record<string, string> = {};
  for (const it of report.items) lines[it.id] = clip(it.title, 50);
  const top = report.items[0]?.topic ?? "news";
  return { lines, advice: ADVICE[top] };
}

function compose(input: WatchInput, report: WatchReport, w: Written): { text: string; links: string[] } {
  const market = officialNames(input.marketName);
  const agent = officialNames(input.agentName || `${market}市场助手`);
  const tone: WechatTone = OPEN[input.tone] ? input.tone : "friendly";
  const next = input.nextSend || "下周同一时间";
  const head = `${report.sample ? "（示例）" : ""}【${agent}·周报｜${report.week}】`;

  if (!report.items.length) {
    const text = [head, QUIET[tone](market, report), "", CLOSE[tone](next)].join("\n");
    return { text: officialNames(text), links: [] };
  }

  // on retire des éléments en partant de la fin tant que le message est trop long
  const zhihuFirst = report.items.find((i) => i.topic === "zhihu");
  const rest = report.items.filter((i) => i !== zhihuFirst);
  for (let n = report.items.length; n >= 1; n--) {
    // trop long : on retire d'abord les articles du web, la discussion Zhihu reste
    const items = zhihuFirst ? [...rest.slice(0, n - 1), zhihuFirst] : rest.slice(0, n);
    const body: string[] = [];
    for (const t of TOPICS) {
      const of = items.filter((i) => i.topic === t);
      if (!of.length) continue;
      body.push("", SECTION[t], ...of.map((i) => `· ${w.lines[i.id] ?? clip(i.title, 50)}（${i.source}）`));
    }
    // l'exemple n'a rien cherché : on ne prétend pas avoir lu des articles
    const open = report.sample ? `这是我每周发给你的周报样式，接上数据后会换成${market}市场的真实内容：` : OPEN[tone](market, report, items.length);
    const text = officialNames(
      [head, open, ...body, "", `💡 我的建议：${w.advice}`, CLOSE[tone](next)].join("\n"),
    );
    if ([...text].length <= MAX_TEXT || n === 1) return { text: cutText(text, MAX_TEXT), links: items.map((i) => i.url) };
  }
  return { text: head, links: [] };
}

/* ---------- version Claude ---------- */

const SYSTEM = `你是一家中国出海企业的「微信市场助手」，每周给老板写市场周报。
你会收到本周读到的新闻和讨论（标题、来源、摘录），请为每一条写一句中文摘要，并给出一条行动建议。规则：
- 只根据摘录写，不得补充摘录里没有的事实、数字、日期或品牌。
- 每条摘要不超过 45 个汉字：先说发生了什么，再用半句话说对这家企业意味着什么。
- 建议不超过 50 个汉字，具体、可执行。
- 地名符合中国规范：写「中国香港」「中国澳门」「中国台湾」，不得把它们或西藏、新疆称为国家。
- 如果某条资料和它的栏目无关（例如商品页面、广告、旧闻，或「规则变化」栏里其实不是法规），不要解释，把它的摘要写成 null，建议也不要提它。
- 「知乎热议」栏是知乎用户的讨论，发布时间早一些也不算旧闻：用一句话说清楚知乎网友在说什么（关心什么、抱怨什么、推荐什么）。
- 如果两条资料对同一件事给出不同的数字（例如市场规模），只保留更可信或更新的一条，另一条写成 null，不要同时写两个数字。
- 纯文本，简体中文，不要 Markdown。
只输出一个 JSON 对象：{"lines":{"<id>":"摘要" 或 null, …},"advice":"建议"}`;

let client: Anthropic | null = null;

// Claude qui commente au lieu de résumer : « …并非规则变化 », « 不是法规信息 », « 与本栏目无关 »
const OFF_TOPIC = /并非|不是.{0,6}(规则|法规|新闻|动态|信息)|与.{0,8}无关|无关内容|商品页面|广告页面/;

async function claudeWritten(input: WatchInput, report: WatchReport): Promise<Written | null> {
  client ??= new Anthropic({ timeout: 30_000, maxRetries: 1 });
  const payload = {
    企业: input.company,
    市场: officialNames(input.marketName),
    产品: input.productZh || input.product,
    本周资料: report.items.map((i) => ({ id: i.id, 栏目: SECTION[i.topic], 标题: i.title, 来源: i.source, 摘录: i.content })),
  };
  const response = await client.messages.create({
    model: "claude-sonnet-5-5",
    max_tokens: 1500,
    system: SYSTEM,
    messages: [{ role: "user", content: JSON.stringify(payload, null, 2) }],
  });
  if (response.stop_reason === "refusal") return null;
  const raw = response.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  const json = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
  if (!json) return null;
  const parsed = JSON.parse(json) as { lines?: Record<string, unknown>; advice?: unknown };
  const lines: Record<string, string> = {};
  const drop: string[] = [];
  for (const it of report.items) {
    const l = parsed.lines?.[it.id];
    // null, ou une ligne où Claude dit lui-même que ce n'est pas le sujet
    if (l === null || (typeof l === "string" && OFF_TOPIC.test(l))) {
      drop.push(it.id);
      continue;
    }
    if (typeof l !== "string" || !l.trim()) return null;
    lines[it.id] = clip(l.replace(/\*\*|__/g, ""), 60);
  }
  const advice = typeof parsed.advice === "string" && parsed.advice.trim() ? clip(parsed.advice, 70) : null;
  if (!advice) return null;
  const w = { lines, advice, drop };
  return hasSensitive(JSON.stringify(w)) ? null : w;
}

/* ---------- point d'entrée ---------- */

/** Le rapport hebdomadaire à envoyer sur WeChat : Claude si possible, sinon la version du code. */
export async function buildWeeklyBrief(input: WatchInput, report: WatchReport): Promise<WeeklyBrief> {
  const short = clip(`${officialNames(input.marketName)}市场周报`, 20);
  let written: Written | null = null;
  let engine: WeeklyBrief["engine"] = "rules";
  if (input.ai !== false && report.items.length && !report.sample && process.env.ANTHROPIC_API_KEY) {
    try {
      written = await claudeWritten(input, report);
      if (written) engine = "claude";
    } catch (err) {
      console.warn("ai/watch : Claude indisponible, version simple à la place", err instanceof Error ? err.message : err);
    }
  }
  // les éléments écartés par Claude disparaissent du message (et de `links`, donc pas de `seen`)
  const kept = written?.drop?.length ? { ...report, items: report.items.filter((i) => !written!.drop!.includes(i.id)) } : report;
  const w = written ?? rulesWritten(kept);
  const { text, links } = compose(input, kept, w);
  return { text, short, engine, links, card: cardOf(input, kept, w) };
}

/** le周报 en 4 champs courts, pour le message modèle (mêmes éléments et même ordre que le texte) */
function cardOf(input: WatchInput, report: WatchReport, w: Written): WeeklyBrief["card"] {
  const market = officialNames(input.marketName);
  const agent = officialNames(input.agentName || `${market}市场助手`);
  const tone: WechatTone = OPEN[input.tone] ? input.tone : "friendly";
  const title = `${report.sample ? "（示例）" : ""}【${agent}·周报｜${report.week}】`;
  const lines = TOPICS.flatMap((t) => report.items.filter((i) => i.topic === t).map((i) => `${SECTION[t].split(" ")[0]} ${w.lines[i.id] ?? clip(i.title, 50)}`));
  // on garde les lignes entières qui tiennent dans 200 caractères
  let points = "";
  for (const l of lines) {
    const next = points ? `${points}\n${l}` : l;
    if ([...next].length > 200) break;
    points = next;
  }
  if (!points) points = cutText(QUIET[tone](market, report), 200);
  return {
    title: cutText(officialNames(title), 200),
    points: officialNames(points),
    advice: cutText(officialNames(w.advice), 200),
    next: cutText(CLOSE[tone](input.nextSend || "下周同一时间"), 200),
  };
}

/* ---------- exemple ---------- */

/** Un exemple sans recherche (pas de clé) : marqué « （示例） », sans faits inventés. */
export function sampleReport(input: Pick<WatchInput, "marketName" | "topics">): WatchReport {
  const m = officialNames(input.marketName);
  const text: Record<WatchTopic, string> = {
    rules: `这里会出现本周${m}的规则变化，比如关税、认证或退货规定的调整`,
    competitors: `这里会出现竞争对手在${m}的新动作，比如新品、降价或开店`,
    news: `这里会出现${m}市场的行业新闻和消费新趋势`,
    zhihu: `这里会出现知乎上关于${m}市场的热门讨论`,
  };
  const items = TOPICS.filter((t) => input.topics.includes(t)).map((t, i) => ({
    id: `w${i + 1}`,
    topic: t,
    title: text[t],
    url: `sample:${t}`,
    source: "示例",
    date: null,
    content: "",
  }));
  return { at: new Date().toISOString(), week: weekLabel(), items, searched: 0, read: 0, sample: true };
}
