/**
 * Extrait les noms français des villes depuis GeoNames et écrit data/city-names-fr.json.
 *
 * À relancer seulement pour rafraîchir les traductions. La génération de la référence
 * (build-reference.ts) lit le fichier produit, sans réseau.
 *
 *   curl -O https://download.geonames.org/export/dump/cities500.zip && unzip cities500.zip
 *   curl -O https://download.geonames.org/export/dump/alternateNamesV2.zip
 *   unzip -p alternateNamesV2.zip alternateNamesV2.txt | awk -F'\t' '$3=="fr"' > alt-fr.tsv
 *   npx tsx scripts/extract-french-city-names.ts cities500.txt alt-fr.tsv
 *
 * Données GeoNames sous licence CC BY 4.0 (https://www.geonames.org).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { normalize } from '../src/normalize.js';
import type { City } from '../src/types.js';

const [citiesPath, altPath] = process.argv.slice(2);
if (!citiesPath || !altPath) {
  console.error('usage: extract-french-city-names.ts <cities500.txt> <alt-fr.tsv>');
  process.exit(1);
}

const root = new URL('../', import.meta.url);
const reference = JSON.parse(readFileSync(new URL('reference/cities.json', root), 'utf8')) as City[];

// Un nom français par lieu GeoNames : le nom « préféré » s'il existe, sinon le premier ni familier ni historique.
// Les libellés administratifs (« Ville de … », « Commune de … ») et ceux avec une précision entre parenthèses sont écartés.
const REJECTED = /[(),/]|^(ville|commune|municipalite|municipalité|district|province|préfecture|prefecture|arrondissement|canton|comté|comte|département|departement|région|region) (de|d'|du|des)\b/i;
const frenchName = new Map<string, { name: string; preferred: boolean }>();
for (const line of readFileSync(altPath, 'utf8').split('\n')) {
  const cols = line.split('\t');
  const [, geonameId, lang, name, isPreferred, , isColloquial, isHistoric] = cols;
  if (lang !== 'fr' || !geonameId || !name || isColloquial === '1' || isHistoric === '1') continue;
  if (REJECTED.test(name)) continue;
  const preferred = isPreferred === '1';
  const current = frenchName.get(geonameId);
  if (!current || (preferred && !current.preferred)) frenchName.set(geonameId, { name, preferred });
}

interface Place { id: string; lat: number; lng: number; population: number; }
const places = new Map<string, Place[]>();
for (const line of readFileSync(citiesPath, 'utf8').split('\n')) {
  const cols = line.split('\t');
  if (cols.length < 15) continue;
  const [id, name, ascii, , lat, lng, , , cc] = cols as [string, string, string, string, string, string, string, string, string];
  const place = { id, lat: Number(lat), lng: Number(lng), population: Number(cols[14]) || 0 };
  for (const key of new Set([`${cc}:${normalize(name)}`, `${cc}:${normalize(ascii)}`])) {
    const list = places.get(key) ?? [];
    list.push(place);
    places.set(key, list);
  }
}

const KM_PER_DEGREE = 111;
function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = a.lat - b.lat;
  const dLng = (a.lng - b.lng) * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  return Math.hypot(dLat, dLng) * KM_PER_DEGREE;
}

/** Le lieu GeoNames d'une ville : le plus proche à moins de 15 km si on a ses coordonnées, sinon le plus peuplé. */
function placeOf(city: City): Place | undefined {
  const candidates = places.get(`${city.country}:${normalize(city.localName ?? city.name)}`);
  if (!candidates) return undefined;
  if (city.lat !== undefined && city.lng !== undefined) {
    const here = { lat: city.lat, lng: city.lng };
    let best: Place | undefined;
    for (const p of candidates) if (distanceKm(here, p) <= 15 && (!best || distanceKm(here, p) < distanceKm(here, best))) best = p;
    return best;
  }
  return candidates.reduce((a, b) => (b.population > a.population ? b : a));
}

const out: Array<{ country: string; name: string; nameFr: string; geonameId: string }> = [];
for (const city of reference) {
  const place = placeOf(city);
  const fr = place && frenchName.get(place.id);
  const name = city.localName ?? city.name;
  if (!place || !fr || normalize(fr.name) === normalize(name)) continue;
  out.push({ country: city.country, name, nameFr: fr.name, geonameId: place.id });
}
out.sort((a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name, 'fr'));

writeFileSync(new URL('data/city-names-fr.json', root), `[\n${out.map((e) => JSON.stringify(e)).join(',\n')}\n]\n`);
console.log(`${out.length} villes ont un nom français différent du nom d'origine.`);
