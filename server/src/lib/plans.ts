// Les offres d'un site qui vend un service ou un logiciel (Notion, basilisk.quest…) : formules et prix.
// Un site de logiciel n'a pas de « produits » au sens d'une boutique : ses pages « Product »,
// « Features »… ne sont pas des articles. Ce qu'il vend, ce sont des formules (Free, Plus, Business…)
// avec un prix, une période (par mois, une fois…), une phrase et ce qu'elles comprennent.
//
// On lit la page des tarifs (lien « Pricing / 价格 / Tarifs… » de l'accueil) et l'accueil lui-même
// (certains sites y mettent leurs prix), affichées comme dans un navigateur quand il le faut.
// La lecture se fait sur le texte, ligne par ligne : un prix (« €9.50 », « $39.99 once »), le nom de la
// formule juste au-dessus (« Plus », « Lifetime »), puis la période, la phrase et les inclusions.
// Rien n'est inventé : sans prix lisible, pas de formule.

import type { Plan } from "../../../shared/types.js";
import { tryFetch } from "./fetchPage.js";
import { decode, jsonLd, links, typeOf } from "./html.js";
import { renderPage } from "./render.js";

const PRICING_LINK = /pric|plans?\b|tarif|prix|preise|precio|abonnement|subscribe|subscription|premium|upgrade|membership|定价|价格|价目|套餐|会员|订阅|方案/i;

