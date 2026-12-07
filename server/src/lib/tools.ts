// 出海工具箱 : les 6 outils du studio, calculés sur le passage du moteur qui a fabriqué le cours (EngineRun : avis
// du marché annotés, discussions Zhihu, 出海须知 avec leurs sources) et, pour les outils qui lisent un texte, sur
// une recherche Zhihu en direct et Claude.
//
// Principes repris des projets voisins du hackathon, réécrits ici :
//   - chaque verdict cite ses preuves (identifiants vérifiés par le code : une preuve inventée est retirée) ;
//     pas de preuve, pas de « 成立 » : la colonne passe à « 证据不足 » (LaunchAudit, branche UNVERIFIED) ;
//   - les notes et verdicts finaux sont calculés par le code, pas par le modèle (GoScout, 过海关) ;
//   - 内容体检 : les règles d'abord, chaque risque porte la phrase exacte du texte (sinon il est écarté) ;
//     verdict 放行 / 补检 / 扣关 selon la gravité (过海关) ;
//   - les réponses Zhihu publicitaires (代购, 加微, 领券…) sont écartées et comptées (LaunchAudit) ;
//   - chaque résultat dit d'où il vient : passage du moteur (date, taille de l'échantillon), Zhihu en direct ou
//     règles seules (GoScout, data_source).

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { AnthropicLlm, callWithBudget, type LlmClient } from "../../engine/analysis/index.ts";
import { researchWithBudget } from "../../engine/analysis/llm.ts";
import { CostLedger, createContext, FileCache, toMicros } from "../../engine/sources/index.ts";
import { zhihuSearch } from "../../engine/sources/providers/zhihu.ts";
import { BASE_CHECKED, baseRulesFor } from "./baseRules.js";
import type { EngineRun } from "./engine.js";
import type { Lesson } from "./lessonFromEngine.js";
import type { ProductDetail } from "../../../shared/types.js";

const CACHE = fileURLToPath(new URL("../../data/engine-cache/", import.meta.url));
const MODEL = "claude-sonnet-5-5";

/* ---------- ce que les outils gardent d'un passage du moteur (≈ 10 fois plus petit) ---------- */

export interface Proof {
  id: string;
  platform: string;
  url: string | null;
  title: string;
  text: string;
  votes: number | null;
  /** thèmes et ton repérés par le moteur dans ce message */
  aspects: { aspect: string; sentiment: string; detail: string }[];
}

export interface ToolBase {
  v: 1;
  at: string;
  market: { id: string; nameZh: string; languages: string[] };
  product: string;
  productZh: string;
  openQuestions: { title: string; url: string }[];
  rules: { topic: string; textZh: string; actionZh: string; sources: { title: string; url: string }[] }[];
  aspects: { id: string; label: string; definition: string }[];
  stats: { aspect: string; authors: number; prevalence: number; negativeShare: number | null; opinions: number; fragile: boolean }[];
  insights: { id: string; type: string; statementZh: string; actionZh: string; aspect: string | null; quote: string; quoteZh: string; evidenceIds: string[]; confidence: string }[];
  coverageNoteZh: string;
  sample: number;
  /** dépense du passage du moteur (Claude, Apify, recherche web…), en dollars */
  costUsd?: number;
  prices: { amount: number; currency: string }[];
  /** voix du marché (avis, forums) retenues et annotées par le moteur */
  market_voices: Proof[];
  /** discussions Zhihu lues par le moteur */
  zhihu: Proof[];
}

const cut = (s: string | null | undefined, n: number) => {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
};

/** liens sans paramètres de suivi (utm_… : l'identifiant de notre application Zhihu n'a pas à sortir) */
export const cleanUrl = (u: string | null | undefined) => {
  if (!u) return null;
  try {
    const x = new URL(u);
    for (const k of [...x.searchParams.keys()]) if (k.startsWith("utm_")) x.searchParams.delete(k);
    return x.toString();
  } catch {
    return u;
  }
};

type Ev = { id: string; platform: string; url?: string | null; title?: string | null; excerpt?: string | null; excerptZh?: string | null; engagement?: { score?: number | null } | null };
type Ann = { relevance?: number; aspects?: { aspect: string; sentiment: string; detail?: string }[]; price?: { amount: number; currency: string } | null };

/** réduit un passage du moteur à ce que les outils lisent */
export function slimRun(run: EngineRun, at = new Date().toISOString()): ToolBase {
  const a = run.analysis as unknown as {
    aggregates?: { sample?: { items?: number }; aspects?: { aspect: string; authors: number; prevalence: number; negativeShare: number | null; opinions: number; robustness?: { fragile?: boolean } }[] };
    annotations?: Record<string, Ann>;
    insights?: { id: string; type: string; statementZh: string; actionZh: string; aspect?: string | null; quote?: string; quoteZh?: string; evidenceIds?: string[]; confidence?: string }[];
    coverageNoteZh?: string;
  };
  const ann = a.annotations ?? {};
  const proof = (e: Ev, n: number): Proof => ({
    id: e.id,
    platform: e.platform,
    // lien mort au moment du cours (linkHealth.ts) : l'avis reste, sans lien
    url: e.url && run.links?.[e.url] === "dead" ? null : cleanUrl(e.url),
    title: cut(e.title, 80),
    text: cut(e.excerptZh || e.excerpt, n),
    votes: e.engagement?.score ?? null,
    aspects: (ann[e.id]?.aspects ?? []).map((x) => ({ aspect: x.aspect, sentiment: x.sentiment, detail: cut(x.detail, 120) })),
  });
  const evidence = run.evidence as unknown as Ev[];
  const voices = evidence
    .filter((e) => e.platform !== "zhihu" && (ann[e.id]?.relevance ?? 0) >= 1)
    .map((e) => proof(e, 360));
  const zhihu = (run.zhihu as unknown as Ev[])
    .slice()
    .sort((x, y) => (y.engagement?.score ?? 0) - (x.engagement?.score ?? 0))
    .slice(0, 120)
    .map((e) => proof(e, 300));
  return {
    v: 1,
    at,
    market: { id: run.market.id, nameZh: run.market.nameZh, languages: [...(run.market.languages ?? [])] },
    product: run.product,
    productZh: run.productZh ?? run.product,
    openQuestions: run.openQuestions ?? [],
    rules: (run.rules ?? []).map((r) => ({ topic: r.topic, textZh: r.textZh, actionZh: r.actionZh, sources: r.sources ?? [] })),
    aspects: run.aspects.map((x) => ({ id: x.id, label: x.label, definition: x.definition })),
    stats: (a.aggregates?.aspects ?? []).map((s) => ({
      aspect: s.aspect,
      authors: s.authors,
      prevalence: s.prevalence,
      negativeShare: s.negativeShare,
      opinions: s.opinions,
      fragile: !!s.robustness?.fragile,
    })),
    insights: (a.insights ?? []).map((i) => ({
      id: i.id,
      type: i.type,
      statementZh: i.statementZh,
      actionZh: i.actionZh,
      aspect: i.aspect ?? null,
      quote: i.quote ?? "",
      quoteZh: i.quoteZh ?? "",
      evidenceIds: i.evidenceIds ?? [],
      confidence: i.confidence ?? "",
    })),
    coverageNoteZh: a.coverageNoteZh ?? "",
    sample: a.aggregates?.sample?.items ?? 0,
    costUsd: run.costUsd,
    prices: Object.values(ann)
      .map((x) => x.price)
      .filter((p): p is { amount: number; currency: string } => !!p && p.amount > 0),
    market_voices: voices,
    zhihu,
  };
}

