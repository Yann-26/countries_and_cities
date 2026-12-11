/** Un pays du référentiel, identifié par son code ISO 3166-1 alpha-2. */
export interface Country {
  code: string;
  nameFr: string;
  nameEn: string;
  /** Autres noms acceptés (anciens noms, variantes, sigles). */
  aliases: string[];
}

/** Une ville du référentiel ; une seule entrée par pays et par nom normalisé. */
export interface City {
  /** Nom affiché, en français quand il existe (« Londres »). */
  name: string;
  /** Nom d'origine quand il diffère du nom français (« London ») ; il reste une réponse acceptée. */
  localName?: string;
  /** Code ISO du pays. */
  country: string;
  lat?: number;
  lng?: number;
  /** Ville dont dépend une commune (ex. « Abidjan » pour Cocody). */
  parent?: string;
  kind?: 'commune';
  aliases?: string[];
}
