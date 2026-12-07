import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const DAY_MS = 24 * 60 * 60 * 1000;
/** Résultats de recherche : 7 jours. Contenu d'une URL (fil, réponses) : 30 jours. */
export const TTL = { search: 7 * DAY_MS, url: 30 * DAY_MS } as const;

export interface Cache {
  get<T>(key: string, ttlMs: number): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
}

interface Entry {
  savedAt: number;
  value: unknown;
}

/** Cache disque minimal : un fichier JSON par clé (hachée) dans `.cache/`. */
export class FileCache implements Cache {
  constructor(
    private readonly dir: string,
    private readonly now: () => number = Date.now,
  ) {}

  private path(key: string): string {
    return join(this.dir, `${createHash("sha256").update(key).digest("hex").slice(0, 32)}.json`);
  }

  async get<T>(key: string, ttlMs: number): Promise<T | undefined> {
    try {
      const entry = JSON.parse(await readFile(this.path(key), "utf8")) as Entry;
      if (this.now() - entry.savedAt > ttlMs) return undefined;
      return entry.value as T;
    } catch {
      return undefined;
    }
  }

  async set(key: string, value: unknown): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    const entry: Entry = { savedAt: this.now(), value };
    await writeFile(this.path(key), JSON.stringify(entry));
  }
}

export class MemoryCache implements Cache {
  private readonly map = new Map<string, Entry>();
  constructor(private readonly now: () => number = Date.now) {}

  async get<T>(key: string, ttlMs: number): Promise<T | undefined> {
    const entry = this.map.get(key);
    if (!entry || this.now() - entry.savedAt > ttlMs) return undefined;
    return entry.value as T;
  }

  async set(key: string, value: unknown): Promise<void> {
    this.map.set(key, { savedAt: this.now(), value });
  }
}

export class NoCache implements Cache {
  async get<T>(): Promise<T | undefined> {
    return undefined;
  }
  async set(): Promise<void> {}
}
