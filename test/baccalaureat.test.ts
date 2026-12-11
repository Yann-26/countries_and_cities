import { beforeAll, describe, expect, it } from 'vitest';
import { createCategories, loadReference, normalize, normalizeCountry, editDistance, scoreRound } from '../src/index.js';

describe('normalize', () => {
  it('ignore accents, casse, apostrophes et tirets', () => {
    expect(normalize('Côte d’Ivoire')).toBe('cotedivoire');
    expect(normalize('cote divoire')).toBe('cotedivoire');
    expect(normalize('Grand-Bassam')).toBe('grandbassam');
    expect(normalize('Œland')).toBe('oeland');
  });

  it("retire l'article devant un nom de pays", () => {
    expect(normalizeCountry('la France')).toBe('france');
    expect(normalizeCountry("l'Inde")).toBe('inde');
    expect(normalizeCountry('Les Comores')).toBe('comores');
    expect(normalizeCountry('Laos')).toBe('laos');
  });

  it('compte une inversion de lettres comme une seule faute', () => {
    expect(editDistance('senegal', 'sengeal', 1)).toBe(1);
    expect(editDistance('senegal', 'snegla', 1)).toBe(2);
  });
});

describe('correction avec la référence', () => {
  let categories: ReturnType<typeof createCategories>;
  beforeAll(async () => {
    categories = createCategories(await loadReference());
  });

  it('reconnaît les pays sous leurs différents noms', () => {
    expect(categories.pays.find("Côte d'Ivoire", 'C')?.id).toBe('CI');
    expect(categories.pays.find('cote divoire', 'c')?.id).toBe('CI');
    expect(categories.pays.find('RCI', 'R')?.id).toBe('CI');
    expect(categories.pays.find('Ivory Coast', 'I')?.id).toBe('CI');
    expect(categories.pays.find('RDC', 'R')?.id).toBe('CD');
    expect(categories.pays.find('Congo', 'C')?.id).toBe('CG');
    expect(categories.pays.find('la France', 'F')?.id).toBe('FR');
  });

  it('refuse une réponse qui ne commence pas par la lettre', () => {
    expect(categories.pays.find('France', 'B')).toBeNull();
    expect(categories.pays.find('RCI', 'C')).toBeNull();
  });

  it("refuse les fautes d'orthographe mais ignore accents et ponctuation", () => {
    expect(categories.pays.find('Senegla', 'S')).toBeNull();
    expect(categories.pays.find('Senegal', 'S')?.id).toBe('SN');
    expect(categories.pays.find('Malo', 'M')).toBeNull();
    expect(categories.ville.find('Abidjann', 'A')).toBeNull();
  });

  it('peut tolérer une faute si on le demande explicitement', async () => {
    const tolerant = createCategories(await loadReference(), { countryFuzzy: { maxTypos: 1, minLength: 7 } });
    expect(tolerant.pays.find('Senegla', 'S')).toMatchObject({ id: 'SN', exact: false });
  });

  it('reconnaît les villes, leurs surnoms et les communes', () => {
    expect(categories.ville.find('Abidjan', 'A')?.label).toBe('Abidjan');
    expect(categories.ville.find('Babi', 'B')?.id).toBe('abidjan');
    expect(categories.ville.find('Yakro', 'Y')?.id).toBe('yamoussoukro');
    expect(categories.ville.find('yopougon', 'Y')).not.toBeNull();
    expect(categories.ville.find('Bouaké', 'B')).not.toBeNull();
    expect(categories.ville.find('Paris', 'P')).not.toBeNull();
    expect(categories.ville.find('Pariss', 'P')).toBeNull();
  });

  it('affiche les villes en français et accepte aussi leur nom d’origine', () => {
    expect(categories.ville.find('Londres', 'L')?.label).toBe('Londres');
    expect(categories.ville.find('London', 'L')?.label).toBe('Londres');
    expect(categories.ville.find('London', 'L')?.id).toBe(categories.ville.find('Londres', 'L')?.id);
    expect(categories.ville.find('Pekin', 'P')?.label).toBe('Pékin');
    expect(categories.ville.find('Beijing', 'B')?.label).toBe('Pékin');
    expect(categories.ville.find('Geneve', 'G')?.label).toBe('Genève');
  });

  it("accepte une ville avec ou sans l'article", () => {
    expect(categories.ville.find('Le Caire', 'L')?.label).toBe('Le Caire');
    expect(categories.ville.find('Caire', 'C')?.label).toBe('Le Caire');
    expect(categories.ville.find('Cairo', 'C')?.label).toBe('Le Caire');
  });
});

