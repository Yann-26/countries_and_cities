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

  it('tolère une faute sur un nom de pays long, pas sur un court', () => {
    expect(categories.pays.find('Senegla', 'S')).toMatchObject({ id: 'SN', exact: false });
    expect(categories.pays.find('Malo', 'M')).toBeNull();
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
