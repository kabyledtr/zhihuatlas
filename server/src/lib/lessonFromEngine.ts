// Transforme le résultat du moteur (server/src/lib/engine.ts) en cours vidéo au format `Lesson`
// attendu par le site (web/src/lesson.ts) : cinq chapitres, des scènes, ce que dit 刘看山 et ce qu'il
// montre au tableau. Aucun chiffre n'est inventé : tout vient des discussions lues (comptées par le code)
// et des enseignements vérifiés par l'Evidence Judge. Quand une donnée manque, on le dit simplement.

import type { Insight } from "../../engine/core/index.ts";
import type { EngineRun } from "./engine.js";
import type { ZhihuPreview } from "./zhihuPreview.js";
import type { BriefItem } from "./companyBrief.js";
import { baseRulesFor } from "./baseRules.js";

/* ---------- copie du contrat de web/src/lesson.ts (à déplacer dans shared/types.ts) ---------- */

type Visual =
  | { kind: "bars"; title: string; unit: string; labels: string[]; values: number[]; highlight: number; badge: string }
  | { kind: "hbars"; title: string; unit: string; items: { label: string; value: number; mine?: boolean }[] }
  | { kind: "list"; title: string; items: { title: string; text: string }[] }
  | { kind: "stats"; items: { label: string; value: string; note: string }[] }
  /** l'article étudié : nom exact, photo et caractéristiques (scène « 今天的主角 ») */
  | { kind: "product"; name: string; image: string | null; price: string | null; category: string; specs: string[] };

interface Quote {
  user: string;
  text: string;
  votes: number;
  /** lien vers la discussion d'origine (réponse Zhihu, fil Reddit…), quand on l'a */
  url?: string;
}

/** un 答主 de Zhihu à suivre : ses réponses sur le sujet ont été lues et citées dans le cours */
export interface ZhihuExpert {
  name: string;
  /** total des 赞同 de ses réponses lues */
  votes: number;
  /** sa réponse la plus utile sur le sujet */
  title: string;
  url: string;
}

/** ce que le cours renvoie vers Zhihu (fin du cours) */
export interface ZhihuBlock {
  experts: ZhihuExpert[];
  /** question prête à publier sur Zhihu */
  question: string;
  /** vraies questions Zhihu déjà ouvertes sur ce produit et ce marché, où l'entreprise peut répondre */
  openQuestions: { title: string; url: string }[];
  /** croyances côté Chine confrontées au marché : de quoi afficher « 知乎说 vs 当地实际 » */
  beliefs: { claim: string; verdict: string; reason: string; quote: string | null; author: string | null; votes: number; url: string | null }[];
}

interface Scene {
  title: string;
  lines: string[];
  visual: Visual;
  note: string;
  points: string[];
}

interface Chapter {
  id: "zhihu" | "overview" | "consumers" | "product" | "pricing" | "channels";
  title: string;
  sub: string;
  scenes: Scene[];
  kpis: { label: string; value: string; delta?: string }[];
  quotes: Quote[];
}

/**
 * Preuve d'un chiffre : les avis exacts comptés pour un thème (« 29 位网友提到耐用性 » → ces 29 avis, avec leurs liens).
 * Clé dans `Lesson.proofs` : le libellé du thème tel qu'il s'affiche au tableau (barres « hbars », titres de « list »).
 */
export interface Proof {
  label: string;
  /** nombre de personnes qui en parlent, sur `of` personnes de l'échantillon (soit `percent` %) */
  authors: number;
  of: number;
  percent: number;
  /** part des avis négatifs parmi ceux qui ont un avis (null : trop peu d'avis) */
  negative: number | null;
  posts: { author: string | null; where: string; url: string | null; sentiment: "positive" | "negative" | "neutral" | "mixed"; detail: string | null; text: string }[];
}

export interface Lesson {
  market: string;
  place: string;
  company: string;
  title: string;
  landmark: string;
  chapters: Chapter[];
  /** renvoi vers Zhihu : 答主 à suivre, question à publier, croyances confrontées (null sans données Zhihu) */
  zhihu?: ZhihuBlock | null;
  /** preuves des chiffres, par libellé de thème : la liste des avis comptés (vide si aucun) */
  proofs?: Record<string, Proof>;
  /** l'article étudié (nom exact, photo, prix) : le site l'affiche au tableau ; absent si l'entreprise n'en a choisi aucun */
  item?: { name: string; image: string | null; price: string | null } | null;
  /** « 出海须知 » : règles du marché avec leurs sources (recherche web, PAS la voix des consommateurs) */
  rules?: { topic: string; text: string; action: string; sources: { title: string; url: string }[] }[];
  /** version publique (lib/liteLesson.ts) : écrit par Claude seul, sans le moteur ni données vérifiées */
  lite?: boolean;
}

/* ---------- aides ---------- */

const pct = (x: number) => Math.round(x * 100);
const cut = (s: string, n = 60) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
/** première phrase entière (jusqu'au premier 。；！？), coupée seulement si elle reste trop longue */
const first = (s: string, n = 70) => cut(s.split(/(?<=[。；！？!?;])/)[0]!.replace(/[；;]$/, '。').trim(), n);
const PLATFORM: Record<string, string> = { reddit: "Reddit", quora: "Quora", amazon: "亚马逊买家评价", xiaohongshu: "小红书", zhihu: "知乎", web: "网页",
  mumsnet: "Mumsnet", mse: "MoneySavingExpert", gutefrage: "gutefrage", mydealz: "mydealz", lihkg: "LIHKG 连登", discuss_hk: "香港讨论区" };
/** « 出海 » pour un pays étranger, « 开拓 » pour un marché chinois (ville, 中国香港, 中国澳门) ; fixé à chaque cours */
let GO = "出海";
const SYM: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", HKD: "HK$", MOP: "MOP$", KRW: "₩", CNY: "¥" };
const VERDICT: Record<string, string> = { confirmed: "✓ 得到验证", contradicted: "✗ 与当地情况相反", nuanced: "≈ 部分成立", insufficient: "? 数据不足", not_measured: "· 无法衡量" };

