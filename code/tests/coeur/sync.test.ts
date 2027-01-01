import { describe, expect, it } from 'vitest';
import { TEXT_MAX } from '../../src/coeur/cloud';
import { applyOps, emptyState, type Op, type State } from '../../src/coeur/schema';
import { collapse, diff, massive, merge, raw, SYNCED, tooLong, toServer, type Rows } from '../../src/coeur/sync';

const at = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString();
const task = (id: string, title: string, n: number, more: object = {}): Op => ({ table: 'tasks', id, set: { list_id: 'tasks', title, position: n, created_at: at(n), updated_at: at(n), ...more } }) as Op;
const device = (...ops: Op[]): State => applyOps(emptyState(), ops);
/** La copie du cloud, avec les valeurs telles que SQLite les garde. */
const copy = (s: State): Rows => Object.fromEntries(SYNCED.map((t) => [t, Object.fromEntries(Object.entries(s[t]).map(([id, r]) => [id, Object.fromEntries(Object.entries(r as object).map(([k, v]) => [k, raw(v)]))]))]));
const titles = (s: State) => Object.fromEntries(Object.values(s.tasks).map((t) => [t.id, t.title]));

describe('synchronisation', () => {
  it('réglages, position des pense-bêtes et messages ne quittent jamais l’appareil', () => {
    expect([...SYNCED].sort()).toEqual(['categories', 'files', 'list_groups', 'lists', 'notes', 'pins', 'steps', 'tasks']);
  });
  it('regroupe les modifications d’une ligne, dans l’ordre des dernières', () => {
    const ops = [task('a', 'P', 1), task('b', 'B', 2), { table: 'tasks', id: 'a', set: { title: 'Pain' } }, { table: 'tasks', id: 'b', set: null }] as Op[];
    expect(collapse(ops)).toEqual([{ table: 'tasks', id: 'a', set: { ...(ops[0]!.set as object), title: 'Pain' } }, { table: 'tasks', id: 'b', set: null }]);
    expect(collapse([{ table: 'tasks', id: 'a', set: null }, task('a', 'Annulé', 3)] as Op[])).toEqual([task('a', 'Annulé', 3)]);
  });
  it('oui et non : 1 et 0 dans la copie, vrai et faux en ligne ; une colonne inconnue ne part pas', () => {
    expect([raw(true), raw(false), raw(undefined), raw(0), raw('')]).toEqual([1, 0, null, 0, '']);
    expect(toServer('tasks', { done: 1, star: 0, due: undefined, title: 'x', inconnu: 1 })).toEqual({ done: true, star: false, due: null, title: 'x' });
  });
  it('un appareil identique à la copie ne change rien ; sinon seules les différences sont appliquées', () => {
    const here = device(task('a', 'Pain', 1, { done: true }), task('b', 'Beurre', 2));
    expect(diff(here, copy(here), new Set())).toEqual([]);
    const there = device(task('a', 'Pain complet', 1, { done: true }), task('c', 'Riz', 3)), ops = diff(here, copy(there), new Set());
    expect(ops).toContainEqual({ table: 'tasks', id: 'a', set: { title: 'Pain complet' } }); expect(ops).toContainEqual({ table: 'tasks', id: 'b', set: null });
    expect(applyOps(here, ops)).toEqual(there);
    // Une ligne refusée par le serveur reste ici, sans être effacée ni remplacée.
    expect(diff(here, copy(there), new Set(['tasks/b', 'tasks/a'])).map((o) => o.id)).toEqual(['c']);
  });
  it('première réunion : rien n’est perdu, la version la plus récente gagne, et les deux côtés finissent identiques', () => {
    const pc = device(task('seul-pc', 'PC', 1), task('x', 'récent sur le PC', 9), task('y', 'ancien sur le PC', 2), task('z', 'pareil', 4));
    const cloud = device(task('seul-cloud', 'Cloud', 1), task('x', 'ancien en ligne', 3), task('y', 'récent en ligne', 8), task('z', 'pareil', 4));
    const { up, down } = merge(pc, copy(cloud));
    expect(up.map((o) => o.id).sort()).toEqual(['seul-pc', 'x']); expect(down.every((o) => o.set !== null)).toBe(true);
    const a = applyOps(pc, down), b = applyOps(cloud, up);
    expect(titles(a)).toEqual({ 'seul-pc': 'PC', 'seul-cloud': 'Cloud', x: 'récent sur le PC', y: 'récent en ligne', z: 'pareil' });
    expect(titles(b)).toEqual(titles(a)); expect(diff(a, copy(b), new Set())).toEqual([]);
  });
  it('compte vide : tout part, rien n’est effacé ici ; appareil vide : tout arrive', () => {
    const full = device(...Array.from({ length: 30 }, (_, i) => task('t' + i, 'T' + i, i)));
    const first = merge(full, {}); expect(first.up).toHaveLength(Object.values(SYNCED).reduce((n, t) => n + Object.keys(full[t]).length, 0)); expect(first.down).toEqual([]);
    const second = merge(emptyState(), copy(full)); expect(titles(applyOps(emptyState(), second.down))).toEqual(titles(full));
  });
  it('une copie soudain vide est reconnue comme une grande suppression, un petit ménage non', () => {
    const full = device(...Array.from({ length: 30 }, (_, i) => task('t' + i, 'T' + i, i)));
    expect(massive(full, diff(full, {}, new Set()))).toBe(true);
    const less = applyOps(full, ['t1', 't2', 't3'].map((id) => ({ table: 'tasks', id, set: null }) as Op)); expect(massive(full, diff(full, copy(less), new Set()))).toBe(false);
  });
  it('un texte trop long est gardé à part', () => { expect(tooLong({ body: 'a'.repeat(TEXT_MAX) })).toBe(false); expect(tooLong({ body: 'a'.repeat(TEXT_MAX + 1) })).toBe(true); });
});

it('ignore une ligne de fichier dont l’identifiant ne peut pas nommer un dossier', () => {
  const here = emptyState(), row = (id: string) => ({ id, kind: 'attachment', task_id: 't', name: 'vol.txt', mime: '', size: 1, tone: null, place: '', position: 1, created_at: '', updated_at: '' });
  expect(diff(here, { files: { 'a:..': row('a:..'), '../x': row('../x'), bon: row('bon') } }, new Set()).map((o) => o.id)).toEqual(['bon']);
});
