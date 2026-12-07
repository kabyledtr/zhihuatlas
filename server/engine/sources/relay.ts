import { describeError, ProviderError } from "./errors.ts";

export type AttemptStatus = "ok" | "cache" | "empty" | "error" | "timeout" | "skipped" | "circuit_open";

export interface Attempt {
  provider: string;
  op: string;
  status: AttemptStatus;
  ms: number;
  detail?: string;
}

/** Disjoncteur : après `threshold` échecs, le fournisseur est ignoré pendant `cooldownMs`. */
export class CircuitBreaker {
  private readonly failures = new Map<string, { count: number; openUntil: number }>();

  constructor(
    private readonly threshold = 3,
    private readonly cooldownMs = 5 * 60 * 1000,
    private readonly now: () => number = Date.now,
  ) {}

  isOpen(provider: string): boolean {
    const f = this.failures.get(provider);
    return !!f && f.openUntil > this.now();
  }

  success(provider: string): void {
    this.failures.delete(provider);
  }

  failure(provider: string): void {
    const f = this.failures.get(provider) ?? { count: 0, openUntil: 0 };
    f.count += 1;
    if (f.count >= this.threshold) {
      f.openUntil = this.now() + this.cooldownMs;
      f.count = 0;
    }
    this.failures.set(provider, f);
  }

  /** Temps restant avant que le fournisseur soit de nouveau appelé (0 s'il est disponible). */
  remainingMs(provider: string): number {
    return Math.max(0, (this.failures.get(provider)?.openUntil ?? 0) - this.now());
  }

  /** Met le fournisseur en pause pour la durée demandée par le serveur (limite de débit). */
  cooldown(provider: string, ms: number): void {
    this.failures.set(provider, { count: 0, openUntil: this.now() + ms });
  }
}

export interface RelayStep<T> {
  provider: string;
  op: string;
  run: (signal: AbortSignal) => Promise<T>;
  /** Un résultat vide compte comme un échec : on passe au fournisseur suivant. */
  isEmpty?: (value: T) => boolean;
  timeoutMs?: number;
  /** Nouveaux essais sur le même fournisseur si l'erreur est `retryable` (ex. Arctic Shift 422/429). */
  retries?: number;
  retryDelayMs?: number;
  /**
   * Attente maximale acceptée quand le serveur impose un délai (Retry-After). Au-delà, on ne réessaie pas
   * maintenant : le fournisseur est mis en pause jusqu'à l'heure indiquée et le relais passe au suivant.
   */
  maxRetryWaitMs?: number;
  /** Raison de sauter l'étape sans l'appeler (ex. clé absente). */
  skip?: string | null;
  /** Vrai si la valeur vient du cache (pour l'affichage). */
  fromCache?: () => boolean;
}

export interface RelayOptions {
  breaker: CircuitBreaker;
  defaultTimeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  onAttempt?: (attempt: Attempt) => void;
}

export interface RelayResult<T> {
  value: T | null;
  provider: string | null;
  attempts: Attempt[];
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function withTimeout<T>(run: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new ProviderError("timeout", `délai de ${ms} ms dépassé`, { retryable: false }));
    }, ms);
  });
  try {
    return await Promise.race([run(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Essaie les fournisseurs dans l'ordre et s'arrête au premier résultat non vide.
 * Pas d'appels simultanés ici : la redondance coûte, le relais ne paie que le nécessaire.
 */
export async function runRelay<T>(steps: RelayStep<T>[], opts: RelayOptions): Promise<RelayResult<T>> {
  const sleep = opts.sleep ?? defaultSleep;
  const now = opts.now ?? Date.now;
  const attempts: Attempt[] = [];
  const push = (a: Attempt) => {
    attempts.push(a);
    opts.onAttempt?.(a);
  };

  for (const step of steps) {
    const base = { provider: step.provider, op: step.op };
    if (step.skip) {
      push({ ...base, status: "skipped", ms: 0, detail: step.skip });
      continue;
    }
    if (opts.breaker.isOpen(step.provider)) {
      push({ ...base, status: "circuit_open", ms: 0, detail: "trop d'échecs récents" });
      continue;
    }

    const maxTries = 1 + (step.retries ?? 0);
    for (let attempt = 1; attempt <= maxTries; attempt++) {
      const started = now();
      try {
        const value = await withTimeout(step.run, step.timeoutMs ?? opts.defaultTimeoutMs ?? 8_000);
        const ms = now() - started;
        if (step.isEmpty?.(value)) {
          push({ ...base, status: "empty", ms, detail: "aucun résultat" });
          break;
        }
        opts.breaker.success(step.provider);
        push({ ...base, status: step.fromCache?.() ? "cache" : "ok", ms });
        return { value, provider: step.provider, attempts };
      } catch (err) {
        const ms = now() - started;
        const pe = err instanceof ProviderError ? err : null;
        // Une clé absente ou un budget épuisé n'est pas une panne du fournisseur.
        if (pe?.kind === "no_key" || pe?.kind === "budget") {
          push({ ...base, status: "skipped", ms, detail: describeError(err) });
          break;
        }
        const serverWait = pe?.retryAfterMs ?? null;
        const maxWait = step.maxRetryWaitMs ?? 6_000;
        const waitTooLong = serverWait !== null && serverWait > maxWait;
        const canRetry = attempt < maxTries && (pe?.retryable ?? false) && !waitTooLong;
        push({
          ...base,
          status: pe?.kind === "timeout" ? "timeout" : "error",
          ms,
          detail: waitTooLong
            ? `${describeError(err)} (pause ${Math.round((serverWait ?? 0) / 1000)} s demandée)`
            : describeError(err),
        });
        if (canRetry) {
          await sleep(serverWait ?? step.retryDelayMs ?? 3_000);
          continue;
        }
        // Le serveur a dit quand revenir : on respecte ce délai plutôt que de le marteler.
        if (serverWait !== null) opts.breaker.cooldown(step.provider, serverWait);
        else opts.breaker.failure(step.provider);
        break;
      }
    }
  }
  return { value: null, provider: null, attempts };
}