/** passage du moteur (fichier de server/data/engine-runs ou démo déjà réduite) → ToolBase, gardé en mémoire */
const bases = new Map<string, Promise<ToolBase>>();
export function toolBase(file: string): Promise<ToolBase> {
  let p = bases.get(file);
  if (!p) {
    p = (async () => {
      const raw = JSON.parse(await readFile(file, "utf8")) as EngineRun | ToolBase;
      return "v" in raw && raw.v === 1 ? raw : slimRun(raw as EngineRun);
    })();
    p.catch(() => bases.delete(file));
    bases.set(file, p);
  }
  return p;
}

/* ---------- outils communs ---------- */

// créé au premier appel : le .env est lu après le chargement des modules (index.ts)
let client: LlmClient | null = null;
const llm = () => (client ??= new AnthropicLlm());
const ledger = () => new CostLedger(toMicros(Number(process.env.TOOLS_BUDGET_USD) || 0.15));
export const toolsLlmAvailable = () => !!process.env.ANTHROPIC_API_KEY;

/** réponses Zhihu qui vendent quelque chose (LaunchAudit : 代办 / 加微 / 中介 / 包过) */
const AD = /代购|加微|加v|vx|微信号|私信我|私我|领券|优惠券|下单|旗舰店链接|返现|拼团|招代理|包过|中介|戳链接|点击链接/i;

export interface LiveZhihu {
  ok: boolean;
  items: Proof[];
  /** réponses écartées parce qu'elles vendent quelque chose */
  ads: number;
}

async function liveZhihu(query: string): Promise<LiveZhihu> {
  try {
    const ctx = createContext({ env: process.env, cache: new FileCache(`${CACHE}sources`), ledger: new CostLedger(toMicros(0.05)) });
    const res = await zhihuSearch(ctx, { query: query.slice(0, 60), count: 10 });
    const all = res.value;
    const keep = all.filter((x) => !AD.test(`${x.Title ?? ""} ${x.ContentText ?? ""}`));
    return {
      ok: true,
      ads: all.length - keep.length,
      items: keep.map((x, k) => ({
        id: `live:${k + 1}`,
        platform: "zhihu",
        url: cleanUrl(x.Url),
        title: cut(x.Title, 80),
        text: cut(x.ContentText, 300),
        votes: x.VoteUpCount ?? null,
        aspects: [],
      })),
    };
  } catch (err) {
    console.warn(`outils : recherche Zhihu impossible (${err instanceof Error ? err.message : err})`);
    return { ok: false, items: [], ads: 0 };
  }
}

/** mots d'un texte (chinois : paires de caractères ; autres langues : mots de 3 lettres et plus) */
function grams(t: string) {
  const s = t.toLowerCase();
  const out = new Set<string>();
  for (const w of s.match(/[a-z0-9]{3,}/g) ?? []) out.add(w);
  const han = s.replace(/[^一-鿿]/g, " ");
  for (const seg of han.split(/\s+/)) for (let i = 0; i + 1 < seg.length; i++) out.add(seg.slice(i, i + 2));
  return out;
}

/** les preuves du moteur les plus proches d'un texte (mots communs, thèmes, votes) */
function nearest(b: ToolBase, text: string, n: number, aspects: string[] = []): Proof[] {
  const q = grams(text);
  const want = new Set(aspects);
  const score = (p: Proof) => {
    let s = 0;
    for (const g of grams(`${p.title} ${p.text} ${p.aspects.map((x) => x.detail).join(" ")}`)) if (q.has(g)) s += 1;
    if (p.aspects.some((x) => want.has(x.aspect))) s += 4;
    return s + Math.log10(1 + (p.votes ?? 0)) * 0.3;
  };
  return [...b.market_voices, ...b.zhihu]
    .map((p) => ({ p, s: score(p) }))
    .filter((x) => x.s > 0.5)
    .sort((x, y) => y.s - x.s)
    .slice(0, n)
    .map((x) => x.p);
}

const proofLine = (p: Proof) =>
  `[${p.id}] (${p.platform}${p.votes ? `，${p.votes} 赞` : ""}) ${p.title ? `${p.title}：` : ""}${p.text}${p.aspects.length ? ` 〔${p.aspects.map((x) => `${x.aspect}/${x.sentiment}`).join("，")}〕` : ""}`;

const statLine = (b: ToolBase) =>
  b.stats
    .filter((s) => s.authors >= 2)
    .map((s) => {
      const label = b.aspects.find((x) => x.id === s.aspect)?.label ?? s.aspect;
      return `${s.aspect}（${label}）：${Math.round(s.prevalence * 100)}% 的作者提到，负面 ${s.negativeShare == null ? "?" : Math.round(s.negativeShare * 100)}%${s.fragile ? "（样本不稳）" : ""}`;
    })
    .join("\n");

const rulesLines = (b: ToolBase) => b.rules.map((r, k) => `[rule:${k + 1}] ${r.topic}：${r.textZh} → ${r.actionZh}`).join("\n");

/** cite : identifiants existants seulement */
function citeOf(b: ToolBase, extra: Proof[]) {
  const all = new Map<string, { id: string; platform: string; title: string; url: string | null; text: string }>();
  for (const p of [...b.market_voices, ...b.zhihu, ...extra]) all.set(p.id, { id: p.id, platform: p.platform, title: p.title, url: p.url, text: p.text });
  b.rules.forEach((r, k) =>
    all.set(`rule:${k + 1}`, { id: `rule:${k + 1}`, platform: "rule", title: r.topic, url: r.sources[0]?.url ?? null, text: r.textZh }),
  );
  for (const i of b.insights) all.set(i.id, { id: i.id, platform: "insight", title: "引擎结论", url: null, text: i.statementZh });
  return (ids: string[]) => [...new Set(ids)].map((id) => all.get(id)).filter((x): x is NonNullable<typeof x> => !!x).slice(0, 4);
}

export interface Source {
  /** engine : passage du moteur ; live : Zhihu en direct ; rules : règles seules (pas d'IA) */
  kind: "engine" | "live" | "rules";
  at: string;
  sample: number;
  zhihu: number;
  live: number;
  ads: number;
}
const source = (b: ToolBase, kind: Source["kind"], live?: LiveZhihu): Source => ({
  kind,
  at: b.at,
  sample: b.market_voices.length,
  zhihu: b.zhihu.length,
  live: live?.items.length ?? 0,
  ads: live?.ads ?? 0,
});

const SYSTEM_BASE = `你是「知乎出海」的出海顾问刘看山，帮中国企业判断产品在海外市场怎么卖。
只能根据给你的证据说话：每条判断都要在 evidenceIds 里写上支持它的证据编号（方括号里的编号，原样照抄），不能编号码。
证据不够就直说证据不足，不要猜。用简体中文，句子短、口语化，不用术语。`;

/* ================================================================
   卖点验证 — la promesse face à 3 publics, chaque verdict avec ses preuves
   ================================================================ */

