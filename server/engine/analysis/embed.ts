/**
 * Embeddings locaux : chaque texte devient un vecteur de « sens ». Deux phrases qui disent la même chose,
 * même avec d'autres mots ou dans une autre langue, ont des vecteurs proches (similarité cosinus élevée).
 *
 * Modèle : multilingual-e5-small quantifié (~120 Mo, téléchargé une fois depuis Hugging Face), exécuté sur
 * le processeur via ONNX Runtime : pas de GPU, pas d'appel payant, fonctionne sur un petit VPS.
 */
export interface Embedder {
  /** Vecteurs normalisés (norme 1) : le produit scalaire est la similarité cosinus. */
  embed(texts: string[]): Promise<Float32Array[]>;
}

export const EMBED_MODEL = "Xenova/multilingual-e5-small";

type Extractor = (
  texts: string[],
  opts: { pooling: "mean"; normalize: boolean },
) => Promise<{ data: Float32Array; dims: number[] }>;

export class LocalEmbedder implements Embedder {
  private extractor: Promise<Extractor> | null = null;

  constructor(
    private readonly opts: { cacheDir: string; model?: string; batchSize?: number } = {
      cacheDir: ".cache/models",
    },
  ) {}

  private load(): Promise<Extractor> {
    if (!this.extractor) {
      this.extractor = (async () => {
        // dépendance facultative (non installée dans ce repo) : nom en variable pour que tsc ne l'exige pas
        const optional = "@huggingface/transformers";
        const { pipeline, env } = await import(optional);
        env.cacheDir = this.opts.cacheDir;
        const p = await pipeline("feature-extraction", this.opts.model ?? EMBED_MODEL, { dtype: "q8" });
        return p as unknown as Extractor;
      })();
      // Un échec de chargement (réseau, disque) ne doit pas rester en cache : on pourra réessayer.
      this.extractor.catch(() => {
        this.extractor = null;
      });
    }
    return this.extractor;
  }

  async embed(texts: string[]): Promise<Float32Array[]> {
    if (texts.length === 0) return [];
    const extractor = await this.load();
    const batchSize = this.opts.batchSize ?? 32;
    const out: Float32Array[] = [];
    for (let i = 0; i < texts.length; i += batchSize) {
      // Préfixe requis par la famille e5 pour une comparaison symétrique texte ↔ texte.
      const batch = texts.slice(i, i + batchSize).map((t) => `query: ${t.slice(0, 1_000)}`);
      const t = await extractor(batch, { pooling: "mean", normalize: true });
      const dim = t.dims[t.dims.length - 1] ?? 0;
      for (let j = 0; j < batch.length; j++) out.push(t.data.slice(j * dim, (j + 1) * dim));
    }
    return out;
  }
}

export function cosine(a: Float32Array, b: Float32Array): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i] ?? 0) * (b[i] ?? 0);
  return s;
}

/**
 * Regroupement par « leader » : chaque élément rejoint le groupe dont le représentant est assez proche,
 * sinon il ouvre un nouveau groupe. Les éléments les plus fréquents passent en premier et deviennent
 * représentants. Simple, déterministe, suffisant pour quelques centaines d'éléments.
 */
export function clusterByLeader(
  vectors: Float32Array[],
  threshold: number,
  order: number[] = vectors.map((_, i) => i),
): number[] {
  const assign = new Array<number>(vectors.length).fill(-1);
  const leaders: number[] = [];
  for (const i of order) {
    const v = vectors[i];
    if (!v) continue;
    let best = -1;
    let bestSim = threshold;
    for (const l of leaders) {
      const lv = vectors[l];
      if (!lv) continue;
      const sim = cosine(v, lv);
      if (sim >= bestSim) {
        bestSim = sim;
        best = l;
      }
    }
    if (best === -1) {
      leaders.push(i);
      assign[i] = i;
    } else assign[i] = best;
  }
  return assign;
}
