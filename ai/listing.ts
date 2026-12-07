// ai/listing.ts — « 出海内容包 » : les annonces prêtes à publier (Amazon, TikTok Shop, site du vendeur), dans la
// langue du marché, où chaque phrase est reliée à sa source. Idée de lrh (知乎, pin 2112177556254479647), contrat
// dans shared/types.ts (fil Agent Mail #225).
//
// - Le code fixe la liste des faits utilisables, chacun avec sa source :
//   la fiche produit du vendeur (ProductDetail), les avis du marché (Lesson.proofs, « 他们想要什么 ») et les règles
//   du pays (Lesson.rules).
// - Claude écrit le texte dans la langue du marché, en citant les faits qu'il utilise. Il n'invente rien.
// - `checkClaims` relit chaque phrase :
//   - une phrase sans fait valable passe à `source: null` ;
//   - un chiffre absent des sources, un superlatif ou une certification que la fiche ne prouve pas sont signalés.
//   C'est une aide à la relecture, pas une garantie.
// - Ce qui manque à la fiche est demandé au vendeur (« 请补充重量 ») au lieu d'être deviné.
// - Sans clé (ou si Claude échoue), la version écrite par le code, en chinois : rien d'inventé non plus.

import Anthropic from "@anthropic-ai/sdk";
import type { ClaimSource, ListingClaim, ListingDraft, ListingMissing, ListingPlatform, ProductAnalysis, ProductDetail } from "../shared/types.js";
import type { StoryLesson } from "./story.js";
import { hasSensitive, officialNames } from "./wechat.js";

/* ---------- contrat ---------- */

export interface ListingInput {
  /** l'article analysé (CompanyProfile.productDetails[i]) */
  product: ProductAnalysis;
  /** le cours du marché (proofs, rules, scène « 他们想要什么 ») ; null s'il n'est pas prêt */
  lesson: StoryLesson | null;
  /** identifiant du marché : us, de, gz… */
  market: string;
  platforms: ListingPlatform[];
  /** false : jamais d'appel à Claude */
  ai?: boolean;
}

export interface ListingResult {
  drafts: ListingDraft[];
  missing: ListingMissing[];
  engine: "code" | "claude";
}

/** un fait utilisable dans une annonce, avec sa source */
export interface ListingFact {
  id: string;
  source: ClaimSource;
}

/* ---------- langue du marché ---------- */

const LANGUAGE: Record<string, string> = { us: "en", gb: "en", in: "en", au: "en", ca: "en", de: "de", fr: "fr", es: "es", it: "it", jp: "ja", kr: "ko", br: "pt", mx: "es" };
const LANGUAGE_NAME: Record<string, string> = { en: "英语", de: "德语", fr: "法语", es: "西班牙语", it: "意大利语", ja: "日语", ko: "韩语", pt: "葡萄牙语", zh: "简体中文" };

/** langue de l'annonce : celle du pays ; les villes chinoises (gz, sz, hk…) restent en chinois */
export function languageOf(market: string): string {
  return LANGUAGE[market] ?? "zh";
}

/* ---------- les faits ---------- */

const clip = (s: string, n: number) => {
  const chars = [...s.replace(/\s+/g, " ").trim()];
  return chars.length > n ? `${chars.slice(0, n - 1).join("")}…` : chars.join("");
};

/** ce que les acheteurs attendent, d'après le cours (scène « 他们想要什么 ») */
function wantsOf(lesson: StoryLesson | null): { title: string; text: string }[] {
  for (const c of lesson?.chapters ?? [])
    for (const s of c.scenes ?? [])
      if (s.visual?.kind === "list" && s.title === "他们想要什么")
        return ((s.visual.items ?? []) as { title?: string; text?: string }[])
          .filter((i) => i.title && i.text && !/暂无明显共识/.test(i.title))
          .map((i) => ({ title: i.title!, text: i.text! }));
  return [];
}

