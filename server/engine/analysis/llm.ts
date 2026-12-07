import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { CostLedger } from "../sources/index.ts";
import type { z } from "zod";

/**
 * Un modèle par tâche :
 * - annotate : Haiku 5.5, gros volume, extraction simple par preuve (le plus gros poste en tokens) ;
 * - plan / synthesize : Opus 5.5, raisonnement et rédaction en chinois ;
 * - research : Sonnet 5.5 avec recherche web, pour l'origine des marques inconnues (résultat mis en cache) ;
 * - crosscheck : Sonnet 5.5, extraction des croyances côté Chine (le verdict, lui, est calculé par le code).
 */
export const MODELS = {
  annotate: "claude-haiku-5-5",
  plan: "claude-opus-5-5",
  synthesize: "claude-opus-5-5",
  research: "claude-sonnet-5-5",
  crosscheck: "claude-sonnet-5-5",
} as const;
export type ModelId = (typeof MODELS)[keyof typeof MODELS];

/** Prix en micro-dollars par token (Haiku : prompts ≤ 100K tokens). Décembre 2026. */
const PRICE: Record<ModelId, { input: number; output: number }> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-opus-5-5": { input: 4, output: 20 },
};
/** Recherche web côté serveur : 10 $ pour 1 000 recherches. */
const WEB_SEARCH_MICROS = 10_000;

/**
 * Mode rapide (`speed: "fast"`) : même modèle, même qualité, sortie jusqu'à 2,5 × plus rapide, au double du prix.
 * Pour Opus (planification, synthèse : les longues rédactions). Sans capacité rapide (429/529), l'appel repart
 * aussitôt en vitesse normale. ENGINE_FAST=0 dans .env le coupe.
 */
const FAST = new Set<ModelId>(["claude-opus-5-5"]);
const FAST_PRICE_FACTOR = 2;
/** refus du mode rapide (compte sans accès, capacité pleine) : on n'essaie plus pendant 10 min */
let fastOffUntil = 0;
const useFast = (model: ModelId) => FAST.has(model) && process.env.ENGINE_FAST !== "0" && Date.now() > fastOffUntil;

/** Fallback côté serveur en cas de refus (inexistant pour Haiku). */
const SERVER_FALLBACK = new Set<ModelId>(["claude-opus-5-5", "claude-sonnet-5-5"]);
const fallbackParams = (model: ModelId) =>
  SERVER_FALLBACK.has(model)
    ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
    : {};

export type Effort = "low" | "medium" | "high";

export interface LlmCall<T> {
  op: string;
  model: ModelId;
  system: string;
  user: string;
  schema: z.ZodType<T>;
  maxTokens: number;
  effort: Effort;
  /** images jointes au message (lecture d'une pub, server/src/lib/adCheck.ts), avant le texte */
  images?: { mediaType: "image/png" | "image/jpeg" | "image/webp" | "image/gif"; data: string }[];
}

export interface LlmResult<T> {
  data: T;
  model: string;
  inputTokens: number;
  outputTokens: number;
  /** servi en mode rapide (facturé plus cher) */
  fast?: boolean;
}

export interface ResearchCall {
  op: string;
  model: ModelId;
  system: string;
  user: string;
  maxSearches: number;
  /** longueur maximale de la réponse (défaut 4 000 tokens) */
  maxTokens?: number;
  /** réflexion (défaut low) : medium quand l'oubli coûte cher, comme les obligations légales */
  effort?: Effort;
}

export interface ResearchResult {
  text: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  searches: number;
  /** pages réellement renvoyées par la recherche web (pour vérifier les sources citées) */
  urls?: string[];
  /** les mêmes pages avec leur titre (pour rattacher une affirmation à la page qui en parle) */
  pages?: { url: string; title: string }[];
}

/** Interface minimale : permet de simuler le LLM en test ou de changer de fournisseur plus tard. */
export interface LlmClient {
  parse<T>(call: LlmCall<T>): Promise<LlmResult<T>>;
  research(call: ResearchCall): Promise<ResearchResult>;
}

export class LlmError extends Error {
  constructor(
    message: string,
    readonly kind: "refusal" | "truncated" | "invalid_output" | "budget",
  ) {
    super(message);
    this.name = "LlmError";
  }
}

export function costMicros(model: string, inputTokens: number, outputTokens: number, searches = 0): number {
  const p = PRICE[model as ModelId] ?? PRICE["claude-opus-5-5"];
  return Math.round(inputTokens * p.input + outputTokens * p.output + searches * WEB_SEARCH_MICROS);
}

/** Estimation prudente avant l'appel (≈ 4 caractères par token), pour respecter le budget. */
export function estimateMicros(model: ModelId, promptChars: number, maxOutputTokens: number): number {
  return costMicros(model, Math.ceil(promptChars / 4), maxOutputTokens);
}

function ensureBudget(ledger: CostLedger, op: string, estimate: number): void {
  if (estimate > ledger.remainingMicros) {
    throw new LlmError(`${op} : ~${(estimate / 1e6).toFixed(3)} $ dépasserait le budget restant`, "budget");
  }
}

/** Appelle le LLM en respectant le budget de la mission et enregistre le coût réel. */
export async function callWithBudget<T>(
  llm: LlmClient,
  ledger: CostLedger,
  call: LlmCall<T>,
  expectedOutputTokens: number,
): Promise<LlmResult<T>> {
  ensureBudget(
    ledger,
    call.op,
    estimateMicros(call.model, call.system.length + call.user.length + (call.images?.length ?? 0) * 6_400, expectedOutputTokens) * (useFast(call.model) ? FAST_PRICE_FACTOR : 1),
  );
  const res = await llm.parse(call);
  ledger.record({
    provider: "anthropic",
    op: call.op,
    micros: costMicros(res.model, res.inputTokens, res.outputTokens) * (res.fast ? FAST_PRICE_FACTOR : 1),
    units: `${res.inputTokens} in / ${res.outputTokens} out (${res.model}${res.fast ? ", rapide" : ""})`,
  });
  return res;
}

