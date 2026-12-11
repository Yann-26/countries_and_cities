# Référentiel pays/villes et correction du Baccalauréat

Ce dépôt contient trois choses :

- les fichiers bruts d'origine ;
- un référentiel unique, normalisé, indexé par code ISO 3166-1 ;
- le correcteur automatique des catégories « Pays » et « Ville » du Baccalauréat.

## Structure

| Chemin | Rôle |
| --- | --- |
| `*.json` (racine) | Données brutes d'origine. Ces fichiers ne sont pas modifiés. |
| `data/overrides.json` | Corrections manuelles : noms non reconnus, codes exclus, alias (RCI, RDC, Babi, Yakro…), communes d'Abidjan. |
| `scripts/build-reference.ts` | Fusionne les sources brutes et `overrides.json` pour produire `reference/`. |
| `reference/countries.json` | 249 pays : `{ code, nameFr, nameEn, aliases }`. |
| `data/city-names-fr.json` | Noms français des villes (2 426), extraits de GeoNames par `scripts/extract-french-city-names.ts`. |
| `reference/cities.json` | 166 669 villes : `{ name, localName?, country, lat?, lng?, parent?, kind?, aliases? }`. `name` est en français quand une traduction existe (« Londres »), `localName` garde le nom d'origine (« London »). |
| `reference/build-report.json` | Bilan de la génération : nombre d'entrées, noms ignorés, noms non rattachés (aucun pour l'instant). |
| `src/` | Code de la bibliothèque : normalisation, index par lettre, correction des manches. |

Les noms de pays en français et en anglais viennent des données CLDR incluses dans Node (`Intl.DisplayNames`). Les sources brutes servent à rattacher les villes et à repérer les écritures alternatives.

Les noms français des villes viennent de [GeoNames](https://www.geonames.org) (licence CC BY 4.0). Une traduction GeoNames fausse se corrige dans `cityNamesFr` de `data/overrides.json` : une chaîne remplace la traduction, `null` garde le nom d'origine.

## Commandes

```bash
npm install
```

```bash
npm run build:reference   # régénère reference/ après une modification de data/overrides.json
```

```bash
npm test
```

## Utilisation

```ts
import { createCategories, loadReference, scoreRound } from '@platform/reference-data';

const categories = createCategories(await loadReference()); // environ 0,7 s, à faire une fois au démarrage

scoreRound(categories, 'C', [
  { playerId: 'ama', answers: { pays: "Côte d'Ivoire", ville: 'Cocody' } },
  { playerId: 'koffi', answers: { pays: 'cote divoire', ville: 'Conakry' } },
]);
// ama   : pays partagé (1) + ville unique (2) = 3
// koffi : pays partagé (1) + ville unique (2) = 3
```

## Règles de correction

- Comparaison sans accents, sans casse, sans espaces ni ponctuation. L'article devant un pays est ignoré : « la France » vaut « France ».
- La réponse doit commencer par la lettre tirée au sort.
- Les alias désignent la même réponse que le nom officiel. Par exemple, « RCI » et « Côte d'Ivoire » donnent le même pays, et deux joueurs qui les écrivent se partagent le point.
- Barème :
  - réponse juste et unique : 2 points ;
  - réponse juste donnée par plusieurs joueurs : 1 point chacun ;
  - réponse fausse ou vide : 0.
- Orthographe stricte : une réponse mal écrite vaut 0 (« Senegla » n'est pas accepté). Le jeu sert aussi à apprendre à écrire juste. Seuls les accents, la casse, les espaces, les tirets et les apostrophes sont ignorés.

  Une tolérance reste possible pour un autre mode de jeu, avec `createCategories(data, { countryFuzzy: { maxTypos: 1, minLength: 7 } })`.
- Une ville est identifiée par son nom, quel que soit son pays : « Paris » est une seule réponse.
- Une ville s'affiche en français. Son nom d'origine reste accepté et compte comme la même réponse : « London » et « Londres » se partagent le point.
- Une ville qui commence par un article est acceptée avec et sans lui : « Le Caire » vaut pour L comme pour C.