/** tous les faits utilisables : fiche produit (p…), marché (m…), règles (r…) */
export function factsOf(product: ProductAnalysis, lesson: StoryLesson | null): ListingFact[] {
  const d = product.detail;
  const out: ListingFact[] = [];
  const p = (ref: string, quote: string | null | undefined) => {
    if (quote?.trim() && !hasSensitive(quote)) out.push({ id: `p${out.length + 1}`, source: { kind: "product", ref, quote: officialNames(clip(quote, 160)) } });
  };
  p("name", d?.name || product.name);
  if (product.price != null) p("price", `${product.currency ?? ""} ${product.price}`.trim());
  if (d) {
    p("category", d.category);
    p("summary", d.summary);
    d.sellingPoints.forEach((x, i) => p(`sellingPoints[${i}]`, x));
    d.materials.forEach((x, i) => p(`materials[${i}]`, x));
    d.features.forEach((x, i) => p(`features[${i}]`, x));
    d.specs.forEach((x, i) => p(`specs[${i}]`, `${x.label}：${x.value}`));
    p("dimensions", d.dimensions);
    p("weight", d.weight);
    p("capacity", d.capacity);
    if (d.colors.length) p("colors", d.colors.join("、"));
    if (d.sizes.length) p("sizes", d.sizes.join("、"));
    d.useCases.forEach((x, i) => p(`useCases[${i}]`, x));
    d.certifications.forEach((x, i) => p(`certifications[${i}]`, x));
    p("care", d.care);
    p("origin", d.origin);
    p("manufacturing", d.manufacturing);
  }

  // marché : les thèmes dont les acheteurs parlent, avec leur part ; puis leurs attentes
  let m = 0;
  for (const pr of Object.values(lesson?.proofs ?? {})
    .filter((x) => x.label !== "其他" && x.percent > 0)
    .sort((a, b) => b.percent - a.percent)
    .slice(0, 5))
    out.push({ id: `m${++m}`, source: { kind: "market", ref: `${pr.label} ${pr.percent}%`, quote: `${pr.percent}% 的当地网友聊到「${pr.label}」${pr.negative != null ? `，其中 ${pr.negative}% 是负面评价` : ""}` } });
  for (const w of wantsOf(lesson).slice(0, 3)) out.push({ id: `m${++m}`, source: { kind: "market", ref: w.title, quote: clip(w.text, 120) } });

  // règles du pays
  let r = 0;
  for (const rule of (lesson?.rules ?? []).filter((x) => x.text.trim() && !hasSensitive(x.text)).slice(0, 4))
    out.push({ id: `r${++r}`, source: { kind: "rule", ref: rule.topic, quote: clip(`${rule.text} → ${rule.action}`, 160) } });
  return out;
}

/* ---------- ce qui manque à la fiche ---------- */

