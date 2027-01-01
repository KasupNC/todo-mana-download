import { describe, expect, it } from 'vitest';
import { reorder, stepsOf } from '../../src/coeur/actions';
import { letters, lettersLabel } from '../../src/coeur/notes';
import { applyOps, checkOps, emptyState, inverseOps, sorted, stamp, type Op, type State } from '../../src/coeur/schema';

const go = (s: State, ops: Op[]) => { checkOps(ops); return applyOps(s, stamp(s, ops, '2026-12-28T00:00:00.000Z')); };
const tasks = (at: number[]) => go(emptyState(), at.map((position, i) => ({ table: 'tasks', id: 'abcdefgh'[i]!, set: { list_id: i % 2 ? 'jardin' : 'tasks', title: 'x', position } })));
const order = (s: State) => sorted(s.tasks).map((t) => t.id).join('');

describe('changer l’ordre', () => {
  it('place une tâche juste avant ou juste après une autre, sans toucher au reste', () => {
    const s = tasks([1, 2, 3, 4]);
    for (const [id, to, after, want] of [['d', 'a', false, 'dabc'], ['a', 'd', true, 'bcda'], ['a', 'c', false, 'bacd'], ['d', 'b', true, 'abdc'], ['b', 'c', true, 'acbd']] as const) {
      const ops = reorder(s, 'tasks', id, to, after); expect(ops).toHaveLength(1); expect(Object.keys(ops[0]!.set!)).toEqual(['position']);
      const n = go(s, ops); expect(order(n)).toBe(want); expect(order(go(n, inverseOps(s, ops)))).toBe('abcd');
    }
  });
  it('ne fait rien sur place, sur soi-même ou vers une tâche disparue', () => {
    const s = tasks([1, 2, 3]);
    for (const [id, to, after] of [['a', 'b', false], ['b', 'a', true], ['a', 'a', true], ['a', 'z', true], ['z', 'a', true]] as const) expect(reorder(s, 'tasks', id, to, after)).toEqual([]);
  });
  it('trouve une place même quand les positions sont égales ou trop serrées', () => {
    const same = tasks([5, 5, 5, 5, 9]), first = order(same).slice(0, 1), last = order(same).at(-1)!;
    const n = go(same, reorder(same, 'tasks', last, first, true)); expect(order(n)).toBe(first + last + order(same).slice(1, -1));
    let s = tasks([1, 2, 3]);
    for (let i = 0; i < 300; i++) { const o = order(s); s = go(s, reorder(s, 'tasks', o[2]!, o[0]!, true)); expect(order(s)).toBe(o[0]! + o[2]! + o[1]!); }
  });
  it('range les étapes d’une tâche, jamais avec celles d’une autre', () => {
    const s = go(emptyState(), [['e1', 'a', 1], ['e2', 'a', 2], ['e3', 'a', 3], ['x1', 'b', 1]].map(([id, task_id, position]) => ({ table: 'steps', id, set: { task_id, text: 't', position } }) as Op));
    expect(stepsOf(go(s, reorder(s, 'steps', 'e3', 'e1', false)), 'a').map((e) => e.id)).toEqual(['e3', 'e1', 'e2']);
    expect(reorder(s, 'steps', 'e1', 'x1', true)).toEqual([]);
  });
});

describe('nombre de caractères', () => {
  it('compte les espaces, pas les retours à la ligne, et un émoji pour un', () => {
    expect(letters('')).toBe(0); expect(letters('Été, 3 °C')).toBe(9); expect(letters('un\ndeux\r\n')).toBe(6);
    expect(letters('e\u0301te\u0301')).toBe(3); expect(letters('👨‍👩‍👧 ok 🇳🇨')).toBe(6);
    expect(lettersLabel({ body: 'a', rich: '' })).toBe('1 caractère'); expect(lettersLabel({ body: '', rich: '' })).toBe('0 caractère'); expect(lettersLabel({ body: 'a'.repeat(1250), rich: '' }).replace(/\s/g, ' ')).toBe('1 250 caractères');
  });
});
