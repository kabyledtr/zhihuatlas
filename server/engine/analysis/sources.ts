import { createHash } from "node:crypto";
import { z } from "zod";
import type { PlatformId } from "../core/index.ts";
import type { MarketConfig } from "../markets/index.ts";
import type { Cache, CostLedger } from "../sources/index.ts";
import { callWithBudget, type LlmClient, MODELS } from "./llm.ts";

/**
 * Choix des sources « voix des consommateurs » d'un cours, par Claude, selon le produit et le marché.
 * Zhihu (côté Chine) est toujours interrogé : il n'est pas dans ce choix.
 *
 * Garde-fous, pour garder assez de données à analyser :
 * - seules les sources branchées ET présentes sur le marché peuvent être choisies ;
 * - 小红书 est toujours gardé sur un marché chinois (c'est sa seule voix des consommateurs) ;
 * - au moins deux sources quand le marché en a deux ou plus ;
 * - si la collecte rapporte trop peu, le moteur relance les sources écartées (voir engine.ts).
 */
export const CONSUMER_SOURCES = ["reddit", "quora", "amazon", "xiaohongshu", "forums"] as const;
export type ConsumerSource = (typeof CONSUMER_SOURCES)[number];

const WHAT: Record<ConsumerSource, string> = {
  reddit: "Reddit : forums de discussion (avis détaillés, comparaisons, conseils, plaintes), tous types de produits",
  quora: "Quora : questions-réponses (conseils, explications), utile pour services, logiciels, produits à expliquer",
  amazon: "Amazon : avis d'acheteurs vérifiés sur des produits PHYSIQUES vendus en ligne (inutile pour un logiciel, un service, un abonnement)",
  xiaohongshu: "小红书 : notes de consommateurs chinois (achats, essais, recommandations), la voix des consommateurs des marchés chinois",
  forums: "forums et sites d'avis locaux du marché (extraits de pages)",
};

/** sources branchées que ce marché propose, par ordre d'importance */
export function availableSources(market: MarketConfig): ConsumerSource[] {
  return CONSUMER_SOURCES.filter((s) =>
    s === "amazon"
      ? !!market.amazonDomain
      : s === "forums"
        ? !!market.forums?.length
        : market.platforms.includes(s as PlatformId),
  );
}

const Choice = z.object({
  sources: z.array(
    z.object({
      id: z.string().describe("identifiant de la source, tel que donné dans la liste"),
      use: z.boolean().describe("true si cette source apportera des avis de consommateurs utiles sur CE produit"),
      reason: z.string().describe("une phrase"),
    }),
  ),
});

const SYSTEM = `Tu choisis où lire la voix des consommateurs d'un marché pour étudier un produit précis.
On te donne les sources disponibles pour ce marché. Pour chacune, dis si elle apportera des avis de consommateurs
utiles et assez nombreux sur CE produit (pas sur sa catégorie large). Écarte une source seulement si elle n'a
presque rien à dire sur ce type de produit (ex. Amazon pour un logiciel en ligne ou un service). En cas de doute,
garde-la : il faut assez de données pour mesurer des proportions.`;

const hash = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 12);

export interface SourceChoice {
  use: ConsumerSource[];
  skipped: ConsumerSource[];
  reasons: Partial<Record<ConsumerSource, string>>;
  fromCache: boolean;
}

export async function chooseSources(
  llm: LlmClient,
  ledger: CostLedger,
  cache: Cache,
  opts: { product: string; market: MarketConfig; company?: string },
): Promise<SourceChoice> {
  const available = availableSources(opts.market);
  const finish = (picked: Set<ConsumerSource>, reasons: SourceChoice["reasons"], fromCache: boolean): SourceChoice => {
    if (opts.market.domestic && available.includes("xiaohongshu")) picked.add("xiaohongshu");
    // au moins deux sources (dans l'ordre d'importance) : une seule source rapporterait trop peu
    for (const s of available) if (picked.size < Math.min(2, available.length)) picked.add(s);
    const use = available.filter((s) => picked.has(s));
    return { use, skipped: available.filter((s) => !picked.has(s)), reasons, fromCache };
  };
  if (available.length <= 1) return finish(new Set(available), {}, true);

  const key = `sources:v2:${opts.market.id}:${opts.product.toLowerCase()}:${hash(opts.company ?? "")}`;
  const hit = await cache.get<{ use: ConsumerSource[]; reasons: SourceChoice["reasons"] }>(key, 30 * 24 * 60 * 60 * 1000);
  if (hit) return finish(new Set(hit.use.filter((s) => available.includes(s))), hit.reasons, true);

  const res = await callWithBudget(
    llm,
    ledger,
    {
      op: "choose_sources",
      model: MODELS.plan,
      effort: "low",
      maxTokens: 1_000,
      system: SYSTEM,
      user: `Produit : « ${opts.product} ». Marché : ${opts.market.name}.\nSources disponibles :\n${available
        .map((s) => `- ${s} — ${WHAT[s]}${s === "forums" ? ` : ${(opts.market.forums ?? []).map((f) => f.domain).join(", ")}` : ""}`)
        .join("\n")}${opts.company ? `\n\n<company>\n${opts.company}\n</company>` : ""}`,
      schema: Choice,
    },
    300,
  );
  const reasons: SourceChoice["reasons"] = {};
  const picked = new Set<ConsumerSource>();
  for (const s of res.data.sources) {
    const id = s.id.trim().toLowerCase() as ConsumerSource;
    if (!available.includes(id)) continue;
    reasons[id] = s.reason;
    if (s.use) picked.add(id);
  }
  // une source que Claude a oubliée est gardée
  for (const s of available) if (!(s in reasons)) picked.add(s);
  await cache.set(key, { use: [...picked], reasons });
  return finish(picked, reasons, false);
}
