export type ProviderErrorKind = "http" | "timeout" | "network" | "parse" | "no_key" | "budget" | "rate_limit";

/** Erreur typée d'un fournisseur. `retryable` dit au relais s'il vaut la peine de réessayer le même fournisseur. */
export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;
  readonly status: number | null;
  readonly retryable: boolean;
  /** Délai demandé par le serveur avant de réessayer (en-têtes Retry-After / X-RateLimit-Reset). */
  readonly retryAfterMs: number | null;

  constructor(
    kind: ProviderErrorKind,
    message: string,
    opts: { status?: number; retryable?: boolean; retryAfterMs?: number | null } = {},
  ) {
    super(message);
    this.name = "ProviderError";
    this.kind = kind;
    this.status = opts.status ?? null;
    this.retryable = opts.retryable ?? false;
    this.retryAfterMs = opts.retryAfterMs ?? null;
  }
}

export function describeError(err: unknown): string {
  if (err instanceof ProviderError)
    return err.status ? `${err.kind} ${err.status}: ${err.message}` : `${err.kind}: ${err.message}`;
  if (err instanceof Error) return err.message;
  return String(err);
}
