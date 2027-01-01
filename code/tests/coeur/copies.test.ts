import { expect, it } from 'vitest';
import { autoDue, autoLast, autoName, autoOld, NO_AUTO, worthCopying } from '../../src/coeur/copies';
import { emptyState } from '../../src/coeur/schema';
import { DEFAULTS, PORTABLE } from '../../src/coeur/settings';

const o = (autoBackup: 'non' | 'jour' | 'semaine', at = '') => ({ ...DEFAULTS, autoBackup, autoFolder: 'D:\\Copies', autoLast: at ? JSON.stringify({ at, file: '', problem: '' }) : '' });
it('sauvegarde automatique : un nouveau jour ou une semaine, manquée puis rattrapée, éteinte au départ', () => {
  expect(autoDue(DEFAULTS, '2027-01-10')).toBe(false); expect(autoDue(o('jour'), '2027-01-10')).toBe(true); expect(autoDue({ ...o('jour'), autoFolder: '' }, '2027-01-10')).toBe(false);
  expect(autoDue(o('jour', '2027-01-10T23:59'), '2027-01-10')).toBe(false); expect(autoDue(o('jour', '2027-01-09T23:59'), '2027-01-10')).toBe(true); expect(autoDue(o('jour', '2026-12-01T08:00'), '2027-01-10')).toBe(true);
  expect(autoDue(o('semaine', '2027-01-04T08:00'), '2027-01-10')).toBe(false); expect(autoDue(o('semaine', '2027-01-03T20:00'), '2027-01-10')).toBe(true);
  expect(autoDue(o('semaine', '2027-02-03T20:00'), '2027-01-10')).toBe(true); // horloge reculée
  expect(autoLast({ ...DEFAULTS, autoLast: '{' })).toEqual(NO_AUTO); for (const k of ['autoBackup', 'autoFolder', 'autoKeep', 'autoLock', 'autoLast'] as const) expect(PORTABLE).not.toContain(k);
});
it('ne retire que les plus anciennes copies de ce PC', () => {
  const head = 'Todo Mana PC-SALON', n = (d: number) => autoName(head, `2027-01-0${d}T10:06`), names = [n(3), n(1), n(2), autoName('Todo Mana PC-BUREAU', '2026-01-01T08:00'), 'Todo Mana 2027-01-01.todomana', 'photo.jpg', head + ' important.todomana'];
  expect(n(1)).toBe('Todo Mana PC-SALON 2027-01-01 10h06.todomana'); expect(autoOld(names, head, 2)).toEqual([n(1)]); expect(autoOld(names, head, 5)).toEqual([]); expect(autoOld(names, head, 0)).toEqual([n(1), n(2)]);
});
it('après un effacement, ne copie pas le vide et ne retire pas les copies d’avant', () => {
  const head = 'Todo Mana PC-SALON', n = (d: number) => autoName(head, `2027-01-0${d}T10:06`), names = [1, 2, 3, 4, 5].map(n);
  expect(autoOld(names, head, 1, '2027-01-03T10:06')).toEqual([n(4)]); expect(autoOld(names, head, 1, '2027-01-09T10:06')).toEqual([]); expect(autoOld(names, head, 4, '')).toEqual([n(1)]);
  const s = emptyState(); expect(worthCopying(s)).toBe(false); expect(worthCopying({ ...s, notes: { a: {} as never } })).toBe(true);
});
