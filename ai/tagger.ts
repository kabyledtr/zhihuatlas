// ai/tagger.ts — extraction de tags (mots-clés) d'un texte, fondée sur `natural`.
//
// - Texte latin : tokenisation `natural`, mots vides retirés, racinisation Porter
//   (« running » et « runs » donnent le même tag, affiché sous sa forme la plus fréquente).
// - Texte chinois (CJK) : `natural` n'a pas de segmenteur chinois, on découpe donc
//   chaque suite de caractères CJK en bigrammes (« 机器学习 » → 机器, 器学, 学习).
// - Score : TF-IDF. Sans corpus, l'IDF vaut 1 pour tout le monde et on classe par fréquence.
//   Ajoutez des documents (`addDocument`) pour que les mots trop courants descendent.

import natural from "natural";
import type { NewQuestion } from "../shared/types.js";

export interface Tag {
  /** Forme affichable du tag (mot d'origine le plus fréquent, en minuscules). */
  tag: string;
  /** Score TF-IDF, plus haut = plus représentatif. */
  score: number;
}

export interface TaggerOptions {
  /** Nombre maximal de tags renvoyés (défaut : 5). */
  maxTags?: number;
  /** Longueur minimale d'un mot latin pour devenir un tag (défaut : 3). */
  minLength?: number;
  /** Mots vides supplémentaires, ajoutés à la liste anglaise de `natural`. */
  extraStopwords?: string[];
}

const CJK_RUN = /[㐀-䶿一-鿿豈-﫿]+/g;
const CJK_STOPWORDS = new Set([
  "什么", "怎么", "为什", "么样", "如何", "可以", "一个", "我们", "你们", "他们",
  "这个", "那个", "就是", "没有", "因为", "所以", "但是", "如果", "还是", "自己",
]);
// Particules et mots grammaticaux : un bigramme qui en contient un n'est presque jamais un tag.
const CJK_STOPCHARS = new Set([..."的了是在和也很就都而及与或吗呢吧啊着过把被让给对从向何"]);

const wordTokenizer = new natural.WordTokenizer();
const stemmer = natural.PorterStemmer;

/** Une unité de texte : la clé sert au comptage, la forme sert à l'affichage. */
interface Term {
  key: string;
  surface: string;
}

export class Tagger {
  private readonly tfidf = new natural.TfIdf();
  private documentCount = 0;
  private readonly maxTags: number;
  private readonly minLength: number;
  private readonly stopwords: Set<string>;

  constructor(options: TaggerOptions = {}) {
    this.maxTags = options.maxTags ?? 5;
    this.minLength = options.minLength ?? 3;
    this.stopwords = new Set([
      ...natural.stopwords,
      ...(options.extraStopwords ?? []).map((w) => w.toLowerCase()),
    ]);
  }

  /** Découpe un texte en termes (racines latines + bigrammes CJK). */
  terms(text: string): Term[] {
    const result: Term[] = [];

    // Partie CJK : bigrammes de chaque suite de caractères chinois.
    for (const run of text.match(CJK_RUN) ?? []) {
      const chars = [...run];
      if (chars.length === 1) continue;
      for (let i = 0; i < chars.length - 1; i++) {
        const bigram = chars[i] + chars[i + 1];
        if (CJK_STOPWORDS.has(bigram)) continue;
        if (CJK_STOPCHARS.has(chars[i]) || CJK_STOPCHARS.has(chars[i + 1])) continue;
        result.push({ key: bigram, surface: bigram });
      }
    }

    // Partie latine : on retire le CJK puis on tokenise avec `natural`.
    const latin = text.replace(CJK_RUN, " ").toLowerCase();
    for (const word of wordTokenizer.tokenize(latin) ?? []) {
      if (word.length < this.minLength || /^\d+$/.test(word)) continue;
      if (this.stopwords.has(word)) continue;
      result.push({ key: stemmer.stem(word), surface: word });
    }

    return result;
  }

  /** Ajoute un document au corpus, pour que l'IDF pénalise les mots trop courants. */
  addDocument(text: string): void {
    this.tfidf.addDocument(this.terms(text).map((t) => t.key));
    this.documentCount++;
  }

  /** Renvoie les tags les plus représentatifs du texte, du meilleur au moins bon. */
  tag(text: string): Tag[] {
    const counts = new Map<string, number>();
    const surfaces = new Map<string, Map<string, number>>();

    for (const { key, surface } of this.terms(text)) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
      const forms = surfaces.get(key) ?? new Map<string, number>();
      forms.set(surface, (forms.get(surface) ?? 0) + 1);
      surfaces.set(key, forms);
    }

    const tags: Tag[] = [];
    for (const [key, tf] of counts) {
      const idf = this.documentCount > 0 ? this.tfidf.idf(key) : 1;
      tags.push({ tag: mostFrequent(surfaces.get(key)!), score: round(tf * idf) });
    }

    return tags
      .sort((a, b) => b.score - a.score || a.tag.localeCompare(b.tag))
      .slice(0, this.maxTags);
  }
}

/** Raccourci sans corpus : `extractTags("...")`. */
export function extractTags(text: string, options?: TaggerOptions): Tag[] {
  return new Tagger(options).tag(text);
}

/**
 * Tags d'une question, du plus au moins représentatif (5 au maximum).
 * Le titre compte double : il résume la question mieux que le corps.
 * Accepte une `Question` comme une `NewQuestion` (sans `id`, `content` facultatif).
 */
export function tagQuestion(q: NewQuestion): string[] {
  return defaultTagger.tag(`${q.title}\n${q.title}\n${q.content ?? ""}`).map((t) => t.tag);
}

const defaultTagger = new Tagger();

function mostFrequent(forms: Map<string, number>): string {
  let best = "";
  let bestCount = -1;
  for (const [form, count] of forms) {
    if (count > bestCount || (count === bestCount && form.length < best.length)) {
      best = form;
      bestCount = count;
    }
  }
  return best;
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}