/** au moins `n` éléments de liste, complétés par `fill` si les données manquent */
const atLeast = <T,>(items: T[], n: number, fill: T[]) => [...items, ...fill].slice(0, Math.max(n, items.length));

/** taux approximatifs en yuans pour une unité (fin 2026) : de quoi situer un prix, pas de la comptabilité */
const CNY_PER: Record<string, number> = { CNY: 1, RMB: 1, USD: 7.2, EUR: 7.8, GBP: 9.2, HKD: 0.92, MOP: 0.89, KRW: 0.0052 };
const convert = (value: number, from: string, to: string) => {
  const a = CNY_PER[from.toUpperCase()];
  const b = CNY_PER[to.toUpperCase()];
  return a && b ? Math.round((value * a) / b) : null;
};

export function lessonFromEngine(
  run: EngineRun,
  opts: {
    marketId: string;
    place: string;
    company: string;
    /** prix affichés sur le site de l'entreprise (companyBrief.ts), placés à côté des prix du marché */
    myPrices?: { name: string; price: number; currency: string }[];
    /** produit de l'entreprise tel qu'on le nomme au tableau (sinon le produit étudié par le moteur) */
    product?: string;
    /** logiciel ou service en formules : pas d'emballage, on parle de fonctions et de formules */
    software?: boolean;
    /** l'article choisi par l'entreprise : nommé exactement et montré en photo dans le cours */
    item?: BriefItem | null;
  },
): Lesson {
  GO = run.market.domestic ? "开拓" : "出海";
  const { analysis, aspects } = run;
  const { aggregates: agg, insights } = analysis;
  const place = opts.place;
  const brand = opts.company || "你的品牌";
  const label = (id: string | null) => aspects.find((a) => a.id === id)?.label ?? id ?? "其他";
  const byId = new Map(run.evidence.map((e) => [e.id, e]));
  const of = (...types: Insight["type"][]) => insights.filter((i) => types.includes(i.type));

  /** citation vérifiée d'un enseignement, avec l'auteur et les votes de la discussion d'origine */
  const quoteOf = (i: Insight): Quote | null => {
    const text = i.quoteZh ?? i.quote;
    if (!text) return null;
    const e = i.quoteEvidenceId ? byId.get(i.quoteEvidenceId) : undefined;
    const where = e ? `${PLATFORM[e.platform] ?? e.platform}${e.community ? ` · ${e.community}` : ""}` : "网友";
    return { user: e?.author ? `${e.author}（${where}）` : where, text, votes: Math.max(0, Math.round(e?.engagement.score ?? 0)), ...(e?.url ? { url: e.url } : {}) };
  };
  const quotesOf = (list: Insight[], n = 3) => list.map(quoteOf).filter((q): q is Quote => !!q).slice(0, n);
  const allQuotes = quotesOf(insights, 12);
  const quotesFor = (list: Insight[]) => {
    const q = quotesOf(list);
    return q.length ? q : allQuotes.slice(0, 2);
  };
  const item = (i: Insight) => ({ title: i.aspect ? label(i.aspect) : cut(i.statementZh, 12), text: i.statementZh });

  /* 1. vue d'ensemble : ce qu'on a lu, de quoi on parle */
  const s = agg.sample;
  const platforms = Object.entries(s.platforms)
    .filter(([, n]) => (n ?? 0) > 0)
    .map(([p]) => PLATFORM[p] ?? p);
  const topAspects = agg.aspects.slice(0, 6);
  const top = topAspects[0];
  const zhihuCount = run.zhihu.length;

  /* 2. consommateurs : attentes, usages, plaintes */
  const wants = of("expectation", "usage");
  const complaints = agg.aspects.filter((a) => a.opinions >= 3).sort((a, b) => b.negativeShare - a.negativeShare).slice(0, 5);
  const worst = complaints[0];

  /* 3. produit : objections et actions */
  const objections = of("objection");
  const fixes = (objections.length ? objections : insights).slice(0, 3).map((i) => ({ title: i.aspect ? label(i.aspect) : cut(i.statementZh, 12), text: first(i.actionZh, 90) }));
  const cc = analysis.crosscheck;
  const blind = cc?.blindSpots.slice(0, 3) ?? [];

  /* 4. prix */
  // moins de 3 prix cités : pas de fourchette (un seul prix ferait un graphique de 5 barres identiques)
  const topPrice = [...agg.prices].filter((p) => p.count >= 3).sort((a, b) => b.count - a.count)[0];
  const price = topPrice && { ...topPrice, min: Math.round(topPrice.min), p25: Math.round(topPrice.p25), median: Math.round(topPrice.median), p75: Math.round(topPrice.p75), max: Math.round(topPrice.max) };
  const sym = price ? (SYM[price.currency] ?? `${price.currency} `) : "";
  const priceInsights = of("price");
  // ses propres prix, convertis dans la monnaie du marché (deux au plus sur le tableau)
  const mine = price
    ? (opts.myPrices ?? [])
        .map((p) => ({ ...p, local: convert(p.price, p.currency, price.currency) }))
        .filter((p): p is typeof p & { local: number } => p.local != null && p.local > 0)
    : [];
  const myBars = mine.slice(0, 2).map((p) => ({ label: `你们·${cut(p.name, 8)}`, value: p.local, mine: true }));
  const myPoints = mine.map(
    (p) =>
      `你们的「${p.name}」官网售价 ${SYM[p.currency.toUpperCase()] ?? `${p.currency} `}${p.price}${p.currency.toUpperCase() === price?.currency.toUpperCase() ? "" : `，约合 ${sym}${p.local}`}${price ? `（当地网友提到的中位数 ${sym}${price.median}）` : ""}。`,
  );

  /* 5. concurrence et plan */
  // « FlexiSpot » et « Flexispot » : la même marque écrite autrement, comptée une seule fois
  const merged = new Map<string, (typeof agg.brands)[number]>();
  for (const b of agg.brands) {
    const k = b.brand.toLowerCase().replace(/[\s\-_.]/g, "");
    const prev = merged.get(k);
    merged.set(
      k,
      prev
        ? { ...prev, info: prev.info ?? b.info, mentions: prev.mentions + b.mentions, negative: prev.negative + b.negative }
        : b,
    );
  }
  const brands = [...merged.values()].sort((a, b) => b.mentions - a.mentions).slice(0, 6);
  const chinese = brands.filter((b) => b.info?.relation?.startsWith("chinese"));
  const beliefs = cc?.beliefs.filter((b) => b.verdict !== "not_measured").slice(0, 4) ?? [];
  const actions = insights.filter((i) => i.confidence !== "low").slice(0, 3);
  // règles trouvées pour ce produit d'abord, puis le socle du pays (obligations de base) qu'elles ne couvrent pas
  const found = run.rules ?? [];
  const rules = [...found, ...baseRulesFor(run.market.id, found).map((r) => ({ topic: r.topic, textZh: r.textZh, actionZh: r.actionZh, sources: r.sources }))];
  // la première règle de chaque thème (douane, normes du produit, étiquettes, publicité…) : c'est elle que le tableau montre
  const ruleHeads = rules.filter((r, k) => rules.findIndex((x) => x.topic === r.topic) === k);
  const plan = atLeast(
    actions.map((i, k) => ({ title: `第 ${k * 3 + 1}–${k * 3 + 3} 个月`, text: first(i.actionZh, 90) })),
    3,
    [
      { title: "第 1–3 个月", text: `先在${place}线上小批量试水，验证需求。` },
      { title: "第 4–6 个月", text: "根据用户评价改进产品和详情页。" },
      { title: "第 7–12 个月", text: "评估线下或本地合作伙伴，扩大投入。" },
    ],
  ).slice(0, 3);

  const studied = opts.item ?? null;
  const itemPrice = studied?.price != null && studied.price > 0 && studied.currency ? `${SYM[studied.currency.toUpperCase()] ?? `${studied.currency} `}${studied.price}` : null;
  const category = opts.product ?? run.productZh ?? run.product;
  const itemScene: Scene[] = studied
    ? [
        {
          title: "今天的主角",
          lines: [
            `先认识今天的主角：${brand}的「${studied.name}」${itemPrice ? `，官网售价 ${itemPrice}` : ""}。`,
            `接下来${place}网友说的每一点，我都会落到「${studied.name}」身上。`,
          ],
          visual: { kind: "product", name: studied.name, image: studied.image, price: itemPrice, category, specs: studied.specs },
          note: `研究对象：「${studied.name}」`,
          points: [`产品：${studied.name}（${category}）`, ...(itemPrice ? [`官网售价：${itemPrice}`] : []), ...studied.specs.map((x) => `参数：${x}`)],
        },
      ]
    : [];

  const chapters: Chapter[] = [
    {
      id: "overview",
      title: "市场概况",
      sub: `我们读了${place}网友的真实讨论，先看大家在聊什么。`,
      scenes: [
        {
          title: "我们读了什么",
          lines: [
            `大家好，我是刘看山，今天带你看懂${place}消费者怎么谈论「${studied?.name ?? run.product}」这类产品。`,
            `我读了${platforms.join("、") || "网上"}上 ${s.threads} 个讨论串、${s.authors} 位网友的 ${s.items} 条发言${zhihuCount ? `，还对照了知乎上的 ${zhihuCount} 条中文讨论` : ""}。`,
          ],
          visual: {
            kind: "stats",
            items: [
              { label: "读过的发言", value: String(s.items), note: platforms.join(" · ") || "网络讨论" },
              { label: "讨论串", value: String(s.threads), note: "独立的讨论" },
              { label: "网友", value: String(s.authors), note: `其中 ${s.owners} 位真正用过` },
            ],
          },
          note: `结论来自 ${s.items} 条真实发言，不是估算。`,
          points: [
            `数据来源：${platforms.join("、") || "网络讨论"}${zhihuCount ? `，以及知乎 ${zhihuCount} 条` : ""}。`,
            `${s.owners} 位网友明确说自己用过这类产品。`,
            ...(analysis.coverageNoteZh ? [`局限：${analysis.coverageNoteZh}`] : []),
          ],
        },
        ...itemScene,
        {
          title: "大家最常聊的话题",
          lines: top
            ? [`讨论最多的是「${label(top.aspect)}」，${pct(top.prevalence)}% 的网友都提到了。`, `其次是${topAspects.slice(1, 3).map((a) => `「${label(a.aspect)}」`).join("和") || "其他话题"}。`]
            : ["这次能读到的讨论还不多，话题还看不出明显的集中。"],
          visual: { kind: "hbars", title: "话题提及率（% 网友）", unit: "%", items: topAspects.map((a) => ({ label: label(a.aspect), value: pct(a.prevalence) })) },
          note: top ? `${pct(top.prevalence)}% 的网友谈到「${label(top.aspect)}」。` : "讨论量有限，结论仅供参考。",
          points: topAspects.map((a) => `${label(a.aspect)}：${pct(a.prevalence)}% 的网友提到，${pct(a.negativeShare)}% 的意见是负面的。`),
        },
      ],
      kpis: [
        { label: "读过的发言", value: String(s.items) },
        { label: "讨论串", value: String(s.threads) },
        { label: "最热话题", value: top ? label(top.aspect) : "—" },
        { label: "提炼结论", value: `${insights.length} 条` },
      ],
      quotes: allQuotes.slice(0, 2),
    },
    {
      id: "consumers",
      title: "消费者洞察",
      sub: `${place}的买家想要什么、又在抱怨什么。`,
      scenes: [
        {
          title: "他们想要什么",
          lines: wants.length
            ? [`先说期待：${first(wants[0]!.statementZh)}`, ...(wants[1] ? [`还有：${first(wants[1].statementZh)}`] : [])]
            : [`${place}网友对这类产品的期待还没有形成明显的共识。`],
          visual: { kind: "list", title: "买家的期待", items: atLeast(wants.slice(0, 3).map(item), 1, [{ title: "暂无明显共识", text: "讨论较少，建议上线后收集真实评价。" }]) },
          note: wants[0] ? first(wants[0].actionZh) : "先小规模测试，收集真实反馈。",
          points: wants.map((i) => `${i.statementZh}（${i.evidenceIds.length} 条发言支持）`),
        },
        {
          title: "最常见的抱怨",
          lines: worst
            ? [`再看抱怨：谈到「${label(worst.aspect)}」的意见里，${pct(worst.negativeShare)}% 是负面的。`, "这就是你的机会：把别人做不好的地方做好。"]
            : ["负面意见不多，或者还不够集中，暂时看不出主要痛点。"],
          visual: { kind: "hbars", title: "负面意见占比（%）", unit: "%", items: complaints.map((a) => ({ label: label(a.aspect), value: pct(a.negativeShare) })) },
          note: worst ? `「${label(worst.aspect)}」是最大的痛点。` : "暂无集中的痛点。",
          points: complaints.map((a) => `${label(a.aspect)}：${a.opinions} 条有态度的意见中 ${pct(a.negativeShare)}% 负面${a.topDetails[0] ? `，常见问题是「${a.topDetails[0].detail}」` : ""}。`),
        },
      ],
      kpis: [
        { label: "最大痛点", value: worst ? label(worst.aspect) : "—" },
        { label: "负面占比", value: worst ? `${pct(worst.negativeShare)}%` : "—" },
        { label: "真实用户", value: String(s.owners) },
        { label: "主要期待", value: wants[0]?.aspect ? label(wants[0].aspect) : "—" },
      ],
      quotes: quotesFor([...wants, ...objections]),
    },
    {
      id: "product",
      title: opts.software ? "产品与功能" : "产品与包装",
      sub: opts.software ? "根据当地用户的抱怨和期待，先改这几个功能和方案。" : "根据当地人的抱怨和期待，先改这几件事。",
      scenes: [
        {
          title: "三条产品建议",
          lines: ["产品方面，根据网友的真实反馈，我建议你先做这几件事。", fixes.map((f, k) => `第${["一", "二", "三"][k]}，${first(f.text, 40)}`).join("；") || "先收集更多用户反馈。"],
          visual: { kind: "list", title: "产品建议", items: atLeast(fixes, 1, [{ title: "收集反馈", text: "上线后主动收集评价，再决定改哪里。" }]) },
          note: fixes[0] ? first(fixes[0].text) : "先收集真实反馈。",
          points: objections.map((i) => `${i.statementZh} → ${i.actionZh}`),
        },
        ...(blind.length
          ? [
              {
                title: "国内很少有人提的盲点",
                lines: [`有些事在${place}很重要，但知乎上几乎没人讨论：${blind.map((b) => `「${b.label}」`).join("、")}。`, `${GO}前一定要提前准备。`],
                visual: { kind: "list" as const, title: `${GO}盲点`, items: blind.map((b) => ({ title: b.label, text: b.reasonZh })) },
                note: "这些是国内经验里容易忽略的地方。",
                points: blind.map((b) => `${b.label}：${b.reasonZh}`),
              },
            ]
          : []),
      ],
      kpis: [
        { label: "建议优先级", value: fixes[0]?.title ?? "—" },
        { label: "反对意见", value: `${objections.length} 条` },
        { label: `${GO}盲点`, value: `${blind.length} 个` },
        { label: "结论可信度", value: insights.filter((i) => i.confidence === "high").length ? "高" : "中" },
      ],
      quotes: quotesFor(objections),
    },
    {
      id: "pricing",
      title: "定价策略",
      sub: `看看${place}网友实际花了多少钱。`,
      scenes: [
        {
          title: "网友提到的价格",
          lines: price
            ? [`网友提到的价格，一半落在 ${sym}${price.p25} 到 ${sym}${price.p75} 之间，中位数是 ${sym}${price.median}。`, priceInsights[0] ? first(priceInsights[0].statementZh) : "建议先定在中位数附近，再根据反馈调整。"]
            : ["这次讨论里提到具体价格的网友还不多，价格要靠上线后测试。"],
          visual: price
            ? {
                kind: "hbars",
                title: `网友提到的价格（${price.currency}，${price.count} 条）`,
                unit: sym,
                items: [
                  { label: "最低", value: price.min },
                  { label: "较低（25%）", value: price.p25 },
                  { label: "中位数", value: price.median, mine: !myBars.length },
                  { label: "较高（75%）", value: price.p75 },
                  { label: "最高", value: price.max },
                  ...myBars,
                ].sort((a, b) => a.value - b.value),
              }
            : { kind: "list", title: "价格", items: [{ title: "数据不足", text: "提到具体价格的发言太少，建议上线后做价格测试。" }] },
          note: price ? `参考价格：${sym}${price.median} 左右（${price.count} 条提及）。` : "价格数据不足。",
          points: [...myPoints, ...priceInsights.map((i) => `${i.statementZh} → ${i.actionZh}`), ...(price ? [`主流区间 ${sym}${price.p25}–${sym}${price.p75}。`] : [])],
        },
      ],
      kpis: [
        { label: "主流价格", value: price ? `${sym}${price.p25}–${price.p75}` : "—" },
        { label: "建议价格", value: price ? `${sym}${price.median}` : "待测试" },
        { label: "价格样本", value: price ? `${price.count} 条` : "0" },
        { label: "价格相关结论", value: `${priceInsights.length} 条` },
      ],
      quotes: quotesFor(priceInsights),
    },
    {
      id: "channels",
      title: "竞争与落地",
      sub: "谁是对手，国内的经验在当地还管不管用，怎么一步步做。",
      scenes: [
        {
          title: "大家在比较哪些品牌",
          lines: brands.length
            ? [`网友最常提到的品牌是 ${brands.slice(0, 3).map((b) => b.brand).join("、")}。`, chinese.length ? `其中 ${chinese.map((b) => b.brand).join("、")} 和中国有关（中国品牌、中资收购或中国背景），说明中国企业在这里站得住脚。` : "目前讨论里中国品牌还不多，这是空位也是挑战。"]
            : ["讨论里还没有特别突出的品牌，竞争格局比较分散。"],
          visual: { kind: "hbars", title: "品牌被提及次数（次）", unit: "", items: brands.map((b) => ({ label: b.brand, value: b.mentions, mine: b.info?.relation?.startsWith("chinese") })) },
          note: brands[0] ? `${brands[0].brand} 被提到最多（${brands[0].mentions} 次）。` : "竞争格局分散。",
          points: [
            ...brands.map((b) => `${b.brand}：${b.mentions} 次提及，${b.negative} 次负面${b.info?.owner ? `（${b.info.owner}）` : ""}。`),
            ...beliefs.map((b) => `国内的看法「${b.claimZh}」：${VERDICT[b.verdict] ?? b.verdict}。${b.reasonZh}`),
          ],
        },
        ...(rules.length
          ? [
              {
                title: `${GO}须知`,
                lines: [
                  `除了消费者怎么说，${GO}${place}还有几条硬规则要提前知道。`,
                  `这部分来自公开资料，不是网友原声：${ruleHeads.slice(0, 2).map((r) => first(r.textZh, 50)).join("；")}`,
                ],
                visual: { kind: "list" as const, title: `${GO}须知（公开资料）`, items: ruleHeads.slice(0, 4).map((r) => ({ title: r.topic, text: first(r.actionZh, 90) })) },
                note: "规则会变，上线前请再核对来源。",
                points: rules.map((r) => `${r.topic}：${r.textZh} → ${r.actionZh}（来源：${r.sources.map((x) => x.url).join("、")}）`),
              },
            ]
          : []),
        {
          title: "一年落地计划",
          lines: ["最后是行动计划，每一步都来自网友的真实反馈。", `好啦，这就是${place}市场的速览，祝${brand}${GO}顺利！`],
          visual: { kind: "list", title: "一年落地计划", items: plan },
          note: "先小规模验证，再扩大投入。",
          points: insights.map((i) => `${i.actionZh}（可信度：${{ high: "高", medium: "中", low: "低" }[i.confidence]}）`),
        },
      ],
      kpis: [
        { label: "最常提到", value: brands[0]?.brand ?? "—" },
        { label: "与中国有关的品牌", value: `${chinese.length} 个` },
        { label: "国内看法被验证", value: `${beliefs.filter((b) => b.verdict === "confirmed").length}/${beliefs.length}` },
        { label: "本次分析成本", value: `$${run.costUsd.toFixed(2)}` },
      ],
      quotes: quotesFor(of("competitor", "brand_perception")),
    },
  ];

  const zhihu = zhihuPart(run, { place, brand, product: run.productZh ?? opts.product ?? run.product, blind, item: studied?.name ?? null, sampleAuthors: s.authors });
  if (zhihu) {
    chapters.unshift(zhihu.chapter);
    // Liu a déjà dit bonjour dans le chapitre Zhihu : le chapitre suivant enchaîne
    const intro = chapters.find((x) => x.id === "overview")?.scenes[0];
    if (intro) intro.lines[0] = `现在来到${place}，看看当地消费者自己怎么谈论「${studied?.name ?? opts.product ?? run.product}」这类产品。`;
    // chaque chapitre confronte une croyance de Zhihu à ce que disent les consommateurs sur place
    for (const [id, scene] of zhihu.versus) {
      const c = chapters.find((x) => x.id === id);
      if (c) c.scenes.splice(Math.min(1, c.scenes.length), 0, scene);
    }
    const end = chapters.find((x) => x.id === "channels");
    end?.scenes.push(zhihu.closing);
  }

  // chaque chiffre « x % des网友 » renvoie aux avis exacts qui ont été comptés
  const proofs: Record<string, Proof> = {};
  for (const a of agg.aspects) {
    const posts = a.evidenceIds
      .map((id): Proof["posts"][number] | null => {
        const e = byId.get(id);
        if (!e) return null;
        const tag = analysis.annotations[id]?.aspects.find((x) => x.aspect === a.aspect);
        return {
          author: e.author,
          where: `${PLATFORM[e.platform] ?? e.platform}${e.community ? ` · ${e.community}` : ""}`,
          url: e.url ?? null,
          sentiment: tag?.sentiment ?? "neutral",
          detail: tag?.detail ?? null,
          text: cut((e.excerptZh ?? e.excerpt ?? e.title ?? "").replace(/\s+/g, " ").trim(), 280),
        };
      })
      .filter((p): p is Proof["posts"][number] => !!p);
    if (posts.length) proofs[label(a.aspect)] = { label: label(a.aspect), authors: a.authors, of: s.authors, percent: pct(a.prevalence), negative: a.opinions >= 3 ? pct(a.negativeShare) : null, posts };
  }

  return { market: opts.marketId, place, company: brand, title: `${place}市场速览`, landmark: opts.marketId, chapters, zhihu: zhihu?.block ?? null, proofs,
    item: studied ? { name: studied.name, image: studied.image, price: itemPrice } : null,
    rules: rules.map((r) => ({ topic: r.topic, text: r.textZh, action: r.actionZh, sources: r.sources })) };
}

