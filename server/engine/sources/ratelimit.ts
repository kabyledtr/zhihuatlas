/**
 * Espacement minimal entre deux appels à un même fournisseur, adaptatif : un refus pour surcharge
 * (`slowDown`) double l'intervalle, chaque succès (`speedUp`) le ramène doucement vers sa valeur de base.
 */
export class RateLimiter {
  private nextSlot = 0;
  private interval: number;

  constructor(
    private readonly minIntervalMs: number,
    private readonly now: () => number = Date.now,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {
    this.interval = minIntervalMs;
  }

  get currentIntervalMs(): number {
    return this.interval;
  }

  async schedule<T>(fn: () => Promise<T>): Promise<T> {
    const now = this.now();
    const slot = Math.max(now, this.nextSlot);
    this.nextSlot = slot + this.interval;
    if (slot > now) await this.sleep(slot - now);
    return fn();
  }

  slowDown(maxIntervalMs = 12_000): void {
    this.interval = Math.min(maxIntervalMs, this.interval * 2);
    this.nextSlot = Math.max(this.nextSlot, this.now() + this.interval);
  }

  speedUp(): void {
    this.interval = Math.max(this.minIntervalMs, Math.round(this.interval * 0.85));
  }
}
