import { createHash } from "node:crypto";
import type { Cache, CostLedger } from "../sources/index.ts";
import { z } from "zod";
import { callWithBudget, type LlmClient, MODELS } from "./llm.ts";

/**
 * Étape 1 du pipeline : transformer le produit (souvent saisi en chinois par l'exportateur) en requêtes
 * natives du marché, avec les mots des consommateurs. C'est ce qui conditionne le rappel :
 * « 空气炸锅 » ne trouve rien sur Reddit ; « air fryer », « Heißluftfritteuse » trouvent.
 *
 * Neutralité : ces requêtes servent à MESURER. Une requête « air fryer broke » trouve des pannes et gonfle
 * la part de pannes ; une requête « best air fryer » gonfle les avis positifs. On ne cherche donc que le
 * produit (son nom, ses synonymes, ses usages), jamais un défaut, une marque ou une opinion.
 */
const PlanOutput = z.object({
  queries: z.array(
    z.object({
      text: z.string().describe("Requête de 2 à 4 mots, dans la langue du marché"),
      kind: z.enum(["name", "synonym", "usage"]),
    }),
  ),
});
export type Plan = z.infer<typeof PlanOutput>;

const SYSTEM = `Tu prépares des recherches sur des forums de consommateurs (Reddit, Quora, forums locaux).
À partir d'un produit et d'un marché, propose des requêtes courtes, comme les tape un consommateur :
- langue principale du marché, vocabulaire courant (pas le jargon du catalogue ni le nom chinois) ;
- 2 à 4 mots, sans guillemets ni opérateurs ;
- NEUTRES : uniquement le produit (nom courant, synonymes, types ou usages, ex. « travel backpack »).
  Jamais de défaut (« broke », « problem »), d'opinion (« best », « worth it », « review »), de marque ni de prix :
  ces mots orienteraient les résultats et fausseraient les proportions mesurées ensuite ;
- la première requête est le nom courant du produit seul.
Si une fiche <company> est fournie, vise le produit PRÉCIS que vend cette entreprise (sous-catégorie, format, usage
principal tirés de ses produits et de ses gammes), pas la catégorie large : « electric standing desk » plutôt que
« desk » si elle vend des bureaux électriques. La neutralité reste la même : jamais sa marque ni ses slogans.`;

const hash = (s: string) => (s ? createHash("sha1").update(s).digest("hex").slice(0, 12) : "-");

