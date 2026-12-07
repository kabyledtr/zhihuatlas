// « 检查我的广告 » : l'entreprise dépose sa pub telle qu'elle est (images de l'affiche, photos, texte), et on lui
// rend ce qui ne va pas pour CE marché, avec les preuves du moteur, puis la version corrigée dans la langue du pays
// et, pour chaque image, l'instruction de retouche (lib/imageEdit.ts la passe à un modèle d'images s'il est branché).
//
// 1. lecture : Claude (Sonnet) regarde chaque image — texte visible recopié tel quel, description, problèmes visuels
//    (symboles, gestes, couleurs, promesses dans l'image…), chacun relié aux preuves du moteur (avis locaux, Zhihu,
//    règles officielles). Le code écarte un problème qui cite un texte absent de l'image.
// 2. texte : le texte déposé + le texte lu dans les images passent dans 内容体检 (audit : règles + IA, verdict) et
//    dans 本地化改写 (localize : version dans la langue du marché, relue) — les mêmes outils que le studio.
// 3. retouche : pour chaque image, les remplacements « texte de l'image → nouveau texte » et une consigne de retouche
//    qui garde le vrai produit (forme, couleur, logo, emballage). Le code refuse un remplacement qui cite un texte
//    absent de l'image ou ajoute un chiffre absent de la pub d'origine.

import { z } from "zod";
import { callWithBudget } from "../../engine/analysis/index.ts";
import type { ProductDetail } from "../../../shared/types.js";
import { adFinal, adPanel, factLines } from "./adPanel.js";
import { imageEditAvailable } from "./imageEdit.js";
import {
  audit,
  type Brand,
  citeOf,
  localize,
  nearest,
  proofLine,
  rulesLines,
  SYSTEM_BASE,
  source,
  statLine,
  type ToolBase,
  toolsLedger,
  toolsLlm,
} from "./tools.js";

const MODEL = "claude-sonnet-5-5";
export const MAX_IMAGES = 4;
const MEDIA = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
type Media = (typeof MEDIA)[number];

export interface AdImage {
  mediaType: Media;
  /** base64 sans en-tête */
  data: string;
}

/** « data:image/png;base64,… » → image utilisable, null si le format n'est pas accepté */
export function imageOf(dataUrl: string): AdImage | null {
  const m = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl.trim());
  if (!m) return null;
  const t = m[1].toLowerCase().replace("jpg", "jpeg") as Media;
  return MEDIA.includes(t) ? { mediaType: t, data: m[2].replace(/\s+/g, "") } : null;
}

const Severity = z.enum(["high", "medium", "low"]);
const ReadOut = z.object({
  images: z.array(
    z.object({
      index: z.number(),
      readText: z.string(),
      description: z.string(),
      risks: z.array(
        z.object({
          where: z.string(),
          quote: z.string(),
          severity: Severity,
          type: z.string(),
          why: z.string(),
          fix: z.string(),
          evidenceIds: z.array(z.string()),
        }),
      ),
    }),
  ),
});

const EditOut = z.object({
  images: z.array(
    z.object({
      index: z.number(),
      replacements: z.array(z.object({ from: z.string(), to: z.string() })),
      instruction: z.string(),
    }),
  ),
});

const flat = (s: string) => s.replace(/\s+/g, "").toLowerCase();
const numbers = (s: string) => [...s.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => m[0].replace(",", "."));

