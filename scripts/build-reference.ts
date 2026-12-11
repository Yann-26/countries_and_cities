/**
 * Construit le référentiel pays/villes unique à partir des six fichiers bruts du dépôt.
 *
 *   npm run build:reference
 *
 * Sorties (dans reference/) :
 *   countries.json     un pays par code ISO 3166-1 alpha-2, noms FR et EN, alias
 *   cities.json        une ville par (code pays, nom normalisé), coordonnées quand connues
 *   build-report.json  ce qui n'a pas pu être rattaché, pour corriger data/overrides.json
 *
 * Les noms officiels FR et EN viennent des données CLDR embarquées dans Node (Intl.DisplayNames) ;
 * les noms trouvés dans les fichiers bruts deviennent des alias.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalize, normalizeCountry } from '../src/normalize.js';
import type { City, Country } from '../src/types.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = <T>(file: string): T => JSON.parse(readFileSync(join(ROOT, file), 'utf8')) as T;

interface Overrides {
  excludedCodes: string[];
  ignoredSourceNames: string[];
  countryNames: Record<string, string>;
  sourceCountryNames: Record<string, Record<string, string>>;
  countryAliases: Record<string, string[]>;
  cityAliases: Record<string, Record<string, string[]>>;
  extraCities: Array<{ country: string; name: string; parent?: string; kind?: 'commune' }>;
  communes: Record<string, { country: string; parent: string; names: string[] }>;
  /** Corrections des noms français : une chaîne remplace le nom GeoNames, null garde le nom d'origine. */
  cityNamesFr: Record<string, Record<string, string | null>>;
  /** Coordonnées [lat, lng] ajoutées à la main (GeoNames) pour les villes qui n'en ont pas dans les sources. */
  cityCoordinates: Record<string, Record<string, [number, number]>>;
}

const overrides = readJson<Overrides>('data/overrides.json');
const rawCountriesFr = readJson<string[]>('countries.json');
const rawCitiesEn = readJson<Array<{ name: string; country: string }>>('cities.json');
const rawCitiesPerCountry = readJson<Record<string, string[]>>('cities per countries.json');
const rawCitiesWithCoords = readJson<Array<{ country: string; name: string; lat: string; lng: string }>>(
  'countries cities.json',
);

// 1. Codes ISO connus de CLDR, sauf les régions qui ne sont pas des pays (UE, Océanie lointaine…).
const displayFr = new Intl.DisplayNames(['fr'], { type: 'region', fallback: 'none' });
const displayEn = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
const excluded = new Set(overrides.excludedCodes);
const knownCodes: string[] = [];
for (let a = 65; a <= 90; a++) {
  for (let b = 65; b <= 90; b++) {
    const code = String.fromCharCode(a, b);
    if (!excluded.has(code) && displayEn.of(code)) knownCodes.push(code);
  }
}

// 2. Table nom normalisé → code, à partir des noms CLDR puis des correspondances manuelles.
//    CLDR écrit « Antigua & Barbuda », « St. Lucia » : on indexe aussi « and »/« et » et « Saint ».
const spellings = (name: string, and: string): string[] => [
  name,
  name.replace(/\s*&\s*/g, ` ${and} `).replace(/\bSt\.\s*/g, 'Saint '),
];
const nameToCode = new Map<string, string>();
for (const code of knownCodes) {
  for (const name of spellings(displayFr.of(code)!, 'et')) nameToCode.set(normalizeCountry(name), code);
  for (const name of spellings(displayEn.of(code)!, 'and')) nameToCode.set(normalizeCountry(name), code);
}
for (const [name, code] of Object.entries(overrides.countryNames)) {
  nameToCode.set(normalizeCountry(name), code);
}
const ignoredNames = new Set(overrides.ignoredSourceNames.map(normalizeCountry));

const report = {
  unresolvedCountryNames: [] as Array<{ source: string; name: string }>,
  ignoredCountryNames: [] as Array<{ source: string; name: string }>,
  citiesMerged: 0,
  citiesWithoutCoordinates: 0,
};

