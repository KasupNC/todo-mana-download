import { describe, expect, it } from 'vitest';
import { atStart, canFiles, canStore, cleanKey, left } from '../../src/coeur/cloud';

describe('clé de licence', () => {
  it('accepte ce que la personne tape ou colle', () => {
    const good = 'TM-ABCDE-FGH23-JKLMN-PQRST';
    for (const typed of [good, ' tm-abcde-fgh23-jklmn-pqrst\n', 'TMABCDEFGH23JKLMNPQRST', 'abcde fgh23 jklmn pqrst']) expect(cleanKey(typed)).toBe(good);
    expect(cleanKey('TM-TMCDE-FGH23-JKLMN-PQRST')).toBe('TM-TMCDE-FGH23-JKLMN-PQRST'); expect(cleanKey('TMCDE-FGH23-JKLMN-PQRST')).toBe('TM-TMCDE-FGH23-JKLMN-PQRST');
    for (const typed of ['', 'TM', good.slice(0, -1), good + 'A']) expect(cleanKey(typed)).toBeNull();
  });
});
describe('espace en ligne', () => {
  const f = (size: number, place = '') => ({ size, place }), space = (files: number, text = 0) => ({ files, text, total: 100, text_total: 100 });
  it('la place restante compte les fichiers qui attendent, pas ceux gardés sur un appareil ni les textes', () => {
    expect(left({ space: null }, {})).toBe(0); expect(left({ space: space(10) }, {})).toBe(90); expect(left({ space: space(10) }, { a: f(10), b: f(30), c: f(500, 'pc') })).toBe(60); expect(left({ space: space(10) }, { a: f(200) })).toBe(0);
    expect(left({ space: space(10, 99) }, { a: f(10), b: f(30) })).toBe(60);
  });
});
describe('ce que cette version propose', () => {
  it('sans réglage de cloud, rien ne part ; offre fermée, seuls les messages partent', () => {
    const c = { url: 'https://exemple.fr', key: 'k', powersync: '' }, says = (v: typeof c & { open?: boolean }) => { const s = atStart(v); return [s.open, s.feedback]; };
    expect(says({ ...c, url: '' })).toEqual([false, false]); expect(says(c)).toEqual([true, true]); expect(says({ ...c, open: false })).toEqual([false, true]);
  });
  it('les fichiers demandent la sauvegarde et leur propre choix ; un appareil en trop ne met rien en ligne', () => {
    const c = { email: 'camille@exemple.fr', access: { active: true }, online: { data: true, files: true }, sync: 'ok' as const }, both = (x: object) => [canStore({ ...c, ...x }), canFiles({ ...c, ...x })];
    expect(both({})).toEqual([true, true]); expect(both({ online: { data: true, files: false } })).toEqual([true, false]);
    for (const no of [{ sync: 'full' }, { email: '' }, { access: { active: false } }]) expect(both(no)).toEqual([false, false]);
  });
});
