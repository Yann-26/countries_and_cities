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
| `reference/cities.json` | 166 669 villes : `{ name, country, lat?, lng?, parent?, kind?, aliases? }`. |
| `reference/build-report.json` | Bilan de la génération : nombre d'entrées, noms ignorés, noms non rattachés (aucun pour l'instant). |
| `src/` | Code de la bibliothèque : normalisation, index par lettre, correction des manches. |

Les noms de pays en français et en anglais viennent des données CLDR incluses dans Node (`Intl.DisplayNames`). Les sources brutes servent à rattacher les villes et à repérer les écritures alternatives.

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
- Fautes de frappe :
  - pays : une faute tolérée (lettre en trop, en moins, changée ou deux lettres inversées) si le nom fait au moins 7 lettres ;
  - villes : aucune faute tolérée, car la liste est trop longue et une faute tomberait souvent sur une autre ville.

  Ces réglages se changent avec `createCategories(data, { countryFuzzy, cityFuzzy })`.
- Une ville est identifiée par son nom, quel que soit son pays : « Paris » est une seule réponse.