export async function planQueries(
  llm: LlmClient,
  ledger: CostLedger,
  cache: Cache,
  opts: { product: string; marketName: string; languages: readonly string[]; max: number; company?: string },
): Promise<{ queries: string[]; fromCache: boolean }> {
  const key = `plan:v3:${opts.marketName}:${opts.max}:${opts.product.toLowerCase()}:${hash(opts.company ?? "")}`;
  const hit = await cache.get<string[]>(key, 30 * 24 * 60 * 60 * 1000);
  if (hit) return { queries: hit, fromCache: true };

  const res = await callWithBudget(
    llm,
    ledger,
    {
      op: "plan",
      model: MODELS.plan,
      effort: "low",
      maxTokens: 2_000,
      system: SYSTEM,
      user: `Produit : « ${opts.product} ». Marché : ${opts.marketName}. Langues : ${opts.languages.join(", ")}. Nombre de requêtes : ${opts.max}.${opts.company ? `\n\n<company>\n${opts.company}\n</company>` : ""}`,
      schema: PlanOutput,
    },
    300,
  );
  const seen = new Set<string>();
  const queries = res.data.queries
    .map((q) => q.text.replace(/["']/g, "").trim())
    .filter((q) => q.length > 1 && !seen.has(q.toLowerCase()) && seen.add(q.toLowerCase()))
    .slice(0, opts.max);
  if (queries.length) await cache.set(key, queries);
  return { queries: queries.length ? queries : [opts.product], fromCache: false };
}

const ZhihuPlan = z.object({
  product: z
    .string()
    .describe("Le produit précis en chinois courant, 2 à 6 caractères, comme on le tape sur Zhihu (ex. « 旅行包 », « 升降桌 »)"),
  queries: z.array(z.string().describe("Requête Zhihu de 2 à 6 mots, en chinois simplifié")),
});

const ZHIHU_SYSTEM = `Tu prépares des recherches sur Zhihu (知乎) pour savoir ce que les vendeurs, fabricants et internautes
CHINOIS pensent d'un marché étranger pour un produit donné : leurs expériences, leurs croyances, leurs erreurs.
Propose des requêtes variées, comme les tape un internaute chinois :
- chinois simplifié, 2 à 6 mots, sans guillemets ni opérateurs ;
- angles différents pour ne pas retomber sur les mêmes discussions (pas de pagination : 10 résultats par requête) :
  vendre ce produit dans ce pays (出海、跨境、亚马逊站点、独立站), ce que veulent ou reprochent les consommateurs
  de ce pays, retours d'expérience et erreurs (经验、踩坑), comparaison avec les marques locales, Chinois vivant
  dans ce pays qui achètent ou utilisent le produit, synonymes du produit ;
- ici les mots d'opinion sont permis : côté Chine on cherche des croyances à vérifier, pas des proportions.
- product : le nom chinois court et précis du produit (jamais une liste « A / B », jamais la marque).
Si une fiche <company> est fournie, toutes les requêtes portent sur le produit PRÉCIS que vend cette entreprise
(celui de ses produits phares, ex. « 旅行包 » ou « 登机包 » pour une marque de sacs de voyage), pas sur ses
autres activités ni sur sa catégorie large. Jamais sa marque ni ses slogans.`;

/** Marché chinois (une ville, 中国香港, 中国澳门) : pas d'« 出海 », on cherche le marché local vu par les gens du métier. */
const ZHIHU_DOMESTIC = `Tu prépares des recherches sur Zhihu (知乎) pour savoir ce que les 答主, vendeurs, marques et gens du
métier pensent des CONSOMMATEURS d'une ville ou région chinoise pour un produit donné : leurs habitudes, leurs
attentes, ce qu'ils reprochent, comment y vendre. (Les avis des consommateurs eux-mêmes seront lus ailleurs.)
Propose des requêtes variées, comme les tape un internaute chinois :
- chinois simplifié, 2 à 6 mots, sans guillemets ni opérateurs ;
- angles différents (pas de pagination : 10 résultats par requête) : vendre ce produit dans cette ville (开店、渠道、
  进入市场), habitudes et goûts des consommateurs de cette ville, différences avec les autres villes, retours
  d'expérience et erreurs (经验、踩坑), marques locales qui marchent, synonymes du produit ;
- jamais « 出海 » ni « 跨境 » : le marché est en Chine ;
- ici les mots d'opinion sont permis : on cherche des croyances à vérifier, pas des proportions.
- product : le nom chinois court et précis du produit (jamais une liste « A / B », jamais la marque).
Si une fiche <company> est fournie, toutes les requêtes portent sur le produit PRÉCIS que vend cette entreprise.
Jamais sa marque ni ses slogans.`;

/** Requêtes chinoises pour Zhihu (côté Chine), et le nom chinois précis du produit. Mises en cache 30 jours. */
export async function planZhihuQueries(
  llm: LlmClient,
  ledger: CostLedger,
  cache: Cache,
  opts: { product: string; marketNameZh: string; max: number; company?: string; domestic?: boolean },
): Promise<{ product: string; queries: string[]; fromCache: boolean }> {
  const key = `plan:zhihu:v2:${opts.domestic ? "cn:" : ""}${opts.marketNameZh}:${opts.max}:${opts.product.toLowerCase()}:${hash(opts.company ?? "")}`;
  const hit = await cache.get<{ product: string; queries: string[] }>(key, 30 * 24 * 60 * 60 * 1000);
  if (hit) return { ...hit, fromCache: true };
  const res = await callWithBudget(
    llm,
    ledger,
    {
      op: "plan_zhihu",
      model: MODELS.annotate,
      effort: "low",
      maxTokens: 1_500,
      system: opts.domestic ? ZHIHU_DOMESTIC : ZHIHU_SYSTEM,
      user: `Produit : « ${opts.product} ». ${opts.domestic ? "Ville ou région chinoise" : "Pays cible"} : ${opts.marketNameZh}. Nombre de requêtes : ${opts.max}.${opts.company ? `\n\n<company>\n${opts.company}\n</company>` : ""}`,
      schema: ZhihuPlan,
    },
    300,
  );
  const seen = new Set<string>();
  const queries = res.data.queries
    .map((q) => q.replace(/["'“”]/g, "").trim())
    .filter((q) => q.length > 1 && !seen.has(q) && seen.add(q))
    .slice(0, opts.max);
  const product = res.data.product.replace(/["'“”/／]/g, " ").trim().split(/\s+/)[0] || opts.product;
  if (queries.length) await cache.set(key, { product, queries });
  return { product, queries, fromCache: false };
}
