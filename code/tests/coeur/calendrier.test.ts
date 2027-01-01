import { describe, expect, it } from 'vitest';
import { dropSpan, setDay, setSpan, skipOnce, toggleTask } from '../../src/coeur/actions';
import { isLate, itemsIn, lanes, monthGrid, split, whenOf } from '../../src/coeur/calendrier';
import { readBackup, writeBackup, writeCsv } from '../../src/coeur/formats';
import { followed, fromParts, iso, length, lengthShort, lengthText, num, placeText, saved, spanOf, suggested, withEnd, withLength, withStart } from '../../src/coeur/horaire';
import { applyOps, emptyState, type State, type TaskRow } from '../../src/coeur/schema';
import { taskMeta } from '../../src/coeur/views';

const T = '2027-01-14', put = (...rows: Partial<TaskRow>[]): State => applyOps(emptyState(), rows.map((x, i) => ({ table: 'tasks' as const, id: x.id ?? 't' + i, set: { title: 'T' + i, list_id: 'tasks', position: i, ...x } })));
const p = (d: string, h = '') => ({ d: '2027-' + d, h }), sp = (a: ReturnType<typeof p>, b: ReturnType<typeof p> | null = null) => ({ s: a, e: b });
const only = (s: State) => Object.values(s.tasks)[0]!;

