import { CostLedger } from "./budget.ts";
import { type Cache, NoCache } from "./cache.ts";
import type { FetchLike } from "./http.ts";
import { RateLimiter } from "./ratelimit.ts";
import { type Attempt, CircuitBreaker } from "./relay.ts";

/** Tout ce dont un connecteur a besoin, injecté pour pouvoir tout simuler en test. */
export interface SourceContext {
  env: Record<string, string | undefined>;
  fetch: FetchLike;
  cache: Cache;
  ledger: CostLedger;
  breaker: CircuitBreaker;
  now: () => number;
  sleep?: (ms: number) => Promise<void>;
  onAttempt?: (attempt: Attempt) => void;
  /** Un limiteur par fournisseur, partagé par tous les connecteurs de la mission. */
  limiters: Map<string, RateLimiter>;
}

export function createContext(partial: Partial<SourceContext> = {}): SourceContext {
  return {
    env: partial.env ?? process.env,
    fetch: partial.fetch ?? ((input, init) => fetch(input, init)),
    cache: partial.cache ?? new NoCache(),
    ledger: partial.ledger ?? new CostLedger(500_000),
    breaker: partial.breaker ?? new CircuitBreaker(),
    now: partial.now ?? Date.now,
    sleep: partial.sleep,
    onAttempt: partial.onAttempt,
    limiters: partial.limiters ?? new Map(),
  };
}

export function limiterFor(ctx: SourceContext, provider: string, minIntervalMs: number): RateLimiter {
  let limiter = ctx.limiters.get(provider);
  if (!limiter) {
    limiter = new RateLimiter(minIntervalMs, ctx.now, ctx.sleep);
    ctx.limiters.set(provider, limiter);
  }
  return limiter;
}

/**
 * Lit le cache, sinon appelle `load` et met le résultat en cache.
 * Renvoie aussi `fromCache` pour que le relais l'affiche.
 */
export async function cached<T>(
  ctx: SourceContext,
  key: string,
  ttlMs: number,
  load: () => Promise<T>,
  isEmpty: (value: T) => boolean = () => false,
): Promise<Cached<T>> {
  const hit = await ctx.cache.get<T>(key, ttlMs);
  if (hit !== undefined) return { value: hit, fromCache: true };
  const value = await load();
  // On ne met pas en cache un résultat vide : il peut venir d'une panne passagère.
  if (!isEmpty(value)) await ctx.cache.set(key, value);
  return { value, fromCache: false };
}

export interface Cached<T> {
  value: T;
  fromCache: boolean;
}
