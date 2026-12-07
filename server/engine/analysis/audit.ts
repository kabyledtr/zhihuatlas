import type { Evidence } from "../core/index.ts";
import { type CostLedger, stableHash } from "../sources/index.ts";
import { type Annotation, type AspectDef, annotate } from "./annotate.ts";
import { type LlmClient, MODELS } from "./llm.ts";

/**
 * Audit de l'annotateur : Sonnet ré-annote un échantillon tiré au hasard, on mesure l'accord avec Haiku,
 * puis on corrige les parts calculées par Haiku sur tout l'échantillon (inférence assistée par prédictions,
 * Angelopoulos et al. 2023) :
 *
 *   part corrigée = part Haiku sur tout + (part Sonnet − part Haiku) sur l'échantillon audité
 *
 * Si Haiku voit des fermetures éclair partout, l'écart sur l'échantillon le révèle et le retire. Sonnet sert
 * d'étalon : la correction ne peut pas être plus juste que lui, mais elle supprime le biais propre à Haiku.
 */
export interface AspectAudit {
  aspect: string;
  /** Part des items qui en parlent : selon Haiku (tout), Haiku et Sonnet (échantillon), corrigée. */
  haikuAll: number;
  haikuSample: number;
  sonnetSample: number;
  corrected: number;
  correctedCI: [number, number];
  /** Accord présence/absence de l'aspect sur l'échantillon. */
  agreement: number;
}

export interface AuditReport {
  model: string;
  audited: number;
  /** Accord moyen sur la présence des aspects, et sur le sentiment quand les deux voient l'aspect. */
  aspectAgreement: number;
  sentimentAgreement: number | null;
  aspects: AspectAudit[];
}

export async function auditAnnotations(
  llm: LlmClient,
  ledger: CostLedger,
  pool: Evidence[],
  annotations: Map<string, Annotation>,
  opts: { product: string; marketName: string; aspects?: AspectDef[]; n?: number },
): Promise<AuditReport | null> {
  const annotated = pool.filter((e) => annotations.has(e.id));
  const n = Math.min(opts.n ?? 60, annotated.length);
  if (n < 20) return null;
  // Tirage stable : sans lien avec la popularité, reproductible d'un run à l'autre.
  const sample = [...annotated]
    .sort((a, b) => stableHash(`audit:${a.id}`) - stableHash(`audit:${b.id}`))
    .slice(0, n);
  const ref = await annotate(llm, ledger, sample, {
    query: opts.product,
    marketName: opts.marketName,
    aspects: opts.aspects,
    model: MODELS.research,
    op: "audit",
    concurrency: 3,
  });
  const audited = sample.filter((e) => ref.annotations.has(e.id));
  if (audited.length < 20) return null;

  const has = (a: Annotation | undefined, aspect: string) =>
    a?.aspects.some((x) => x.aspect === aspect) ? 1 : 0;
  const aspects = [
    ...new Set(annotated.flatMap((e) => annotations.get(e.id)?.aspects.map((x) => x.aspect) ?? [])),
  ];
  const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);
  const variance = (xs: number[]) => {
    const m = mean(xs);
    return xs.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, xs.length - 1);
  };

  const rows: AspectAudit[] = aspects.map((aspect) => {
    const all = annotated.map((e) => has(annotations.get(e.id), aspect));
    const h = audited.map((e) => has(annotations.get(e.id), aspect));
    const s = audited.map((e) => has(ref.annotations.get(e.id), aspect));
    const diff = s.map((x, i) => x - (h[i] ?? 0));
    const corrected = Math.min(1, Math.max(0, mean(all) + mean(diff)));
    const half = 1.96 * Math.sqrt(variance(all) / all.length + variance(diff) / diff.length);
    return {
      aspect,
      haikuAll: mean(all),
      haikuSample: mean(h),
      sonnetSample: mean(s),
      corrected,
      correctedCI: [Math.max(0, corrected - half), Math.min(1, corrected + half)],
      agreement: mean(s.map((x, i) => (x === h[i] ? 1 : 0))),
    };
  });

  let same = 0;
  let both = 0;
  for (const e of audited) {
    const ha = annotations.get(e.id);
    const so = ref.annotations.get(e.id);
    for (const x of ha?.aspects ?? []) {
      const y = so?.aspects.find((z) => z.aspect === x.aspect);
      if (!y) continue;
      both += 1;
      if (y.sentiment === x.sentiment) same += 1;
    }
  }
  return {
    model: MODELS.research,
    audited: audited.length,
    aspectAgreement: mean(rows.map((r) => r.agreement)),
    sentimentAgreement: both ? same / both : null,
    aspects: rows.sort((a, b) => b.corrected - a.corrected),
  };
}
