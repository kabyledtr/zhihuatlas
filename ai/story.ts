// ai/story.ts — « 实战演练 » : une simulation de vente en visual novel, jouée après le cours.
//
// L'entreprise arrive sur le marché visé. Des clients du pays lui opposent les vraies objections du cours.
// Elle choisit une réponse parmi trois, le client réagit et Liu Kanshan commente, preuve à l'appui.
// Contrat convenu avec server/ et web/ dans le fil Agent Mail #146.
//
// - Rien n'est inventé : chaque manche part d'une donnée du cours.
//   * un thème avec des avis négatifs comptés (`Lesson.proofs`) : le client cite un vrai avis ;
//   * les prix relevés (chapitre `pricing`) ;
//   * une règle du marché (`Lesson.rules`, « 出海须知 ») ;
//   * à défaut, une citation du cours.
// - Le code fixe la structure : manches, choix, points, preuves. Avec ANTHROPIC_API_KEY, Claude réécrit
//   seulement les dialogues pour qu'ils sonnent vrais. Sans clé, si Claude échoue ou écrit un terme
//   sensible, on garde la version écrite par le code. La démo ne casse jamais.
// - Texte brut en chinois simplifié, noms de régions conformes (中国香港…).

import Anthropic from "@anthropic-ai/sdk";
import { cleanUrl, hasSensitive, officialNames } from "./wechat.js";

/* ---------- contrat ---------- */

export type Mood = "happy" | "neutral" | "doubt" | "angry";

export interface StoryLine {
  who: "liu" | "customer" | "narrator";
  text: string;
  /** expression du personnage qui parle (pour le client : sa nouvelle humeur) */
  mood?: Mood;
}

export interface StoryCustomer {
  id: string;
  name: string;
  age: number;
  gender: "f" | "m";
  city: string;
  /** une ligne pour choisir l'illustration : « 上班族，背双肩包 » */
  look: string;
  /** ce qu'il cherche */
  want: string;
  /** humeur de départ */
  mood: Mood;
}

export interface StoryProof {
  /** clé dans `Lesson.proofs` quand la preuve vient des avis comptés (le site peut ouvrir « 查看依据 ») */
  label: string;
  text: string;
  where?: string;
  url?: string | null;
}

export interface StoryChoice {
  id: string;
  text: string;
  quality: "good" | "ok" | "bad";
  /** 3 / 1 / 0 */
  points: number;
  /** la réponse du client, avec sa nouvelle humeur */
  reaction: StoryLine[];
  /** le commentaire de Liu */
  tip: string;
  proof?: StoryProof;
}

export interface StoryRound {
  id: string;
  customerId: string;
  /** le sujet de la manche : « 耐用性 », « 价格 »… */
  topic: string;
  intro: StoryLine[];
  objection: StoryLine;
  /** 3 choix, déjà mélangés */
  choices: StoryChoice[];
}

export interface Story {
  schema: 1;
  market: string;
  place: string;
  company: string;
  product: string;
  title: string;
  customers: StoryCustomer[];
  /** Liu présente la mission */
  opening: StoryLine[];
  /** 3 à 4 manches (0 si le cours n'a aucune donnée utilisable) */
  rounds: StoryRound[];
  /** l'ending dont le `min` est le plus haut sans dépasser le score l'emporte */
  endings: { min: number; title: string; text: string }[];
  takeaways: string[];
  maxScore: number;
  engine: "claude" | "rules";
}

/** Ce qu'on lit du cours. Compatible avec `Lesson` (web/src/lesson.ts et server/src/lib/lessonFromEngine.ts). */
export interface StoryLesson {
  market?: string;
  place?: string;
  company?: string;
  title?: string;
  chapters: {
    id: string;
    scenes?: { title?: string; note?: string; points?: string[]; visual?: { kind: string; unit?: string; items?: unknown[] } }[];
    quotes?: { user: string; text: string; votes: number; url?: string }[];
  }[];
  proofs?: Record<
    string,
    {
      label: string;
      authors: number;
      of: number;
      percent: number;
      negative: number | null;
      posts: { author: string | null; where: string; url: string | null; sentiment: string; detail: string | null; text: string }[];
    }
  >;
  rules?: { topic: string; text: string; action: string; sources: { title: string; url: string }[] }[];
  /** le 出海基础包 du pays (version publique) : ai/basics/<market>.json */
  basics?: StoryBasics | null;
}

/** Ce qu'on lit du 出海基础包 (compatible avec `CountryBasics` de server/src/lib/countryBasics.ts). */
export interface StoryBasics {
  payments?: { title: string; text: string }[];
  shipping?: { title: string; text: string }[];
  rules?: { title: string; text: string; must?: boolean; url: string | null }[];
  habits?: { title: string; text: string }[];
}

/** Ce qu'on lit de la fiche produit (compatible avec `ProductDetail` de shared/types.ts). */
export interface StoryDetail {
  sizes?: string[];
  colors?: string[];
  sellingPoints?: string[];
  features?: string[];
  materials?: string[];
  specs?: { label: string; value: string }[];
  weight?: string | null;
  capacity?: string | null;
}

/** Une porte de « 找准卖点 » (compatible avec `PitchDoor` de server/src/lib/tools.ts). */
export interface StoryPitchDoor {
  kind: "good" | "meh" | "trap" | "gap";
  text: string;
  why?: string;
  instead?: string;
  source?: { title: string; url: string | null };
}

/** Les salles que le joueur vient de traverser (compatible avec `Pitch` de server/src/lib/tools.ts). */
export interface StoryPitch {
  rooms: { label: string; pct: number; negative: number | null; authors: number; quote: { text: string; url: string | null; where: string } | null; doors: StoryPitchDoor[] }[];
  roof?: string;
}

export interface StoryInput {
  /** le cours du marché ; null s'il n'est pas encore prêt */
  lesson: StoryLesson | null;
  company?: string;
  /** le produit tel qu'on le dit : « 旅行包 » (sinon tiré du titre du cours) */
  product?: string;
  /** la fiche du produit : les bonnes réponses s'appuient sur ses vrais faits */
  detail?: StoryDetail | null;
  /** les salles de « 找准卖点 » : mêmes soucis, bonne porte = bonne réponse, piège = mauvaise réponse */
  pitch?: StoryPitch | null;
  /** false : jamais d'appel à Claude. Par défaut : Claude si une clé existe. */
  ai?: boolean;
}

/* ---------- aides ---------- */

const MAX_ROUNDS = 4;
const POINTS = { good: 3, ok: 1, bad: 0 } as const;

/** coupe à `n` caractères, sur une seule ligne */
const clip = (s: string, n: number) => {
  const chars = [...s.replace(/\s+/g, " ").trim()];
  return chars.length > n ? `${chars.slice(0, n - 1).join("")}…` : chars.join("");
};

/** les premières phrases entières qui tiennent en `n` caractères (sinon la première, coupée) */
const sentences = (s: string, n: number) => {
  const parts = s.replace(/\s+/g, " ").trim().split(/(?<=[。！？!?；;…])/);
  let out = "";
  for (const p of parts) {
    if ([...out + p].length > n) break;
    out += p;
  }
  return out.trim() || clip(s, n);
};