/* ---------- Zhihu : ouverture, « 知乎说 vs 当地实际 » dans chaque chapitre, renvoi vers Zhihu à la fin ---------- */

type Belief = NonNullable<EngineRun["analysis"]["crosscheck"]>["beliefs"][number];

/** le plus instructif d'abord : une croyance contredite apprend plus qu'une croyance confirmée */
const VERDICT_RANK: Record<string, number> = { contradicted: 0, nuanced: 1, confirmed: 2, insufficient: 3 };
const SHORT_VERDICT: Record<string, string> = { confirmed: "✓ 说对了", contradicted: "✗ 说反了", nuanced: "≈ 说对一半", insufficient: "? 还看不出" };

/** chapitre où la croyance se discute : prix → 定价, plainte → 产品, marque/concurrents → 竞争, le reste → 消费者 */
function chapterOf(b: Belief): Chapter["id"] {
  const label = `${b.aspectLabel ?? ""} ${b.aspect}`;
  if (/价|price|cost/i.test(label)) return "pricing";
  if (/品牌|brand|竞争|渠道|channel/i.test(label)) return "channels";
  if (b.kind === "complaint") return "product";
  return "consumers";
}

function zhihuPart(
  run: EngineRun,
  ctx: { place: string; brand: string; product: string; blind: { label: string }[]; item: string | null; sampleAuthors: number },
): { chapter: Chapter; versus: [Chapter["id"], Scene][]; closing: Scene; block: ZhihuBlock } | null {
  const cc = run.analysis.crosscheck;
  const zh = run.zhihu;
  if (!zh.length || !cc?.beliefs.length) return null;
  const byId = new Map(run.evidence.map((e) => [e.id, e]));
  const anon = (a: string | null | undefined) => !a || /匿名|知乎用户|anonymous/i.test(a);

  const beliefs = cc.beliefs
    .filter((b) => b.verdict !== "not_measured")
    .sort((a, b) => (VERDICT_RANK[a.verdict] ?? 9) - (VERDICT_RANK[b.verdict] ?? 9));
  const source = (b: Belief) => (b.quoteEvidenceId ? byId.get(b.quoteEvidenceId) : undefined);
  const said = (b: Belief) => {
    const e = source(b);
    return {
      claim: b.claimZh,
      verdict: VERDICT[b.verdict] ?? b.verdict,
      reason: b.reasonZh,
      quote: b.quote,
      author: e && !anon(e.author) ? e.author! : null,
      votes: Math.max(0, Math.round(e?.engagement.score ?? 0)),
      url: e?.url ?? null,
    };
  };
  const all = beliefs.map(said);

  // 答主 à suivre : d'abord ceux qui ont nourri les croyances vérifiées (ils parlent vraiment de ce produit dans ce
  // marché), puis par 赞同. Exclus : anonymes, comptes de marque ou de média, articles de classement (« 十大 », « 排名 »…)
  const cited = new Set(beliefs.flatMap((b) => [...b.evidenceIds, ...(b.quoteEvidenceId ? [b.quoteEvidenceId] : [])]));
  const listicle = /十大|排名|排行|榜|盘点|推荐|汇总|合集|攻略大全|测评/;
  const brandish = /官方|旗舰|品牌|科技|公司|传媒|资讯|研究院|观察|Book$|Inc|Ltd/i;
  const authors = new Map<string, { votes: number; cites: number; best: (typeof zh)[number] }>();
  for (const e of zh) {
    if (anon(e.author) || !e.url || brandish.test(e.author!)) continue;
    const a = authors.get(e.author!) ?? { votes: 0, cites: 0, best: e };
    if (cited.has(e.id)) a.cites += 1;
    if (!listicle.test(e.title ?? "")) {
      a.votes += Math.max(0, e.engagement.score ?? 0);
      const better = Number(cited.has(e.id)) - Number(cited.has(a.best.id)) || (e.engagement.score ?? 0) - (a.best.engagement.score ?? 0);
      if (better > 0 || listicle.test(a.best.title ?? "")) a.best = e;
    }
    authors.set(e.author!, a);
  }
  const experts: ZhihuExpert[] = [...authors.entries()]
    .filter(([, a]) => a.cites > 0 || (!listicle.test(a.best.title ?? "") && a.votes >= 10))
    .sort((a, b) => b[1].cites - a[1].cites || b[1].votes - a[1].votes)
    .slice(0, 3)
    .map(([name, a]) => ({ name, votes: Math.round(a.votes), title: cut(a.best.title ?? a.best.excerpt, 30), url: a.best.url! }));

  // citations de Zhihu, avec auteur, 赞同 et lien
  const quotes: Quote[] = all
    .filter((b) => b.quote)
    .slice(0, 4)
    .map((b) => ({ user: `${b.author ?? "知乎网友"}（知乎）`, text: b.quote!, votes: b.votes, ...(b.url ? { url: b.url } : {}) }));

  const count = (v: string) => beliefs.filter((b) => b.verdict === v).length;
  // les croyances dont on connaît le 答主 d'abord (à verdict égal, l'ordre reste celui des verdicts)
  const top = [...all].sort((a, b) => Number(!a.author) - Number(!b.author)).slice(0, 4);
  const lead = all.find((b) => b.quote && b.author) ?? all.find((b) => b.quote);

  const chapter: Chapter = {
    id: "zhihu",
    title: "知乎上怎么说",
    sub: GO === "出海" ? `出海前，先听听知乎上的中国卖家和网友怎么看${ctx.place}市场。` : `进入${ctx.place}之前，先听听知乎上的答主和同行怎么看${ctx.place}市场。`,
    scenes: [
      {
        title: "知乎上的看法",
        lines: [
          GO === "出海" ? `大家好，我是刘看山。出发去${ctx.place}之前，我们先回知乎看看。` : `大家好，我是刘看山。进入${ctx.place}市场之前，我们先回知乎看看。`,
          ...(ctx.item ? [`今天的主角是${ctx.brand}的「${ctx.item}」。`] : []),
          `我读了知乎上 ${zh.length} 条关于「${ctx.product}」${GO === "出海" ? `出海${ctx.place}` : `在${ctx.place}市场`}的讨论，整理出 ${beliefs.length} 个大家常说的看法。`,
          ...(lead?.quote ? [`比如${lead.author ? `答主「${lead.author}」` : "有位答主"}说：「${cut(lead.quote, 40)}」`] : []),
        ],
        visual: { kind: "list", title: "知乎上大家常说", items: top.map((b) => ({ title: b.author ? `${b.author}${b.votes ? ` · ${b.votes} 赞同` : ""}` : "知乎网友", text: cut(b.claim, 50) })) },
        note: `${beliefs.length} 个看法，接下来一个个拿到${ctx.place}去验证。`,
        points: all.map((b) => `${b.claim}${b.quote ? `（原话：「${b.quote}」${b.author ? `——${b.author}` : ""}${b.votes ? `，${b.votes} 赞同` : ""}）` : ""}`),
      },
      {
        title: "拿到当地验证",
        lines: [
          `这些看法在${ctx.place}到底对不对？我拿当地网友的真实讨论一条条核对了。`,
          `${count("confirmed")} 个说对了，${count("nuanced")} 个只对一半，${count("contradicted")} 个说反了。`,
        ],
        visual: {
          kind: "stats",
          items: [
            { label: "说对了", value: String(count("confirmed")), note: "当地讨论证实" },
            { label: "只对一半", value: String(count("nuanced")), note: "有人提，但不是重点" },
            { label: "说反了 / 看不出", value: String(count("contradicted") + count("insufficient")), note: "要小心照搬" },
          ],
        },
        note: "知乎的经验是起点，当地人的声音是检验。",
        points: all.map((b) => `${b.claim} → ${b.verdict}：${b.reason}`),
      },
    ],
    kpis: [
      { label: "知乎讨论", value: `${zh.length} 条` },
      { label: "常见看法", value: `${beliefs.length} 个` },
      { label: "说对了", value: `${count("confirmed")} 个` },
      { label: "知乎没人提的盲点", value: `${ctx.blind.length} 个` },
    ],
    quotes,
  };

  // une scène « 知乎说 vs 当地实际 » par chapitre, avec la croyance la plus instructive de ce chapitre
  const versus: [Chapter["id"], Scene][] = [];
  const used = new Set<Chapter["id"]>();
  for (const b of beliefs) {
    const id = chapterOf(b);
    if (used.has(id) || b.verdict === "insufficient") continue;
    used.add(id);
    const s = said(b);
    // la phrase d'un vrai client du marché (traduite quand on l'a), la plus parlante d'abord
    const local = b.marketEvidenceIds
      .map((x) => byId.get(x))
      .filter((e): e is NonNullable<typeof e> => !!(e?.excerptZh || e?.excerpt))
      // traduite d'abord, puis une vraie phrase (« NUL! » n'apprend rien), puis la plus appréciée
      .sort(
        (x, y) =>
          Number(!!y.excerptZh) - Number(!!x.excerptZh) ||
          Number((y.excerptZh || y.excerpt).length >= 25) - Number((x.excerptZh || x.excerpt).length >= 25) ||
          (y.engagement.score ?? 0) - (x.engagement.score ?? 0),
      )[0];
    const localText = local ? first((local.excerptZh || local.excerpt).replace(/\s+/g, " "), 80) : null;
    const share = b.market && ctx.sampleAuthors ? `${pct(b.market.prevalence)}% 的当地网友提到（${b.market.authors}/${ctx.sampleAuthors} 位）` : null;
    versus.push([
      id,
      {
        title: "知乎说 vs 当地实际",
        lines: [
          s.quote ? `知乎上${s.author ? `答主「${s.author}」` : "有位答主"}说：「${cut(s.quote, 40)}」` : `知乎上很多人认为：${cut(s.claim, 40)}`,
          `到了${ctx.place}，结果是${SHORT_VERDICT[b.verdict] ?? s.verdict}。${first(b.reasonZh, 50)}`,
          ...(localText ? [`一位当地网友是这么说的：「${cut(localText, 40)}」`] : []),
        ],
        visual: {
          kind: "list",
          title: "知乎说 vs 当地实际",
          items: [
            { title: "知乎上的看法", text: cut(s.claim, 60) },
            { title: `${ctx.place}的实际情况`, text: `${s.verdict}。${cut(b.reasonZh, 50)}` },
            ...(s.quote ? [{ title: "知乎原话", text: cut(s.quote, 60) }] : []),
            ...(localText && local ? [{ title: `当地网友原话·${PLATFORM[local.platform] ?? local.platform}`, text: localText }] : []),
            ...(share ? [{ title: "当地提到比例", text: share }] : []),
          ],
        },
        note: SHORT_VERDICT[b.verdict] ?? s.verdict,
        points: [
          `知乎：${s.claim}${s.quote ? `（「${s.quote}」${s.author ? `——${s.author}` : ""}）` : ""}`,
          `${ctx.place}：${s.verdict}，${b.reasonZh}`,
          ...(local ? [`当地网友原话：「${cut(local.excerpt, 120)}」（${PLATFORM[local.platform] ?? local.platform}）`] : []),
        ],
      },
    ]);
  }

  // fin du cours : retourner sur Zhihu (vraies questions ouvertes, puis une question prête à publier)
  const open = run.openQuestions ?? [];
  const gap = ctx.blind[0]?.label ?? beliefs.find((b) => b.verdict === "contradicted")?.aspectLabel ?? null;
  const question = `我们是做${ctx.product.replace(/\s*[/／]\s*/g, "和")}的${ctx.brand}，准备进入${ctx.place}市场。${gap ? `当地消费者很在意「${gap}」，知乎上却很少有人聊，` : ""}有做过${ctx.place}市场的朋友能分享一下经验吗？`;
  const closing: Scene = {
    title: "回到知乎继续聊",
    lines: [
      experts.length
        ? `最后，别忘了回知乎。这几位答主对这个话题最有经验，值得关注。`
        : `最后，别忘了回知乎，那里有很多做过${GO === "出海" ? "出海" : `${ctx.place}市场`}的前辈。`,
      open.length
        ? `知乎上已经有人在问相关的问题，你可以直接去回答，让潜在客户认识你；也可以发我帮你写好的问题。`
        : `我也帮你写好了一个问题，可以直接发到知乎，问问做过${ctx.place}市场的朋友。`,
    ],
    visual: {
      kind: "list",
      title: "回到知乎",
      items: [
        ...experts.map((x) => ({ title: `关注 ${x.name}`, text: `${x.votes >= 10 ? `${x.votes} 赞同 · ` : ""}${x.title}` })),
        ...open.slice(0, 2).map((q) => ({ title: "去回答", text: cut(q.title, 60) })),
        { title: "发个问题", text: cut(question, 60) },
      ],
    },
    note: `知乎上的经验 + 当地的声音 = 更稳的${GO}。`,
    points: [
      ...experts.map((x) => `${x.name}：${x.title}（${x.url}）`),
      ...open.map((q) => `可以去回答的知乎问题：${q.title}（${q.url}）`),
      `可以发到知乎的问题：${question}`,
    ],
  };

  return { chapter, versus, closing, block: { experts, question, openQuestions: open, beliefs: all } };
}