describe('données de référence', () => {
  it('toutes les communes d’Abidjan ont des coordonnées', async () => {
    const { cities } = await loadReference();
    const communes = cities.filter((c) => c.parent === 'Abidjan');
    expect(communes).toHaveLength(13);
    for (const c of communes) {
      expect(c.lat, c.name).toBeGreaterThan(5.2);
      expect(c.lat, c.name).toBeLessThan(5.55);
      expect(c.lng, c.name).toBeGreaterThan(-4.3);
      expect(c.lng, c.name).toBeLessThan(-3.85);
    }
  });

  it('les territoires comptent comme pays', async () => {
    const categories = createCategories(await loadReference());
    expect(categories.pays.find('Guadeloupe', 'G')?.id).toBe('GP');
    expect(categories.pays.find('Groenland', 'G')?.id).toBe('GL');
    expect(categories.pays.find('Porto Rico', 'P')?.id).toBe('PR');
  });
});

describe('scoreRound', () => {
  const categories = createCategories({
    countries: [
      { code: 'CI', nameFr: "Côte d'Ivoire", nameEn: "Côte d'Ivoire", aliases: ['RCI'] },
      { code: 'CM', nameFr: 'Cameroun', nameEn: 'Cameroon', aliases: [] },
    ],
    cities: [
      { name: 'Cocody', country: 'CI' },
      { name: 'Conakry', country: 'GN' },
    ],
  });

  it('donne 2 points à une réponse juste et unique, 1 point chacun quand elle est partagée', () => {
    const [ama, koffi, awa] = scoreRound(categories, 'C', [
      { playerId: 'ama', answers: { pays: "Côte d'Ivoire", ville: 'Cocody' } },
      { playerId: 'koffi', answers: { pays: 'cote divoire', ville: 'Conakry' } },
      { playerId: 'awa', answers: { pays: 'Cameroun', ville: 'Cotonou' } },
    ]);
    expect(ama).toMatchObject({ total: 3, byCategory: { pays: { status: 'shared', points: 1 }, ville: { status: 'unique', points: 2 } } });
    expect(koffi).toMatchObject({ total: 3, byCategory: { pays: { status: 'shared' }, ville: { status: 'unique' } } });
    expect(awa).toMatchObject({ total: 2, byCategory: { pays: { status: 'unique' }, ville: { status: 'invalid', points: 0 } } });
  });

  it('le nom d’origine et le nom français d’une ville sont la même réponse', () => {
    const villes = createCategories({
      countries: [],
      cities: [
        { name: 'London', country: 'CA' },
        { name: 'Londres', localName: 'London', country: 'GB' },
      ],
    });
    const [a, b] = scoreRound(villes, 'L', [
      { playerId: 'a', answers: { ville: 'London' } },
      { playerId: 'b', answers: { ville: 'Londres' } },
    ]);
    expect(a!.byCategory.ville).toMatchObject({ status: 'shared', points: 1, match: { label: 'Londres' } });
    expect(b!.byCategory.ville).toMatchObject({ status: 'shared', points: 1, match: { label: 'Londres' } });
  });

  it('un alias compte comme la même réponse, une case vide vaut 0', () => {
    const [a, b] = scoreRound(categories, 'R', [
      { playerId: 'a', answers: { pays: 'RCI' } },
      { playerId: 'b', answers: { pays: ' ' } },
    ]);
    expect(a!.byCategory.pays).toMatchObject({ status: 'unique', points: 2, match: { id: 'CI' } });
    expect(b!.byCategory.pays).toMatchObject({ status: 'empty', points: 0 });
    expect(b!.total).toBe(0);
  });
});