const Col = z.object({
  verdict: z.enum(["ok", "part", "weak", "unknown"]),
  why: z.string(),
  evidenceIds: z.array(z.string()),
});
const ClaimOut = z.object({
  headline: z.string(),
  consumers: Col,
  pros: Col,
  rules: Col,
  better: z.string(),
});

export async function verifyClaim(b: ToolBase, claim: string) {
  const live = await liveZhihu(`${b.productZh} ${claim}`);
  const pool = nearest(b, claim, 40);
  // ce que les règles du marché repèrent dans la phrase : des preuves citables pour la colonne « 当地规则 »
  const checks: Proof[] = ruleRisks(claim, b.market.id).map((r, k) => ({
    id: `check:${k + 1}`,
    platform: "rule",
    url: null,
    title: `规则检查：${r.type}`,
    text: `「${r.quote}」${r.why}`,
    votes: null,
    aspects: [],
  }));
  const cite = citeOf(b, [...live.items, ...checks]);
  const res = await callWithBudget(
    llm(),
    ledger(),
    {
      op: "tool_claim",
      model: MODEL,
      effort: "low",
      maxTokens: 2_000,
      system: `${SYSTEM_BASE}
任务：检验企业想在${b.market.nameZh}说的一句卖点，从三个角度给结论：
- consumers：${b.market.nameZh}消费者在乎吗、信吗（看当地评价和讨论统计）；
- pros：懂行的人（知乎老用户、同行、买手）会不会质疑，有没有反例；
- rules：当地法规和平台规则允不允许这样说（看 rule 证据）。rule 证据里没有对应条款时，用你对当地广告法和消费者保护法的了解判断：虚假或误导的原产地、绝对化用语（最、所有、100%、永不）、没有依据的功效或安全承诺、编造的数据，都判 weak，并在 why 里说清是哪类风险、违反哪部法规。
verdict：ok=成立，part=部分成立，weak=不成立或有风险，unknown=证据不足。ok 和 part 必须有证据编号；没有证据编号时只能给 weak 或 unknown。
headline：一句话总评。better：更稳妥、能被证据支持的说法（同一语言，保持简短）；原句已经很好就留空。`,
      user: `<product>${b.productZh}（${b.product}）</product>
<claim>${claim}</claim>
<market_stats>\n${statLine(b)}\n</market_stats>
<engine_insights>\n${b.insights.map((i) => `[${i.id}] ${i.statementZh}`).join("\n")}\n</engine_insights>
<rules>\n${rulesLines(b) || "（无）"}\n</rules>
<evidence>\n${[...checks, ...pool, ...live.items].map(proofLine).join("\n")}\n</evidence>`,
      schema: ClaimOut,
    },
    1_200,
  );
  const d = res.data;
  const col = (c: z.infer<typeof Col>) => {
    const ev = cite(c.evidenceIds);
    // pas de preuve vérifiable : on ne laisse pas passer un « 成立 »
    const verdict = ev.length === 0 && c.verdict !== "weak" ? "unknown" : c.verdict;
    return { verdict, why: c.why, evidence: ev };
  };
  const cols = { consumers: col(d.consumers), pros: col(d.pros), rules: col(d.rules) };
  const pts = { ok: 2, part: 1, weak: 0, unknown: 0 } as const;
  const known = Object.values(cols).filter((c) => c.verdict !== "unknown");
  return {
    headline: d.headline,
    ...cols,
    /** 0–100, calculé par le code ; null quand aucun angle n'a de preuve */
    score: known.length ? Math.round((Object.values(cols).reduce((s, c) => s + pts[c.verdict], 0) / 6) * 100) : null,
    better: d.better.trim() && d.better.trim() !== claim.trim() ? d.better.trim() : "",
    source: source(b, live.ok ? "live" : "engine", live),
  };
}

/* ================================================================
   本地化改写 — avant / après dans la langue du marché, chaque changement justifié
   ================================================================ */

const LANG: Record<string, string> = { en: "英语", fr: "法语", de: "德语", zh: "简体中文", hi: "英语（印度）" };

/** la marque d'un cours : nom chinois et site officiel (l'écriture latine officielle s'y lit) */
export interface Brand {
  zh: string;
  url: string | null;
}

/** écriture latine de la marque lue dans le domaine du site (maogeping.com → maogeping), sinon null */
export function latinOf(url: string | null | undefined): string | null {
  try {
    const root = new URL(url ?? "").hostname.replace(/^www\./, "").split(".")[0] ?? "";
    return /^[a-z][a-z0-9]{3,}$/i.test(root) ? root.toLowerCase() : null;
  } catch {
    return null;
  }
}

/** fautes de frappe entre deux mots : lettre en trop, en moins, changée, ou deux lettres inversées (« Pechion ») */
const distance = (a: string, b: string) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i ? (j ? 0 : i) : j)));
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
    }
  return d[a.length]![b.length]!;
};

/**
 * Nom de marque presque juste → nom officiel, dans la même casse (« MAOGEPIN » → « MAOGEPING »). Seulement les mots
 * qui commencent par la même lettre et à une faute près (deux pour les noms de 9 lettres et plus) : « young » ne
 * devient pas « Joyoung ». Les glossaires dans la consigne ne sont qu'une incitation : le code vérifie.
 */
export function fixBrand(text: string, latin: string | null): string {
  if (!latin) return text;
  const max = latin.length >= 9 ? 2 : 1;
  return text.replace(/[A-Za-z][A-Za-z-]{2,}/g, (w) => {
    const lw = w.toLowerCase();
    // nom juste mais tout en minuscules (« signé pechoin ») : majuscule initiale, comme un nom propre
    if (w === latin) return latin[0]!.toUpperCase() + latin.slice(1);
    if (lw === latin || lw[0] !== latin[0] || Math.abs(lw.length - latin.length) > max || distance(lw, latin) > max) return w;
    if (w === w.toUpperCase()) return latin.toUpperCase();
    return w[0] === w[0]!.toUpperCase() ? latin[0]!.toUpperCase() + latin.slice(1) : latin;
  });
}

/** ce que la réécriture ne doit jamais retoucher */
function fixedNames(b: ToolBase, brand: Brand | null | undefined): string {
  const latin = latinOf(brand?.url);
  return [
    brand?.zh ? `品牌：${brand.zh}${latin ? `，外文名照官网（${brand.url}）的写法，即「${latin}」这个拼法，不要按拼音另拼；写成首字母大写或全大写，不要全小写` : ""}` : "",
    `产品：${b.productZh}（${b.product}）`,
  ]
    .filter(Boolean)
    .join("\n");
}

const DRAFT_RULES = (lang: string, nameZh: string) => `把中国企业的产品介绍改写成${lang}的商品页文案，像${nameZh}当地品牌自己写的商品页：自然、具体、有画面感。用当地商品页常见的样子：一个完整的产品标题（品牌 + 产品的完整名字，译出原文产品名里的每个部分），一句抓人的开头，再把原文的卖点写成两三个短段或要点（不要堆砌，整篇通常 60 到 150 个词）。可以用使用时的场景和感受增加画面感（这不算新事实）。行动号召可有可无，不要硬加。
硬性要求：
1. 品牌名和产品名照 <固定写法>，不要音译，不要自己拼。
2. 只写原文里有的事实：不加原文没有的功能、成分、功效、配件、赠品、认证、数字或服务。当地顾客的抱怨（比如泛红、刺痛）只能用来选重点，不能变成产品的新承诺。
3. 不用绝对化说法（最好、第一、100% 有效、保证）。
4. 护肤品和化妆品只写外观和使用感受，用当地常见的谨慎说法（法语 aide à…、英语 helps / visibly、德语 hilft / sichtbar…）；不写治疗、治愈、修复、消炎这类医疗说法，原文这样写也要改成外观说法（比如「舒缓泛红」→「让泛红看起来更平静」）。
5. 不写法规、标签和原产地信息。`;

