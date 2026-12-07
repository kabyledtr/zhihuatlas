import type { Evidence } from "../core/index.ts";
import type { Annotation } from "./annotate.ts";

/**
 * Les preuves reçoivent un identifiant court (e1, e2…) : moins de tokens et moins d'erreurs de recopie.
 * Le texte des preuves est encadré comme des données : il vient d'internautes, pas de l'opérateur.
 */
export interface Indexed {
  shortId: string;
  evidence: Evidence;
}

export function indexEvidence(list: Evidence[]): Indexed[] {
  return list.map((evidence, i) => ({ shortId: `e${i + 1}`, evidence }));
}

const attr = (s: string) => s.replace(/"/g, "'");

/**
 * Noms de l'entreprise lus dans la fiche (« 企业：花西子 Florasis（杭州，中国）») : sert à dire, item par item, si
 * l'avis parle de SES produits. Sans ça, le modèle lisait les avis Amazon de Maybelline trouvés en cherchant
 * « Florasis eyeshadow » comme des avis sur Florasis (« 多数提到花西子眼影盘的亚马逊评价… »).
 */
export function ownBrand(company: string | undefined): RegExp | null {
  const line = company?.match(/企业：([^\n（(]+)/)?.[1] ?? "";
  const names = line
    .split(/[\s/|｜·,，、]+/)
    .map((x) => x.trim())
    .filter((x) => x.length >= 2 && x !== "这家企业");
  if (!names.length) return null;
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // un nom latin se cherche en mot entier (« Anta » pas dans « Atlanta ») ; un nom chinois n'a pas d'espaces autour
  const one = (x: string) => (/\p{Script=Han}/u.test(x) ? esc(x) : `(?<![\\p{L}\\p{N}])${esc(x)}(?![\\p{L}\\p{N}])`);
  return new RegExp(names.map(one).join("|"), "iu");
}

export function formatItem(
  { shortId, evidence: e }: Indexed,
  a?: Annotation,
  own?: RegExp | null,
  isLocal?: (e: Evidence) => boolean,
): string {
  const meta = [
    e.platform,
    e.community,
    e.kind,
    e.engagement.score != null ? `score ${e.engagement.score}` : null,
    a ? a.stage : null,
  ]
    .filter(Boolean)
    .join(", ");
  const sign = { positive: "+", negative: "-", neutral: "=", mixed: "±" } as const;
  const tags = a
    ? ` aspects="${attr(a.aspects.map((x) => `${x.aspect}${sign[x.sentiment]}`).join(" "))}" brands="${attr(a.brands.map((b) => b.name).join(", "))}"`
    : "";
  const title = e.title && e.kind !== "comment" ? `${e.title} — ` : "";
  const mine = own ? ` own="${own.test(`${e.title ?? ""} ${e.excerpt}`) ? "oui" : "non"}"` : "";
  // local="oui" : l'auteur est dans le marché (Amazon du pays, forum ou subreddit du pays, indice explicite)
  const here = isLocal ? ` local="${isLocal(e) ? "oui" : "non"}"` : "";
  return `<item id="${shortId}" meta="${attr(meta)}"${tags}${mine}${here}>${title}${e.excerpt}</item>`;
}

export function formatItems(
  items: Indexed[],
  annotations?: Map<string, Annotation>,
  own?: RegExp | null,
  isLocal?: (e: Evidence) => boolean,
): string {
  return `<items>\n${items.map((i) => formatItem(i, annotations?.get(i.evidence.id), own, isLocal)).join("\n")}\n</items>`;
}

export function context(query: string, marketName: string): string {
  return `Produit étudié : « ${query} ». Marché : ${marketName}.`;
}