/** surtout du chinois (les extraits sans traduction restent en anglais) */
const isChinese = (s: string) => {
  const chars = [...s.replace(/\s+/g, "")];
  return chars.length > 0 && chars.filter((c) => /[\u4e00-\u9fff]/.test(c)).length / chars.length >= 0.5;
};

/** « 亚马逊买家评价 · www.amazon.de » → « 亚马逊买家评价 » ; espaces seulement autour du latin */
const placeOf = (where: string) => {
  const w = where.split(" · ")[0]!.trim();
  return /^[A-Za-z0-9]/.test(w) ? ` ${w} ` : w;
};

/* ---------- les clients ---------- */

type Seed = Omit<StoryCustomer, "id" | "mood" | "want">;
type Pair = { f: Omit<Seed, "gender">; m: Omit<Seed, "gender"> };

// Une cliente et un client par marché, avec les prénoms fixes des illustrations d'Amir (web/src/cast.ts).
// Ce sont des personnages de jeu, pas des personnes réelles. `city` vide : la ville du cours (marchés chinois).
const CAST: Record<string, Pair> = {
  de: { f: { name: "Anna", age: 32, city: "柏林", look: "骑自行车上班的设计师" }, m: { name: "Lukas", age: 28, city: "慕尼黑", look: "穿户外夹克的程序员" } },
  fr: { f: { name: "Camille", age: 30, city: "巴黎", look: "时髦的编辑" }, m: { name: "Louis", age: 26, city: "里昂", look: "热爱旅行的研究生" } },
  us: { f: { name: "Emily", age: 31, city: "纽约", look: "背着双肩包的上班族" }, m: { name: "Jake", age: 27, city: "洛杉矶", look: "穿连帽衫的大学生" } },
  gb: { f: { name: "Olivia", age: 29, city: "伦敦", look: "穿风衣的白领" }, m: { name: "Oliver", age: 35, city: "曼彻斯特", look: "戴眼镜的工程师" } },
  in: { f: { name: "Priya", age: 27, city: "孟买", look: "外企白领" }, m: { name: "Arjun", age: 33, city: "班加罗尔", look: "科技公司经理" } },
  kr: { f: { name: "智媛", age: 29, city: "首尔", look: "关注潮流的白领" }, m: { name: "敏俊", age: 34, city: "釜山", look: "爱露营的上班族" } },
  gz: { f: { name: "陈晓琳", age: 28, city: "", look: "爱逛小红书的白领" }, m: { name: "黄志伟", age: 35, city: "", look: "做外贸的小老板" } },
  sz: { f: { name: "林思雨", age: 26, city: "", look: "科技公司的产品经理" }, m: { name: "张子豪", age: 30, city: "", look: "爱尝鲜的程序员" } },
  hk: { f: { name: "何嘉欣", age: 30, city: "", look: "中环上班族" }, m: { name: "梁家明", age: 38, city: "", look: "常出差的经理" } },
  mo: { f: { name: "欧咏琪", age: 28, city: "", look: "酒店行业白领" }, m: { name: "冯俊杰", age: 36, city: "", look: "开小店的老板" } },
  dg: { f: { name: "叶敏", age: 29, city: "", look: "工厂采购主管" }, m: { name: "钟浩", age: 33, city: "", look: "精打细算的工程师" } },
  fs: { f: { name: "梁雅婷", age: 27, city: "", look: "做家居设计的白领" }, m: { name: "何锦华", age: 40, city: "", look: "开家具店的老板" } },
  bj: { f: { name: "王雪", age: 30, city: "", look: "互联网公司白领" }, m: { name: "刘洋", age: 34, city: "", look: "讲究品质的金融从业者" } },
  sh: { f: { name: "周佳怡", age: 28, city: "", look: "时髦的品牌策划" }, m: { name: "陆子轩", age: 31, city: "", look: "爱跑步的咨询顾问" } },
  hz: { f: { name: "沈清", age: 27, city: "", look: "做直播电商的运营" }, m: { name: "吴越", age: 32, city: "", look: "爱喝茶的设计师" } },
  cd: { f: { name: "杨蓉", age: 29, city: "", look: "爱美食的自由职业者" }, m: { name: "李川", age: 30, city: "", look: "周末爱露营的上班族" } },
  wh: { f: { name: "胡晓", age: 24, city: "", look: "刚毕业的研究生" }, m: { name: "万磊", age: 35, city: "", look: "精打细算的中学老师" } },
  xa: { f: { name: "秦玥", age: 28, city: "", look: "做文旅的白领" }, m: { name: "赵锐", age: 33, city: "", look: "爱户外的工程师" } },
};

/** la cliente puis le client du marché (2 personnes au plus, réutilisées d'une manche à l'autre) */
function people(market: string, place: string): Seed[] {
  const pair = CAST[market];
  if (!pair) return [{ ...CAST.de!.f, gender: "f", city: place }, { ...CAST.de!.m, gender: "m", city: place }];
  return [
    { ...pair.f, gender: "f", city: pair.f.city || place },
    { ...pair.m, gender: "m", city: pair.m.city || place },
  ];
}

/* ---------- les faits du cours ---------- */

type Post = { text: string; where: string; url: string | null; sentiment: string; foreign: boolean };

type Fact =
  | {
      kind: "theme";
      topic: string;
      percent: number;
      authors: number;
      negative: number | null;
      post: Post;
      /** la salle de « 找准卖点 » sur le même souci (ses portes donnent les réponses) */
      doors?: StoryPitchDoor[];
    }
  | { kind: "price"; topic: string; unit: string; low: number; median: number; high: number; mine: { label: string; value: number } | null }
  | { kind: "rule"; topic: string; text: string; action: string; source: { title: string; url: string } | null }
  | { kind: "quote"; topic: string; user: string; text: string; url?: string }
  /** une fiche du 出海基础包 : règle, livraison, paiement ou habitude d'achat */
  | {
      kind: "basic";
      part: "rule" | "shipping" | "payment" | "habit";
      topic: string;
      text: string;
      url: string | null;
      /** d'où vient le colis : de Chine vers l'étranger, du 内地 vers 中国香港 / 中国澳门, ou dans la même ville */
      from?: "abroad" | "mainland" | "local";
    };

/** un avis d'acheteur prêt à citer : sans les mentions « [Rated 4/5 · …] », court, en entier si possible */
function cleanReview(text: string, detail?: string | null): string {
  const t = text.replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();
  if (isChinese(t)) return sentences(t, 60);
  // les avis Amazon répètent le titre en tête du texte : « Beautiful jacket. Beautiful jacket. Great color… »
  const head = t.slice(0, Math.min(20, Math.floor(t.length / 3)));
  const again = head.length >= 6 ? t.indexOf(head, head.length) : -1;
  const body = again > 0 ? t.slice(again) : t;
  // la phrase qui parle du souci : celle qui reprend le plus de mots de l'extrait (« runs small across chest… »)
  const words = new Set((detail ?? "").toLowerCase().match(/[a-zà-ÿ]{4,}/g) ?? []);
  const parts = body.split(/(?<=[.!?])\s+/).filter((p) => p.trim().length > 2);
  if (words.size && parts.length > 1) {
    const score = (p: string) => (p.toLowerCase().match(/[a-zà-ÿ]{4,}/g) ?? []).filter((w) => words.has(w)).length;
    const best = parts.reduce((a, b) => (score(b) > score(a) ? b : a));
    if (score(best) > 0) return sentencesLatin(best, 110);
  }
  return sentencesLatin(body, 110);
}