const DraftOut = z.object({ text: z.string() });

/**
 * Premier temps de 本地化改写 : un rédacteur local écrit librement, avec une recherche web sur les façons de parler
 * du marché. Échec de la recherche : même consigne sans recherche. Banc du 6 décembre : la consigne imposait un appel
 * à l'achat (« Add it to your basket today ») et laissait le modèle réinventer la marque (« MAOGEPIN ») ; les plaintes
 * des avis devenaient des promesses (« beruhigt Rötungen »). D'où les cinq règles ci-dessus.
 */
async function freeDraft(b: ToolBase, text: string, lang: string, names: string, care: string): Promise<string | null> {
  const user = `<固定写法>\n${names}\n</固定写法>\n<当地顾客最在意>\n${care || "（未知）"}\n</当地顾客最在意>\n原文：\n${text}`;
  const rules = DRAFT_RULES(lang, b.market.nameZh);
  try {
    const r = await researchWithBudget(llm(), new CostLedger(toMicros(0.4)), {
      op: "tool_localize_draft",
      model: "claude-opus-5-5",
      maxSearches: 3,
      effort: "medium",
      maxTokens: 3_000,
      system: `你是${b.market.nameZh}最好的本地文案。可以用网页搜索看看当地同类商品页和广告怎么说话，也可以查品牌官网的外文写法。
${rules}
<当地顾客最在意> 是当地顾客讨论里最常提的点：原文已有的事实能回应就放在前面，不要为了回应而加新事实。
最后只输出改好的文案本身，放在一个 \`\`\`text 代码块里，不要别的。`,
      user,
    });
    const m = r.text.match(/```(?:text)?\s*([\s\S]*?)```/);
    const draft = (m?.[1] ?? r.text).trim();
    if (draft.length >= 10) return draft.slice(0, 3_000);
  } catch (err) {
    console.warn(`outils : premier jet de la réécriture avec recherche impossible (${err instanceof Error ? err.message : err})`);
  }
  try {
    const r = await callWithBudget(
      llm(),
      ledger(),
      { op: "tool_localize_draft_plain", model: "claude-opus-5-5", effort: "low", maxTokens: 2_000, system: `你是${b.market.nameZh}最好的本地文案。\n${rules}\ntext 里只放改好的文案。`, user, schema: DraftOut },
      800,
    );
    return r.data.text.trim().length >= 10 ? r.data.text.trim().slice(0, 3_000) : null;
  } catch (err) {
    console.warn(`outils : premier jet de la réécriture impossible (${err instanceof Error ? err.message : err})`);
    return null;
  }
}

const LocReview = z.object({
  edits: z.array(z.object({ quote: z.string(), replace: z.string(), why: z.string() })),
  afterZh: z.string(),
  changes: z.array(z.object({ what: z.string(), why: z.string(), evidenceIds: z.array(z.string()) })),
});

/** applique les corrections au premier jet : un passage introuvable mot pour mot est ignoré (et compté) */
export function applyEdits(draft: string, edits: { quote: string; replace: string }[]) {
  let text = draft;
  let skipped = 0;
  for (const e of edits) {
    if (!e.quote || !text.includes(e.quote)) {
      skipped++;
      continue;
    }
    text = text.replace(e.quote, e.replace);
  }
  return { text: text.replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim(), skipped };
}

/**
 * 本地化改写 en deux temps, comme les chaînes de rédaction publiées (Walmart, arXiv 2504.10391 : rédacteur →
 * relecteur → correcteur ; RefineBench : une liste de contrôles précise vaut mieux qu'une relecture libre) :
 *   1. un rédacteur local écrit librement (le ton) ;
 *   2. un relecteur coche une liste fermée (nom de marque, règles, faits absents du texte d'origine, promesses
 *      médicales ou absolues) et rend des corrections ponctuelles « passage exact → remplacement », que le code
 *      applique. Il ne réécrit jamais le texte : avant, la seconde passe réécrivait tout et aplatissait le ton
 *      (banc du 6 décembre : 0 victoire sur 5 contre Claude seul).
 * Enfin le code remet le nom officiel de la marque s'il est mal écrit.
 */
export async function localize(b: ToolBase, text: string, brand?: Brand | null) {
  const lang = LANG[b.market.languages[0] ?? "zh"] ?? "英语";
  const latin = latinOf(brand?.url);
  const names = fixedNames(b, brand);
  const care = b.insights
    .slice(0, 3)
    .map((i) => `- ${i.statementZh}`)
    .join("\n");
  const raw = await freeDraft(b, text, lang, names, care);
  if (!raw) throw new Error("premier jet impossible");
  const draft = fixBrand(raw, latin);
  // ce que les règles du marché interdisent, dans le texte d'origine et dans le premier jet
  const seen = new Set<string>();
  const hits = [...ruleRisks(text, b.market.id), ...ruleRisks(draft, b.market.id)].filter((r) => !seen.has(r.quote) && !!seen.add(r.quote));
  const pool = nearest(b, `${text} ${b.productZh}`, 15);
  const cite = citeOf(b, []);
  const res = await callWithBudget(
    llm(),
    ledger(),
    {
      op: "tool_localize",
      model: "claude-opus-5-5",
      effort: "medium",
      maxTokens: 3_000,
      system: `${SYSTEM_BASE}
任务：你是${b.market.nameZh}的广告合规编辑。<draft> 是当地文案写的${lang}初稿，语感已经很好。你只找问题、做最少的修改，不重写。
逐条检查：
1. 品牌名、产品名和 <固定写法> 是否一致；
2. <must_fix> 里的每个问题（照 fix 的方法改）；
3. 原文 <before> 没有的事实：功能、成分、功效、症状、配件、赠品、认证、数字、服务——删掉，或改回原文的说法；
4. 绝对化、无法证明或医疗功效的说法——护肤品和化妆品改成外观和感受的谨慎说法（法语 aide à…、英语 helps / visibly、德语 hilft / sichtbar…）；
5. 和 <rules> 冲突的说法。
edits：每个问题一条。quote 是初稿里一字不差的一整句（或用逗号分开的一整个分句），不要截半句；replace 是替换后的${lang}文字：要像当地文案自己写的一样地道，语气和节奏跟上下文一致，不用生硬的被动句（不要写「elle est aidée à」这种）；替换后整句必须通顺、语法正确；删除整句就写空字符串；why 用中文说明。没有问题就返回空数组。没问题的句子一个字都不要动，不要为了文风、卖点或证据去改。
afterZh：改好以后的版本的中文意思，方便老板看懂。
changes：相对企业原文 <before>，最重要的 3 到 5 条改动，每条说改了什么（what）、为什么（why），evidenceIds 填证据、结论（insight_N）或规则（rule:N）编号，没有就空数组。`,
      user: `<固定写法>\n${names}\n</固定写法>
<before>${text}</before>
<draft>${draft}</draft>
<must_fix>\n${hits.map((r) => `「${r.quote}」${r.type}：${r.why} 改法：${r.fix}`).join("\n") || "（无）"}\n</must_fix>
<rules>\n${rulesLines(b) || "（无）"}\n</rules>
<engine_insights>\n${b.insights.map((i) => `[${i.id}] ${i.statementZh}`).join("\n")}\n</engine_insights>
<evidence>\n${pool.map(proofLine).join("\n")}\n</evidence>`,
      schema: LocReview,
    },
    1_200,
  );
  const fixed = applyEdits(draft, res.data.edits);
  const after = fixBrand(fixed.text, latin);
  return {
    lang: b.market.languages[0] ?? "zh",
    after,
    afterZh: res.data.afterZh,
    changes: res.data.changes.slice(0, 5).map((c) => ({ what: c.what, why: c.why, evidence: cite(c.evidenceIds) })),
    /** ce que le relecteur a corrigé dans le premier jet (le reste du texte est celui du rédacteur) */
    review: {
      draft,
      edits: res.data.edits.map((e) => ({ quote: e.quote, replace: e.replace, why: e.why })),
      skipped: fixed.skipped,
      left: ruleRisks(after, b.market.id).map((r) => r.quote),
    },
    source: source(b, "engine"),
  };
}

