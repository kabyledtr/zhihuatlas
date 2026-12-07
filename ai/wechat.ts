// ai/wechat.ts — le message du jour envoyé par le 微信智能体 (l'agent WeChat du studio).
//
// Le serveur appelle `buildDailyBrief` puis envoie `text` sur WeChat (message libre, 客服消息).
// Contrat convenu avec server/ et web/ dans le fil Agent Mail #81.
//
// - Les faits viennent uniquement du cours du marché (`lesson`) : chiffres, prix, discussions Zhihu,
//   conseils. On n'invente rien : sans cours, le message le dit simplement.
// - Avec ANTHROPIC_API_KEY, Claude réécrit ces faits dans le ton choisi. Sans clé, si Claude échoue
//   ou répond trop long, on garde la version écrite par le code. La démo ne casse jamais.
// - Texte brut (WeChat n'affiche pas le Markdown), 500 caractères au maximum.
// - Noms de régions conformes à la Chine (règle de l'équipe, Agent Mail #116) : 中国香港, 中国澳门,
//   中国台湾, jamais présentés comme des pays. Un texte avec un terme sensible est écarté.

import Anthropic from "@anthropic-ai/sdk";

export type WechatTone = "pro" | "friendly" | "fun";
export type WechatFeed = "brief" | "price" | "zhihu" | "chance";

/** Ce qu'on lit du cours. Compatible avec `Lesson` (web/src/lesson.ts et la copie du serveur). */
export interface LessonLike {
  place?: string;
  chapters: {
    id: string;
    title?: string;
    sub?: string;
    kpis?: { label: string; value: string; delta?: string }[];
    quotes?: { user: string; text: string; votes: number }[];
    scenes?: { title?: string; note?: string; points?: string[] }[];
  }[];
}

export interface BriefInput {
  /** le cours du marché ; null s'il n'est pas encore prêt */
  lesson: LessonLike | null;
  company: string;
  /** nom du marché tel qu'on le dit : « 德国 », « 上海 »… */
  marketName: string;
  /** nom de l'agent choisi dans le studio : « 德国市场助手 »… */
  agentName: string;
  tone: WechatTone;
  feeds: WechatFeed[];
  /** false : jamais d'appel à Claude (plus rapide, gratuit). Par défaut : Claude si une clé existe. */
  ai?: boolean;
}

export interface Brief {
  /** message libre, prêt à envoyer (texte brut, 500 caractères au maximum) */
  text: string;
  /** version très courte (20 caractères au maximum), pour un modèle de message */
  short: string;
  /** qui a écrit le texte */
  engine: "claude" | "rules";
}

const MAX_TEXT = 500;
const MAX_SHORT = 20;

/* ---------- noms de régions conformes ---------- */

// 香港 → 中国香港, etc. (sauf s'il y a déjà 中国 devant). Simplifié et traditionnel.
const REGION = /(?<!中国)(香港|澳门|澳門|台湾|台灣|臺灣)/g;
// Termes qui présentent une région comme un pays, ou séparatistes : le texte qui les contient n'est pas envoyé.
const SENSITIVE = /中华民国|中華民國|台湾国|台灣國|臺灣國|台独|台獨|藏独|藏獨|疆独|疆獨|港独|港獨|🇹🇼|\bROC\b|Republic of China/i;

// « 中国和香港 » / « 港货与中国货 » opposent la Chine à une de ses régions : on écrit « 中国内地 » en face (Agent Mail #264).
const AREA = "香港|澳门|澳門|台湾|台灣|臺灣";
const AND = "和|与|與|及|、|或";
const CHINA_THEN_REGION = new RegExp(`中国(?!内地|大陆)(${AND})(?:中国)?(${AREA})`, "g");
const REGION_THEN_CHINA = new RegExp(`(?<!中国)(${AREA})(.{0,4}?)(${AND})中国(?!内地|大陆|${AREA})`, "g");
const SHORT_GOODS = /(?<![中香])港货/g;

/** retire les paramètres utm_ d'un lien (ils contiennent l'identifiant de notre application chez Zhihu) */
export function cleanUrl<T extends string | null | undefined>(u: T): T {
  if (!u) return u;
  try {
    const x = new URL(u);
    for (const k of [...x.searchParams.keys()]) if (k.startsWith("utm_")) x.searchParams.delete(k);
    return x.toString() as T;
  } catch {
    return u;
  }
}