describe('début, durée et fin', () => {
  it('le début garde la durée', () => {
    const x = sp(p('01-14', '09:00'), p('01-14', '11:00'));
    expect(withStart(x, '2027-01-14', '10:30')).toEqual(sp(p('01-14', '10:30'), p('01-14', '12:30')));
    expect(withStart(x, '2027-01-14', '23:00')).toEqual(sp(p('01-14', '23:00'), p('01-15', '01:00')));
    expect(withStart(x, '2027-01-20', '')).toEqual(sp(p('01-20')));
    expect(withStart(sp(p('01-14')), '2027-01-14', '08:00')).toEqual(sp(p('01-14', '08:00'), p('01-14', '09:00')));
    expect(withStart(sp(p('01-14'), p('01-16')), '2027-01-15', '')).toEqual(sp(p('01-15'), p('01-17')));
    expect(withStart(sp(p('01-14'), p('01-16')), '2027-01-14', '08:00')).toEqual(sp(p('01-14', '08:00'), p('01-16', '08:00')));
    expect(withStart(sp(p('01-14', '08:00')), '2027-01-14', '09:00')).toEqual(sp(p('01-14', '09:00')));
    expect(withStart(sp(p('01-14', '22:00'), p('01-15', '00:00')), '2027-01-14', '')).toEqual(sp(p('01-14')));
  });
  it('la durée déplace la fin, la fin recalcule la durée', () => {
    const x = sp(p('01-14', '09:00'), p('01-14', '11:00'));
    expect(withLength(x, 90)).toEqual(sp(p('01-14', '09:00'), p('01-14', '10:30'))); expect(withLength(x, 0)).toEqual(sp(p('01-14', '09:00'))); expect(withLength(x, 1440 * 2)).toEqual(sp(p('01-14', '09:00'), p('01-16', '09:00')));
    expect(withLength(sp(p('01-30')), 4)).toEqual(sp(p('01-30'), p('02-02'))); expect(withLength(sp(p('01-30'), p('02-02')), 1)).toEqual(sp(p('01-30')));
    expect(length(withEnd(x, '2027-01-14', '09:45')!)).toBe(45); expect(length(withEnd(x, '2027-01-15', '09:00')!)).toBe(1440); expect(length(sp(p('01-14'), p('01-16')))).toBe(3);
    expect(withEnd(x, '2027-01-14', '09:00')).toBeNull(); expect(withEnd(x, '2027-01-13', '12:00')).toBeNull(); expect(withEnd(sp(p('01-14')), '2027-01-13', '')).toBeNull();
    expect(withEnd(sp(p('01-14', '09:00')), '2027-01-14', '')).toEqual(sp(p('01-14', '09:00'), p('01-14', '10:00'))); expect(withEnd(sp(p('01-14')), '2027-01-14', '')).toEqual(sp(p('01-14'))); expect(withEnd(x, '', '')).toEqual(sp(p('01-14', '09:00')));
  });
  it('l’horaire proposé', () => {
    expect(suggested(null, T, 620)).toEqual(sp(p('01-14', '11:00'), p('01-14', '12:00'))); expect(suggested('2027-01-20', T, 620)).toEqual(sp(p('01-20', '09:00'), p('01-20', '10:00')));
    const late = suggested(T, T, 1430); expect(late.s.h).toBe('23:00'); expect(saved(late)).toEqual({ start_at: T + 'T23:00', end_at: '2027-01-15T00:00', due: T });
  });
  it('le jour de la fin est l’échéance, et l’horaire suit une échéance changée ailleurs', () => {
    const s = put({ due: null }), a = applyOps(s, setSpan(only(s), sp(p('01-16', '08:00'), p('01-17', '18:00')))); expect(only(a)).toMatchObject({ start_at: '2027-01-16T08:00', end_at: '2027-01-17T18:00', due: '2027-01-17' });
    expect(spanOf({ ...only(a), due: '2027-01-24' })).toEqual(sp(p('01-23', '08:00'), p('01-24', '18:00')));
    expect(only(applyOps(a, setDay(only(a), '2027-01-24')))).toMatchObject({ start_at: '2027-01-23T08:00', end_at: '2027-01-24T18:00', due: '2027-01-24' });
    expect(only(applyOps(a, setDay(only(a), null)))).toMatchObject({ start_at: null, end_at: null, due: null });
    expect(only(applyOps(a, dropSpan(only(a))))).toMatchObject({ start_at: null, end_at: null, due: '2027-01-17' });
    expect(followed({ due: T, start_at: null, end_at: null }, null)).toEqual({}); expect(setDay(only(put({ due: T })), '2027-01-15')[0]!.set).toEqual({ due: '2027-01-15' });
  });
  it('une valeur abîmée ne casse rien', () => {
    expect(spanOf({ due: T, start_at: 'demain', end_at: null })).toBeNull(); expect(spanOf({ due: null, start_at: T, end_at: null })).toBeNull();
    expect(spanOf({ due: T, start_at: T + 'T09:00', end_at: T + 'T08:00' })).toEqual(sp(p('01-14', '09:00'))); expect(spanOf({ due: T, start_at: T + 'T09:00', end_at: '2027-01-16' })).toEqual(sp(p('01-14', '09:00')));
    expect(fromParts(null, T + 'T22:00', '2027-01-15T00:00')).toEqual({ due: T, start_at: T + 'T22:00', end_at: '2027-01-15T00:00' }); expect(fromParts(undefined, undefined, T)).toEqual({ due: null, start_at: null, end_at: null });
  });
  it('en toutes lettres', () => {
    expect([15, 60, 90, 120, 1440, 2040, 2925].map(lengthText)).toEqual(['15 minutes', '1 heure', '1 heure 30', '2 heures', '1 jour', '1 jour 10 heures', '2 jours 45 minutes']);
    expect([15, 60, 90, 2040].map((n) => lengthShort(n).replace(/\u00a0/g, ' '))).toEqual(['15 min', '1 h', '1 h 30', '1 j 10 h']);
    const say = (x: ReturnType<typeof sp>) => placeText(saved(x)); expect(say(sp(p('01-14', '09:00'), p('01-14', '11:00')))).toBe('jeudi 14 janvier, 09:00 à 11:00'); expect(say(sp(p('01-14', '09:00')))).toBe('jeudi 14 janvier, 09:00');
    expect(say(sp(p('01-16', '08:00'), p('01-17', '18:00')))).toBe('samedi 16 janvier à 08:00, jusqu’au dimanche 17 janvier à 18:00'); expect(say(sp(p('01-20'), p('01-22')))).toBe('du mercredi 20 janvier au vendredi 22 janvier');
    expect(placeText({ due: '2027-02-01', start_at: null, end_at: null })).toBe('lundi 1er février, sans heure');
    const s = put({ due: T, start_at: T + 'T09:00', end_at: T + 'T11:00' }, { due: '2027-01-17', start_at: '2027-01-16T08:00', end_at: '2027-01-17T18:00' }); expect(taskMeta(s, s.tasks.t0!, false, T).text).toBe('Aujourd’hui, 09:00 à 11:00'); expect(taskMeta(s, s.tasks.t1!, false, T).text).toBe('dim. 17 janvier');
  });
});