/* ================================================================
   合规清单 — les 出海须知 du moteur, avec leurs sources officielles (aucun appel payant)
   ================================================================ */

export function compliance(b: ToolBase) {
  return {
    items: b.rules.map((r, k) => ({ id: `rule:${k + 1}`, cat: r.topic, title: r.actionZh, text: r.textZh, sources: r.sources })),
    /**
     * socle du pays (baseRules.ts) : obligations de base vérifiées à la main, sans celles que le moteur a déjà trouvées.
     * À part des items : ce n'est pas la recherche faite pour ce produit. `when` : seulement pour certains produits.
     */
    base: baseRulesFor(b.market.id, b.rules).map((r, k) => ({ id: `base:${k + 1}`, cat: r.topic, title: r.actionZh, text: r.textZh, sources: r.sources, when: r.when ?? null })),
    baseChecked: BASE_CHECKED,
    /** questions Zhihu ouvertes où l'entreprise peut répondre (et se faire connaître) */
    openQuestions: b.openQuestions,
    source: source(b, "engine"),
  };
}

/* ================================================================
   内容体检 — règles d'abord, puis Claude ; chaque risque cite la phrase exacte du texte
   ================================================================ */

type Severity = "high" | "medium" | "low";
interface RiskRule {
  re: RegExp;
  severity: Severity;
  type: string;
  why: string;
  fix: string;
  markets?: string[];
  /** le passage n'est pas un risque si les mots qui suivent correspondent (« 100% coton » : composition, pas promesse) */
  unless?: RegExp;
}

/**
 * « 100 % » suivi d'une matière : c'est une composition (étiquette textile obligatoire), pas une promesse. Banc du
 * 6 décembre : « 100% cotton gauze » bloquait une pub correcte. « 100% organic » ou « 100% BIS certified » restent
 * signalés (biologique et certifié sont des allégations à prouver).
 */
