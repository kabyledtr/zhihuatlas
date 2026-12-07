import { ProviderError } from "./errors.ts";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface HttpOptions {
  fetch: FetchLike;
  signal?: AbortSignal;
}

/**
 * Appel HTTP qui renvoie du JSON ou lève une ProviderError typée.
 * Le timeout est géré par le relais via `signal`. Les clés ne sont jamais incluses dans les messages d'erreur.
 */
export async function fetchJson<T = unknown>(url: string, init: RequestInit, opts: HttpOptions): Promise<T> {
  let res: Response;
  try {
    res = await opts.fetch(url, { ...init, signal: opts.signal });
  } catch (err) {
    if (opts.signal?.aborted) throw new ProviderError("timeout", "délai dépassé", { retryable: true });
    throw new ProviderError("network", err instanceof Error ? err.message : String(err), { retryable: true });
  }

  const text = await res.text();
  if (!res.ok) {
    const snippet = text.slice(0, 160).replace(/\s+/g, " ");
    const retryAfterMs = retryAfter(res.headers);
    if (res.status === 429) {
      throw new ProviderError("rate_limit", snippet, { status: 429, retryable: true, retryAfterMs });
    }
    throw new ProviderError("http", snippet, {
      status: res.status,
      retryable: res.status >= 500,
      retryAfterMs,
    });
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ProviderError("parse", `réponse non JSON (${text.slice(0, 80)})`);
  }
}

/** Lit `Retry-After` ou `X-RateLimit-Reset` (secondes restantes, convention d'Arctic Shift). */
export function retryAfter(headers: Headers): number | null {
  for (const name of ["retry-after", "x-ratelimit-reset"]) {
    const v = Number(headers.get(name));
    if (Number.isFinite(v) && v > 0 && v < 3600) return Math.ceil(v * 1000);
  }
  return null;
}

export function requireKey(env: Record<string, string | undefined>, name: string): string {
  const value = env[name];
  if (!value) throw new ProviderError("no_key", `${name} absent du .env`);
  return value;
}