export async function adCheck(b: ToolBase, input: { text: string; images: AdImage[]; info?: string }, brand: Brand | null, detail: ProductDetail | null = null) {
  const imgs = input.images.slice(0, MAX_IMAGES);
  const pool = nearest(b, `${input.text} ${b.productZh}`, 15);
  const cite = citeOf(b, pool);
  const context = `<product>${b.productZh}（${b.product}）</product>
<rules>\n${rulesLines(b) || "（无）"}\n</rules>
<market_stats>\n${statLine(b) || "（无）"}\n</market_stats>
<engine_insights>\n${b.insights.map((i) => `[${i.id}] ${i.statementZh}`).join("\n") || "（无）"}\n</engine_insights>
<evidence>\n${pool.map(proofLine).join("\n") || "（无）"}\n</evidence>`;

  /* ---------- 1. lecture des images ---------- */
  let read: z.infer<typeof ReadOut>["images"] = [];
  if (imgs.length) {
    const res = await callWithBudget(
      toolsLlm(),
      toolsLedger(0.3),
      {
        op: "tool_adcheck_read",
        model: MODEL,
        effort: "low",
        maxTokens: 4_000,
        images: imgs,
        system: `${SYSTEM_BASE}
任务：企业要把这些广告图（海报、主图、详情图）用在${b.market.nameZh}市场。按顺序看每一张图（index 从 0 开始）：
- readText：图里能看到的所有文字，原样照抄（原来的语言，不翻译），没有文字就写空字符串；
- description：一两句话说清画面（产品、人物、颜色、符号、场景）；
- risks：在${b.market.nameZh}会惹麻烦的地方：图里的违规或无法证明的说法、宗教或文化禁忌、手势、颜色和符号的误解、当地人反感的点（看 <evidence> 和 <market_stats>）、和 <rules> 冲突的内容。where 说在图的哪里；quote 是 readText 里一字不差的片段（纯画面问题写空字符串）；severity：high=不改不能发，medium=建议改，low=小问题；fix 说怎么改；evidenceIds 填依据编号（rule:N、证据编号、insight 编号），没有就空数组。
没有问题就返回空数组，不要硬找。看不清的图，description 写「看不清」，risks 为空。`,
        user: `${context}\n<ad_text>${input.text || "（企业没有另外提供文字）"}</ad_text>`,
        schema: ReadOut,
      },
      3_000,
    );
    read = res.data.images;
  }
  const images = imgs.map((_, index) => {
    const r = read.find((x) => x.index === index);
    const readText = r?.readText.trim() ?? "";
    const risks = (r?.risks ?? [])
      // une citation absente de l'image n'est pas vérifiable : écartée (les problèmes purement visuels n'en ont pas)
      .filter((x) => !x.quote.trim() || flat(readText).includes(flat(x.quote)))
      .map((x) => ({ where: x.where, quote: x.quote.trim(), severity: x.severity, type: x.type, why: x.why, fix: x.fix, evidence: cite(x.evidenceIds) }));
    return { index, readText, description: r?.description ?? "", risks };
  });

  /* ---------- 2. le texte : celui déposé + celui lu dans les images ---------- */
  const combined = [input.text.trim(), ...images.filter((i) => i.readText).map((i) => i.readText)].filter(Boolean).join("\n").slice(0, 2_000);
  // une pub sans aucun mot (photo seule) : pas d'audit ni de traduction, mais l'analyse des images reste
  // les trois personnes du pays lisent la pub d'origine EN MÊME TEMPS (lib/adPanel.ts) : leurs remarques entrent
  // dans l'unique réécriture, il n'y a qu'une version refaite (et donc une seule image à générer)
  const beforeText = [combined, ...images.map((i) => (i.description ? `［画面 ${i.index + 1}］${i.description}` : ""))].filter(Boolean).join("\n");
  const [checked, first, panel] = await Promise.all([
    combined ? audit(b, combined) : null,
    combined ? localize(b, combined, brand).catch(() => null) : null,
    beforeText
      ? adPanel(b, beforeText).catch((err) => {
          console.warn(`outils : 三位评审 impossible (${err instanceof Error ? err.message : err})`);
          return null;
        })
      : null,
  ]);

  /* ---------- 3. la réécriture tient compte des trois et des infos de l'entreprise ---------- */
  const info = (input.info ?? "").trim();
  const fixes = (panel?.critics ?? []).filter((c) => c.fix).map((c) => ({ roleZh: c.roleZh, fix: c.fix }));
  let localized = first;
  let filled: { added: { what: string; fact: string }[]; blanks: string[] } | null = null;
  if (first && (fixes.length || info)) {
    try {
      const facts = [factLines(detail), info ? `企业补充：${info}` : ""].filter(Boolean).join("\n");
      const f = await adFinal(b, first.after, fixes, facts);
      localized = { ...first, after: f.after, afterZh: f.afterZh };
      filled = { added: f.added, blanks: f.blanks };
    } catch (err) {
      console.warn(`outils : réécriture avec les trois impossible (${err instanceof Error ? err.message : err})`);
    }
  }

  /* ---------- 4. retouche de chaque image ---------- */
  const edits = new Map<number, { replacements: { from: string; to: string }[]; instruction: string }>();
  const toFix = images.filter((i) => i.risks.length || (i.readText && localized));
  if (toFix.length) {
    try {
      const res = await callWithBudget(
        toolsLlm(),
        toolsLedger(0.15),
        {
          op: "tool_adcheck_edit",
          model: MODEL,
          effort: "low",
          maxTokens: 2_500,
          system: `${SYSTEM_BASE}
任务：为每张广告图写修图方案，给图片编辑模型用。原图是修改的底子：产品本身（形状、颜色、logo、包装、数量）一律保持原样，绝不重画产品。
- replacements：图里要换的文字。from 是 <read_text> 里一字不差的一段；to 是换成的${b.market.languages[0] === "zh" ? "中文" : "当地语言"}文字，用 <localized> 里对应的说法，并改掉 <risks> 里的问题。不能加原图和 <ad_text> 里没有的数字、认证、功效或承诺。不用换的文字不要列。
- instruction：一段给图片编辑模型的中文指令（≤ 300 字）：先写「保持产品、logo 和包装完全不变」，再写要替换的文字（照 replacements）和要改的画面问题（照 <risks> 的 fix），排版风格跟原图一致。图没问题就写空字符串。`,
          user: `<ad_text>${input.text || "（无）"}</ad_text>
<localized>${localized?.after ?? "（无）"}</localized>
<text_risks>\n${(checked?.risks ?? []).map((r) => `「${r.quote}」${r.why} → ${r.fix}`).join("\n") || "（无）"}\n</text_risks>
${toFix
  .map(
    (i) => `<image index="${i.index}">
<description>${i.description}</description>
<read_text>${i.readText || "（无文字）"}</read_text>
<risks>\n${i.risks.map((r) => `${r.where}${r.quote ? `「${r.quote}」` : ""}：${r.why} → ${r.fix}`).join("\n") || "（无）"}\n</risks>
</image>`,
  )
  .join("\n")}`,
          schema: EditOut,
        },
        1_500,
      );
      const known = new Set([...numbers(input.text), ...numbers(input.info ?? ""), ...images.flatMap((i) => numbers(i.readText))]);
      for (const e of res.data.images) {
        const img = images.find((i) => i.index === e.index);
        if (!img) continue;
        const replacements = e.replacements
          .filter((r) => r.from.trim() && flat(img.readText).includes(flat(r.from)))
          // un chiffre qui n'était pas dans la pub d'origine n'entre pas dans l'image
          .filter((r) => numbers(r.to).every((n) => known.has(n)));
        edits.set(e.index, { replacements, instruction: e.instruction.trim() });
      }
    } catch (err) {
      console.warn(`outils : plan de retouche impossible (${err instanceof Error ? err.message : err})`);
    }
  }

  const all = [...(checked?.risks ?? []).map((r) => r.severity), ...images.flatMap((i) => i.risks.map((r) => r.severity))];
  const verdict = all.includes("high") ? "hold" : all.includes("medium") ? "recheck" : "clear";
  return {
    verdict,
    images: images.map((i) => ({ ...i, edit: edits.get(i.index) ?? null })),
    text: checked ? { checked: combined, risks: checked.risks, rewrite: checked.rewrite, toneTips: checked.toneTips } : null,
    localized: localized ? { lang: localized.lang, after: localized.after, afterZh: localized.afterZh, changes: localized.changes } : null,
    /** { critics[{role buyer|regulator|zhihu, roleZh, name (personnage joué par l'IA), who, says, fix, evidence|null}] } | null */
    panel,
    /** ce que la réécriture a ajouté (faits de la fiche produit ou tapés par l'entreprise) et les cases 【待填：…】 encore
     *  vides : le site propose de les remplir (champ info du POST) puis de refaire */
    filled,
    imageEdit: imageEditAvailable(),
    source: source(b, "engine"),
  };
}