/** les infos que les plateformes et les acheteurs attendent, et que la fiche ne donne pas */
export function missingOf(d: ProductDetail | null, lesson: StoryLesson | null, platforms: ListingPlatform[]): ListingMissing[] {
  const out: ListingMissing[] = [];
  const need = (ok: boolean, field: string, why: string) => {
    if (!ok && !out.some((x) => x.field === field)) out.push({ field, ask: `请补充${field}`, why });
  };
  const amazon = platforms.includes("amazon");
  need(!!d?.materials.length, "材质", amazon ? "Amazon 详情页必填，买家也最常问" : "买家最常问用什么做的");
  need(!!d?.dimensions, "尺寸", amazon ? "Amazon 详情页必填" : "买家需要判断合不合用");
  need(!!d?.weight, "重量", "影响运费，也是买家比较的依据");
  if (platforms.includes("tiktok")) need(!!d?.useCases.length, "使用场景", "TikTok 视频要拍出真实的使用场景");
  // ce dont les acheteurs du marché parlent et que la fiche ne dit pas
  const themes = [...Object.values(lesson?.proofs ?? {}).map((p) => p.label), ...wantsOf(lesson).map((w) => w.title)].join(" ");
  const has = (re: RegExp) => !!d && re.test(JSON.stringify(d));
  if (/尺码|尺寸|大小|版型|size/i.test(themes)) need(!!d?.sizes.length || !!d?.dimensions || !!d?.specs.some((x) => /尺码|胸围|衣长|袖长|肩宽|腰围|长度|longueur|poitrine|manche|épaules|chest|length|sleeve|shoulder|waist/i.test(x.label)), "尺码表", "当地买家最常聊尺码与大小");
  if (/保暖|warm/i.test(themes)) need(has(/保暖|填充|克重|g\/m|warm/i), "保暖等级或填充量", "当地买家关心保暖程度");
  if (/防水|waterproof/i.test(themes)) need(has(/防水|IPX?\d|waterproof/i), "防水等级", "当地买家关心防水，没有等级就不能写防水");
  if (/续航|电池|battery/i.test(themes)) need(has(/续航|电池|mAh|小时|battery/i), "电池容量与续航", "当地买家关心能用多久");
  if (/承重|负重/.test(themes)) need(has(/承重|负重|kg/i), "承重", "当地买家常问能承多重");
  if (/保修|售后|warranty/i.test(themes)) need(has(/保修|质保|warranty/i), "保修政策", "当地买家关心坏了怎么办");
  // une règle du pays qui demande une certification que la fiche ne cite pas
  for (const r of lesson?.rules ?? [])
    if (/认证|CE|FCC|UKCA|BIS|KC|PSE/i.test(`${r.topic}${r.text}`) && !d?.certifications.length) {
      need(false, "认证证书", `当地规定：${clip(r.text, 40)}`);
      break;
    }
  return out;
}

/* ---------- relecture : source et risques ---------- */

// superlatifs et promesses impossibles à prouver (les plateformes les refusent souvent), en plusieurs langues
const HYPE =
  /最好|最佳|第一|顶级|绝对|永不|保证|治愈|100%\s*(安全|有效|防水)|\bbest\b|#\s?1\b|number one|guarantee|\bnever\b|perfect|miracle|100% (safe|waterproof)|\bbeste[nrs]?\b|garantiert|\bmeilleure?s?\b|garanti|최고|保証|最高/i;
// certifications et labels : il faut le certificat
const CERT = /\b(CE|FCC|UL|RoHS|BIS|ISI|FDA|CPC|UKCA|PSE|KC|ISO\s?\d+|OEKO-TEX|GOTS|REACH)\b|认证|证书|certified|zertifiziert|certifié/i;

// indice UV des vêtements : aux États-Unis, l'étiquette ne peut pas dépasser « UPF 50+ » (ASTM D6603, mesure AATCC 183) ;
// l'Australie (AS/NZS 4399) plafonne aussi à 50+. Ailleurs on prévient seulement.
const UPF = /UPF\s*[-:：]?\s*(\d+)/gi;
const UPF_CAPPED = new Set(["us", "ca", "au", "nz"]);
function upfRisk(text: string, market: string | undefined): ListingClaim["risk"] {
  const over = [...text.matchAll(UPF)].map((m) => Number(m[1])).filter((n) => n > 50);
  if (!over.length) return null;
  if (market && UPF_CAPPED.has(market.toLowerCase()))
    return {
      level: "block",
      why: `写了 UPF ${over[0]}：${market.toLowerCase() === "us" || market.toLowerCase() === "ca" ? "美国标签标准 ASTM D6603（按 AATCC 183 检测）" : "澳新标准 AS/NZS 4399"}规定 UPF 超过 50 只能标注「UPF 50+」，请改成「UPF 50+」`,
    };
  return { level: "warn", why: `写了 UPF ${over[0]}：多数国家的标签标准最高只标「UPF 50+」，请核对当地规定和检测报告` };
}