describe('répétition', () => {
  const weekly = { due: '2027-01-18', start_at: '2027-01-18T18:30', end_at: '2027-01-18T20:30', repeat: 'jours:1', repeat_day: 18 };
  it('la suivante garde son horaire', () => {
    const s = put(weekly), next = Object.values(applyOps(s, toggleTask(s, 't0', '2027-01-18')).tasks).find((t) => !t.done)!; expect(next).toMatchObject({ due: '2027-01-25', start_at: '2027-01-25T18:30', end_at: '2027-01-25T20:30' });
    expect(only(applyOps(s, skipOnce(s, 't0', '2027-01-18')))).toMatchObject({ due: '2027-01-25', start_at: '2027-01-25T18:30' });
    expect(only(applyOps(s, setSpan(only(s), sp(p('01-19', '10:00'), p('01-19', '12:00')))))).toMatchObject({ due: '2027-01-19', repeat: 'semaine;jours=1;prevu=2027-01-18' });
    expect(only(applyOps(s, setSpan(only(s), sp(p('01-18', '10:00'), p('01-18', '12:00')))))).toMatchObject({ due: '2027-01-18', repeat: 'jours:1', start_at: '2027-01-18T10:00' });
  });
  it('les prochaines fois s’affichent, jusqu’à la dernière', () => {
    const days = (s: State, a: string, b: string, today = T) => itemsIn(s.tasks, num(a), num(b), today).map((x) => iso(x.w.a) + (x.next ? '+' : ''));
    expect(days(put(weekly), '2027-01-11', '2027-02-14')).toEqual(['2027-01-18', '2027-01-25+', '2027-02-01+', '2027-02-08+']); expect(days(put({ ...weekly, repeat: 'semaine;fois=3' }), '2027-01-01', '2027-12-31')).toHaveLength(3);
    expect(days(put({ ...weekly, done: true }), '2027-01-01', '2027-12-31')).toEqual(['2027-01-18']); expect(days(put({ due: '2027-01-31', repeat: 'mois', repeat_day: 31 }), '2027-02-01', '2027-04-30')).toEqual(['2027-02-28+', '2027-03-31+', '2027-04-30+']);
    expect(days(put({ due: '2027-01-10', repeat: 'jour' }), '2027-01-10', '2027-01-16')).toEqual(['2027-01-10', '2027-01-14+', '2027-01-15+', '2027-01-16+']);
    // Une tâche sur deux jours, dont seul le début est dans la semaine.
    expect(days(put({ due: '2027-01-17', start_at: '2027-01-16', end_at: '2027-01-17', repeat: 'semaine' }), '2027-01-18', '2027-01-23')).toEqual(['2027-01-23+']);
    const start = Date.now(); days(put({ due: '2027-01-10', repeat: 'jour' }), '2090-01-01', '2090-01-07'); expect(Date.now() - start).toBeLessThan(1500);
  });
});