const usedCodes = new Set<string>();
const aliasesByCode = new Map<string, Set<string>>();

function resolveCountry(name: string, source: string): string | null {
  const key = normalizeCountry(name);
  if (ignoredNames.has(key)) {
    report.ignoredCountryNames.push({ source, name });
    return null;
  }
  // Un même nom peut désigner deux pays selon le fichier : « Congo » vaut la RDC dans l'un d'eux.
  // Ce rattachement propre au fichier ne devient pas un alias accepté en jeu.
  const sourceCode = overrides.sourceCountryNames[source]?.[name];
  if (sourceCode) {
    usedCodes.add(sourceCode);
    return sourceCode;
  }
  const code = nameToCode.get(key);
  if (!code) {
    report.unresolvedCountryNames.push({ source, name });
    return null;
  }
  usedCodes.add(code);
  const aliases = aliasesByCode.get(code) ?? new Set<string>();
  aliases.add(name);
  aliasesByCode.set(code, aliases);
  return code;
}

for (const name of rawCountriesFr) resolveCountry(name, 'countries.json');

// 3. Villes : d'abord le fichier avec coordonnées, puis les deux fichiers par nom de pays.
const cities = new Map<string, City>();

function addCity(country: string, name: string, coords?: { lat: number; lng: number }, extra?: Partial<City>): void {
  const trimmed = name.trim();
  const key = `${country}:${normalize(trimmed)}`;
  if (!normalize(trimmed)) return;
  const existing = cities.get(key);
  if (existing) {
    report.citiesMerged++;
    if (existing.lat === undefined && coords) Object.assign(existing, coords);
    if (extra) Object.assign(existing, extra);
    return;
  }
  cities.set(key, { name: trimmed, country, ...(coords ?? {}), ...(extra ?? {}) });
}

const round = (value: string): number => Math.round(Number.parseFloat(value) * 1e5) / 1e5;

for (const row of rawCitiesWithCoords) {
  const code = row.country.toUpperCase();
  if (excluded.has(code)) {
    report.ignoredCountryNames.push({ source: 'countries cities.json', name: row.country });
    continue;
  }
  if (!displayEn.of(code)) {
    report.unresolvedCountryNames.push({ source: 'countries cities.json', name: row.country });
    continue;
  }
  usedCodes.add(code);
  addCity(code, row.name, { lat: round(row.lat), lng: round(row.lng) });
}

const resolvedCache = new Map<string, string | null>();
const resolveOnce = (name: string, source: string): string | null => {
  const cacheKey = `${source}|${name}`;
  if (!resolvedCache.has(cacheKey)) resolvedCache.set(cacheKey, resolveCountry(name, source));
  return resolvedCache.get(cacheKey)!;
};

for (const row of rawCitiesEn) {
  const code = resolveOnce(row.country, 'cities.json');
  if (code) addCity(code, row.name);
}
for (const [countryName, names] of Object.entries(rawCitiesPerCountry)) {
  const code = resolveOnce(countryName, 'cities per countries.json');
  if (code) for (const name of names) addCity(code, name);
}

// 4. Villes et communes ajoutées à la main (communes d'Abidjan absentes des fichiers bruts…).
for (const city of overrides.extraCities) addCity(city.country, city.name);
for (const group of Object.values(overrides.communes)) {
  for (const name of group.names) addCity(group.country, name, undefined, { parent: group.parent, kind: 'commune' });
}

// 5. Alias de villes (« Yakro » pour Yamoussoukro…).
for (const [country, byCity] of Object.entries(overrides.cityAliases)) {
  for (const [cityName, aliases] of Object.entries(byCity)) {
    const city = cities.get(`${country}:${normalize(cityName)}`);
    if (!city) throw new Error(`Alias pour une ville inconnue : ${cityName} (${country})`);
    city.aliases = aliases;
  }
}