/** le texte visible, une ligne par bloc (titres, paragraphes, cases…) */
export function lines(html: string): string[] {
  return decode(
    html
      .replace(/<(script|style|noscript|svg|template|head)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<br\s*\/?>|<\/(p|div|h[1-6]|li|span|a|button|td|th|dt|dd|label|section|article|header|footer)>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

const CUR: [RegExp, string][] = [
  [/US\$|USD/i, "USD"],
  [/HK\$|HKD/i, "HKD"],
  [/C\$|CAD/i, "CAD"],
  [/A\$|AUD/i, "AUD"],
  [/€|EUR/i, "EUR"],
  [/£|GBP/i, "GBP"],
  [/¥|￥|元|CNY|RMB/i, "CNY"],
  [/₩|KRW/i, "KRW"],
  [/\$/, "USD"],
];
const MONEY = /(?:US\$|HK\$|C\$|A\$|[$€£¥￥₩])\s?\d[\d.,]*|\d[\d.,]*\s?(?:€|元|円|USD|EUR|GBP|CNY|RMB)\b|\d[\d.,]*\s?(?:€|元)/i;
/** une ligne qui est un prix (et rien d'autre de long) */
const isPrice = (l: string) => l.length <= 48 && MONEY.test(l) && !/[.!?。！？]$/.test(l.replace(/\d[.,]\d+$/, ""));
/** « sur devis » : une formule sans prix affiché (souvent Enterprise) */
const QUOTE = /^(custom|custom pricing|contact (us|sales)|contact for pricing|price on request|let'?s talk|talk to (us|sales)|get a quote|sur devis|nous contacter|联系(我们|销售)|定制|询价)$/i;
const PERIOD = /(per|\/|a|every|par|pro|每)\s*(seat|user|member|month|mo|year|yr|day|week|mois|an|monat|jahr|人|位|月|年|天)|\bonce\b|one[- ]time|lifetime|à vie|une fois|一次性|终身|按月|按年|monthly|yearly|annually|billed/i;
const BADGE = /\s*(recommended|most popular|popular|best value|best deal|new|beta|推荐|最受欢迎|热门|超值)\s*/gi;
const GENERIC = /^(plan|plans|pricing|price|prices|subscription|abonnement|tarifs?|套餐|价格|方案|billed (monthly|yearly|annually)|pay (monthly|yearly|annually)|includes?:?)$/i;
/** noms habituels de formules (pour reconnaître une vraie grille de tarifs) */
const PLAN_WORD = /\b(free|basic|starter|start|standard|plus|pro|premium|professional|business|team|teams|enterprise|scale|growth|ultimate|unlimited|lifetime|monthly|yearly|annual|personal|individual|hobby|creator|max|essential|advanced|organization)\b|免费|基础|标准|专业|高级|旗舰|企业|团队|个人|终身|月度|年度/i;
const CTA_NAME = /^(get started|start|sign up|try|buy|subscribe|choose|select|learn more|contact|book a demo|join|开始|立即|注册|购买|了解)/i;
const norm = (x: string) => x.replace(/\*+$/, "").replace(BADGE, " ").trim();

function nameAbove(ls: string[], i: number): string | null {
  for (let j = i - 1; j >= Math.max(0, i - 4); j--) {
    const raw = norm(ls[j]);
    if (!raw || isPrice(raw)) continue;
    // un nom de formule : court, pas une phrase (« Costs less than 3 months… » est sauté)
    if (/^\d+$/.test(raw) || CTA_NAME.test(raw)) continue;
    if (raw.length <= 28 && raw.split(/\s+/).length <= 4 && !/[.!?。！？,，:]$/.test(raw) && !GENERIC.test(raw) && !(PERIOD.test(raw) && raw.split(/\s+/).length > 1)) return raw;
  }
  return null;
}

function money(text: string): { price: number | null; currency: string | null } {
  const m = text.match(MONEY)?.[0];
  if (!m) return { price: null, currency: null };
  const digits = m.replace(/[^\d.,]/g, "");
  // « 1.234,56 » ou « 1,234.56 » → 1234.56
  const n = Number(/,\d{2}$/.test(digits) ? digits.replace(/\./g, "").replace(",", ".") : digits.replace(/,/g, ""));
  return { price: Number.isFinite(n) ? n : null, currency: CUR.find(([re]) => re.test(m))?.[1] ?? null };
}

/** les formules lues dans une page */
export function plansFromHtml(html: string, url: string): Plan[] {
  const ls = lines(html);
  const out: Plan[] = [];
  const seen = new Set<string>();
  const seenAt = new Map<string, number>();
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i];
    const priced = isPrice(l);
    if (!priced && !QUOTE.test(l)) continue;
    const name = nameAbove(ls, i);
    if (!name) continue;
    // « sur devis » : seulement juste après les formules à prix, et pas une case de tableau (« 512 GB »)
    if (!priced && (!out.length || /\d/.test(name) || !PLAN_WORD.test(name))) continue;
    if (QUOTE.test(name)) continue;
    const key = name.toLowerCase();
    // une formule déjà vue : juste après son prix, c'est un second prix (« / $0.50 a day ») ;
    // plus loin, c'est le tableau comparatif qui recommence, on s'arrête là
    if (seen.has(key)) {
      if (i - (seenAt.get(key) ?? 0) <= 4) continue;
      break;
    }
    const { price, currency } = priced ? money(l) : { price: null, currency: null };
    // la période : sur la ligne du prix ou juste après
    const rest = l.replace(MONEY, "").replace(/^[\s/·-]+/, "").trim();
    const next = ls[i + 1] ?? "";
    const period = (PERIOD.test(rest) ? rest : PERIOD.test(next) && next.length <= 40 ? next.replace(/^[\s/·-]+/, "") : null) || null;
    // la phrase, puis les inclusions (lignes courtes) jusqu'à la formule suivante
    let k = i + 1 + (period && period === next.replace(/^[\s/·-]+/, "") ? 1 : 0);
    let description: string | null = null;
    const features: string[] = [];
    for (; k < Math.min(ls.length, i + 80); k++) {
      const x = ls[k];
      // un second prix de la même formule (« / $0.50 a day », « (billed yearly) »)
      if (isPrice(x) && /^[/(≈~]|^or\b|a day|par jour|每天/i.test(x)) continue;
      if (isPrice(x) || QUOTE.test(x)) {
        // le prix de la formule suivante : on s'arrête avant son nom
        const nextName = nameAbove(ls, k);
        while (features.length && nextName && norm(features[features.length - 1]) === nextName) features.pop();
        break;
      }
      if (/^(sign up|get started|start|try|buy|subscribe|choose|select|join|开始|立即|免费试用|注册|购买|选择)\b/i.test(x) && x.length <= 30) continue;
      // une phrase (point final, ou assez longue) ; une ligne courte sans point est une inclusion
      if (!description && x.length >= 18 && x.length <= 160 && (/[.!。！]$/.test(x) || x.length >= 50) && !/^(everything in|tout|包含)/i.test(x)) {
        description = x;
        continue;
      }
      if (x.length >= 3 && x.length <= 90 && !/[:：]$/.test(x) && features.length < 30 && !features.includes(x)) features.push(x);
    }
    seen.add(key);
    seenAt.set(key, i);
    out.push({
      name,
      price,
      currency,
      period,
      priceText: priced ? `${l.match(MONEY)![0].trim()}${period ? ` ${period}` : ""}` : l,
      description,
      features: features.filter((f) => !/^(everything in|tout ce qu|包含.*全部)/i.test(f)).slice(0, 20),
      url,
    });
  }
  // une vraie grille de tarifs : au moins deux formules, et des abonnements (une période) ou des noms
  // de formules (Free, Pro, Business…). Sinon ce sont des fiches produits avec leur prix.
  const periods = out.filter((p) => p.period).length
  const named = out.filter((p) => PLAN_WORD.test(p.name)).length
  if (out.length < 2 || (periods === 0 && named < 2)) return [];
  return out.slice(0, 8);
}

/** formules déclarées dans les données structurées (SoftwareApplication / Product avec offers) */
function plansFromLd(html: string, url: string): Plan[] {
  const out: Plan[] = [];
  for (const o of jsonLd(html)) {
    if (!typeOf(o).some((t) => /SoftwareApplication|WebApplication|Service/i.test(t))) continue;
    for (const off of [o.offers].flat().filter(Boolean) as Record<string, unknown>[]) {
      const name = String(off.name ?? "").trim();
      const price = Number(off.price ?? off.lowPrice);
      if (!name) continue;
      out.push({
        name: name.slice(0, 40),
        price: Number.isFinite(price) ? price : null,
        currency: typeof off.priceCurrency === "string" ? off.priceCurrency : null,
        period: null,
        priceText: Number.isFinite(price) ? `${off.priceCurrency ?? ""} ${price}`.trim() : "",
        description: typeof off.description === "string" ? off.description.slice(0, 160) : null,
        features: [],
        url,
      });
    }
  }
  return out.length >= 2 ? out : [];
}

async function readBoth(url: string): Promise<string[]> {
  const st = (await tryFetch(url, { timeoutMs: 7000 }))?.body.toString("utf8") ?? "";
  // page absente (ex. « /pricing » deviné sur une boutique) : on n'ouvre pas le navigateur pour rien
  if (!st) return [];
  // déjà des prix dans la page telle quelle : pas besoin de l'afficher
  if (plansFromHtml(st, url).length) return [st];
  // les pages de tarifs sont souvent construites au dernier moment : on les affiche vraiment
  const rendered = await renderPage(url, { timeoutMs: 15000 }).catch(() => null);
  return rendered ? [rendered, st] : [st];
}

/**
 * Les formules du site : page des tarifs (si l'accueil y renvoie), puis l'accueil.
 * `homeHtml` : l'accueil déjà lu (pour y trouver le lien des tarifs sans le relire).
 */
export interface SitePlans {
  plans: Plan[];
  /** le texte de la page des tarifs (tableau comparatif compris), pour l'IA : elle saura trier */
  text: string;
  /** une belle image du produit (image de partage de la page), sinon null */
  cover: string | null;
  /** le nom du produit (« Notion »), tel que le site le donne */
  name: string | null;
}

const ogImage = (html: string, base: string) => {
  const v =
    html.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)(?::src)?["'][^>]*content=["']([^"']+)["']/i)?.[1] ??
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:og:image|twitter:image)["']/i)?.[1];
  try {
    return v ? new URL(decode(v), base).href : null;
  } catch {
    return null;
  }
};
const siteName = (html: string) =>
  decode(html.match(/<meta[^>]+property=["']og:site_name["'][^>]*content=["']([^"']+)["']/i)?.[1] ?? html.match(/<title[^>]*>([^<]+)</i)?.[1]?.split(/\s[|–—-]\s|:/)[0] ?? "").trim() || null;

/** les formules du site, avec le texte complet des tarifs, une image et le nom du produit */
export async function siteOffer(site: URL, homeHtml: string): Promise<SitePlans> {
  const plans = await sitePlans(site, homeHtml);
  const page = plans[0]?.url;
  const html = page && page !== site.href ? ((await tryFetch(page, { timeoutMs: 6000 }))?.body.toString("utf8") ?? "") : homeHtml;
  const rendered = lastRendered.get(page ?? "") ?? html;
  return {
    plans,
    text: plans.length ? lines(rendered).join("\n").slice(0, 12000) : "",
    cover: ogImage(homeHtml, site.href) ?? (html ? ogImage(html, page ?? site.href) : null),
    name: siteName(homeHtml),
  };
}

/** la dernière version lue de chaque page de tarifs (pour en garder le texte sans la relire) */
const lastRendered = new Map<string, string>();

export async function sitePlans(site: URL, homeHtml: string): Promise<Plan[]> {
  const host = site.hostname.replace(/^www\./, "");
  const pricing = [
    ...new Set(
      links(homeHtml, site.href)
        .filter((l) => {
          try {
            const u = new URL(l.href);
            return u.hostname.replace(/^www\./, "") === host && (PRICING_LINK.test(u.pathname) || PRICING_LINK.test(l.text));
          } catch {
            return false;
          }
        })
        .map((l) => l.href.split("#")[0]!),
    ),
  ]
    // « /pricing » d'abord
    .sort((a, b) => Number(/pric|定价|价格/i.test(b)) - Number(/pric|定价|价格/i.test(a)))
    .slice(0, 2);
  // sans lien trouvé, on essaie l'adresse habituelle
  if (!pricing.length) pricing.push(new URL("/pricing", site).href);
  for (const u of [...pricing, site.href]) {
    const htmls = u === site.href ? [homeHtml, ...(await readBoth(u)).slice(0, 1)] : await readBoth(u);
    for (const h of htmls) {
      if (!h) continue;
      const found = plansFromHtml(h, u);
      if (found.length) {
        lastRendered.set(u, h);
        return found;
      }
      const ld = plansFromLd(h, u);
      if (ld.length) return ld;
    }
  }
  return [];
}