/* ---------- aperçu : le chapitre Zhihu publié avant la fin du moteur ---------- */

/**
 * Cours partiel (un chapitre « 知乎上怎么说 », une scène) publié dès l'aperçu Zhihu : le site peut le jouer pendant
 * que le moteur lit encore les consommateurs du marché. `mergePreview` le garde ensuite tel quel dans le cours final.
 */
export function previewLesson(p: ZhihuPreview, opts: { marketId: string; place: string; company: string; product: string; domestic: boolean; item?: string | null }): Lesson {
  GO = opts.domestic ? "开拓" : "出海";
  const { place, product } = opts;
  const lead = p.claims.find((c) => c.quote && c.author) ?? p.claims.find((c) => c.quote);
  const scene: Scene = {
    title: "知乎上的看法",
    lines: [
      GO === "出海" ? `大家好，我是刘看山。出发去${place}之前，我们先回知乎看看。` : `大家好，我是刘看山。进入${place}市场之前，我们先回知乎看看。`,
      ...(opts.item ? [`今天的主角是${opts.company || "你们"}的「${opts.item}」。`] : []),
      `我读了知乎上 ${p.count} 条关于「${product}」${GO === "出海" ? `出海${place}` : `在${place}市场`}的讨论，大家最常说的有 ${p.claims.length} 点。`,
      ...(lead?.quote ? [`比如${lead.author ? `答主「${lead.author}」` : "有位答主"}说：「${cut(lead.quote, 40)}」`] : []),
      `这些看法在${place}到底对不对？接下来我们去听听当地网友的真实讨论。`,
    ],
    visual: {
      kind: "list",
      title: "知乎上大家常说",
      // une remarque sans citation (souvent le moteur qui parle de ses propres sources) n'est pas un avis d'internaute :
      // la carte ne montre que les avis avec une vraie citation Zhihu (tous, s'il n'y en a aucune)
      items: (p.claims.some((c) => c.quote) ? p.claims.filter((c) => c.quote) : p.claims).slice(0, 4).map((c) => ({ title: c.author ? `${c.author}${c.votes ? ` · ${c.votes} 赞同` : ""}` : "知乎网友", text: cut(c.claim, 50) })),
    },
    note: `${p.claims.length} 个看法，接下来一个个拿到${place}去验证。`,
    points: p.claims.map((c) => `${c.claim}${c.quote ? `（原话：「${c.quote}」${c.author ? `——${c.author}` : ""}${c.votes ? `，${c.votes} 赞同` : ""}）` : ""}`),
  };
  return {
    market: opts.marketId,
    place,
    company: opts.company || "你的品牌",
    title: `${place}市场速览`,
    landmark: opts.marketId,
    chapters: [
      {
        id: "zhihu",
        title: "知乎上怎么说",
        sub: GO === "出海" ? `出海前，先听听知乎上的中国卖家和网友怎么看${place}市场。` : `进入${place}之前，先听听知乎上的答主和同行怎么看${place}市场。`,
        scenes: [scene],
        kpis: [
          { label: "知乎讨论", value: `${p.count} 条` },
          { label: "常见看法", value: `${p.claims.length} 个` },
        ],
        quotes: p.claims
          .filter((c) => c.quote)
          .slice(0, 4)
          .map((c) => ({ user: `${c.author ?? "知乎网友"}（知乎）`, text: c.quote!, votes: c.votes, ...(c.url ? { url: c.url } : {}) })),
      },
    ],
  };
}

/** Cours final + aperçu déjà montré : la première scène Zhihu reste celle de l'aperçu (ce qui a été vu ne change pas). */
export function mergePreview(final: Lesson, preview: Lesson, product: string): Lesson {
  const seen = preview.chapters[0];
  if (!seen?.scenes[0]) return final;
  const chapters = final.chapters.map((c) => ({ ...c, scenes: [...c.scenes] }));
  const z = chapters.find((c) => c.id === "zhihu");
  if (z) z.scenes[0] = seen.scenes[0];
  else {
    chapters.unshift(seen);
    // Liu a déjà dit bonjour dans l'aperçu : le chapitre suivant enchaîne
    const intro = chapters.find((c) => c.id === "overview")?.scenes[0];
    if (intro) intro.lines[0] = `现在来到${final.place}，看看当地消费者自己怎么谈论「${product}」。`;
  }
  return { ...final, chapters };
}