describe('la page', () => {
  it('chaque genre de tâche', () => {
    const kind = (x: Partial<TaskRow>) => whenOf(only(put(x)))?.kind; expect(kind({})).toBeUndefined(); expect(kind({ due: T })).toBe('day'); expect(kind({ due: T, start_at: T })).toBe('day'); expect(kind({ due: '2027-01-15', start_at: T, end_at: '2027-01-15' })).toBe('band');
    expect(kind({ due: T, start_at: T + 'T09:00' })).toBe('open'); expect(kind({ due: T, start_at: T + 'T09:00', end_at: T + 'T10:00' })).toBe('time'); expect(kind({ due: '2027-01-15', start_at: T + 'T22:00', end_at: '2027-01-15T01:00' })).toBe('band');
    expect(whenOf(only(put({ due: T, start_at: T + 'T22:00', end_at: '2027-01-15T00:00' })))).toMatchObject({ kind: 'time', m0: 1320, m1: 1440, len: 120 });
    const s = put({ due: '2027-01-13' }), [x] = itemsIn(s.tasks, num('2027-01-11'), num('2027-01-17'), T); expect(isLate(x!, T)).toBe(true); expect(isLate(x!, '2027-01-13')).toBe(false);
  });
  it('les bandes d’abord, puis chaque tâche sur la première ligne libre', () => {
    const s = put({ due: '2027-01-14' }, { due: '2027-01-17', start_at: '2027-01-13', end_at: '2027-01-17' }, { due: '2027-01-12' }, { due: '2027-01-14', done: true }), a = num('2027-01-11');
    expect(lanes(itemsIn(s.tasks, a, a + 6, T), a, a + 6).map((x) => [x.t.id, x.c0, x.c1, x.r])).toEqual([['t1', 2, 6, 0], ['t2', 1, 1, 0], ['t0', 3, 3, 1], ['t3', 3, 3, 2]]);
  });
  it('deux tâches en même temps se partagent la largeur, ou se posent l’une sur l’autre', () => {
    const at = (a: string, b: string) => ({ due: T, start_at: `${T}T${a}`, end_at: `${T}T${b}` }), go = (share: boolean, ...x: ReturnType<typeof at>[]) => split(itemsIn(put(...x).tasks, num(T), num(T), T), share).map((y) => [y.t.id, y.left, y.wide, y.over]);
    expect(go(false, at('09:00', '11:00'), at('11:00', '12:00'))).toEqual([['t0', 0, 1, false], ['t1', 0, 1, false]]); expect(go(false, at('09:00', '11:00'), at('09:00', '10:00'))).toEqual([['t0', 0, 0.5, false], ['t1', 0.5, 0.5, false]]);
    expect(go(false, at('09:00', '11:00'), at('10:00', '12:00'))).toEqual([['t0', 0, 1, false], ['t1', 0.24, 0.76, true]]); expect(go(true, at('09:00', '11:00'), at('10:00', '12:00'))).toEqual([['t0', 0, 0.5, false], ['t1', 0.5, 0.5, false]]);
  });
  it('les semaines d’un mois', () => { expect(monthGrid('2027-01-01')).toEqual({ from: num('2026-12-28'), rows: 5 }); expect(monthGrid('2027-02-01')).toEqual({ from: num('2027-02-01'), rows: 4 }); expect(monthGrid('2027-05-01').rows).toBe(6); });
});

describe('fichiers', () => {
  it('le début et la fin sont dans les sauvegardes et le tableau', () => {
    const s = put({ due: '2027-01-17', start_at: '2027-01-16T08:00', end_at: '2027-01-17T18:00' }, { due: T, start_at: T }, { due: T }, {}), want = Object.values(s.tasks).map((t) => [t.title, t.due, t.start_at, t.end_at]);
    for (const f of ['json', 'todomana', 'csv'] as const) expect(Object.values(readBackup(f, writeBackup(s, f, {})).state.tasks).map((t) => [t.title, t.due, t.start_at, t.end_at]), f).toEqual(want);
    expect(writeCsv(s)).toContain(';2027-01-16 08:00;2027-01-17 18:00'); const csv = (v: string) => Object.values(readBackup('csv', new TextEncoder().encode(v)).state.tasks)[0]!;
    expect(csv('Tâche;Début;Fin\r\nTri;14/01/2027 09:00;14/01/2027 10:30\r\n')).toMatchObject({ due: T, start_at: T + 'T09:00', end_at: T + 'T10:30' }); expect(csv('Task;Due date;Start;End\r\nSort;2027-01-15;2027-01-14 09:00;2027-01-14 10:30\r\n')).toMatchObject({ due: '2027-01-15', start_at: '2027-01-15T09:00' });
  });
});