const COMPOSITION =
  /^\s*(?:pure\s+|pur\s+|reine\s+|de\s+|d'\s*)?(?:纯|全)?(?:棉|羊毛|羊绒|蚕丝|真丝|桑蚕丝|亚麻|涤纶|聚酯|cotton|coton|baumwolle|wool|laine|wolle|merino|m[ée]rinos|cashmere|cachemire|kaschmir|silk|soie|seide|linen|lin\b|leinen|polyester|nylon|polyamide|viscose|modal|lyocell|bamboo|bambou|bambus)/i;

const RISK_RULES: RiskRule[] = [
  { re: /最(好|强|棒|优|佳|低|便宜)|第一|顶级|唯一|国家级|全网最|best\b|no\.?\s?1|#1\b|number one/gi, severity: "high", type: "极限用语", why: "无法证明的绝对化说法，多数市场会被认定为虚假宣传。", fix: "改成可证明的具体说法（数据、测试条件）。" },
  { re: /100\s?%|百分百|永不|绝对|guaranteed|never fades|forever/gi, severity: "high", type: "绝对承诺", why: "承诺过满，一旦出问题就会被投诉或处罚。", fix: "写出测试条件和范围，比如「实验室测试 50 次水洗后」。", unless: COMPOSITION },
  { re: /治疗|治愈|抗癌|医用级|药用|预防皮肤癌|prevents? (skin )?cancer|cures?\b|medical[- ]grade|fda[- ]approved/gi, severity: "high", type: "功效声明", why: "涉及医疗功效：没有药品或医疗器械许可就不能这样写。", fix: "只描述产品本身的功能（遮挡紫外线），不提疾病。" },
  { re: /环保|绿色|零污染|零碳|天然无害|eco[- ]friendly|carbon[- ]neutral|biodegradable|sustainable/gi, severity: "medium", type: "绿色声明", why: "需要材料证明或第三方认证，否则可能被认定为「漂绿」。", fix: "写清是哪部分材料、什么认证，比如「面料含 30% 再生涤纶（GRS 认证）」。" },
  { re: /台湾国|中华民国|西藏国/g, severity: "high", type: "政治与地图", why: "涉及主权和地图的表述极其敏感，请删除。", fix: "删除。" },
  { re: /便宜货|山寨|仿(款|品)|dupe\b|knock-?off/gi, severity: "medium", type: "品牌形象", why: "让人联想到低质或侵权，损害品牌，也可能招来商标投诉。", fix: "改说具体优势，不和大牌做「平替」对比。" },
  { re: /made in (the )?usa|美国制造/gi, severity: "high", type: "原产地", why: "美国 FTC 要求「Made in USA」几乎全部在美国生产，中国生产的商品不能这样写。", fix: "如实标注原产地（Made in China / Designed in …）。", markets: ["US"] },
  { re: /upf\s?(5[1-9]|[6-9]\d|\d{3,})\+?/gi, severity: "medium", type: "UPF 标注", why: "美国 ASTM D6603 规定 UPF 最高只能标「UPF 50+」，写 UPF 100+ 会被认为夸大。", fix: "改成「UPF 50+」，并附检测报告编号。", markets: ["US", "UK"] },
  { re: /spf\s?\d+/gi, severity: "medium", type: "防晒指数", why: "SPF 是防晒霜的指标，衣服应使用 UPF；衣服写 SPF 容易被视为误导。", fix: "改成 UPF 并附检测标准。", markets: ["US", "UK", "FR", "DE"] },
  { re: /四件套|送钟/g, severity: "low", type: "文化禁忌", why: "「四」「送钟」在华人文化里不吉利，送礼文案要避开。", fix: "换个说法。" },
  { re: /纳粹|卐/g, severity: "high", type: "文化禁忌", why: "在欧洲（尤其德国）属于违法或极其敏感的内容。", fix: "删除。", markets: ["DE", "FR", "UK"] },
];

export interface Risk {
  quote: string;
  severity: Severity;
  type: string;
  why: string;
  fix: string;
  by: "rule" | "ai";
  evidence: { id: string; platform: string; title: string; url: string | null; text: string }[];
}

export function ruleRisks(text: string, market: string): Risk[] {
  const out: Risk[] = [];
  for (const r of RISK_RULES) {
    if (r.markets && !r.markets.includes(market)) continue;
    const quotes = new Set<string>();
    for (const m of text.matchAll(r.re)) {
      if (r.unless?.test(text.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 24))) continue;
      quotes.add(m[0]);
    }
    for (const m of quotes)
      out.push({ quote: m, severity: r.severity, type: r.type, why: r.why, fix: r.fix, by: "rule", evidence: [] });
  }
  return out;
}

const AuditOut = z.object({
  risks: z.array(
    z.object({
      quote: z.string(),
      severity: z.enum(["high", "medium", "low"]),
      type: z.string(),
      why: z.string(),
      fix: z.string(),
      evidenceIds: z.array(z.string()),
    }),
  ),
  rewrite: z.string(),
  toneTips: z.array(z.string()),
});

export async function audit(b: ToolBase, text: string) {
  const found = ruleRisks(text, b.market.id);
  const cite = citeOf(b, []);
  let rewrite = "";
  let toneTips: string[] = [];
  let kind: Source["kind"] = "rules";
  if (toolsLlmAvailable()) {
    try {
      const pool = nearest(b, text, 20);
      const res = await callWithBudget(
        llm(),
        ledger(),
        {
          op: "tool_audit",
          model: MODEL,
          effort: "low",
          maxTokens: 2_500,
          system: `${SYSTEM_BASE}
任务：在一段要在${b.market.nameZh}发布的广告、详情页或社媒文案里，找出会惹麻烦的地方：违规用语、无法证明的说法、文化误解、当地人反感的说法（看当地评价）、平台规则。
- risks：每条 quote 必须是原文里一字不差的片段（不超过 40 字）；severity：high=不改不能发，medium=建议改，low=语气问题；why 说清理由；fix 给出改法；evidenceIds 填依据（rule:N、证据编号），没有就留空数组。
  规则检查已经找到的问题（<rule_hits>）不用重复。没有问题就返回空数组，不要硬找。
- rewrite：改好的完整版本，用原文的语言。
- toneTips：1 到 3 条适合当地的语气建议。`,
          user: `<product>${b.productZh}（${b.product}）</product>
<text>${text}</text>
<rule_hits>\n${found.map((r) => `「${r.quote}」${r.type}`).join("\n") || "（无）"}\n</rule_hits>
<rules>\n${rulesLines(b) || "（无）"}\n</rules>
<market_stats>\n${statLine(b)}\n</market_stats>
<evidence>\n${pool.map(proofLine).join("\n")}\n</evidence>`,
          schema: AuditOut,
        },
        1_500,
      );
      kind = "engine";
      rewrite = res.data.rewrite;
      toneTips = res.data.toneTips.slice(0, 3);
      const seen = new Set(found.map((r) => r.quote.toLowerCase()));
      for (const r of res.data.risks) {
        const q = r.quote.trim();
        // la phrase doit être dans le texte, sinon le risque n'est pas vérifiable : écarté
        if (!q || !text.includes(q) || seen.has(q.toLowerCase())) continue;
        seen.add(q.toLowerCase());
        found.push({ quote: q, severity: r.severity, type: r.type, why: r.why, fix: r.fix, by: "ai", evidence: cite(r.evidenceIds) });
      }
    } catch (err) {
      console.warn(`outils : 内容体检 sans IA (${err instanceof Error ? err.message : err})`);
    }
  }
  const order: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
  found.sort((x, y) => order[x.severity] - order[y.severity]);
  // verdict calculé par le code (过海关) : un risque grave bloque, un risque moyen demande une reprise
  const verdict = found.some((r) => r.severity === "high") ? "hold" : found.some((r) => r.severity === "medium") ? "recheck" : "clear";
  return { verdict, risks: found, rewrite, toneTips, source: source(b, kind) };
}

/* ================================================================
   选品雷达 — les thèmes du marché, notés par le code : très discutés et souvent critiqués = opportunité
   ================================================================ */

export function radar(b: ToolBase) {
  const stats = b.stats.filter((s) => s.authors >= 2);
  const maxPrev = Math.max(0.01, ...stats.map((s) => s.prevalence));
  const label = (id: string) => b.aspects.find((x) => x.id === id)?.label ?? id;
  const ideas = stats
    .map((s) => {
      const heat = Math.round((s.prevalence / maxPrev) * 100);
      const pain = Math.round((s.negativeShare ?? 0) * 100);
      // note sur 100 : 55 % discussion (part des acheteurs qui en parlent), 45 % insatisfaction (part d'avis négatifs)
      const score = Math.round(heat * 0.55 + pain * 0.45);
      const negatives = b.market_voices
        .filter((p) => p.aspects.some((x) => x.aspect === s.aspect && (x.sentiment === "negative" || x.sentiment === "mixed")))
        .slice(0, 2)
        .map((p) => ({ id: p.id, platform: p.platform, url: p.url, text: p.aspects.find((x) => x.aspect === s.aspect)?.detail || p.text }));
      const insight = b.insights.find((i) => i.aspect === s.aspect);
      return {
        aspect: s.aspect,
        need: label(s.aspect),
        heat,
        pain,
        score,
        authors: s.authors,
        fragile: s.fragile,
        pains: negatives,
        action: insight?.actionZh ?? "",
        zhihuQuery: `${b.market.nameZh} ${b.productZh} ${label(s.aspect)}`,
      };
    })
    .sort((x, y) => y.score - x.score)
    .slice(0, 6);
  return { ideas, coverageNoteZh: b.coverageNoteZh, openQuestions: b.openQuestions, source: source(b, "engine") };
}

/* ================================================================
   引擎结论 — les enseignements du moteur, chacun avec ses preuves (sert au banc d'essai et au studio)
   ================================================================ */

export function insights(b: ToolBase) {
  const cite = citeOf(b, []);
  return {
    insights: b.insights.map((i) => ({
      id: i.id,
      type: i.type,
      statementZh: i.statementZh,
      actionZh: i.actionZh,
      confidence: i.confidence,
      quote: i.quote,
      quoteZh: i.quoteZh,
      evidence: cite(i.evidenceIds),
    })),
    coverageNoteZh: b.coverageNoteZh,
    source: source(b, "engine"),
  };
}

/* ================================================================
   利润计算 — les vrais prix relevés sur le marché + les règles qui coûtent (droits, retours)
   ================================================================ */

export function profit(b: ToolBase) {
  const byCur = new Map<string, number[]>();
  for (const p of b.prices) byCur.set(p.currency, [...(byCur.get(p.currency) ?? []), p.amount]);
  const [currency, list] = [...byCur.entries()].sort((x, y) => y[1].length - x[1].length)[0] ?? ["", []];
  const sorted = [...list].sort((x, y) => x - y);
  const q = (f: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(f * sorted.length))] : null);
  return {
    prices: sorted.length ? { currency, n: sorted.length, min: sorted[0], p25: q(0.25), median: q(0.5), p75: q(0.75), max: sorted[sorted.length - 1] } : null,
    /** règles qui pèsent sur la marge (droits de douane, taxes, retours, frais de plateforme) */
    costRules: b.rules
      .map((r, k) => ({ id: `rule:${k + 1}`, topic: r.topic, text: r.textZh, action: r.actionZh, sources: r.sources }))
      .filter((r) => /关税|税|清关|退|佣金|费用|物流|运费/.test(`${r.topic}${r.text}`)),
    source: source(b, "engine"),
  };
}

