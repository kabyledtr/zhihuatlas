// La fiche de l'entreprise donnée à l'IA du moteur et à l'IA qui écrit le cours.
// Elle vient de la fiche entreprise (CompanyProfile, lib/companies.ts), qui rassemble ce que le parcours du site
// a appris (lecture du site, positionnement trouvé par Claude) et ce que la personne a corrigé ou validé
// elle-même (« 这是你的企业吗 », 企业档案) : ses corrections passent avant ce que l'IA a deviné.
// Sans fiche, le moteur étudie « un produit » en général ; avec elle, il étudie LE produit de CETTE entreprise.

import type { CompanyProfile, ProductAnalysis } from "../../../shared/types.js";

export interface CompanyBrief {
  name: string;
  /** le produit à étudier sur les forums (catégorie précise) */
  product: string;
  /** fiche lisible par l'IA (quelques lignes, en chinois) ; "" si on ne sait rien de plus que le nom */
  text: string;
  /** prix affichés sur son site, pour les comparer aux prix du marché */
  prices: { name: string; price: number; currency: string }[];
  /**
   * fiches détaillées des articles que la personne a choisis (matières, dimensions, poids, points forts…), en chinois ;
   * "" s'il n'y en a pas. Données au professeur seulement : elles changent à chaque article analysé, et le moteur
   * (plusieurs minutes de collecte) ne doit pas repartir pour autant. Seule la catégorie du premier article choisi
   * sert au moteur (`product`) : elle ne change que si la personne choisit un autre type de produit.
   */
  details: string;
  /** logiciel, appli ou service vendu en formules d'abonnement (pas de produit physique) */
  software: boolean;
  /** l'article étudié, tel que l'entreprise le nomme (nom exact, photo, prix, caractéristiques) ; null si aucun choisi */
  item: BriefItem | null;
}

export interface BriefItem {
  name: string;
  image: string | null;
  price: number | null;
  currency: string | null;
  /** 4 caractéristiques au plus (« 降噪 主动降噪（ANC） ») */
  specs: string[];
}

function itemOf(a: ProductAnalysis | undefined): BriefItem | null {
  if (!a) return null;
  const name = clean(a.detail?.name || a.name, 80);
  if (!name) return null;
  const image = a.image?.startsWith("https://") ? a.image : null;
  const specs = (a.detail?.specs ?? [])
    .filter((x) => !/^(SKU|型号|货号)$/i.test(x.label.trim()))
    .slice(0, 4)
    .map((x) => `${clean(x.label, 12)} ${clean(x.value, 24)}`);
  return { name, image, price: a.price ?? null, currency: a.currency ?? null, specs };
}

/** formule d'un logiciel (« Plus 方案 », catégorie « 软件 / 订阅方案 ») ou catégorie de logiciel / service en ligne */
const SOFTWARE = /软件|订阅|SaaS|应用程序|\bapp\b|software|subscription|在线服务|云服务|平台服务/i;
const isPlan = (a: ProductAnalysis) => /方案$/.test(a.name.trim()) || SOFTWARE.test(a.detail?.category ?? "");

/** une fiche produit en une ligne lisible par l'IA */
function detailLine(a: ProductAnalysis): string {
  const d = a.detail!;
  const parts = [
    a.price != null && a.currency ? `${a.currency} ${a.price}` : "",
    d.summary && clean(d.summary, 160),
    d.materials.length && `材质：${list(d.materials, 4).join("、")}`,
    d.dimensions && `尺寸：${clean(d.dimensions, 40)}`,
    d.weight && `重量：${clean(d.weight, 30)}`,
    d.capacity && `容量：${clean(d.capacity, 30)}`,
    d.origin && `产地：${clean(d.origin, 30)}`,
    d.specs.length && `参数：${d.specs.slice(0, 4).map((s) => `${clean(s.label, 20)} ${clean(s.value, 30)}`).join("，")}`,
    d.sellingPoints.length && `卖点：${list(d.sellingPoints, 3).join("、")}`,
    d.useCases.length && `用途：${list(d.useCases, 3).join("、")}`,
    d.certifications.length && `认证：${list(d.certifications, 3).join("、")}`,
    d.exportNotes.length && `出口注意：${list(d.exportNotes, 2).join("、")}`,
  ].filter((x): x is string => typeof x === "string" && x.length > 0);
  // formule de logiciel : tout le détail (prix, inclusions) est dans la note
  if (isPlan(a) && a.note) parts.push(clean(a.note, 600));
  return `- ${clean(d.name || a.name, 60)}：${parts.join("；")}`;
}

const clean = (s: string | null | undefined, n = 200) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const list = (xs: string[] | undefined, n = 5) => (xs ?? []).map((x) => clean(x, 60)).filter(Boolean).slice(0, n);