/** les chiffres d'un texte (« 680 g » → 680 ; « 1,5 kg » → 1.5) */
const numbers = (s: string) => [...s.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => Number(m[0].replace(",", "."))).filter((n) => Number.isFinite(n));

/** relit une phrase : risque éventuel, d'après ses sources */
function riskOf(c: ListingClaim, cited: ClaimSource[], facts: ListingFact[], market?: string): ListingClaim["risk"] {
  const text = `${c.text} ${c.textZh}`;
  const upf = upfRisk(text, market);
  if (upf) return upf;
  if (CERT.test(text)) {
    const certs = facts.filter((f) => f.source.ref.startsWith("certifications"));
    const named = [...text.matchAll(new RegExp(CERT.source, "gi"))].map((m) => m[0].toLowerCase());
    const proven = named.every((n) => /认证|证书|certified|zertifiziert|certifié/i.test(n) || certs.some((f) => f.source.quote.toLowerCase().includes(n)));
    if (!certs.length || !proven) return { level: "block", why: "提到认证，但商品资料里没有对应证书：没有证书不能写" };
  }
  // un chiffre qu'aucune source citée ne contient (on ignore les petits nombres d'énumération)
  const known = new Set(cited.flatMap((s) => numbers(`${s.quote} ${s.ref}`)));
  const strange = numbers(c.text).filter((n) => n > 4 && !known.has(n));
  if (strange.length) return { level: "block", why: `数字 ${strange.slice(0, 2).join("、")} 在资料里找不到，请核对` };
  if (HYPE.test(text)) return { level: "warn", why: "绝对化或夸大的说法，平台常会拒绝，建议改成可以验证的描述" };
  // la phrase ne s'appuie que sur les discussions du marché : ce que veulent les acheteurs n'est pas une preuve
  if (cited.length && !cited.some((x) => x.kind === "product") && cited.some((x) => x.kind === "market"))
    return { level: "warn", why: "只引用了当地讨论（买家想要什么），商品资料没有证明商品做到了：请补充依据或改成提问式说法" };
  if (CERT.test(text)) return { level: "warn", why: "提到认证：上架前准备好证书编号或扫描件" };
  return null;
}

/** une phrase écrite avec la liste des faits qu'elle utilise */
interface Written {
  text: string;
  textZh: string;
  facts: string[];
}

/** Relit une annonce : chaque phrase reçoit sa source (le premier fait cité qui existe) et son risque. */
export function checkClaims(draft: ListingDraft, facts: ListingFact[], used?: Map<ListingClaim, string[]>, market?: string): { draft: ListingDraft; unsourced: ListingClaim[] } {
  const unsourced: ListingClaim[] = [];
  const fix = (c: ListingClaim): ListingClaim => {
    const ids = used?.get(c) ?? [];
    const cited = ids.map((id) => facts.find((f) => f.id === id)?.source).filter((s): s is ClaimSource => !!s);
    // une phrase qui ne cite que le marché ou une règle parle du produit sans preuve : la source du produit d'abord
    const source = used ? (cited.find((s) => s.kind === "product") ?? cited[0] ?? null) : c.source;
    const out = { ...c, source, risk: riskOf(c, used ? cited : c.source ? [c.source] : [], facts, market) };
    if (!source) unsourced.push(out);
    return out;
  };
  return {
    draft: {
      ...draft,
      title: fix(draft.title),
      bullets: draft.bullets.map(fix),
      description: draft.description.map(fix),
      script: draft.script?.map((s) => ({ shot: s.shot, line: fix(s.line) })) ?? null,
    },
    unsourced,
  };
}

/* ---------- version écrite par le code (chinois) ---------- */

