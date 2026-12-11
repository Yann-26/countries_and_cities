# Sources des données

Le code de ce package est sous licence MIT (voir `LICENSE`). Les données de `reference/` sont dérivées des sources suivantes, qui restent soumises à leurs propres licences.

| Données | Source | Licence |
| --- | --- | --- |
| Noms des pays en français et en anglais | [Unicode CLDR](https://cldr.unicode.org), via `Intl.DisplayNames` de Node.js | [Unicode License v3](https://www.unicode.org/license.txt) |
| Noms français des villes | [GeoNames](https://www.geonames.org) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Villes, pays de rattachement et coordonnées | Fichiers bruts du dépôt, issus de GeoNames | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Alias, communes d'Abidjan, corrections | `data/overrides.json` (ce projet) | MIT |

Une application qui utilise ces données doit mentionner GeoNames, par exemple : « Données géographiques : GeoNames (geonames.org), CC BY 4.0 ».
