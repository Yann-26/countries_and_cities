import { editDistance, initialOf } from './normalize.js';

/** Une entrée acceptable dans une catégorie : un pays, une ville, un animal… */
export interface WordEntry {
  /** Identité de la réponse : deux réponses de même id sont « la même réponse » (RCI = Côte d'Ivoire). */
  id: string;
  /** Nom affiché lors de la correction. */
  label: string;
  /** Toutes les écritures acceptées, y compris le label. */
  names: string[];
}

export interface WordMatch {
  id: string;
  label: string;
  /** false quand la réponse n'a été acceptée qu'en tolérant une faute de frappe. */
  exact: boolean;
}

export interface FuzzyOptions {
  /** Nombre de fautes tolérées (0 = aucune). */
  maxTypos: number;
  /** Longueur minimale (après normalisation) d'une réponse pour tolérer une faute. */
  minLength: number;
}

export const NO_TYPOS: FuzzyOptions = { maxTypos: 0, minLength: Number.POSITIVE_INFINITY };

/**
 * Index d'une catégorie, rangé par lettre initiale.
 * Une réponse exacte se vérifie par une seule lecture dans une table : le coût ne dépend pas de la taille de la liste.
 */
export class WordIndex {
  private readonly exact = new Map<string, Map<string, WordEntry>>();
  private readonly byLength = new Map<string, Map<number, Array<[string, WordEntry]>>>();

  constructor(
    entries: Iterable<WordEntry>,
    private readonly normalizeFn: (input: string) => string,
    private readonly fuzzy: FuzzyOptions = NO_TYPOS,
  ) {
    for (const entry of entries) {
      for (const name of entry.names) {
        const key = normalizeFn(name);
        const letter = initialOf(key);
        if (!letter) continue;
        const forLetter = this.exact.get(letter) ?? new Map<string, WordEntry>();
        if (!forLetter.has(key)) {
          forLetter.set(key, entry);
          const lengths = this.byLength.get(letter) ?? new Map<number, Array<[string, WordEntry]>>();
          const bucket = lengths.get(key.length) ?? [];
          bucket.push([key, entry]);
          lengths.set(key.length, bucket);
          this.byLength.set(letter, lengths);
        }
        this.exact.set(letter, forLetter);
      }
    }
  }

  /** Cherche une réponse pour la lettre imposée ; null si elle est fausse, vide ou d'une autre lettre. */
  find(answer: string, letter: string): WordMatch | null {
    const key = this.normalizeFn(answer);
    const wanted = letter.toUpperCase();
    if (!key || initialOf(key) !== wanted) return null;

    const hit = this.exact.get(wanted)?.get(key);
    if (hit) return { id: hit.id, label: hit.label, exact: true };

    const { maxTypos, minLength } = this.fuzzy;
    if (maxTypos <= 0 || key.length < minLength) return null;
    const lengths = this.byLength.get(wanted);
    if (!lengths) return null;
    let best: { entry: WordEntry; distance: number } | null = null;
    for (let len = key.length - maxTypos; len <= key.length + maxTypos; len++) {
      for (const [candidate, entry] of lengths.get(len) ?? []) {
        const distance = editDistance(key, candidate, maxTypos);
        if (distance <= maxTypos && (!best || distance < best.distance)) best = { entry, distance };
      }
    }
    return best ? { id: best.entry.id, label: best.entry.label, exact: false } : null;
  }

  /** Nombre d'écritures distinctes indexées. */
  get size(): number {
    let total = 0;
    for (const forLetter of this.exact.values()) total += forLetter.size;
    return total;
  }
}
