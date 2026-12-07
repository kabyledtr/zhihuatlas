import type { Cache, CostLedger } from "../../sources/index.ts";
import { z } from "zod";
import { type LlmClient, MODELS, researchWithBudget } from "../llm.ts";
import type { BrandMatcher } from "./match.ts";
import type { BrandInfo } from "./seed.ts";

/**
 * Origine des marques absentes du référentiel. Wikidata a été testé et écarté : VeSync y figure sans pays,
 * et les marques de niche (Ultrean…) n'y sont pas. On fait donc une recherche web sourcée par Claude,
 * dont le résultat est mis en cache 180 jours : chaque marque n'est payée qu'une fois.
 */
const ResearchAnswer = z.object({
  brand: z.string(),
  owner: z.string().nullable(),
  relation: z.enum([
    "chinese",
    "chinese_owned",
    "chinese_roots",
    "chinese_brand_foreign_owned",
    "foreign",
    "unknown",
  ]),
  hq: z.string().nullable(),
  gba: z.boolean().nullable(),
  confidence: z.enum(["high", "medium", "low"]),
  sources: z.array(z.string()),
  note: z.string().nullable(),
});
export type ResearchAnswer = z.infer<typeof ResearchAnswer>;

const SYSTEM = `You determine the corporate origin of a consumer brand for market research.
Search the web, prefer official company pages, stock exchange filings, trademark records and reputable press.
relation values:
- chinese: brand of a company headquartered in mainland China, Hong Kong or Macau
- chinese_owned: foreign brand now owned by a Chinese group
- chinese_roots: company founded in China but now headquartered abroad
- chinese_brand_foreign_owned: Chinese brand controlled by a foreign group
- foreign: no Chinese link found
- unknown: evidence insufficient
gba = true if the operating headquarters is in the Greater Bay Area (Guangzhou, Shenzhen, Zhuhai, Foshan, Huizhou,
Dongguan, Zhongshan, Jiangmen, Zhaoqing, Hong Kong, Macau).
Do not guess: if sources disagree or are weak, lower the confidence or answer unknown.
Reply with one JSON object only, no prose:
{"brand":"","owner":null,"relation":"unknown","hq":null,"gba":null,"confidence":"low","sources":["url"],"note":null}`;

const CACHE_TTL = 180 * 24 * 60 * 60 * 1000;

export function parseResearch(text: string): ResearchAnswer | null {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return ResearchAnswer.parse(JSON.parse(match[0]));
  } catch {
    return null;
  }
}

export interface ResolveReport {
  resolved: BrandInfo[];
  unresolved: string[];
  errors: string[];
}

/**
 * Résout les marques inconnues, les plus citées d'abord, dans la limite de `max` et du budget.
 * Les réponses de faible confiance ou « unknown » ne sont pas ajoutées au référentiel.
 */
export async function resolveUnknownBrands(
  llm: LlmClient,
  ledger: CostLedger,
  cache: Cache,
  matcher: BrandMatcher,
  names: { name: string; mentions: number }[],
  opts: { market: string; max?: number; minMentions?: number },
): Promise<ResolveReport> {
  const report: ResolveReport = { resolved: [], unresolved: [], errors: [] };
  const todo = names
    .filter((n) => n.mentions >= (opts.minMentions ?? 2) && !matcher.lookup(n.name))
    .sort((a, b) => b.mentions - a.mentions)
    .slice(0, opts.max ?? 6);

  // Recherches web lancées toutes ensemble (chacune prend 10 à 30 s), résultats repris dans l'ordre.
  const found = await Promise.all(
    todo.map(async ({ name }) => {
      const key = `brand-origin:v1:${name.toLowerCase()}`;
      const hit = await cache.get<ResearchAnswer>(key, CACHE_TTL);
      if (hit) return { name, answer: hit, error: null };
      try {
        const res = await researchWithBudget(llm, ledger, {
          op: "brand_research",
          model: MODELS.research,
          system: SYSTEM,
          user: `Brand: "${name}" (seen in consumer discussions in ${opts.market}).`,
          maxSearches: 2,
        });
        const answer = parseResearch(res.text) ?? undefined;
        if (answer) await cache.set(key, answer);
        return { name, answer, error: null };
      } catch (err) {
        return { name, answer: undefined, error: `${name}: ${err instanceof Error ? err.message : String(err)}` };
      }
    }),
  );
  for (const { name, answer, error } of found) {
    if (error) {
      report.errors.push(error);
      continue;
    }
    if (!answer || answer.relation === "unknown" || answer.confidence === "low") {
      report.unresolved.push(name);
      continue;
    }
    const info: BrandInfo = {
      brand: name,
      owner: answer.owner ?? name,
      relation: answer.relation,
      gba: answer.gba ?? false,
      hq: answer.hq ?? undefined,
      note: [answer.note, answer.sources.slice(0, 2).join(" ")].filter(Boolean).join(" — ") || undefined,
      source: "web",
    };
    matcher.add(info);
    report.resolved.push(info);
  }
  return report;
}
