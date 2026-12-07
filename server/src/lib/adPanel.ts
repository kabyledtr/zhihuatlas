// « 三位当地评审 » (demande de Flo, idée vue chez un concurrent mais avec de vraies sources) : dans 广告熬制锅, trois
// personnes du pays relisent la pub d'origine AVANT la réécriture : chacune dit ce qui ne va pas et comment le
// corriger, et la réécriture applique ces corrections. Pas de notes (elles se notaient elles-mêmes).
// - l'acheteur local parle avec un vrai avis local trouvé par le moteur ;
// - le contrôleur des pubs parle avec une vraie règle officielle (Lesson.rules) ;
// - le connaisseur Zhihu parle avec une vraie réponse Zhihu.
// Chaque critique doit citer SA preuve (bonne famille, identifiant existant) : sinon le code la retire. Pas de preuve
// pour un rôle : ce rôle ne parle pas.

import { z } from "zod";
import { callWithBudget } from "../../engine/analysis/index.ts";
import type { ProductDetail } from "../../../shared/types.js";
import { baseRulesFor } from "./baseRules.js";
import { citeOf, nearest, proofLine, SYSTEM_BASE, type ToolBase, toolsLedger, toolsLlm } from "./tools.js";

const MODEL = "claude-sonnet-5-5";

const Out = z.object({
  critics: z.array(
    z.object({
      role: z.enum(["buyer", "regulator", "zhihu"]),
      name: z.string(),
      who: z.string(),
      says: z.string(),
      fix: z.string(),
      evidenceId: z.string(),
    }),
  ),
});

const ROLE_ZH = { buyer: "当地买家", regulator: "当地广告审核", zhihu: "知乎上的出海老手" } as const;

export async function adPanel(b: ToolBase, before: string) {
  // avis locaux : souvent dans la langue du pays, peu de mots communs avec une pub en chinois ; on complète avec les
  // plus votés pour que l'acheteur ait toujours de quoi parler
  const near = nearest(b, `${before} ${b.productZh} ${b.product}`, 30);
  const local = [...near.filter((p) => p.platform !== "zhihu"), ...[...b.market_voices].sort((x, y) => (y.votes ?? 0) - (x.votes ?? 0))]
    .filter((p, i, a) => a.findIndex((q) => q.id === p.id) === i)
    .slice(0, 8);
  const zh = near.filter((p) => p.platform === "zhihu").slice(0, 6);
  // règles : celles trouvées par le moteur pour ce produit, puis le socle officiel du pays (baseRules.ts)
  const regs = [
    ...b.rules.map((r, k) => ({ id: `rule:${k + 1}`, title: r.topic, text: `${r.textZh} → ${r.actionZh}`, url: r.sources[0]?.url ?? null })),
    ...baseRulesFor(b.market.id, b.rules).map((r, k) => ({ id: `base:${k + 1}`, title: r.topic, text: `${r.textZh} → ${r.actionZh}`, url: r.sources[0]?.url ?? null })),
  ];
  const rules = regs.map((r) => `[${r.id}] ${r.title}：${r.text}`).join("\n");
  if (!local.length && !zh.length && !regs.length) return null;
  const res = await callWithBudget(
    toolsLlm(),
    toolsLedger(0.1),
    {
      op: "tool_adcheck_panel",
      model: MODEL,
      effort: "low",
      maxTokens: 1_500,
      system: `${SYSTEM_BASE}
任务：请三位评审读这条要在${b.market.nameZh}投放的广告（还没改），各自说出最大的问题，以及具体要怎么改。
- buyer（当地买家）：只能依据 <local_voices> 里的一条，evidenceId 填它的编号。name 用${b.market.nameZh}常见的名字，who 写年龄城市职业（≤ 16 字）。用第一人称、口语说看到广告的真实反应。
- regulator（当地广告审核）：只能依据 <rules> 里的一条，evidenceId 填它的编号（rule:N 或 base:N）。name 写「广告审核员」，who 写所在机构类型（≤ 16 字，不写具体人名）。说这条广告合不合规。
- zhihu（知乎上的出海老手）：只能依据 <zhihu> 里的一条回答，evidenceId 填它的编号。name 写「知乎答主」，who 写「卖过${b.market.nameZh}的中国卖家」这类身份（≤ 16 字，不冒充具体用户）。说「知乎上有人提醒……」这样的经验。
每位：says 一句话说看到这条广告的反应和最大的问题（≤ 50 字）；fix：具体要怎么改（≤ 40 字，能直接照做；真的没问题才写空字符串）。
对应的依据里没有相关内容，就不要这位评审。
不要编造数字、法条或原话。`,
      user: `<product>${b.productZh}</product>
<ad>${before.slice(0, 1_500)}</ad>
<local_voices>\n${local.map(proofLine).join("\n") || "（无）"}\n</local_voices>
<rules>\n${rules || "（无）"}\n</rules>
<zhihu>\n${zh.map(proofLine).join("\n") || "（无）"}\n</zhihu>`,
      schema: Out,
    },
    1_500,
  );
  const cite = citeOf(b, [...local, ...zh]);
  const ok = {
    buyer: new Set(local.map((p) => p.id)),
    zhihu: new Set(zh.map((p) => p.id)),
    regulator: new Set(regs.map((r) => r.id)),
  };
  const seen = new Set<string>();
  const critics = res.data.critics
    // une seule critique par rôle, et seulement avec une preuve de SA famille qui existe vraiment
    .filter((c) => ok[c.role].has(c.evidenceId.trim()) && !seen.has(c.role) && seen.add(c.role))
    .map((c) => ({
      role: c.role,
      roleZh: ROLE_ZH[c.role],
      name: c.name.slice(0, 20),
      who: c.who.slice(0, 24),
      says: c.says.trim(),
      fix: c.fix.trim(),
      evidence:
        c.role === "regulator"
          ? (() => {
              const g = regs.find((r) => r.id === c.evidenceId.trim())!;
              return { id: g.id, platform: "rule", title: g.title, url: g.url, text: g.text };
            })()
          : (cite([c.evidenceId.trim()])[0] ?? null),
    }))
    .sort((x, y) => ["buyer", "regulator", "zhihu"].indexOf(x.role) - ["buyer", "regulator", "zhihu"].indexOf(y.role));
  return critics.length ? { critics } : null;
}