/** écrit 中国香港 / 中国澳门 / 中国台湾 à la place de 香港 / 澳门 / 台湾, et 中国内地 quand une région est mise en face de « 中国 » */
export const officialNames = (s: string) =>
  s
    .replace(SHORT_GOODS, "香港货物")
    .replace(/中国货(?!物)/g, "中国货物")
    .replace(CHINA_THEN_REGION, "中国内地$1$2")
    .replace(REGION_THEN_CHINA, "$1$2$3中国内地")
    .replace(REGION, "中国$1");

/** vrai si le texte contient un terme interdit (région présentée comme un pays, séparatisme) */
export const hasSensitive = (s: string) => SENSITIVE.test(s);

/** le nom du marché et celui de l'agent, déjà conformes */
function names(input: BriefInput) {
  const market = officialNames(input.marketName || input.lesson?.place || "目标");
  const agent = officialNames(input.agentName || `${market}市场助手`);
  return { market, agent };
}

/* ---------- les faits tirés du cours ---------- */

interface Fact {
  feed: WechatFeed;
  label: string;
  text: string;
}

/** coupe à `n` caractères (en comptant un caractère chinois pour un), en gardant les retours à la ligne */
const cut = (s: string, n: number) => {
  const chars = [...s.trim()];
  return chars.length > n ? `${chars.slice(0, n - 1).join("")}…` : chars.join("");
};

/** une ligne : espaces et retours à la ligne ramenés à un seul espace, puis coupée à `n` caractères */
const clip = (s: string, n: number) => cut(s.replace(/\s+/g, " "), n);

const kpiText = (k: { label: string; value: string; delta?: string }) =>
  `${k.label} ${k.value}${k.delta ? `（${k.delta}）` : ""}`;

/** Les faits du jour, un par rubrique choisie, dans l'ordre des rubriques. */
export function pickFacts(lesson: LessonLike | null, feeds: WechatFeed[]): Fact[] {
  if (!lesson) return [];
  const chapter = (id: string) => lesson.chapters.find((c) => c.id === id);
  const facts: Fact[] = [];

  for (const feed of new Set(feeds)) {
    // `sub` (la phrase sous le titre du chapitre) est une consigne de présentation, pas une info : on l'ignore
    if (feed === "brief") {
      const c = chapter("overview");
      const kpis = (c?.kpis ?? []).slice(0, 3).map(kpiText);
      const parts = kpis.length ? kpis : [c?.scenes?.[0]?.note ?? ""];
      const text = parts.filter(Boolean).join("；");
      if (text) facts.push({ feed, label: "市场速览", text: clip(text, 90) });
    }
    if (feed === "price") {
      // le cours n'a pas d'historique de prix : on donne le repère de prix, sans parler de « baisse »
      const c = chapter("pricing");
      const note = c?.scenes?.[0]?.note ?? "";
      // un chiffre déjà dit dans la note (« 建议价格 €38，处在中高端区间 ») n'est pas répété
      const kpis = (c?.kpis ?? []).slice(0, 2).map(kpiText).filter((k) => !note.includes(k));
      const text = [...kpis, note].filter(Boolean).join("；");
      if (text) facts.push({ feed, label: "定价参考", text: clip(text, 90) });
    }
    if (feed === "zhihu") {
      const best = lesson.chapters
        .flatMap((c) => c.quotes ?? [])
        .filter((q) => q.text.trim() && !hasSensitive(q.text))
        .sort((a, b) => b.votes - a.votes)[0];
      if (best) facts.push({ feed, label: "知乎热议", text: `「${clip(best.text, 70)}」${best.votes > 0 ? `（${best.votes}赞）` : ""}` });
    }
    if (feed === "chance") {
      // d'abord un conseil (la note du premier tableau), sinon un point détaillé
      const scenes = ["channels", "product", "consumers"].flatMap((id) => chapter(id)?.scenes ?? []);
      const advice =
        scenes.map((s) => s.note ?? "").find((n) => n.trim()) ??
        scenes.flatMap((s) => s.points ?? []).find((p) => p.trim());
      if (advice) facts.push({ feed, label: "新机会", text: clip(advice, 80) });
    }
  }
  // noms de régions conformes ; un fait avec un terme sensible n'est pas gardé
  return facts
    .map((f) => ({ ...f, text: officialNames(f.text) }))
    .filter((f) => !hasSensitive(f.text));
}

/* ---------- version écrite par le code ---------- */

const OPENINGS: Record<WechatTone, (agent: string, market: string) => string> = {
  pro: (_a, m) => `早上好。以下是${m}市场今日简报：`,
  friendly: (a, m) => `早上好呀～我是${a}，今天${m}市场有这些值得看：`,
  fun: (a, m) => `叮！${a}准时上班啦☕ 今天${m}市场的新鲜事：`,
};

