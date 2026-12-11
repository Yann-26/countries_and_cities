import { readFile } from 'node:fs/promises';
import type { City, Country } from './types.js';

/** Dossier `reference/` livré avec le paquet. */
export const REFERENCE_DIR = new URL('../reference/', import.meta.url);

export async function loadReference(dir: URL = REFERENCE_DIR): Promise<{ countries: Country[]; cities: City[] }> {
  const [countries, cities] = await Promise.all([
    readFile(new URL('countries.json', dir), 'utf8').then((t) => JSON.parse(t) as Country[]),
    readFile(new URL('cities.json', dir), 'utf8').then((t) => JSON.parse(t) as City[]),
  ]);
  return { countries, cities };
}