function codeDraft(platform: ListingPlatform, facts: ListingFact[], used: Map<ListingClaim, string[]>): ListingDraft {
  const of = (re: RegExp) => facts.filter((f) => re.test(f.source.ref));
  const claim = (f: ListingFact, text = f.source.quote, also: (ListingFact | undefined)[] = []): ListingClaim => {
    const c: ListingClaim = { text, textZh: text, source: f.source, risk: null };
    used.set(c, [f.id, ...also.filter((x): x is ListingFact => !!x).map((x) => x.id)]);
    return c;
  };
  const name = of(/^name$/)[0];
  const points = of(/^sellingPoints/);
  const details = [...of(/^materials/), ...of(/^(dimensions|weight|capacity)$/), ...of(/^specs/).slice(0, 3), ...of(/^certifications/)];
  const uses = of(/^useCases/);
  const market = facts.filter((f) => f.source.kind === "market");
  const rules = facts.filter((f) => f.source.kind === "rule" && /认证|合规|标签|吊牌|安全/.test(f.source.ref));
  const title: ListingClaim = name
    ? claim(name, [name.source.quote, points[0]?.source.quote].filter(Boolean).join(" · "), [points[0]])
    : { text: "商品名称待补充", textZh: "商品名称待补充", source: null, risk: null };
  const keywords = [...of(/^(category|features)/), ...uses].map((f) => clip(f.source.quote, 20)).slice(0, 8);
  const summary = of(/^summary$/).map((f) => claim(f));

  if (platform === "tiktok") {
    const opener = points[0] ?? name;
    const script = [
      ...(opener ? [{ shot: "开场：产品特写，3 秒内亮出最大卖点", line: claim(opener) }] : []),
      ...uses.slice(0, 3).map((u, i) => ({ shot: `使用场景 ${i + 1}：真人上手演示`, line: claim(u) })),
      ...details.slice(0, 1).map((f) => ({ shot: "细节特写：材质或参数", line: claim(f) })),
      ...of(/^price$/).map((f) => ({ shot: "结尾：价格与购买入口", line: claim(f, `现在入手：${f.source.quote}`) })),
    ];
    return { platform, language: "zh", title, bullets: points.slice(0, 3).map((f) => claim(f)), description: summary, script, keywords };
  }
  const bullets = [...points, ...details].slice(0, platform === "amazon" ? 5 : 6).map((f) => claim(f));
  // site du vendeur : on peut dire ce que les acheteurs du pays recherchent (c'est une source, pas une promesse)
  const description = [
    ...summary,
    ...(platform === "site" ? market.slice(0, 2).map((f) => claim(f, `当地买家关心：${f.source.ref}`)) : []),
    ...rules.slice(0, 1).map((f) => claim(f, `合规提示：${f.source.quote}`)),
  ];
  return { platform, language: "zh", title, bullets, description, script: null, keywords };
}

/* ---------- version Claude ---------- */

const PLATFORM_RULES: Record<ListingPlatform, string> = {
  amazon: "Amazon：标题 ≤ 180 字符，品牌+品类+关键属性；5 条卖点（bullets），每条以大写短语开头，写具体参数和用途；描述 2-3 段。",
  tiktok: "TikTok Shop：口语、短句、有画面；标题 ≤ 60 字符；3 条卖点；脚本 4-6 个镜头（shot 用中文写拍什么，text 是口播台词，每句 ≤ 20 个词）；描述 1-2 句。",
  site: "品牌官网：讲故事、讲场景；标题 ≤ 80 字符；3-6 条卖点；描述 2-4 段，可以写当地买家关心什么。",
};