// 5. ter Coordonnées manquantes (communes d'Abidjan…).
for (const [country, byCity] of Object.entries(overrides.cityCoordinates)) {
  for (const [cityName, [lat, lng]] of Object.entries(byCity)) {
    const city = cities.get(`${country}:${normalize(cityName)}`);
    if (!city) throw new Error(`Coordonnées pour une ville inconnue : ${cityName} (${country})`);
    city.lat = lat;
    city.lng = lng;
  }
}

// 5 bis. Noms français des villes (GeoNames, voir scripts/extract-french-city-names.ts).
// Le nom français devient le nom affiché ; le nom d'origine reste accepté comme réponse.
const frenchNames = readJson<Array<{ country: string; name: string; nameFr: string }>>('data/city-names-fr.json');
const translations = new Map(frenchNames.map((e) => [`${e.country}:${normalize(e.name)}`, e.nameFr]));
for (const [country, byCity] of Object.entries(overrides.cityNamesFr)) {
  for (const [cityName, nameFr] of Object.entries(byCity)) {
    const key = `${country}:${normalize(cityName)}`;
    if (!cities.has(key)) throw new Error(`Nom français pour une ville inconnue : ${cityName} (${country})`);
    if (nameFr === null) translations.delete(key);
    else translations.set(key, nameFr);
  }
}
let citiesTranslated = 0;
for (const [key, nameFr] of translations) {
  const city = cities.get(key);
  if (!city || normalize(nameFr) === normalize(city.name)) continue;
  city.localName = city.name;
  city.name = nameFr;
  citiesTranslated++;
}

// 6. Pays : noms officiels CLDR, alias issus des fichiers bruts et des correspondances manuelles.
for (const code of Object.keys(overrides.countryAliases)) usedCodes.add(code);
const countries: Country[] = [...usedCodes].sort().map((code) => {
  const nameFr = displayFr.of(code)!;
  const nameEn = displayEn.of(code)!;
  const canonical = new Set([normalizeCountry(nameFr), normalizeCountry(nameEn)]);
  const aliases = new Map<string, string>();
  for (const alias of [...(aliasesByCode.get(code) ?? []), ...(overrides.countryAliases[code] ?? [])]) {
    const key = normalizeCountry(alias);
    if (!canonical.has(key) && !aliases.has(key)) aliases.set(key, alias);
  }
  return { code, nameFr, nameEn, aliases: [...aliases.values()].sort((a, b) => a.localeCompare(b, 'fr')) };
});

const countryCodes = new Set(countries.map((c) => c.code));
const sortedCities = [...cities.values()]
  .filter((city) => countryCodes.has(city.country))
  .sort((a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name, 'fr'));
report.citiesWithoutCoordinates = sortedCities.filter((c) => c.lat === undefined).length;

// 7. Écriture : une entrée par ligne, pour des diffs lisibles malgré la taille.
const outDir = join(ROOT, 'reference');
mkdirSync(outDir, { recursive: true });
const writeLines = (file: string, rows: unknown[]): void =>
  writeFileSync(join(outDir, file), `[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`);
writeLines('countries.json', countries);
writeLines('cities.json', sortedCities);
const distinct = (rows: Array<{ source: string; name: string }>) =>
  [...new Map(rows.map((r) => [`${r.source}|${r.name}`, r])).values()];
writeFileSync(
  join(outDir, 'build-report.json'),
  `${JSON.stringify(
    {
      countries: countries.length,
      cities: sortedCities.length,
      citiesWithoutCoordinates: report.citiesWithoutCoordinates,
      citiesMerged: report.citiesMerged,
      citiesTranslated,
      unresolvedCountryNames: distinct(report.unresolvedCountryNames),
      ignoredCountryNames: distinct(report.ignoredCountryNames),
    },
    null,
    2,
  )}\n`,
);

console.log(
  `${countries.length} pays, ${sortedCities.length} villes ` +
    `(${report.citiesWithoutCoordinates} sans coordonnées, ${report.citiesMerged} doublons fusionnés, ${citiesTranslated} traduites en français), ` +
    `${distinct(report.unresolvedCountryNames).length} noms de pays non rattachés.`,
);