/** « UGREEN Official Site » → « UGREEN » : le nom lu dans le titre du site garde souvent « officiel », « boutique »… */
const SITE_SUFFIX = /\s*(?:[|｜·•\-–—:：]\s*)?(?:official\s+(?:online\s+)?(?:web\s*site|site|store|shop)|online\s+(?:store|shop)|官方网站|官网|官方旗舰店|旗舰店|官方商城)\s*$/i;
const brandName = (s: string) => {
  // « Marque | slogan » : on garde la marque
  const out = s.split(/\s+[|｜]\s+/)[0]!.replace(SITE_SUFFIX, "").trim();
  return out.length >= 2 ? out : s;
};

export function companyBrief(p: CompanyProfile | null, company: string): CompanyBrief {
  const name = brandName(clean(p?.identity.name || company, 80)) || "这家企业";
  const offer = p?.offer;
  const pos = p?.positioning ?? null;
  // le produit étudié : celui que la personne a choisi (« 选择要分析的商品 »), sinon la catégorie principale du site.
  // Sans ça, une marque large (UGREEN : chargeurs, NAS, écouteurs…) faisait étudier « 消费电子配件…及家用 NAS 存储 »
  // alors que la personne avait choisi ses écouteurs. Une formule de logiciel n'est pas une catégorie : on garde le site.
  const picked = (p?.productDetails ?? []).find((a) => a.status === "done" && a.detail?.category && !isPlan(a));
  // un article sans catégorie (saisi à la main, ou page lue sans IA) : son nom vaut mieux que la catégorie générale
  // du site. Sans ça, le vendeur qui tapait « 雕花口红 » à la main recevait un cours sur toute sa marque.
  const uncategorized = picked ? undefined : (p?.productDetails ?? []).find((a) => a.status === "done" && !isPlan(a));
  const product = clean(picked?.detail?.category || uncategorized?.detail?.name || uncategorized?.name || offer?.category || offer?.productLines[0]?.name || offer?.categories[0] || company, 80);
  // les articles choisis et analysés en détail (« 这是你的企业吗 » / 企业档案), 6 au plus
  const details = (p?.productDetails ?? [])
    .filter((a) => a.status === "done" && a.detail)
    .slice(0, 6)
    .map(detailLine)
    .join("\n");
  const chosen = (p?.productDetails ?? []).filter((a) => a.status === "done");
  const software = chosen.some(isPlan) || SOFTWARE.test(offer?.category ?? "");
  // l'article étudié : celui qui a donné la catégorie, sinon le premier article analysé
  const item = itemOf(picked ?? chosen.find((a) => !isPlan(a)));
  if (!p || !offer) return { name, product, text: "", prices: [], details, software, item };

  const where = [clean(p.identity.city, 30), clean(p.identity.country, 20)].filter(Boolean).join("，");
  let prices = offer.products
    .filter((x) => x.price != null && x.price > 0 && x.currency)
    .slice(0, 8)
    .map((x) => ({ name: clean(x.name, 50), price: x.price as number, currency: x.currency as string }));
  // logiciel : les prix sont ceux des formules choisies (Plus €9.50…)
  if (software) {
    const plans = chosen
      .filter((a) => a.price != null && a.price > 0 && a.currency)
      .map((a) => ({ name: clean(a.name, 50), price: a.price as number, currency: a.currency as string }));
    if (plans.length) prices = plans.slice(0, 8);
  }
  const range = offer.priceRange ? `${offer.priceRange.currency} ${offer.priceRange.min}–${offer.priceRange.max}` : "";

  const lines = [
    `企业：${name}${where ? `（${where}）` : ""}`,
    product && `主营品类：${product}`,
    software && "类型：软件 / 在线服务（按方案订阅收费，没有实体商品、包装和物流）",
    clean(p.identity.about, 300) && `企业自述：${clean(p.identity.about, 300)}`,
    clean(pos?.summary, 300) && `定位：${clean(pos?.summary, 300)}`,
    offer.priceTier && offer.priceTier !== "未知" && `价格档次：${offer.priceTier}`,
    range && `官网价格区间：${range}`,
    offer.productLines.length &&
      `产品线：${offer.productLines.slice(0, 5).map((l) => `${clean(l.name, 40)}（${clean(l.priceRange, 30)}${l.note ? `，${clean(l.note, 40)}` : ""}）`).join("；")}`,
    prices.length && `官网商品：${prices.map((x) => `${x.name} ${x.currency} ${x.price}`).join("；")}`,
    list(pos?.targetCustomers).length && `目标客户：${list(pos?.targetCustomers).join("、")}`,
    list(pos?.valueProps).length && `卖点：${list(pos?.valueProps).join("、")}`,
    list(pos?.strengths).length && `优势：${list(pos?.strengths).join("、")}`,
    list(pos?.risks).length && `风险：${list(pos?.risks).join("、")}`,
    list(pos?.competitors).length && `自认为的竞争对手：${list(pos?.competitors).join("、")}`,
    list(pos?.keywords, 8).length && `关键词：${list(pos?.keywords, 8).join("、")}`,
    clean(pos?.tone, 60) && `品牌语气：${clean(pos?.tone, 60)}`,
  ].filter((l): l is string => typeof l === "string" && l.length > 0);

  return { name, product, text: lines.length > 2 ? lines.join("\n") : "", prices, details, software, item };
}