const SYSTEM = `你是跨境电商文案，为中国卖家写海外上架内容。你会收到一份「事实清单」，每条事实有 id 和来源：
- p… 来自卖家的商品资料，是唯一能证明商品特点的来源；
- m… 来自当地市场的真实讨论（买家关心什么、占多少），只能用来决定强调什么，不能当作商品的特点；
- r… 来自当地规定。
规则：
- 每一句都必须在 facts 里列出它用到的事实 id；说商品特点的句子必须至少引用一条 p 事实。
- 只能使用事实清单里的内容。不得编造材质、尺寸、数字、认证、奖项、评价或品牌；数字必须原样照抄。
- 不用「最好」「第一」「保证」「best」「#1」「guarantee」这类绝对化说法。
- 本地化而不是直译：按平台和当地买家的习惯写，强调当地买家最关心的点（m 事实），但只在 p 事实能证明时才说商品做到了。
- text 用指定的语言写，textZh 是给卖家看的中文意思。
- 地名符合中国规范：写「中国香港」「中国澳门」「中国台湾」，不得把它们称为国家。
- 纯文本，不要 Markdown。
- 每个平台写一份 draft；只有 tiktok 写 script，其他平台 script 为 null。`;

const WRITTEN_SCHEMA = {
  type: "object",
  properties: { text: { type: "string" }, textZh: { type: "string" }, facts: { type: "array", items: { type: "string" } } },
  required: ["text", "textZh", "facts"],
  additionalProperties: false,
};
const DRAFTS_SCHEMA = {
  type: "object",
  properties: {
    drafts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          platform: { type: "string", enum: ["amazon", "tiktok", "site"] },
          title: WRITTEN_SCHEMA,
          bullets: { type: "array", items: WRITTEN_SCHEMA },
          description: { type: "array", items: WRITTEN_SCHEMA },
          script: {
            anyOf: [
              {
                type: "array",
                items: {
                  type: "object",
                  properties: { shot: { type: "string" }, ...WRITTEN_SCHEMA.properties },
                  required: ["shot", "text", "textZh", "facts"],
                  additionalProperties: false,
                },
              },
              { type: "null" },
            ],
          },
          keywords: { type: "array", items: { type: "string" } },
        },
        required: ["platform", "title", "bullets", "description", "script", "keywords"],
        additionalProperties: false,
      },
    },
  },
  required: ["drafts"],
  additionalProperties: false,
};

let client: Anthropic | null = null;

const isWritten = (x: unknown): x is Written =>
  !!x &&
  typeof (x as Written).text === "string" &&
  (x as Written).text.trim().length > 0 &&
  [...(x as Written).text].length <= 600 &&
  typeof (x as Written).textZh === "string" &&
  Array.isArray((x as Written).facts);