/** Recherche web budgétée : les résultats de recherche comptent comme des tokens d'entrée (≈ 15K par recherche). */
export async function researchWithBudget(
  llm: LlmClient,
  ledger: CostLedger,
  call: ResearchCall,
): Promise<ResearchResult> {
  ensureBudget(ledger, call.op, costMicros(call.model, 15_000 * call.maxSearches, 1_500, call.maxSearches));
  const res = await llm.research(call);
  ledger.record({
    provider: "anthropic",
    op: call.op,
    micros: costMicros(res.model, res.inputTokens, res.outputTokens, res.searches),
    units: `${res.inputTokens} in / ${res.outputTokens} out / ${res.searches} recherches (${res.model})`,
  });
  return res;
}

/** Implémentation avec le SDK officiel : sorties structurées (Zod) et recherche web côté serveur. */
export class AnthropicLlm implements LlmClient {
  private readonly client: Anthropic;

  constructor(apiKey?: string) {
    // Appels plus nombreux en parallèle : quelques reprises de plus sur 429 (« ramp limits » d'Anthropic,
    // le SDK respecte retry-after).
    this.client = new Anthropic({ ...(apiKey ? { apiKey } : {}), maxRetries: 5 });
  }

  async parse<T>(call: LlmCall<T>): Promise<LlmResult<T>> {
    const params = {
      model: call.model,
      max_tokens: call.maxTokens,
      system: call.system,
      messages: [
        {
          role: "user" as const,
          content: call.images?.length
            ? [
                ...call.images.map((im) => ({ type: "image" as const, source: { type: "base64" as const, media_type: im.mediaType, data: im.data } })),
                { type: "text" as const, text: call.user },
              ]
            : call.user,
        },
      ],
      output_config: { effort: call.effort, format: betaZodOutputFormat(call.schema) },
      ...fallbackParams(call.model),
    };
    let res;
    if (useFast(call.model)) {
      try {
        // pas de reprise en mode rapide : sans capacité, on repart tout de suite en vitesse normale
        res = await this.client.beta.messages.parse({ ...params, speed: "fast" }, { maxRetries: 0 });
      } catch (err) {
        if (!(err instanceof Anthropic.APIError) || (err.status !== 429 && err.status !== 529)) throw err;
        fastOffUntil = Date.now() + 10 * 60_000;
        res = await this.client.beta.messages.parse(params);
      }
    } else res = await this.client.beta.messages.parse(params);
    if (res.stop_reason === "refusal") {
      throw new LlmError(`refus du modèle (${res.stop_details?.category ?? "sans catégorie"})`, "refusal");
    }
    if (res.stop_reason === "max_tokens") throw new LlmError("réponse tronquée (max_tokens)", "truncated");
    if (res.parsed_output == null) throw new LlmError("sortie non conforme au schéma", "invalid_output");
    return {
      data: res.parsed_output as T,
      model: res.model,
      inputTokens: res.usage.input_tokens + (res.usage.cache_read_input_tokens ?? 0),
      outputTokens: res.usage.output_tokens,
      fast: res.usage.speed === "fast",
    };
  }

  async research(call: ResearchCall): Promise<ResearchResult> {
    const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: call.user }];
    let inputTokens = 0;
    let outputTokens = 0;
    let searches = 0;
    const urls = new Set<string>();
    const titles = new Map<string, string>();
    // Un tour long avec outil serveur peut s'arrêter en `pause_turn` : on le renvoie pour qu'il continue.
    for (let turn = 0; turn < 4; turn++) {
      const res = await this.client.beta.messages.create({
        model: call.model,
        max_tokens: call.maxTokens ?? 4_000,
        system: call.system,
        messages,
        tools: [{ type: "web_search_20260209", name: "web_search", max_uses: call.maxSearches }],
        output_config: { effort: call.effort ?? "low" },
        ...fallbackParams(call.model),
      });
      inputTokens += res.usage.input_tokens + (res.usage.cache_read_input_tokens ?? 0);
      outputTokens += res.usage.output_tokens;
      searches += res.usage.server_tool_use?.web_search_requests ?? 0;
      for (const b of res.content as { type: string; content?: unknown; citations?: unknown }[]) {
        if (b.type === "web_search_tool_result" && Array.isArray(b.content))
          for (const r of b.content as { url?: string; title?: string }[])
            if (r.url) {
              urls.add(r.url);
              if (r.title) titles.set(r.url, r.title);
            }
        // pages citées dans la réponse elle-même : l'API ne cite que des pages que la recherche a rapportées (avec la
        // recherche filtrée par code, elles n'apparaissent pas toujours dans un bloc web_search_tool_result)
        if (b.type === "text" && Array.isArray(b.citations))
          for (const c of b.citations as { url?: string }[]) if (typeof c.url === "string") urls.add(c.url);
      }
      if (res.stop_reason === "refusal") throw new LlmError("refus du modèle", "refusal");
      if (res.stop_reason === "pause_turn") {
        messages.push({ role: "assistant", content: res.content });
        continue;
      }
      const text = res.content
        .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
        .map((b) => b.text)
        .join("");
      return { text, model: res.model, inputTokens, outputTokens, searches, urls: [...urls], pages: [...urls].map((url) => ({ url, title: titles.get(url) ?? "" })) };
    }
    throw new LlmError("recherche interrompue (trop de reprises)", "truncated");
  }
}