/* ---------- réécriture unique : les corrections des trois + les vrais faits du produit + les infos tapées par l'entreprise ---------- */

const FinalOut = z.object({
  after: z.string(),
  afterZh: z.string(),
  added: z.array(z.object({ what: z.string(), fact: z.string() })),
  blanks: z.array(z.string()),
});

/** les faits du produit tels que la fiche les donne (rien d'autre ne peut entrer dans la pub) */
export function factLines(d: ProductDetail | null): string {
  if (!d) return "";
  const l: string[] = [];
  const add = (k: string, v: string | null | undefined | string[]) => {
    const t = Array.isArray(v) ? v.filter(Boolean).join("、") : (v ?? "");
    if (t.trim()) l.push(`${k}：${t.trim()}`);
  };
  add("名称", d.name);
  add("类别", d.category);
  add("成分/材质", d.materials);
  add("容量", d.capacity);
  add("产地", d.origin);
  add("工艺", d.manufacturing);
  add("功能", d.features);
  add("卖点", d.sellingPoints);
  add("用法/场景", d.useCases);
  add("认证", d.certifications);
  for (const s of d.specs.slice(0, 8)) add(s.label, s.value);
  add("简介", d.summary);
  return l.join("\n");
}

export async function adFinal(
  b: ToolBase,
  after: string,
  fixes: { roleZh: string; fix: string }[],
  facts: string,
): Promise<z.infer<typeof FinalOut>> {
  const lang = b.market.languages[0] ?? "en";
  const res = await callWithBudget(
    toolsLlm(),
    toolsLedger(0.08),
    {
      op: "tool_adcheck_final",
      model: MODEL,
      effort: "low",
      maxTokens: 2_000,
      system: `${SYSTEM_BASE}
任务：把 <after>（已经改过一次的${b.market.nameZh}广告）再改一版，落实 <fixes> 里三位当地评审的意见。
- 只能用 <product_facts> 里写明的事实补内容（成分、用法、容量、产地、认证……），每补一处，在 added 里写 what（补了什么）和 fact（依据的原文）。
- <product_facts> 里没有的信息（原价、活动截止日期、检测报告、具体数字……）绝不编造：在广告里写成「【待填：xxx】」占位，并把 xxx 写进 blanks。
- 保留 <after> 已经改好的地方，不重新加夸大、绝对化或医疗说法。
- 广告正文只写给顾客看的文字。关于画面、图片、照片、排版的意见（如「加产品图」）不要写进正文，也不要写成方括号备注：图片由后面的修图步骤处理。
- after：完整的新广告，用当地语言（${lang}），长度和 <after> 相近；afterZh：它的中文意思。`,
      user: `<after>${after.slice(0, 1_500)}</after>
<fixes>\n${fixes.map((f) => `${f.roleZh}：${f.fix}`).join("\n")}\n</fixes>
<product_facts>\n${facts || "（无）"}\n</product_facts>`,
      schema: FinalOut,
    },
    1_000,
  );
  const o = res.data;
  // un ajout doit citer un fait qui est vraiment dans la fiche ; une case 【待填】 doit être dans le texte
  const flat = (s: string) => s.replace(/\s+/g, "");
  // un fait cité doit avoir au moins un morceau de 4 caractères tiré de la fiche (le modèle reformule un peu)
  const F = flat(facts);
  const fromSheet = (t: string) => {
    const x = flat(t);
    for (let i = 0; i + 4 <= x.length; i++) if (F.includes(x.slice(i, i + 4))) return true;
    return false;
  };
  // les cases à remplir : lues dans les deux versions (une case laissée seulement dans la version locale doit aussi
  // apparaître dans « 发布前请补上 »), y compris traduite en « [TBD: …] »
  const blanks = [
    ...new Set([...`${o.afterZh}\n${o.after}`.matchAll(/【待填[：:]\s*([^】]+)】|\[(?:TBD|待填)[：:]\s*([^\]]+)\]/g)].map((m) => (m[1] ?? m[2])!.trim())),
  ].slice(0, 8);
  // garde-fou : une note de mise en page entre crochets (« [Photo produit : …, à ajouter] », « [图片：…] ») n'a rien à
  // faire dans le texte de la pub ; les cases 【待填：…】/[TBD: …] restent
  const VISUAL = /[ \t]*[［[](?:photo|image|visuel|visual|picture|foto|bild|画面|图片|图|照片|产品图|商品图|配图)[^\]］]*[\]］][ \t]*/gi;
  const noVisual = (t: string) => t.replace(VISUAL, " ").replace(/ {2,}/g, " ").trim();
  return {
    after: noVisual(o.after),
    afterZh: noVisual(o.afterZh),
    added: o.added.filter((a) => a.fact.trim() && fromSheet(a.fact)).slice(0, 6),
    blanks,
  };
}
