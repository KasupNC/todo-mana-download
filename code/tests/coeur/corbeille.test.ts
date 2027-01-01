import { describe, expect, it } from 'vitest';
import { BIN_DAYS, binFiles, binImages, binOf, daysLeft, discard, expired, insideOf, orphan, putBack, type BinKind } from '../../src/coeur/corbeille';
import { readBackup, writeFull } from '../../src/coeur/formats';
import { applyOps, emptyState, type Op, type State } from '../../src/coeur/schema';
import { SYNCED } from '../../src/coeur/sync';

const T = (d: number, h = 8) => new Date(Date.UTC(2027, 0, d, h));
const on = (s: State, ops: Op[]) => applyOps(s, ops);
const drop = (s: State, kind: BinKind, ids: string[], at = T(1)) => on(s, discard(s, kind, ids, at));
const back = (s: State, ids = Object.keys(s.bin)) => { const r = putBack(s, ids); return { ...r, s: on(s, r.ops) }; };
const start = (): State => on(emptyState(), [
  { table: 'list_groups', id: 'g', set: { name: 'Maison' } },
  { table: 'lists', id: 'l', set: { name: 'Courses', emoji: '🛒', group_id: 'g', background: 'image:fond' } },
  { table: 'files', id: 'fond', set: { kind: 'image', name: 'fond', mime: 'image/png' } },
  { table: 'tasks', id: 'a', set: { title: 'Acheter des fruits', list_id: 'l', updated_at: '2027-01-01T00:00:00Z' } },
  { table: 'tasks', id: 'b', set: { title: 'Pain', list_id: 'l' } },
  { table: 'steps', id: 's1', set: { task_id: 'a', text: 'Pommes' } }, { table: 'steps', id: 's2', set: { task_id: 'a', text: 'Mangues' } },
  { table: 'files', id: 'f', set: { task_id: 'a', kind: 'attachment', name: 'liste.pdf', size: 12 } },
  { table: 'pins', id: 'p', set: { kind: 'task', ref: 'a', color: '#FFD94A' } }, { table: 'pin_windows', id: 'p', set: { x: 5, y: 6, shown: true } },
  { table: 'notes', id: 'n', set: { title: 'Vide-grenier', body: 'Samedi' } }, { table: 'files', id: 'fn', set: { task_id: 'n', kind: 'note', name: 'plan.png' } },
]);
/** Sans les dates de modification, qui changent au retour. */
const bare = (s: State) => ({ ...s, tasks: Object.fromEntries(Object.entries(s.tasks).map(([k, t]) => [k, { ...t, updated_at: '' }])) });

describe('Corbeille', () => {
  it('rend une tâche entière : étapes, fichier et pense-bête à sa place', () => {
    const s = start(), d = drop(s, 'task', ['a']), r = binOf(d)[0]!;
    expect([d.tasks.a, d.steps.s1, d.files.f, d.pins.p, d.pin_windows.p]).toEqual([undefined, undefined, undefined, undefined, undefined]);
    expect(r).toMatchObject({ kind: 'task', name: 'Acheter des fruits', source: 'Courses' });
    expect(binFiles(d).map((f) => f.id)).toEqual(['f']);
    const b = back(d); expect(bare(b.s)).toEqual(bare(s)); expect(b.moved).toBe(0);
  });
  it('rend une liste avec ses tâches et son image de fond', () => {
    const s = start(), d = drop(s, 'list', ['l']);
    expect(Object.keys(d.tasks)).toEqual([]); expect(binImages(d)).toEqual(['fond']); expect(Object.keys(d.bin)).toHaveLength(1);
    expect(bare(back(d).s)).toEqual(bare(s));
  });
  it('rend tout d’un coup, même une étape et une tâche supprimées avant leur liste', () => {
    const s = start(); let d = drop(s, 'step', ['s1'], T(1)); d = drop(d, 'task', ['a'], T(2)); d = drop(d, 'list', ['l'], T(3)); d = drop(d, 'note', ['n'], T(4));
    const b = back(d); expect(b.left).toEqual([]); expect(bare(b.s)).toEqual(bare(s));
  });
  it('remet la tâche dans « Tâches » quand sa liste n’existe plus, et la liste hors d’un groupe disparu', () => {
    let d = drop(start(), 'task', ['a'], T(1)); d = drop(d, 'list', ['l'], T(2)); d = on(d, [{ table: 'list_groups', id: 'g', set: null }]);
    const [list, task] = binOf(d) as [never, never] as unknown as { id: string }[];
    const one = back(d, [task!.id]); expect(one.s.tasks.a!.list_id).toBe('tasks'); expect(one.moved).toBe(1);
    expect(back(d, [list!.id]).s.lists.l!.group_id).toBe(null);
  });
  it('garde une étape tant que sa tâche manque, sans rien écraser', () => {
    let d = drop(start(), 'step', ['s1'], T(1)); d = drop(d, 'task', ['a'], T(2)); const step = Object.values(d.bin).find((r) => r.kind === 'step')!;
    expect(orphan(d, step)).toBe(true); const r = back(d, [step.id]); expect(r.left).toEqual([step]); expect(r.ops).toEqual([]);
    const s = on(back(d).s, [{ table: 'tasks', id: 'a', set: { title: 'Changé' } }]); expect(s.steps.s1!.text).toBe('Pommes');
    const twin = on(d, [{ table: 'tasks', id: 'a', set: { title: 'Déjà là' } }]); expect(back(twin).s.tasks.a!.title).toBe('Déjà là');
  });
  it('ne fait jamais deux pense-bêtes pour la même tâche', () => {
    let d = drop(start(), 'pin', ['p'], T(1)); expect(binOf(d)[0]!.name).toBe('Acheter des fruits');
    d = on(d, [{ table: 'pins', id: 'autre', set: { kind: 'task', ref: 'a' } }]);
    const s = back(d).s; expect(Object.keys(s.pins)).toEqual(['autre']); expect(s.pin_windows.p).toBe(undefined);
  });
  it('n’y met pas un pense-bête vide', () => { const s = on(emptyState(), [{ table: 'pins', id: 'v', set: { kind: 'text' } }]); expect(drop(s, 'pin', ['v'])).toEqual(emptyState()); });
  it('compte trente jours, puis efface', () => {
    const d = drop(start(), 'task', ['b'], T(1)), r = binOf(d)[0]!, day = 864e5, from = T(1).getTime();
    expect([daysLeft(r, from), daysLeft(r, from + 29.5 * day)]).toEqual([BIN_DAYS, 1]);
    expect(expired(d, from + 29.9 * day)).toEqual([]); expect(expired(d, from + 30 * day)).toEqual([{ table: 'bin', id: r.id, set: null }]);
  });
  it('reste sur ce PC : ni sauvegarde, ni synchronisation', () => {
    const d = drop(start(), 'note', ['n']); expect(SYNCED).not.toContain('bin');
    expect(readBackup('todomana', writeFull(d, {})).state.bin).toEqual({});
  });
  it('supporte une ligne illisible', () => { const s = on(emptyState(), [{ table: 'bin', id: 'x', set: { kind: 'task', ops: '{' } }]); expect(insideOf(s.bin.x!)).toEqual([]); expect(back(s).left).toHaveLength(1); expect(back(s).ops).toEqual([]); });
});
