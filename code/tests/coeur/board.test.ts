import { describe, expect, it } from 'vitest';
import { boardOf, moduleContent, modules, moveModule, shownModules, swapModule } from '../../src/coeur/board';
import { applyOps, emptyState, type Op } from '../../src/coeur/schema';
import { DEFAULTS, readSettings, setting } from '../../src/coeur/settings';

const T = '2026-12-25', task = (id: string, set: object): Op => ({ table: 'tasks', id, set: { title: id, list_id: 'tasks', position: 1, ...set } } as Op);
const s = applyOps(emptyState(), [
  { table: 'lists', id: 'c', set: { name: 'Courses', position: 2 } }, { table: 'lists', id: 'v', set: { name: 'Vide-grenier', position: 1 } }, { table: 'notes', id: 'n', set: { title: 'Idées', position: 1 } },
  { table: 'pins', id: 'p', set: { kind: 'note', ref: 'n', position: 1 } }, { table: 'pins', id: 'q', set: { kind: 'text', text: 'Sami', position: 2 } },
  task('pain', { list_id: 'c', position: 1 }), task('riz', { list_id: 'c', position: 2, star: true, due: '2026-12-26' }), task('lait', { list_id: 'c', position: 3, done: true, done_at: '2026-12-24T10:00:00Z' }), task('vu', { done: true, done_at: '2026-12-25T10:00:00Z', my_day: T }), task('salle', { my_day: T, due: '2026-12-24' }),
]), ids = (id: string, o = DEFAULTS) => moduleContent(s, id, o, T).tasks.map((t) => t.id);

describe('tableau de bord', () => {
  it('propose les catégories, les listes dans l’ordre du menu, puis les fonctions allumées', () => {
    expect(modules(s, DEFAULTS).map((m) => m.id)).toEqual(['day', 'star', 'plan', 'all', 'done', 'l:tasks', 'l:v', 'l:c', 'notes', 'pins']);
    expect(modules(s, { ...DEFAULTS, useNotes: false, usePins: false }).map((m) => m.group)).not.toContain('Autres');
    expect(shownModules(s, DEFAULTS).map((m) => m.id)).toEqual(['day', 'plan', 'l:tasks', 'l:v', 'l:c', 'notes', 'pins']); // rien de choisi : toutes les listes y sont
  });
  it('montre les tâches de la page, dans le même ordre, sans les terminées', () => {
    expect(ids('day')).toEqual(['salle']); expect(ids('l:c')).toEqual(['riz', 'pain']); expect(ids('l:c', { ...DEFAULTS, starFirst: false })).toEqual(['pain', 'riz']); expect(ids('plan')).toEqual(['salle', 'riz']); expect(ids('star')).toEqual(['riz']); expect(ids('all')).toEqual(['salle', 'riz', 'pain']);
    expect(ids('done')).toEqual(['vu', 'lait']); expect(moduleContent(s, 'done', DEFAULTS, T).count).toBe(0); expect(moduleContent(s, 'done', { ...DEFAULTS, doneCount: true }, T).count).toBe(2);
    expect(moduleContent(s, 'l:v', DEFAULTS, T)).toMatchObject({ total: 0, count: 0, empty: 'Rien à faire dans cette liste.' }); expect(moduleContent(s, 'pins', DEFAULTS, T).total).toBe(2); expect(moduleContent(s, 'pins', { ...DEFAULTS, useNotes: false }, T).pins.map((p) => p.id)).toEqual(['q']);
  });
  it('ajoute, retire et déplace, sans perdre la place d’une fonction éteinte', () => {
    const b = ['day', 'notes', 'l:c', 'l:disparue', 'plan'], off = { ...DEFAULTS, useNotes: false, board: b };
    expect(shownModules(s, off).map((m) => m.id)).toEqual(['day', 'l:c', 'plan']); expect(swapModule(s, b, 'plan')).toEqual(['day', 'notes', 'l:c']); expect(swapModule(s, b, 'l:v')).toEqual(['day', 'notes', 'l:c', 'plan', 'l:v']);
    expect(moveModule(b, 'plan', 'day')).toEqual(['plan', 'day', 'notes', 'l:c', 'l:disparue']); expect(moveModule(b, 'day', 'l:c')).toEqual(['notes', 'l:c', 'day', 'l:disparue', 'plan']); expect(moveModule(b, 'absent', 'day')).toBe(b); expect(moveModule(b, 'day', 'day')).toBe(b);
    expect(readSettings(applyOps(emptyState(), [setting('board', [])])).board).toEqual([]); expect(boardOf(s, { ...DEFAULTS, board: [] })).toEqual([]);
  });
});
