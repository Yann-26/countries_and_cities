import { normalize, normalizeCountry } from './normalize.js';
import type { City, Country } from './types.js';
import { NO_TYPOS, WordIndex, type FuzzyOptions, type WordEntry, type WordMatch } from './word-index.js';

/** Points du Baccalauréat : réponse juste et unique = 2, juste mais donnée par plusieurs joueurs = 1 chacun. */
export const POINTS_UNIQUE = 2;
export const POINTS_SHARED = 1;

/** Par défaut : une faute de frappe tolérée sur les noms de pays d'au moins 7 lettres, aucune sur les villes. */
export const DEFAULT_COUNTRY_FUZZY: FuzzyOptions = { maxTypos: 1, minLength: 7 };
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
 * Ses surnoms (Babi, Yakro) renvoient à la même réponse que le nom officiel.
 */
export function cityEntries(cities: Iterable<City>): WordEntry[] {
  const byId = new Map<string, WordEntry>();
  for (const city of cities) {
    const id = normalize(city.name);
    if (!id) continue;
    const entry = byId.get(id);
    if (entry) entry.names.push(...(city.aliases ?? []));
    else byId.set(id, { id, label: city.name, names: [city.name, ...(city.aliases ?? [])] });
  }
  return [...byId.values()];
}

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