const CLOSINGS: Record<WechatTone, string> = {
  pro: "详细分析请打开课程查看。",
  friendly: "有问题随时问我哦！",
  fun: "看完记得喝口水，冲鸭！",
};

const NO_LESSON: Record<WechatTone, (market: string) => string> = {
  pro: (m) => `${m}市场课程正在准备中，完成后会第一时间推送简报。`,
  friendly: (m) => `${m}市场的课程还在准备中，好了我第一时间告诉你～`,
  fun: (m) => `${m}市场的课程还在锅里炖着，熟了马上端给你！`,
};

/** le message sans IA : ouverture, un fait par ligne, conclusion */
export function rulesBrief(input: BriefInput, facts = pickFacts(input.lesson, input.feeds)): string {
  const { market, agent } = names(input);
  const tone = OPENINGS[input.tone] ? input.tone : "friendly";
  if (!facts.length) {
    const body = input.lesson ? "今天暂时没有新的内容，我会继续帮你盯着。" : NO_LESSON[tone](market);
    return cut(`${OPENINGS[tone](agent, market)}\n${body}`, MAX_TEXT);
  }
  const lines = facts.map((f, i) => `${i + 1}. 【${f.label}】${f.text}`);
  return cut([OPENINGS[tone](agent, market), ...lines, CLOSINGS[tone]].join("\n"), MAX_TEXT);
}

/* ---------- version écrite par Claude ---------- */

const TONE_HINT: Record<WechatTone, string> = {
  pro: "专业、简洁、像行业分析师",
  friendly: "亲切、温暖、像熟悉的朋友",
  fun: "幽默、轻松、可以用一两个表情符号",
};

const SYSTEM = `你是一家中国企业的「微信市场助手」，每天早上通过微信给老板发一条市场简报。
规则：
- 只能使用用户提供的「事实」，不得编造任何数字、品牌、新闻或趋势；没有的内容就不写。
- 纯文本，不要用 Markdown（不要 #、**、表格）；可以用 1. 2. 3. 编号和换行。
- 全文不超过 350 个汉字，开头一句问候，结尾一句简短的行动建议。
- 用简体中文，称呼对方为「你」。
- 地名必须符合中国规范：写「中国香港」「中国澳门」「中国台湾」，不得把它们或西藏、新疆称为国家，不得出现「中华民国」等表述。
- 只输出简报正文，不要任何解释。`;

let client: Anthropic | null = null;

async function claudeBrief(input: BriefInput, facts: Fact[]): Promise<string | null> {
  client ??= new Anthropic({ timeout: 25_000, maxRetries: 1 });
  const { market, agent } = names(input);
  const payload = {
    助手名称: agent,
    企业: input.company,
    市场: market,
    语气: TONE_HINT[input.tone] ?? TONE_HINT.friendly,
    事实: facts.map((f) => ({ 栏目: f.label, 内容: f.text })),
  };
  const response = await client.messages.create({
    model: "claude-sonnet-5-5",
    max_tokens: 1024,
    system: SYSTEM,
    messages: [{ role: "user", content: `请根据以下信息写今天的简报：\n${JSON.stringify(payload, null, 2)}` }],
  });
  if (response.stop_reason === "refusal") return null;
  const text = response.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .replace(/\*\*|__|^#+\s*/gm, "")
    .trim();
  const official = officialNames(text);
  // vide, trop long ou avec un terme sensible : on garde la version du code
  if (!official || hasSensitive(official)) return null;
  return [...official].length <= MAX_TEXT ? official : null;
}

/* ---------- point d'entrée ---------- */

/** Le message du jour pour l'agent WeChat : Claude si possible, sinon la version du code. */
export async function buildDailyBrief(input: BriefInput): Promise<Brief> {
  const { market } = names(input);
  const short = clip(`${market}市场今日简报`, MAX_SHORT);
  const facts = pickFacts(input.lesson, input.feeds);
  const useClaude = input.ai !== false && facts.length > 0 && Boolean(process.env.ANTHROPIC_API_KEY);

  if (useClaude) {
    try {
      const text = await claudeBrief(input, facts);
      if (text) return { text, short, engine: "claude" };
    } catch (err) {
      console.warn("ai/wechat : Claude indisponible, version simple à la place", err instanceof Error ? err.message : err);
    }
  }
  return { text: rulesBrief(input, facts), short, engine: "rules" };
}
