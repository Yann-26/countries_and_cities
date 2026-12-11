import { normalize, normalizeCountry, withoutArticle } from './normalize.js';
import type { City, Country } from './types.js';
import { NO_TYPOS, WordIndex, type FuzzyOptions, type WordEntry, type WordMatch } from './word-index.js';

/** Points du Baccalauréat : réponse juste et unique = 2, juste mais donnée par plusieurs joueurs = 1 chacun. */
export const POINTS_UNIQUE = 2;
export const POINTS_SHARED = 1;

/**
 * Par défaut, aucune faute d'orthographe n'est tolérée : le jeu sert aussi à apprendre à écrire juste.
 * Seuls les accents, la casse, les espaces, tirets et apostrophes sont ignorés (« cote divoire » = « Côte d'Ivoire »).
 */
export const DEFAULT_COUNTRY_FUZZY: FuzzyOptions = NO_TYPOS;
export const DEFAULT_CITY_FUZZY: FuzzyOptions = NO_TYPOS;

export interface CategoryOptions {
  countryFuzzy?: FuzzyOptions;
  cityFuzzy?: FuzzyOptions;
}

/** Une catégorie corrigeable : « pays », « ville », plus tard « animal », « métier »… */
export type Category = Pick<WordIndex, 'find'>;

export function countryEntries(countries: Iterable<Country>): WordEntry[] {
  return Array.from(countries, (c) => ({
    id: c.code,
    label: c.nameFr,
    names: [c.nameFr, c.nameEn, ...c.aliases],
  }));
}

/**
 * Pour le jeu, une ville est identifiée par son nom : « Paris » est la même réponse quel que soit le pays.
 * Son nom d'origine (London) et ses surnoms (Babi, Yakro) renvoient à la même réponse que son nom français.
 * Un nom qui commence par un article est accepté avec et sans lui.
 */
export function cityEntries(cities: Iterable<City>): WordEntry[] {
  const list = [...cities];
  // « London » désigne Londres : toute ville qui porte le nom d'origine d'une ville traduite
  // (London au Canada, aux États-Unis…) compte comme la même réponse que celle-ci.
  const translatedId = new Map<string, string>();
  for (const city of list) {
    if (!city.localName) continue;
    const key = normalize(city.localName);
    if (key && !translatedId.has(key)) translatedId.set(key, normalize(city.name));
  }

  const byId = new Map<string, WordEntry>();
  for (const city of list) {
    const own = normalize(city.name);
    if (!own) continue;
    const id = translatedId.get(own) ?? own;
    const written = [city.name, ...(city.localName ? [city.localName] : []), ...(city.aliases ?? [])];
    // « Le Caire » est accepté à L comme à C (« Caire »).
    const names = written.flatMap((n) => (withoutArticle(n) === n ? [n] : [n, withoutArticle(n)]));
    const label = id === own ? city.name : undefined;
    const entry = byId.get(id);
    if (!entry) byId.set(id, { id, label: label ?? city.name, names });
    else {
      entry.names.push(...names);
      // Le nom affiché est celui de la ville traduite ; entre homonymes, l'écriture la plus accentuée (« Pékin »).
      if (label && (normalize(entry.label) !== id || accentCount(label) > accentCount(entry.label))) entry.label = label;
    }
  }
  return [...byId.values()];
}

const accentCount = (name: string): number => name.normalize('NFD').replace(/[^\p{M}]/gu, '').length;

export function createCategories(
  data: { countries: Iterable<Country>; cities: Iterable<City> },
  options: CategoryOptions = {},
): { pays: WordIndex; ville: WordIndex } {
  return {
    pays: new WordIndex(countryEntries(data.countries), normalizeCountry, options.countryFuzzy ?? DEFAULT_COUNTRY_FUZZY),
    ville: new WordIndex(cityEntries(data.cities), normalize, options.cityFuzzy ?? DEFAULT_CITY_FUZZY),
  };
}

export interface PlayerAnswers {
  playerId: string;
  /** Réponse par catégorie, telle que saisie. Une catégorie absente ou vide vaut 0. */
  answers: Record<string, string | undefined>;
}

export type AnswerStatus = 'unique' | 'shared' | 'invalid' | 'empty';

export interface CorrectedAnswer {
  answer: string;
  status: AnswerStatus;
  points: number;
  match: WordMatch | null;
}

export interface PlayerResult {
  playerId: string;
  total: number;
  byCategory: Record<string, CorrectedAnswer>;
}

/**
 * Corrige une manche à la fin du compte à rebours.
 * Deux réponses sont « la même » quand elles désignent la même entrée (RCI et Côte d'Ivoire),
 * pas quand elles s'écrivent pareil.
 */
export function scoreRound(
  categories: Record<string, Category>,
  letter: string,
  players: readonly PlayerAnswers[],
): PlayerResult[] {
  const names = Object.keys(categories);
  const matches = players.map((p) =>
    Object.fromEntries(
      names.map((name) => {
        const answer = (p.answers[name] ?? '').trim();
        return [name, { answer, match: answer ? categories[name]!.find(answer, letter) : null }] as const;
      }),
    ),
  );

  const counts = new Map<string, number>();
  for (const perPlayer of matches) {
    for (const name of names) {
      const match = perPlayer[name]!.match;
      if (match) counts.set(`${name}\u0000${match.id}`, (counts.get(`${name}\u0000${match.id}`) ?? 0) + 1);
    }
  }

  return players.map((p, i) => {
    const byCategory: Record<string, CorrectedAnswer> = {};
    let total = 0;
    for (const name of names) {
      const { answer, match } = matches[i]![name]!;
      let status: AnswerStatus;
      let points = 0;
      if (!answer) status = 'empty';
      else if (!match) status = 'invalid';
      else if ((counts.get(`${name}\u0000${match.id}`) ?? 0) > 1) {
        status = 'shared';
        points = POINTS_SHARED;
      } else {
        status = 'unique';
        points = POINTS_UNIQUE;
      }
      total += points;
      byCategory[name] = { answer, status, points, match };
    }
    return { playerId: p.playerId, total, byCategory };
  });
}