/** comme `sentences`, pour une langue à mots : on coupe entre deux phrases, sinon entre deux mots */
function sentencesLatin(s: string, n: number): string {
  const parts = s.split(/(?<=[.!?])\s+/);
  let out = "";
  for (const p of parts) {
    if ((out + " " + p).trim().length > n) break;
    out = (out + " " + p).trim();
  }
  if (out) return out;
  const cut = s.slice(0, n);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), n / 2))}…`;
}

/** marché chinois (Guangzhou, Hong Kong…) : la ville du client est celle du cours */
const isChinaMarket = (market: string) => CAST[market]?.f.city === "";

/** l'avis à citer pour un thème : une plainte d'abord, puis un avis mitigé, puis un éloge ; jamais de terme sensible */
function postOf(posts: NonNullable<StoryLesson["proofs"]>[string]["posts"]): Post | null {
  for (const s of ["negative", "mixed", "positive"]) {
    const all = posts.filter((x) => x.sentiment === s && x.text.trim() && !hasSensitive(x.text));
    // un avis mitigé ou un éloge doit parler du thème (son extrait le dit), sinon la citation tombe à côté
    const p = s === "negative" ? all[0] : all.find((x) => x.detail && x.detail.trim().length > 3 && !/overall|good|great|love/i.test(x.detail.split(" ")[0] ?? ""));
    if (p) {
      const text = cleanReview(p.text, p.detail);
      return { text, where: p.where, url: cleanUrl(p.url), sentiment: s, foreign: !isChinese(text) };
    }
  }
  return null;
}

/**
 * Les manches possibles, des plus parlantes aux moins parlantes.
 * Avec `pitch` : les mêmes soucis que les salles de « 找准卖点 », dans le même ordre, puis une règle du marché.
 * Sans : les 3 soucis les plus cités (même tri que les salles : nombre d'acheteurs), le prix, une règle.
 */
export function pickStoryFacts(lesson: StoryLesson | null, pitch: StoryPitch | null = null): Fact[] {
  if (!lesson) return [];
  const facts: Fact[] = [];
  const proofs = Object.values(lesson.proofs ?? {});

  // 1. les soucis des acheteurs, avec les vrais avis (en langue d'origine pour un marché étranger)
  const themes = pitch?.rooms.length
    ? pitch.rooms.map((r) => ({ p: proofs.find((x) => x.label === r.label), room: r }))
    : proofs
        .filter((p) => p.authors >= 2 && !/其他|其它|other/i.test(p.label))
        .sort((a, b) => b.authors - a.authors)
        .slice(0, 3)
        .map((p) => ({ p, room: undefined }));
  for (const { p, room } of themes) {
    let post = p ? postOf(p.posts) : null;
    if (!post && room?.quote && !hasSensitive(room.quote.text)) {
      const text = cleanReview(room.quote.text);
      post = { text, where: room.quote.where, url: cleanUrl(room.quote.url), sentiment: "negative", foreign: !isChinese(text) };
    }
    if (!post) continue;
    facts.push({
      kind: "theme",
      topic: room?.label ?? p!.label,
      percent: room?.pct ?? p!.percent,
      authors: room?.authors ?? p!.authors,
      negative: room ? room.negative : p!.negative,
      post,
      ...(room ? { doors: room.doors } : {}),
    });
  }

  // 2. les prix relevés : barres « 较低 / 中位数 / 较高 », et le prix de l'entreprise s'il est au tableau
  const pricing = pitch ? undefined : lesson.chapters.find((c) => c.id === "pricing");
  for (const s of pricing?.scenes ?? []) {
    if (s.visual?.kind !== "hbars") continue;
    const items = (s.visual.items ?? []) as { label: string; value: number; mine?: boolean }[];
    const at = (k: string) => items.find((i) => i.label.startsWith(k))?.value;
    const median = at("中位数");
    const mine = items.find((i) => i.label.startsWith("你们")) ?? null;
    if (median !== undefined) {
      facts.push({ kind: "price", topic: "价格", unit: s.visual.unit ?? "", low: at("较低") ?? median, median, high: at("较高") ?? median, mine: mine && { label: mine.label, value: mine.value } });
      break;
    }
  }

  // 3. une règle du marché (douane, normes, retours…), avant le prix : c'est elle qui garde sa place à 4 manches
  const rule = (lesson.rules ?? []).find((r) => r.text.trim() && !hasSensitive(r.text));
  if (rule) {
    const at = facts.findIndex((f) => f.kind === "price");
    const f: Fact = { kind: "rule", topic: rule.topic, text: clip(rule.text, 90), action: clip(rule.action, 60), source: rule.sources[0] ? { ...rule.sources[0], url: cleanUrl(rule.sources[0].url) } : null };
    if (at < 0) facts.push(f);
    else facts.splice(at, 0, f);
  }

  // 4. version publique : sans avis ni règles, les questions viennent du 出海基础包 du pays
  if (facts.length < 3 && lesson.basics) {
    for (const f of basicFacts(lesson.basics, lesson.market ?? "")) if (facts.length < MAX_ROUNDS) facts.push(f);
  }

  // 5. à défaut, les citations 知乎 du cours — seulement pour un marché chinois : un client étranger
  //    ne cite pas un commentaire 知乎 en chinois
  if (facts.length < 3 && (!lesson.market || isChinaMarket(lesson.market))) {
    const quotes = lesson.chapters
      .flatMap((c) => c.quotes ?? [])
      .filter((q) => isChinese(q.text) && !hasSensitive(q.text))
      .sort((a, b) => b.votes - a.votes);
    for (const q of quotes.slice(0, 3 - facts.length)) facts.push({ kind: "quote", topic: "网友评价", user: q.user, text: sentences(q.text, 60), url: cleanUrl(q.url) });
  }
  return facts.slice(0, MAX_ROUNDS);
}

/** les manches tirées du 出海基础包 : une habitude d'achat, la livraison, le paiement, puis une règle obligatoire */
function basicFacts(b: StoryBasics, market: string): Extract<Fact, { kind: "basic" }>[] {
  const domestic = isChinaMarket(market);
  const from = market === "hk" || market === "mo" ? "mainland" : domestic ? "local" : "abroad";
  const ok = (x: { title: string; text: string } | undefined): x is { title: string; text: string } => !!x && !!x.title.trim() && !!x.text.trim() && !hasSensitive(`${x.title}${x.text}`);
  const out: Extract<Fact, { kind: "basic" }>[] = [];
  const habit = (b.habits ?? []).find(ok);
  if (habit) out.push({ kind: "basic", part: "habit", topic: habit.title, text: habit.text, url: null });
  // à l'étranger, la livraison qui parle de taxes ou de retour : c'est ce que le client demande ; en Chine, la rapidité
  const ships = (b.shipping ?? []).filter(ok);
  const ship = (domestic ? undefined : ships.find((x) => /关税|税|退/.test(x.title + x.text))) ?? ships[0];
  if (ship) out.push({ kind: "basic", part: "shipping", topic: ship.title, text: ship.text, url: null, from });
  const pay = (b.payments ?? []).filter(ok).find((x) => !/回款|结汇|对公/.test(x.title + x.text)) ?? (b.payments ?? []).find(ok);
  if (pay) out.push({ kind: "basic", part: "payment", topic: pay.title, text: pay.text, url: null });
  const rules = (b.rules ?? []).filter(ok);
  // la règle qu'un client peut demander (retour, sécurité, informations, publicité), pas une formalité de vendeur
  const forBuyer = (r: (typeof rules)[number]) => /退|安全|说明|资料|负责人|标签|虚假|评论|广告|保修/.test(r.title) && !/烟|酒|登记|编码|报关/.test(r.title);
  const rule = rules.find((r) => r.must && r.url && forBuyer(r)) ?? rules.find((r) => r.must && r.url) ?? rules.find((r) => r.url) ?? rules[0];
  if (rule) out.push({ kind: "basic", part: "rule", topic: rule.title, text: rule.text, url: cleanUrl(rule.url) });
  return out;
}

/* ---------- version écrite par le code ---------- */

// l'ordre des choix change d'une manche à l'autre, pour que la bonne réponse ne soit pas toujours au même endroit
const ORDERS: ("good" | "ok" | "bad")[][] = [
  ["ok", "good", "bad"],
  ["bad", "ok", "good"],
  ["good", "bad", "ok"],
  ["ok", "bad", "good"],
];

const REACTION: Record<"good" | "ok" | "bad", { mood: Mood; text: string }[]> = {
  good: [
    { mood: "happy", text: "嗯，这样说我就放心多了，我想试试。" },
    { mood: "happy", text: "原来如此！讲得很清楚，那我买一个。" },
  ],
  ok: [
    { mood: "doubt", text: "便宜一点是不错……可我担心的问题还在。" },
    { mood: "neutral", text: "好吧，我再考虑一下。" },
  ],
  bad: [
    { mood: "angry", text: "这样说我可不信。我还是去看看别家吧。" },
    { mood: "angry", text: "你好像没听懂我在担心什么。" },
  ],
};

// la bonne réponse dépend de ce qui inquiète le client : on montre, on ne promet rien qu'on ne sait pas
const ANSWERS: { re: RegExp; text: string; why: string }[] = [
  { re: /耐用|质量|做工|拉链|损坏|坏|寿命|开线|掉/, text: "您担心的是用久了会坏。我给您看关键部位的用料和做工，坏了怎么处理也先跟您讲清楚。", why: "把容易坏的地方摊开讲" },
  { re: /尺寸|大小|容量|重量|尺码|太重|太大|太小/, text: "尺寸写不清最容易出问题。我把准确的长宽高和重量给您，咱们对照您要用的场合看看合不合适。", why: "给准确的数字，帮顾客对照自己的用途" },
  { re: /物流|配送|发货|运费|快递|到货|运输|清关/, text: "到货的事我跟您说实话：从哪里发、大概几天到、运费多少，下单前都写清楚。", why: "把时间和费用提前说清楚" },
  { re: /售后|客服|退货|退款|保修|服务/, text: "售后具体怎么做，我直接给您看：找谁、多久回复、能怎么处理。", why: "把售后流程讲具体" },
  { re: /外观|颜色|设计|款式|色差|好看|颜值/, text: "图片和实物差多少，我给您看没修过的实拍照片，您自己判断。", why: "用实拍代替修过的图" },
  { re: /安全|材质|材料|气味|味道|甲醛|认证|过敏|环保/, text: "材料是什么、有没有检测，我把材质说明和检测结果给您看。", why: "拿出材质说明和检测结果" },
  { re: /电池|续航|充电|电量/, text: "续航我不夸大：给您看实际用多久的测试，再跟说明书上的数字对一下。", why: "用实测数字说话，不夸大" },
  { re: /舒适|舒服|背负|手感|肩带|透气/, text: "舒不舒服要试了才知道。我给您讲讲受力和透气的设计，也给您看其他买家的真实感受。", why: "讲设计，也拿真实感受作证" },
  { re: /功能|好用|操作|安装|使用|说明书|难用/, text: "我现场演示一遍怎么用，您看看哪一步不顺手，我们一起找办法。", why: "当场演示，比解释更有说服力" },
];

// moyens et mauvais choix : différents d'une manche à l'autre
const WEAK: { ok: string; okWhy: string; bad: string; badWhy: string }[] = [
  { ok: "我们现在有优惠，便宜 15%，您先买一个试试？", okWhy: "打折能留住人", bad: "这个问题不大，大部分人都不在意的。", badWhy: "可不能说“没人在意”" },
  { ok: "我们送您一个小赠品，您先试试？", okWhy: "赠品能讨人喜欢", bad: "那是别家的产品，我们的不会有这种问题。", badWhy: "空口保证没人信，顾客要看到证据" },
  { ok: "好多人都买了，销量一直很好。", okWhy: "销量能让人安心一点", bad: "网上的差评很多都是同行刷的。", badWhy: "否定网友的声音，只会让人觉得你心虚" },
];

interface Draft {
  topic: string;
  intro: string;
  objection: string;
  choices: Record<"good" | "ok" | "bad", { text: string; tip: string; proof?: StoryProof }>;
  proof?: StoryProof;
  takeaway: string;
}

/** les vrais points forts d'une fiche produit, sans doublon (même liste que `factsOf` de server/src/lib/tools.ts) */
export function productFacts(d: StoryDetail | null | undefined): string[] {
  if (!d) return [];
  const out: string[] = [];
  const nums = (z: string) => new Set(z.match(/\d+(?:\.\d+)?/g) ?? []);
  const add = (v: string | null | undefined) => {
    const x = v?.replace(/\s+/g, " ").trim();
    if (!x) return;
    const same = (y: string) => [...nums(x)].filter((k) => nums(y).has(k)).length >= 2;
    if (!out.some((y) => y === x || y.includes(x) || x.includes(y) || same(y))) out.push(x);
  };
  const plain = (z: string) => z.replace(/[（(][^）)]*[）)]/g, "").trim();
  const sizes = d.sizes ?? [];
  const colors = d.colors ?? [];
  if (sizes.length > 1) add(`${sizes[0]} 到 ${sizes[sizes.length - 1]}，${sizes.length} 个尺码可选`);
  if (colors.length > 1) add(`${colors.length} 种颜色：${colors.map(plain).join("、")}`);
  (d.sellingPoints ?? []).forEach(add);
  (d.features ?? []).forEach(add);
  (d.materials ?? []).forEach((m) => add(`面料/材质：${m}`));
  (d.specs ?? []).forEach((x) => add(`${x.label}：${x.value}`));
  if (d.weight) add(`重量 ${d.weight}`);
  if (d.capacity) add(`容量 ${d.capacity}`);
  return out.slice(0, 16);
}

/** le fait de la fiche qui répond le mieux au souci (mots en commun avec le thème, ou même famille dans ANSWERS) */
function factFor(topic: string, facts: string[], used: Set<string>): string | null {
  const pairs = (s: string) => new Set([...s].slice(0, -1).map((c, k) => c + s[k + 1]).filter((p) => /^[一-鿿]{2}$/.test(p)));
  const want = pairs(topic);
  const fam = ANSWERS.find((a) => a.re.test(topic));
  let best: string | null = null;
  let score = 0;
  for (const f of facts) {
    if (used.has(f)) continue;
    const s = [...pairs(f)].filter((p) => want.has(p)).length * 2 + (fam?.re.test(f) ? 1 : 0) + ([...topic].some((c) => /[一-鿿]/.test(c) && f.includes(c)) ? 0.5 : 0);
    if (s > score) [best, score] = [f, s];
  }
  return score >= 1 ? best : null;
}

/** « 我在 亚马逊买家评价 上看到有人说… » : la plainte, le doute ou l'éloge, dans la langue de l'avis */
function objectionOf(f: Extract<Fact, { kind: "theme" }>, product: string): string {
  const said = f.post.foreign ? `"${f.post.text}"` : `「${f.post.text}」`;
  const where = placeOf(f.post.where);
  const sep = f.post.foreign ? " " : "";
  if (f.post.sentiment === "positive") return `我在${where}上看到有人夸：${said}${sep}你们的${product}在${f.topic}上也能做到吗？`;
  return `我在${where}上看到有人说：${said}${sep}你们的${product}在${f.topic}上怎么样？`;
}

function draftOf(f: Fact, product: string, place: string, i = 0, facts: string[] = [], used = new Set<string>()): Draft {
  if (f.kind === "theme") {
    const neg = f.negative !== null ? `，其中 ${f.negative}% 是负面评价` : "";
    const answer = ANSWERS.find((a) => a.re.test(`${f.topic}${f.post.text}`));
    const weak = WEAK[i % WEAK.length]!;
    const proof: StoryProof = { label: f.topic, text: f.post.text, where: f.post.where, url: f.post.url };
    const door = (k: StoryPitchDoor["kind"]) => f.doors?.find((d) => d.kind === k);
    const won = door("good");
    const meh = door("meh");
    const trap = door("trap");
    // la bonne réponse : la porte gagnée dans « 找准卖点 », sinon le fait de la fiche qui répond à ce souci
    const fact = won ? null : factFor(f.topic, facts, used);
    if (fact) used.add(fact);
    const good = won
      ? {
          text: `您担心${f.topic}，我直接给您看：${won.text.replace(/[。！!]+$/, "")}。您对照一下自己的需要。`,
          tip: `答对了！这就是你在「找准卖点」里赢下的那扇门。${place}有 ${f.percent}% 的网友聊到「${f.topic}」${neg}，用产品的真实信息回应最有说服力。`,
        }
      : fact
        ? {
            text: `关于${f.topic}，我们的产品资料写得很清楚：${fact.replace(/[。！!]+$/, "")}。我给您对照着看。`,
            tip: `答对了！${place}有 ${f.percent}% 的网友聊到「${f.topic}」${neg}。拿出产品的真实信息，比空口保证更能打消顾虑。`,
          }
        : {
            text: answer?.text ?? `您问得很对。关于${f.topic}，我给您看具体的细节和真实买家的反馈。`,
            tip: `答对了！${place}有 ${f.percent}% 的网友聊到「${f.topic}」${neg}。先承认顾虑，再${answer?.why ?? "拿出证据"}，最能打消顾虑。${door("gap") ? `不过你的产品资料里还缺「${f.topic}」的信息，记得补上。` : ""}`,
          };
    // la réponse moyenne : la porte vraie mais hors sujet, sinon un geste commercial
    const ok = meh
      ? { text: `我们的产品还有个优点：${meh.text.replace(/[。！!]+$/, "")}。`, tip: `说的是真的，可顾客问的是「${f.topic}」，这句没接住。` }
      : { text: weak.ok, tip: `${weak.okWhy}，但没有回答顾客真正担心的「${f.topic}」。` };
    // la mauvaise : le piège de la salle (interdit ou risqué dans ce pays), avec sa règle
    const bad = trap
      ? {
          text: `放心吧，${trap.text.replace(/[。！!]+$/, "")}！`,
          tip: `这扇门你在「找准卖点」里见过：${trap.why ?? `在${place}不能这么说。`}${trap.instead ? `可以改说：${trap.instead}` : ""}`,
          ...(trap.source ? { proof: { label: trap.source.title, text: trap.why ?? trap.text, where: trap.source.title, url: cleanUrl(trap.source.url) } } : {}),
        }
      : { text: weak.bad, tip: `${f.authors} 位网友专门聊到「${f.topic}」，${weak.badWhy}。` };
    return {
      topic: f.topic,
      intro: `我对你们的${product}挺感兴趣的，不过有件事想先问清楚。`,
      objection: objectionOf(f, product),
      choices: { good, ok, bad },
      proof,
      takeaway: won
        ? clip(`「${f.topic}」：用「${won.text}」这样的真实信息回应${trap ? `，别说「${trap.text}」` : ""}。`, 80)
        : `「${f.topic}」是${place}买家最常提的顾虑之一：先承认，再拿证据回应。`,
    };
  }
  if (f.kind === "price") {
    const u = f.unit;
    const mine = f.mine ? `${u}${f.mine.value}` : "这个价";
    // bas et haut égaux (peu de prix relevés) : « $150 左右 » plutôt que « $150–$150 »
    const range = f.low === f.high ? `${u}${f.low} 左右` : `${u}${f.low}–${u}${f.high}`;
    const above = f.mine && f.mine.value > f.high;
    return {
      topic: "价格",
      intro: `东西看着不错，我们来谈谈价格吧。`,
      objection: f.mine
        ? `${mine}？我看网上同类产品大多在 ${range}。${above ? "你们是不是贵了点？" : "凭什么选你们？"}`
        : `网上同类产品大多在 ${range}，你们的价格有什么优势？`,
      choices: {
        good: { text: `我理解。我们的价格${above ? "确实偏高，但" : "在主流区间里，而且"}多出来的价值在这里——我给您逐条对比一下。`, tip: `说得好！${place}网友提到的价格中位数是 ${u}${f.median}。讲清楚“值在哪里”，比单纯降价更有说服力。` },
        ok: { text: "那我直接给您打八折吧。", tip: `马上降价能成交，但会拉低利润，也让人怀疑原价是不是虚高。` },
        bad: { text: "便宜的东西质量都不行，一分钱一分货。", tip: `贬低别家会让人反感。主流价格是 ${range}，买家很清楚行情。` },
      },
      proof: { label: "网友提到的价格", text: `网友提到的价格，一半落在 ${range}，中位数 ${u}${f.median}。` },
      takeaway: `${place}主流价格在 ${range}：定价要说清楚“值在哪里”。`,
    };
  }
  if (f.kind === "rule") {
    return {
      topic: f.topic,
      intro: `我买东西比较谨慎，想先确认一件事。`,
      objection: `关于${f.topic}，你们符合这里的规定吗？出了问题怎么办？`,
      choices: {
        good: { text: `符合的。我们按当地要求做好了准备：${f.action}`, tip: `专业！这条是${place}的硬性要求：${f.text}` },
        ok: { text: "这个我回去确认一下，再答复您。", tip: `诚实，但会丢掉这一单。这些规定应该在出海前就准备好。` },
        bad: { text: "放心吧，这些规定没人查的。", tip: `千万别这么说：${f.text}` },
      },
      proof: { label: f.topic, text: f.text, where: f.source?.title, url: f.source?.url ?? null },
      takeaway: `出海前先查清「${f.topic}」：${f.action}`,
    };
  }
  if (f.kind === "basic") return basicDraft(f, product, place, i);
  return {
    topic: f.topic,
    intro: `我在网上做过功课，看到过这样的评价。`,
    objection: `有网友说：「${f.text}」你怎么看？`,
    choices: {
      good: { text: "谢谢您告诉我。这正是我们在改进的地方，我给您看看我们的做法。", tip: "对！认真对待真实评价，买家会更信任你。" },
      ok: { text: "每个人感受不一样吧。", tip: "回避问题不会让人更放心。" },
      bad: { text: "网上的评论都是乱说的。", tip: "否定网友的声音，只会让买家觉得你心虚。" },
    },
    proof: { label: f.topic, text: f.text, where: f.user, url: f.url ?? null },
    takeaway: "认真回应网上的真实评价，比辩解更有用。",
  };
}

/** une manche tirée du 出海基础包 : la bonne réponse suit le guide du pays, la mauvaise fait ce qu'il interdit */
function basicDraft(f: Extract<Fact, { kind: "basic" }>, product: string, place: string, i: number): Draft {
  const say = sentences(f.text.replace(/[（(]见下方「[^」]*」[）)]/g, ""), 90);
  const local = f.from === "local";
  const proof: StoryProof = { label: f.topic, text: say, where: f.url ? "官方规定" : `${place}出海基础包`, url: f.url };
  const weak = WEAK[i % WEAK.length]!;
  if (f.part === "rule")
    return {
      topic: f.topic,
      intro: "我买东西比较谨慎，想先确认一件事。",
      objection: `听说这里对「${f.topic}」有规定。你们的${product}符合吗？出了问题找谁？`,
      choices: {
        good: { text: "符合的。这条规定我们出海前就查过、准备好了，相关资料和负责人的联系方式都可以给您看。", tip: `专业！这是${place}的硬性要求：${say}` },
        ok: { text: "这个我回去确认一下，再答复您。", tip: "诚实，但会丢掉这一单。这些规定应该在出海前就准备好。" },
        bad: { text: "放心吧，这些规定没人查的。", tip: `千万别这么说：${say}` },
      },
      proof,
      takeaway: `出海前先查清「${f.topic}」，顾客问起时拿得出资料。`,
    };
  if (f.part === "shipping")
    return {
      topic: f.topic,
      intro: "东西看着不错，不过我想先问问收货的事。",
      objection: local
        ? "下单后多久能到？运费谁出？要是不合适，能退吗？"
        : `从${f.from === "mainland" ? "内地" : "中国"}寄过来要多久？运费和税谁出？要是不合适，能退吗？`,
      choices: {
        good: { text: "我跟您说实话：从哪里发、大概几天到、要付哪些费用、怎么退货，下单前都写清楚给您看。", tip: `答对了！「${f.topic}」：${say}` },
        ok: { text: "我们发货很快的，您放心。", tip: "说得太笼统：顾客要的是具体的时间、费用和退货办法。" },
        bad: local
          ? { text: "到了再说吧，退货的事以后再谈。", tip: `含糊其辞，顾客只会去别家。「${f.topic}」：${say}` }
          : { text: "运费和税到了再说吧，一般不会多收的。", tip: `到货才要补钱，顾客会拒收、给差评。「${f.topic}」：${say}` },
      },
      proof,
      takeaway: `「${f.topic}」：到货时间、费用和退货办法，下单前就讲清楚。`,
    };
  if (f.part === "payment")
    return {
      topic: f.topic,
      intro: "我差不多想好了，最后问一下付款。",
      objection: "我习惯用自己常用的方式付钱。你们这里能用吗？标的价格就是最后要付的吗？",
      choices: {
        good: { text: "您常用的付款方式我们都支持。标的价格就是最终价，运费和其他费用也在下单前写明。", tip: `答对了！「${f.topic}」：${say}` },
        ok: { text: weak.ok, tip: `${weak.okWhy}，但没有回答顾客问的付款方式和最终价格。` },
        bad: { text: "先付款吧，其他费用到时候再算。", tip: `结账后才加钱，顾客最反感。「${f.topic}」：${say}` },
      },
      proof,
      takeaway: `「${f.topic}」：用当地人习惯的方式收款，价格一次说清。`,
    };
  return {
    topic: f.topic,
    intro: `我对你们的${product}挺感兴趣的，不过我买东西有自己的习惯。`,
    objection: `我买东西很看重「${f.topic}」。你们在这方面做得怎么样？`,
    choices: {
      good: { text: "这一点我们很重视。我把相关的信息都给您摆出来，也给您看真实买家的反馈，您自己判断。", tip: `答对了！${place}的顾客：${say}` },
      ok: { text: weak.ok, tip: `${weak.okWhy}，但没接住顾客在意的「${f.topic}」。` },
      bad: { text: "这个不重要，大家卖的都差不多。", tip: `这正是${place}顾客在意的事：${say}` },
    },
    proof,
    takeaway: `${place}的顾客在意「${f.topic}」：先接住，再拿出信息。`,
  };
}

const WANTS = ["想找一款耐用、好看的", "在比较几个牌子的", "第一次听说你们的牌子，想买"];

function assemble(input: StoryInput, drafts: Draft[], cast: Seed[], engine: Story["engine"]): Story {
  const { place, product, company, market } = meta(input);
  // la cliente et le client jouent à tour de rôle (manches 1 et 3 : elle ; 2 et 4 : lui)
  const customers: StoryCustomer[] = cast.slice(0, Math.min(cast.length, drafts.length)).map((p, i) => ({
    id: `c${i + 1}`,
    ...p,
    want: `${WANTS[i % WANTS.length]}${product}`,
    mood: i === 0 ? "neutral" : "doubt",
  }));
  const rounds: StoryRound[] = drafts.map((d, i) => {
    const c = customers[i % customers.length]!;
    const order = ORDERS[i % ORDERS.length]!;
    return {
      id: `r${i + 1}`,
      customerId: c.id,
      topic: d.topic,
      intro: [
        // un client déjà vu revient : on ne le présente pas deux fois
        i < customers.length
          ? { who: "narrator", text: `${c.city}，${c.name}（${c.age}岁，${c.look}）走了过来。` }
          : { who: "narrator", text: `${c.name}又回来了，还有一个问题。` },
        { who: "customer", text: d.intro, mood: c.mood },
      ],
      objection: { who: "customer", text: d.objection, mood: "doubt" },
      choices: order.map((q, k) => {
        const r = REACTION[q][i % 2]!;
        return {
          id: `r${i + 1}${"abc"[k]}`,
          text: d.choices[q].text,
          quality: q,
          points: POINTS[q],
          reaction: [{ who: "customer", text: r.text, mood: r.mood }],
          tip: d.choices[q].tip,
          ...((d.choices[q].proof ?? d.proof) ? { proof: d.choices[q].proof ?? d.proof } : {}),
        };
      }),
    };
  });
  const maxScore = rounds.length * POINTS.good;
  const story: Story = {
    schema: 1,
    market,
    place,
    company,
    product,
    title: `实战演练 · ${place}`,
    customers,
    opening: rounds.length
      ? [
          { who: "liu", text: `欢迎来到${place}！今天我们要把${company}的${product}卖给当地顾客。`, mood: "happy" },
          { who: "liu", text: `他们的问题都来自课程里的真实数据。选对回答，就能成交！`, mood: "happy" },
        ]
      : [{ who: "liu", text: `${place}的课程还在准备中，等数据到了，我们再来实战演练！`, mood: "neutral" }],
    rounds,
    endings: [
      { min: 0, title: "还需练习", text: "顾客的顾虑还没被打消。回头看看课程里的数据，再来一次吧！" },
      { min: Math.ceil(maxScore * 0.5), title: "渐入佳境", text: "你已经抓住了一半的要点。把剩下的顾虑也回应好，就能稳稳成交。" },
      { min: Math.ceil(maxScore * 0.8), title: "金牌销售", text: `太棒了！你懂${place}的顾客，可以准备正式上市了。` },
    ],
    takeaways: [...new Set(drafts.map((d) => d.takeaway))].slice(0, 3),
    maxScore,
    engine,
  };
  return conform(story);
}

function meta(input: StoryInput) {
  const l = input.lesson;
  const place = officialNames(l?.place || "目标市场");
  const company = officialNames(input.company || l?.company || "你的品牌");
  // « Arntreal旅行包·美国 » → « 旅行包 » quand on connaît le nom de l'entreprise, sinon tout avant « · »
  const fromTitle = l?.title?.includes("·") ? l.title.split("·")[0]!.replace(company, "").trim() : "";
  // sans fiche produit, le serveur donne parfois le nom de la marque : « Beneunder的Beneunder » → on le refuse
  const brands = [company, input.company, l?.company].filter((b): b is string => !!b?.trim());
  // la marque est déjà dite (« Beneunder的… ») : on la retire du nom avant de le raccourcir
  const named = shortProduct(brands.reduce((rest, b) => rest.replace(b, ""), input.product ?? "").trim());
  const product = officialNames(named || shortProduct(fromTitle) || "产品");
  return { place, company, product, market: l?.market ?? "" };
}

/** nom court d'une catégorie brute : « 服装 / 外套 / 棉服（Doudoune）» → « 棉服 » ; « 女款防晒外套（户外服装）» → « 女款防晒外套 » */
export function shortProduct(raw: string | undefined): string {
  const parts = (raw ?? "").split(/\s*[\/／>›»|]\s*/).map((x) => x.trim()).filter(Boolean);
  const last = (parts.at(-1) ?? "").replace(/[（(][^）)]*[）)]/g, "").replace(/\s+/g, " ").trim();
  return [...last].length > 16 ? [...last].slice(0, 16).join("") : last;
}

/** noms de régions conformes partout */
function conform(story: Story): Story {
  return JSON.parse(officialNames(JSON.stringify(story))) as Story;
}

/** l'histoire sans IA : toujours disponible */
export function rulesStory(input: StoryInput, facts = pickStoryFacts(input.lesson, input.pitch ?? null)): Story {
  const { place, product, market } = meta(input);
  const known = productFacts(input.detail);
  const used = new Set<string>();
  const drafts = facts.map((f, i) => draftOf(f, product, place, i, known, used));
  const story = assemble(input, drafts, people(market, place), "rules");
  if (facts.length && facts.every((f) => f.kind === "basic") && story.opening[1]) {
    story.opening[1] = { ...story.opening[1], text: `他们的问题来自${place}出海基础包：当地的规定、收货和付款习惯。选对回答，就能成交！` };
  }
  return story;
}

/* ---------- version écrite par Claude ---------- */

/**
 * Claude écrit parfois un geste avant la réplique : « Emily 看了看包裹单，抬头问你。我买东西比较谨慎… ».
 * Le geste (phrase qui commence par le nom) passe au narrateur, la bulle du client garde la réplique.
 */
function splitIntro(narrator: StoryLine, said: StoryLine, name: string | undefined): StoryLine[] {
  const t = said.text;
  const cut = t.indexOf("。");
  if (!name || !t.startsWith(name) || cut < 0 || cut === t.length - 1) return [narrator, said];
  return [
    { ...narrator, text: `${narrator.text}${t.slice(0, cut + 1)}` },
    { ...said, text: t.slice(cut + 1).trim() },
  ];
}

const SYSTEM = `你是一款出海培训视觉小说的编剧。玩家是一家中国企业，正在目标市场向当地顾客推销产品；向导是知乎的刘看山。
你会收到每一回合的「事实」和代码写好的草稿。请把草稿改写得更自然、更像真实对话，但必须遵守：
- 只能使用提供的事实，不得编造数字、品牌、新闻或评价；草稿里的数字必须原样保留。
- 好的回答要针对顾客担心的那一点，用展示和说明打消顾虑；不得替企业许诺退换、赔偿、保修年限或折扣等草稿里没有的条件。
- 三个选项的说法要和其他回合不同，不要每回合都重复同一句话。
- 不改变每个选项的好坏（good 最好，ok 一般，bad 最差），也不改变回合数和顺序。
- 顾客的名字固定，不得改名，也不要引入新的人物。
- 事实里的买家原话（post.text）如果是外文：objection 里保留一小段外文原话（放在英文引号里，原样照抄，不改一个词），紧接着在括号里写中文意思，如 "runs small across the chest"（意思是：胸口和肩膀偏小）。不得把外文原话换成别的评价。
- 事实里有 doors（玩家刚在「找准卖点」里选过的门）时：good 必须用 good 门上的产品信息（数字原样保留），bad 必须保留 trap 门那句话的意思，tip 里保留「这扇门你在「找准卖点」里见过」这句提醒。
- 顾客说话符合人物设定（年龄、城市、性格），口语化，每句不超过 60 字（objection 里引用的外文原话和括号里的中文意思不算在内）；刘看山的点评亲切、简短，不超过 70 字。
- intro 是顾客开口说的第一句话，用第一人称，不要写动作或旁白（不要写「Emily 看了看……」这类描写）。
- 地名符合中国规范：写「中国香港」「中国澳门」「中国台湾」，不得把它们或西藏、新疆称为国家。
- 纯文本，简体中文，不要 Markdown。
按给定的 JSON 格式输出：rounds 里每个回合一项，顺序和草稿相同。`;

/** Le format imposé à Claude (sorties structurées) : le JSON reçu est toujours valide, même si un avis cité contient des guillemets. */
const ANSWER = { type: "object", properties: { text: { type: "string" }, tip: { type: "string" }, reaction: { type: "string" } }, required: ["text", "tip", "reaction"], additionalProperties: false };
const ROUNDS_SCHEMA = {
  type: "object",
  properties: {
    rounds: {
      type: "array",
      items: {
        type: "object",
        properties: { intro: { type: "string" }, objection: { type: "string" }, good: ANSWER, ok: ANSWER, bad: ANSWER },
        required: ["intro", "objection", "good", "ok", "bad"],
        additionalProperties: false,
      },
    },
  },
  required: ["rounds"],
  additionalProperties: false,
};

let client: Anthropic | null = null;

interface ClaudeRound {
  intro: string;
  objection: string;
  good: { text: string; tip: string; reaction: string };
  ok: { text: string; tip: string; reaction: string };
  bad: { text: string; tip: string; reaction: string };
}

const isText = (x: unknown, max = 120): x is string => typeof x === "string" && x.trim().length > 0 && [...x].length <= max;

function validRound(r: unknown): r is ClaudeRound {
  const o = r as ClaudeRound;
  return (
    !!o &&
    isText(o.intro) &&
    isText(o.objection, 260) &&
    (["good", "ok", "bad"] as const).every((q) => o[q] && isText(o[q].text, 160) && isText(o[q].tip, 160) && isText(o[q].reaction))
  );
}

async function claudeStory(input: StoryInput, facts: Fact[]): Promise<Story | null> {
  client ??= new Anthropic({ timeout: 40_000, maxRetries: 1 });
  const base = rulesStory(input, facts);
  const payload = {
    市场: base.place,
    企业: base.company,
    产品: base.product,
    回合: base.rounds.map((r, i) => {
      const c = base.customers.find((x) => x.id === r.customerId)!;
      const by = (q: "good" | "ok" | "bad") => r.choices.find((x) => x.quality === q)!;
      return {
        顾客: `${c.name}，${c.age}岁，${c.city}，${c.look}`,
        事实: facts[i],
        草稿: {
          intro: r.intro[1]!.text,
          objection: r.objection.text,
          good: { text: by("good").text, tip: by("good").tip },
          ok: { text: by("ok").text, tip: by("ok").tip },
          bad: { text: by("bad").text, tip: by("bad").tip },
        },
      };
    }),
  };
  const response = await client.messages.create({
    model: "claude-sonnet-5-5",
    max_tokens: 8000,
    system: SYSTEM,
    messages: [{ role: "user", content: JSON.stringify(payload, null, 2) }],
    output_config: { format: { type: "json_schema", schema: ROUNDS_SCHEMA } },
  });
  // refus ou réponse coupée : le JSON ne serait pas complet, on garde la version du code
  if (response.stop_reason !== "end_turn") return null;
  const json = response.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  if (!json) return null;
  const parsed = JSON.parse(json) as { rounds?: unknown[] };
  const rounds = parsed.rounds ?? [];
  if (rounds.length !== base.rounds.length || !rounds.every(validRound)) return null;

  // on ne remplace que les textes : la structure, les points et les preuves restent ceux du code
  const story: Story = {
    ...base,
    engine: "claude",
    rounds: base.rounds.map((r, i) => {
      const c = rounds[i] as ClaudeRound;
      return {
        ...r,
        intro: splitIntro(r.intro[0]!, { ...r.intro[1]!, text: c.intro.trim() }, base.customers.find((x) => x.id === r.customerId)?.name),
        objection: { ...r.objection, text: c.objection.trim() },
        choices: r.choices.map((ch) => ({
          ...ch,
          text: c[ch.quality].text.trim(),
          tip: c[ch.quality].tip.trim(),
          reaction: [{ ...ch.reaction[0]!, text: c[ch.quality].reaction.trim() }],
        })),
      };
    }),
  };
  const out = conform(story);
  return hasSensitive(JSON.stringify(out)) ? null : out;
}

/* ---------- points d'entrée ---------- */

/** L'histoire de « 实战演练 » pour ce cours : Claude si possible, sinon la version du code. */
export async function buildStory(input: StoryInput): Promise<Story> {
  const facts = pickStoryFacts(input.lesson, input.pitch ?? null);
  // version publique : les manches du 出海基础包 restent celles du code (pas d'appel, pas de coût)
  const useClaude = input.ai !== false && facts.some((f) => f.kind !== "basic") && Boolean(process.env.ANTHROPIC_API_KEY);
  if (useClaude) {
    try {
      const story = await claudeStory(input, facts);
      if (story) return story;
    } catch (err) {
      console.warn("ai/story : Claude indisponible, version simple à la place", err instanceof Error ? err.message : err);
    }
  }
  return rulesStory(input, facts);
}

/** Une histoire d'exemple (Allemagne, sac de voyage), pour construire l'écran sans serveur ni cours. */
export function sampleStory(): Story {
  const story = rulesStory({
    company: "ARNTREAL",
    product: "旅行包",
    lesson: {
      market: "de",
      place: "德国",
      company: "ARNTREAL",
      title: "ARNTREAL旅行包·德国",
      chapters: [
        {
          id: "pricing",
          scenes: [
            {
              visual: {
                kind: "hbars",
                unit: "€",
                items: [
                  { label: "较低（25%）", value: 45 },
                  { label: "中位数", value: 69 },
                  { label: "较高（75%）", value: 99 },
                  { label: "你们·Relic 旅行包", value: 149 },
                ],
              },
            },
          ],
        },
      ],
      proofs: {
        耐用性: {
          label: "耐用性",
          authors: 29,
          of: 75,
          percent: 39,
          negative: 34,
          posts: [{ author: null, where: "亚马逊买家评价 · www.amazon.de", url: null, sentiment: "negative", detail: "zipper broke after a month", text: "用了一个月拉链就坏了，这个价位不应该这样。" }],
        },
        尺寸: {
          label: "尺寸",
          authors: 18,
          of: 75,
          percent: 24,
          negative: 40,
          posts: [{ author: null, where: "Reddit · r/onebag", url: null, sentiment: "negative", detail: "too big for cabin", text: "说是登机箱尺寸，结果廉航不让带上飞机。" }],
        },
      },
      rules: [
        {
          topic: "退货规定",
          text: "欧盟网购享有 14 天无理由退货的权利，卖家必须清楚告知。",
          action: "在商品页和包装里写明 14 天退货流程。",
          sources: [{ title: "Your Europe · 退货权利", url: "https://europa.eu/youreurope/citizens/consumers/shopping/returns/index_en.htm" }],
        },
      ],
    },
  });
  // données inventées pour l'écran : le titre le dit, pour qu'on ne la montre pas par erreur comme un vrai cours
  return { ...story, title: `${story.title}（示例）` };
}