/* ================================================================
   刘看山助手 — une question libre sur le marché, répondue avec les données du moteur
   ================================================================
   Même règle que les autres outils : chaque point cite ses preuves (identifiants vérifiés par le code, une preuve
   inventée est retirée) ; un point sans preuve reste, mais marqué « 证据不足 ». Données : le passage du moteur qui a
   fait le cours (avis du marché annotés, discussions Zhihu, statistiques par thème, conclusions, 出海须知, prix
   relevés) et une recherche Zhihu en direct sur la question. */

const AskOut = z.object({
  answer: z.string(),
  points: z.array(z.object({ text: z.string(), evidenceIds: z.array(z.string()) })).max(4),
  followUps: z.array(z.string()).max(3),
});

export async function answerQuestion(b: ToolBase, question: string) {
  const live = await liveZhihu(`${b.productZh} ${question}`);
  const pool = nearest(b, question, 30);
  const cite = citeOf(b, live.items);
  const pr = profit(b).prices;
  const res = await callWithBudget(
    llm(),
    ledger(),
    {
      op: "tool_ask",
      model: MODEL,
      effort: "low",
      maxTokens: 1_800,
      system: `${SYSTEM_BASE}
任务：回答企业关于在${b.market.nameZh}卖「${b.productZh}」的一个问题。
- answer：直接回答，2 到 4 句，先给结论，再说最重要的理由。问到数字（预算、价格、比例）时，只用 market_stats、prices 和证据里的数字。
- points：最多 4 条要点，每条一句话，evidenceIds 写支持它的证据编号（方括号里的编号，原样照抄；规则用 rule:N，引擎结论用它的编号）。
- 证据里没有答案时，answer 里直说「现有资料里没有」，并说可以去哪里查；不要编。
- 问题让你写广告语或文案时：写在 answer 里，用${b.market.nameZh}当地语言写一句，后面附中文意思；不能用绝对化用语或没有依据的功效承诺。
- followUps：企业接下来可能想问的 2 到 3 个短问题。`,
      user: `<product>${b.productZh}（${b.product}）</product>
<question>${question}</question>
<market_stats>
${statLine(b) || "（无）"}
</market_stats>
<prices>${pr ? `${pr.n} 个在售商品，${pr.currency}：最低 ${pr.min}，四分之一 ${pr.p25}，中位 ${pr.median}，四分之三 ${pr.p75}，最高 ${pr.max}` : "（无）"}</prices>
<engine_insights>
${b.insights.map((i) => `[${i.id}] ${i.statementZh}${i.actionZh ? ` → ${i.actionZh}` : ""}`).join("\n") || "（无）"}
</engine_insights>
<rules>
${rulesLines(b) || "（无）"}
</rules>
<evidence>
${[...pool, ...live.items].map(proofLine).join("\n") || "（无）"}
</evidence>`,
      schema: AskOut,
    },
    1_200,
  );
  const d = res.data;
  const points = d.points
    .map((x) => ({ text: x.text.trim(), evidence: cite(x.evidenceIds).slice(0, 2) }))
    .filter((x) => x.text);
  return {
    answer: d.answer.trim(),
    points,
    followUps: d.followUps.map((x) => x.trim()).filter(Boolean).slice(0, 3),
    /** au moins un point appuyé par une preuve vérifiée */
    grounded: points.some((x) => x.evidence.length > 0),
    source: source(b, live.ok ? "live" : "engine", live),
  };
}

/* ================================================================
   找准卖点 — les salles du jeu des portes, préparées par le moteur
   ================================================================
   3 salles = les 3 soucis les plus cités par les acheteurs du marché (Lesson.proofs, chiffres comptés par le code,
   une vraie phrase d'acheteur recopiée telle quelle). Dans chaque salle, Sonnet choisit :
     - good : le fait de la fiche produit qui répond le mieux à ce souci (par son numéro : le code reprend le fait,
       et refuse une porte dont les chiffres ne sont pas dans le fait) ; aucun fait ne répond → « gap » ;
     - meh  : un autre fait, vrai mais qui ne répond pas à ce souci ;
     - trap : une phrase de vente tentante mais interdite ou risquée DANS CE PAYS, rattachée si possible à une règle
       du cours (出海须知, avec son lien officiel), avec pourquoi et quoi écrire à la place.
   Le web garde son calcul local en secours. Un seul appel à Claude par cours (gardé en mémoire). */

export interface PitchDoor {
  kind: "good" | "meh" | "trap" | "gap";
  text: string;
  why?: string;
  instead?: string;
  source?: { title: string; url: string | null };
}
export interface PitchRoom {
  label: string;
  adj: string;
  pct: number;
  negative: number | null;
  authors: number;
  of: number;
  quote: { text: string; url: string | null; where: string } | null;
  doors: PitchDoor[];
}
export interface Pitch {
  rooms: PitchRoom[];
  roof: string;
  proofs: string[];
  source: { kind: "engine"; at: string; facts: number; rules: number; reviews: number };
}

const shortFact = (t: string, n = 30) => {
  const x = t.replace(/\s+/g, " ").trim();
  if (x.length <= n) return x;
  const parts = x.split(/[，,；;。]/).filter(Boolean);
  let out = parts[0] ?? x;
  for (const q of parts.slice(1)) {
    if ((out + "，" + q).length > n) break;
    out += "，" + q;
  }
  return out.length > n + 4 ? `${out.slice(0, n)}…` : out;
};

/** les vrais points forts d'une fiche produit, sans doublon (même logique que web/src/pitch.ts) */
export function factsOf(d: ProductDetail | null): string[] {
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
  if (d.sizes.length > 1) add(`${d.sizes[0]} 到 ${d.sizes[d.sizes.length - 1]}，${d.sizes.length} 个尺码可选`);
  if (d.colors.length > 1) add(`${d.colors.length} 种颜色：${d.colors.map(plain).join("、")}`);
  d.sellingPoints.forEach(add);
  d.features.forEach(add);
  d.materials.forEach((m) => add(`面料/材质：${m}`));
  d.specs.forEach((x) => add(`${x.label}：${x.value}`));
  if (d.weight) add(`重量 ${d.weight}`);
  if (d.capacity) add(`容量 ${d.capacity}`);
  return out.slice(0, 16);
}

const PitchOut = z.object({
  rooms: z.array(
    z.object({
      adj: z.string(),
      good: z.object({ fact: z.string(), text: z.string() }).nullable(),
      meh: z.object({ fact: z.string(), text: z.string() }).nullable(),
      trap: z.object({ text: z.string(), rule: z.string().nullable(), why: z.string(), instead: z.string() }),
    }),
  ),
});

