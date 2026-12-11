/**
 * Normalisation des réponses pour la comparaison :
 * sans accents, sans casse, sans espaces, tirets, apostrophes ni ponctuation.
 * « Côte d’Ivoire » et « cote divoire » donnent tous deux « cotedivoire ».
 */

// Lettres que la décomposition Unicode (NFD) ne sépare pas de leur accent.
const SPECIAL_LETTERS: Record<string, string> = {
  œ: 'oe',
  æ: 'ae',
  ß: 'ss',
  ø: 'o',
  ł: 'l',
  đ: 'd',
  ð: 'd',
  þ: 'th',
  ı: 'i',
};

const COMBINING_MARKS = /\p{M}/gu;
const NON_ALPHANUMERIC = /[^a-z0-9]/g;

export function normalize(input: string): string {
  const lowered = input.normalize('NFKD').toLowerCase().replace(COMBINING_MARKS, '');
  let out = '';
  for (const ch of lowered) out += SPECIAL_LETTERS[ch] ?? ch;
  return out.replace(NON_ALPHANUMERIC, '');
}

// Articles français placés devant un nom de pays : « la France », « les Comores », « l’Inde ».
const LEADING_ARTICLE = /^\s*(?:(?:le|la|les)\s+|l\s*['’]\s*)/i;

/** Retire l'article français en tête : « Le Caire » → « Caire ». */
export function withoutArticle(input: string): string {
  return input.replace(LEADING_ARTICLE, '');
}

/** Normalise un nom de pays en ignorant l'article français en tête. */
export function normalizeCountry(input: string): string {
  return normalize(withoutArticle(input));
}

/** Première lettre (A à Z) d'une forme normalisée, ou null si elle commence par un chiffre ou est vide. */
export function initialOf(normalized: string): string | null {
  const first = normalized.charAt(0);
  return first >= 'a' && first <= 'z' ? first.toUpperCase() : null;
}

/** Distance d'édition de Damerau-Levenshtein restreinte, bornée : renvoie max + 1 au-delà de max. */
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i++) d[i]![0] = i;
  for (let j = 0; j < cols; j++) d[0]![j] = j;
  for (let i = 1; i < rows; i++) {
    let rowMin = Number.POSITIVE_INFINITY;
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, d[i - 2]![j - 2]! + 1);
      }
      d[i]![j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
  }
  return d[a.length]![b.length]!;
}