async function claudeDrafts(input: ListingInput, facts: ListingFact[], language: string): Promise<{ drafts: ListingDraft[]; used: Map<ListingClaim, string[]> } | null> {
  client ??= new Anthropic({ timeout: 180_000, maxRetries: 1 });
  const payload = {
    市场: input.lesson?.place ?? input.market,
    语言: `${LANGUAGE_NAME[language] ?? language}（${language}）`,
    平台: input.platforms.map((p) => ({ platform: p, 要求: PLATFORM_RULES[p] })),
    事实清单: facts.map((f) => ({ id: f.id, 来源: f.source.kind, 字段: f.source.ref, 内容: clip(f.source.quote, 300) })),
  };
  // Sortie structurée : l'API garantit un JSON qui suit DRAFTS_SCHEMA (plus de guillemets cassés).
  // Une réponse coupée (max_tokens) ou illisible : on réessaie une fois, puis la version code prend le relais.
  let parsed: { drafts?: unknown[] } | null = null;
  for (let attempt = 0; attempt < 2 && !parsed; attempt++) {
    const response = await client.messages
      .stream({
        model: "claude-sonnet-5-5",
        max_tokens: 32000,
        system: SYSTEM,
        output_config: { effort: "medium", format: { type: "json_schema", schema: DRAFTS_SCHEMA } },
        messages: [{ role: "user", content: JSON.stringify(payload) }],
      })
      .finalMessage();
    if (response.stop_reason === "refusal") return null;
    if (response.stop_reason === "max_tokens") {
      console.warn("ai/listing : réponse de Claude coupée (max_tokens), nouvel essai");
      continue;
    }
    const raw = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
    try {
      parsed = JSON.parse(raw) as { drafts?: unknown[] };
    } catch (err) {
      console.warn("ai/listing : JSON illisible, nouvel essai", err instanceof Error ? err.message : err);
    }
  }
  if (!parsed) return null;
  const used = new Map<ListingClaim, string[]>();
  const toClaim = (w: Written): ListingClaim => {
    const c: ListingClaim = { text: officialNames(w.text.replace(/\*\*|__/g, "").trim()), textZh: officialNames(w.textZh.trim()), source: null, risk: null };
    used.set(c, w.facts.filter((id): id is string => typeof id === "string"));
    return c;
  };
  const drafts: ListingDraft[] = [];
  for (const platform of input.platforms) {
    const d = (parsed.drafts ?? []).find((x) => (x as { platform?: unknown }).platform === platform) as
      | { title?: unknown; bullets?: unknown[]; description?: unknown[]; script?: unknown[] | null; keywords?: unknown[] }
      | undefined;
    if (!d || !isWritten(d.title) || !Array.isArray(d.bullets) || !d.bullets.length || !d.bullets.every(isWritten)) return null;
    const description = Array.isArray(d.description) ? d.description.filter(isWritten) : [];
    const script =
      platform === "tiktok" && Array.isArray(d.script)
        ? (d.script as { shot?: unknown }[])
            .filter((s) => typeof s.shot === "string" && isWritten(s))
            .map((s) => ({ shot: clip(s.shot as string, 60), line: toClaim(s as unknown as Written) }))
        : null;
    if (platform === "tiktok" && !script?.length) return null;
    drafts.push({
      platform,
      language,
      title: toClaim(d.title),
      bullets: d.bullets.slice(0, 6).map((b) => toClaim(b as Written)),
      description: description.slice(0, 4).map(toClaim),
      script,
      keywords: (d.keywords ?? []).filter((k): k is string => typeof k === "string" && k.trim().length > 0).map((k) => clip(k, 40)).slice(0, 10),
    });
  }
  return hasSensitive(JSON.stringify(drafts)) ? null : { drafts, used };
}

/* ---------- point d'entrée ---------- */

/** Les annonces du « 出海内容包 » : Claude dans la langue du marché si possible, sinon la version du code (chinois). */
export async function buildListings(input: ListingInput): Promise<ListingResult> {
  const platforms = input.platforms.length ? input.platforms : (["amazon", "tiktok", "site"] as ListingPlatform[]);
  const facts = factsOf(input.product, input.lesson);
  const missing = missingOf(input.product.detail, input.lesson, platforms);
  const language = languageOf(input.market);

  let drafts: ListingDraft[] | null = null;
  let engine: ListingResult["engine"] = "code";
  if (input.ai !== false && process.env.ANTHROPIC_API_KEY && facts.some((f) => f.source.kind === "product")) {
    try {
      const written = await claudeDrafts({ ...input, platforms }, facts, language);
      if (written) {
        drafts = [];
        for (const d of written.drafts) {
          const { draft, unsourced } = checkClaims(d, facts, written.used, input.market);
          drafts.push(draft);
          // une phrase sans source : le vendeur doit la justifier ou la retirer
          for (const c of unsourced.slice(0, 2))
            if (!missing.some((m) => m.field === clip(c.textZh, 16)))
              missing.push({ field: clip(c.textZh, 16), ask: `请提供依据，或删除这句：「${clip(c.textZh, 30)}」`, why: "这句话在商品资料里找不到出处" });
        }
        engine = "claude";
      }
    } catch (err) {
      console.warn("ai/listing : Claude indisponible, version simple à la place", err instanceof Error ? err.message : err);
    }
  }
  drafts ??= platforms.map((p) => {
    const used = new Map<ListingClaim, string[]>();
    return checkClaims(codeDraft(p, facts, used), facts, used, input.market).draft;
  });
  return { drafts, missing, engine };
}