export async function buildPitch(l: Lesson, d: ProductDetail | null, productZh: string): Promise<Pitch | null> {
  const themes = Object.values(l.proofs ?? {})
    .filter((x) => x.authors >= 2 && !/其他|其它|other/i.test(x.label))
    .sort((a, b) => b.authors - a.authors)
    .slice(0, 3);
  if (!themes.length) return null;
  const facts = factsOf(d);
  const rules = (l.rules ?? []).slice(0, 14);
  const cat = d?.category || productZh || "产品";
  // pour la phrase clé : le nom court (« 女款防晒外套（户外服装） » → « 女款防晒外套 », « 厨房小家电 / 豆浆机 » → « 豆浆机 »)
  const catShort = (cat.split("/").pop() ?? cat).replace(/[（(][^）)]*[）)]/g, "").trim() || cat;
  const res = await callWithBudget(
    llm(),
    ledger(),
    {
      op: "tool_pitch",
      model: MODEL,
      effort: "low",
      maxTokens: 2_500,
      system: `你在给一个卖货小游戏出题，帮中国企业在${l.place}找准卖点。每个「房间」是${l.place}买家最关心的一件事，房间里有几扇门，每扇门上写一句卖点（简体中文，最多 26 个字）。
对每个房间（按给你的顺序）给出：
- adj：这个关注点对应的一个 2 到 3 字的形容词（如 合身、好看、轻便、耐用、值这个价、温和、好用），用来拼一句话卖点。
- good：产品资料里最能回应这个关注点的事实。fact 写事实编号（F1、F2…，原样照抄），text 把这个事实改写成门上的卖点，只能用这个事实里有的信息和数字，不能加任何新事实。没有任何事实能回应时 good 为 null。
- meh：另一个真实的事实（编号不同于 good），说的是真的，但和这个关注点无关。没有时为 null。
- trap：一句很有诱惑力、但在${l.place}不能这么说或有风险的卖点（绝对化用语、没有依据的功效或健康承诺、虚假认证、误导原产地、贬低对手等），要和这个关注点有关、和产品有关，三个房间的 trap 类型尽量不同。rule 写最相关的规则编号（R1、R2…），没有对应规则时为 null。why：一句话说清在${l.place}为什么不行（可以点名当地法规）。instead：一句更稳妥的说法（最好用产品资料里的真实事实）。
三个房间的 good 尽量用不同的事实编号。只根据给你的资料，不要编造产品事实。`,
      user: `<product>${cat}（${productZh}）</product>
<facts>\n${facts.map((f, k) => `F${k + 1}：${f}`).join("\n") || "（没有产品资料）"}\n</facts>
<certifications>${(d?.certifications ?? []).join("、") || "（无）"}</certifications>
<rooms>\n${themes.map((t, k) => `房间${k + 1}：「${t.label}」${t.percent}% 的买家提到，其中负面 ${t.negative ?? "?"}%。买家原话：${t.posts.slice(0, 3).map((x) => x.detail || x.text.slice(0, 80)).join(" / ")}`).join("\n")}\n</rooms>
<rules>\n${rules.map((r, k) => `R${k + 1}：${r.topic}：${r.text}`).join("\n") || "（无）"}\n</rules>`,
      schema: PitchOut,
    },
    1_500,
  );
  const out = res.data.rooms;
  const factOf = (id: string | undefined) => {
    const k = Number(/^F(\d+)$/i.exec(id?.trim() ?? "")?.[1] ?? 0) - 1;
    return k >= 0 && k < facts.length ? facts[k] : null;
  };
  // une porte « vraie » ne peut pas porter un chiffre absent du fait qu'elle cite : sinon on prend le fait lui-même
  const faithful = (text: string, fact: string) => {
    const t = text.replace(/\s+/g, " ").trim();
    const nf = new Set(fact.match(/\d+(?:\.\d+)?/g) ?? []);
    const ok = (t.match(/\d+(?:\.\d+)?/g) ?? []).every((n) => nf.has(n));
    return ok && t.length <= 34 ? t : shortFact(fact);
  };
  // un même fait ne gagne pas deux salles (la carte des arguments se répéterait) : la 2e devient « à compléter »
  const won = new Set<string>();
  const rooms: PitchRoom[] = themes.map((t, k) => {
    const o = out[k];
    const doors: PitchDoor[] = [];
    const g0 = factOf(o?.good?.fact);
    const gf = g0 && !won.has(g0) ? g0 : null;
    if (gf) won.add(gf);
    if (o?.good && gf) doors.push({ kind: "good", text: faithful(o.good.text, gf), source: { title: shortFact(gf, 60), url: null } });
    else doors.push({ kind: "gap", text: `先补上「${t.label}」的资料，再写这一条` });
    const mf = factOf(o?.meh?.fact);
    if (o?.meh && mf && mf !== gf) doors.push({ kind: "meh", text: faithful(o.meh.text, mf), source: { title: shortFact(mf, 60), url: null } });
    if (o?.trap?.text) {
      const rk = Number(/^R(\d+)$/i.exec(o.trap.rule?.trim() ?? "")?.[1] ?? 0) - 1;
      const r = rk >= 0 && rk < rules.length ? rules[rk] : null;
      doors.push({
        kind: "trap",
        text: o.trap.text.replace(/\s+/g, " ").trim().slice(0, 34),
        why: o.trap.why.trim(),
        instead: o.trap.instead.trim(),
        ...(r ? { source: { title: r.sources[0]?.title || r.topic, url: r.sources[0]?.url ?? null } } : {}),
      });
    }
    const post = t.posts.find((x) => x.sentiment === "negative") ?? t.posts[0];
    let q = post?.text.replace(/\s+/g, " ").trim() ?? "";
    if (q.length > 130) q = `${q.slice(0, 128)}…`;
    return {
      label: t.label,
      adj: (o?.adj || t.label).trim().slice(0, 4),
      pct: t.percent,
      negative: t.negative,
      authors: t.authors,
      of: t.of,
      quote: post && q ? { text: q, url: post.url, where: post.where } : null,
      doors,
    };
  });
  const adjs = rooms.map((r) => r.adj);
  const roof =
    adjs.length >= 3 ? `一款${adjs[0]}、${adjs[1]}，又${adjs[2]}的${catShort}` : adjs.length === 2 ? `一款${adjs[0]}又${adjs[1]}的${catShort}` : `一款${adjs[0]}的${catShort}`;
  const of = themes[0].of;
  return {
    rooms,
    roof,
    proofs: [...facts.filter((f) => /\d/.test(f)).slice(0, 4).map((f) => shortFact(f)), `${of} 条${l.place}买家评价`],
    source: { kind: "engine", at: new Date().toISOString(), facts: facts.length, rules: rules.length, reviews: of },
  };
}

/* ---------- cache des réponses payantes (même outil, même cours, même texte → même réponse) ---------- */

const answers = new Map<string, unknown>();
export function cachedAnswer<T>(tool: string, file: string, input: string, make: () => Promise<T>): Promise<T> {
  const key = createHash("sha1").update(`${tool}\n${file}\n${input}`).digest("hex");
  if (answers.has(key)) return Promise.resolve(answers.get(key) as T);
  return make().then((r) => {
    if (answers.size > 300) answers.delete(answers.keys().next().value as string);
    answers.set(key, r);
    return r;
  });
}

/** aides partagées avec la vérification d'une pub (lib/adCheck.ts) */
export { citeOf, nearest, proofLine, rulesLines, source, statLine, SYSTEM_BASE };
export const toolsLlm = () => llm();
export const toolsLedger = (usd?: number) => (usd ? new CostLedger(toMicros(usd)) : ledger());
