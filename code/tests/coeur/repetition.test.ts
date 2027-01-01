/** La répétition des tâches, refaite dans la 0.4.6.1. Le 2027-01-04 est un lundi. */
import { describe, expect, it } from 'vitest';
import { dated, setDay, setRule, skipOnce, stepsOf, toggleTask } from '../../src/coeur/actions';
import { firstDate, isRepeat, newRule, nextDate, nextDue, readRule, repeatFrom, repeatLabel, upcoming, writeRule, type Rule } from '../../src/coeur/dates';
import { applyOps, emptyState, type Op, type State } from '../../src/coeur/schema';

const D = '2027-01-04', list = (r: string, due: string, n = 4, day: number | null = null, today = due) => upcoming(readRule(r)!, due, today, day, n);
const go = (s: State, ops: Op[]) => applyOps(s, ops), start = (set: object, ...more: Op[]) => go(emptyState(), [{ table: 'tasks', id: 't', set: { list_id: 'tasks', title: 'Loyer', position: 1, ...set } } as Op, ...more]);
const others = (s: State) => Object.values(s.tasks).filter((t) => t.id !== 't');

describe('le rythme', () => {
  it('s’écrit comme avant quand c’est possible, et se relit', () => {
    for (const r of ['jour', 'ouvres', 'semaine', 'mois', 'an', 'jours:1,4', 'jours:1,2,3,4,5,6,7', 'jour;n=3', 'semaine;n=2;jours=1,4', 'mois;le=1,1', 'mois;n=3;le=-1,5;fin=2027-12-31', 'jour;n=10;fini;fois=4', 'an;prevu=2027-02-01']) { expect(isRepeat(r), r).toBe(true); expect(writeRule(readRule(r)!)).toBe(r); }
    for (const r of ['', 'siècle', 'jour;', 'jour;n=0', 'jour;n=100', 'jour;n=1.5', 'jour;jours=1', 'semaine;jours=8', 'semaine;le=1,1', 'mois;le=5,1', 'mois;fin=2027-02-30', 'an;fois=1000', 'jour;autre=1', 'jours:', null, 3]) expect(isRepeat(r), String(r)).toBe(false);
  });
  it('tombe aux bonnes dates', () => {
    expect(list('jour;n=3', D)).toEqual([D, '2027-01-07', '2027-01-10', '2027-01-13']);
    expect(list('semaine;n=2', D)).toEqual([D, '2027-01-18', '2027-02-01', '2027-02-15']);
    expect(list('semaine;n=2;jours=1,4', D, 5)).toEqual([D, '2027-01-07', '2027-01-18', '2027-01-21', '2027-02-01']);
    expect(list('mois', '2027-01-31', 4)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
    expect(list('mois;le=1,1', D)).toEqual([D, '2027-02-01', '2027-03-01', '2027-04-05']);
    expect(list('mois;n=2;le=-1,5', '2027-01-29', 3)).toEqual(['2027-01-29', '2027-03-26', '2027-05-28']);
    expect(list('an;n=2', '2028-02-29', 3)).toEqual(['2028-02-29', '2030-02-28', '2032-02-29']);
  });
  it('s’arrête à une date ou après un nombre de fois', () => {
    expect(list('semaine;fin=2027-01-18', D)).toEqual([D, '2027-01-11', '2027-01-18']); expect(list('jour;fois=2', D)).toEqual([D, '2027-01-05']); expect(nextDate(readRule('jour;fois=1')!, D, D, null)).toBeNull();
  });
  it('compte depuis le jour où la tâche est terminée', () => {
    const x = readRule('jour;n=10;fini')!; expect(nextDate(x, D, '2027-01-06', null)).toBe('2027-01-16'); expect(nextDate(x, D, '2027-01-02', null)).toBe('2027-01-12'); expect(nextDate(readRule('mois;fini')!, D, '2027-01-31', 4)).toBe('2027-02-28');
  });
  it('ne propose jamais une date passée, et garde les semaines paires', () => {
    expect(nextDate(readRule('semaine;n=2')!, D, '2027-01-20', null)).toBe('2027-02-01'); expect(nextDate(readRule('jour')!, D, '2027-03-01', null)).toBe('2027-03-01');
  });
  it('trouve la première date', () => {
    const f = (r: string, from: string, day: number | null = null) => firstDate(readRule(r)!, from, day);
    expect(f('jours:3', D)).toBe('2027-01-06'); expect(f('mois', '2027-01-31', 30)).toBe('2027-02-28'); expect(f('mois', D, 4)).toBe(D); expect(f('mois;le=1,1', '2027-01-05')).toBe('2027-02-01'); expect(f('mois;le=-1,7', D)).toBe('2027-01-31'); expect(f('an', D)).toBe(D);
  });
  it('se dit en une phrase, et la phrase se relit', () => {
    const all: [Partial<Rule> & { unit: Rule['unit'] }, string][] = [
      [{ unit: 'semaine', n: 2, days: [1] }, 'Toutes les 2 semaines, le lundi'], [{ unit: 'semaine', n: 3, days: [1, 4, 6] }, 'Toutes les 3 semaines, le lundi, le jeudi et le samedi'], [{ unit: 'jour', n: 3, left: 5 }, 'Tous les 3 jours, encore 5 fois'],
      [{ unit: 'mois', nth: [1, 1] }, 'Chaque mois, le premier lundi'], [{ unit: 'mois', n: 2, nth: [-1, 5], until: '2027-06-01' }, 'Tous les 2 mois, le dernier vendredi, jusqu’au 1er juin 2027'], [{ unit: 'an', n: 2, left: 1 }, 'Tous les 2 ans, une dernière fois'],
      [{ unit: 'jour', n: 10, after: true }, '10 jours après l’avoir terminée'], [{ unit: 'semaine', after: true, until: '2027-12-31' }, '1 semaine après l’avoir terminée, jusqu’au 31 décembre 2027'], [{ unit: 'semaine', days: [1, 4], until: '2027-08-15' }, 'Chaque lundi et jeudi, jusqu’au 15 août 2027'], [{ unit: 'semaine', n: 2, days: [1, 2, 3, 4, 5, 6, 7] }, 'Toutes les 2 semaines, tous les jours']];
    for (const [x, text] of all) { const r = writeRule(newRule(x.unit, x)); expect(repeatLabel(r)).toBe(text); expect(repeatFrom(text), text).toBe(r); }
    expect(repeatLabel('mois', { due: '2027-02-28', repeat_day: 31 })).toBe('Chaque mois, le 31'); expect(repeatLabel('an', { due: '2027-03-01', repeat_day: null })).toBe('Chaque année, le 1er mars'); for (const v of ['Tous les 0 jours', 'Chaque lune', 'Chaque mois, le premier jour', 'Chaque jour, jusqu’au 40 mars 2027']) expect(repeatFrom(v), v).toBeNull();
  });
});

describe('la tâche', () => {
  it('cochée, elle prépare la suivante, puis s’arrête à la dernière', () => {
    let s = start({}); s = go(s, setRule(s.tasks.t!, newRule('semaine', { n: 2, days: [1], left: 2 }), '2027-01-01')); expect(s.tasks.t).toMatchObject({ due: D, repeat: 'semaine;n=2;jours=1;fois=2' });
    const a = go(s, toggleTask(s, 't', D)), next = others(a)[0]!; expect(a.tasks.t).toMatchObject({ done: true, repeat: null }); expect(next).toMatchObject({ done: false, due: '2027-01-18', repeat: 'semaine;n=2;jours=1;fois=1' }); expect(toggleTask(a, next.id, '2027-01-18')).toHaveLength(1);
  });
  it('déplacée pour cette fois, elle garde son rythme ; ou le rythme suit la nouvelle date', () => {
    const s = start({ due: '2027-01-05', repeat: 'mois', repeat_day: 5 }), a = go(s, setDay(s.tasks.t!, '2027-01-07')); expect(a.tasks.t).toMatchObject({ due: '2027-01-07', repeat: 'mois;prevu=2027-01-05', repeat_day: 5 }); expect(repeatLabel(a.tasks.t!.repeat, a.tasks.t)).toBe('Chaque mois, le 5');
    const b = go(a, toggleTask(a, 't', '2027-01-07')); expect(others(b)[0]).toMatchObject({ due: '2027-02-05', repeat: 'mois', repeat_day: 5 });
    // En avance : la même échéance ne revient pas deux fois.
    const c = go(s, setDay(s.tasks.t!, '2027-01-02')); expect(others(go(c, toggleTask(c, 't', '2027-01-02')))[0]!.due).toBe('2027-02-05');
    expect(go(a, setDay(a.tasks.t!, '2027-01-05')).tasks.t).toMatchObject({ due: '2027-01-05', repeat: 'mois' }); expect(go(a, setDay(a.tasks.t!, '2027-01-07', true)).tasks.t).toMatchObject({ due: '2027-01-07', repeat: 'mois', repeat_day: 7 });
    const w = start({ due: D, repeat: 'jours:1' }), x = setDay(w.tasks.t!, '2027-01-12', true)[0]!.set; expect(x).toMatchObject({ repeat: 'jours:2' }); expect(setDay(w.tasks.t!, '2027-01-11')[0]!.set).toMatchObject({ repeat: 'jours:1' }); expect(setDay(w.tasks.t!, null)[0]!.set).toEqual({ due: null, repeat: null, repeat_day: null });
    const m = start({ due: D, repeat: 'mois;le=1,1' }); expect(setDay(m.tasks.t!, '2027-01-29', true)[0]!.set).toMatchObject({ repeat: 'mois;le=-1,5' }); expect(setDay(m.tasks.t!, '2027-01-19', true)[0]!.set).toMatchObject({ repeat: 'mois;le=3,2' });
  });
  it('« Passer cette fois » va à la date suivante sans la terminer', () => {
    const s = start({ due: D, repeat: 'jours:1;'.slice(0, 7), reminder: D + 'T08:00', my_day: D }, { table: 'steps', id: 'e', set: { task_id: 't', text: 'Un', done: true, position: 1 } }), a = go(s, skipOnce(s, 't', D)); expect(a.tasks.t).toMatchObject({ done: false, due: '2027-01-11', reminder: '2027-01-11T08:00', my_day: null, repeat: 'jours:1' }); expect(stepsOf(a, 't')[0]!.done).toBe(false); expect(others(a)).toHaveLength(0);
    const l = start({ due: D, repeat: 'jour;fois=3' }); expect(go(l, skipOnce(l, 't', D)).tasks.t).toMatchObject({ due: '2027-01-05', repeat: 'jour;fois=3' }); const end = start({ due: D, repeat: 'jour;fin=2027-01-04' }); expect(skipOnce(end, 't', D)).toEqual([]);
    const late = start({ due: '2026-12-01', repeat: 'jour' }); expect(go(late, skipOnce(late, 't', D)).tasks.t!.due).toBe(D);
  });
  it('sans date, elle vient d’une version d’avant : elle reçoit la prochaine de son rythme', () => {
    const f = (repeat: string, today = '2027-01-05') => { const s = start({ repeat }), t = go(s, dated(s, today)).tasks.t!; expect(dated(go(s, dated(s, today)), today)).toEqual([]); return [t.due, t.repeat, t.repeat_day]; };
    expect(f('jour')).toEqual(['2027-01-05', 'jour', null]); expect(f('jours:1,4')).toEqual(['2027-01-07', 'jours:1,4', null]); expect(f('mois')).toEqual(['2027-02-01', 'mois', 1]); expect(f('an')).toEqual(['2028-01-01', 'an', 1]);
    expect(dated(start({ repeat: 'siècle' }), D)).toEqual([]); expect(dated(start({ repeat: 'jour', done: true }), D)).toEqual([]);
  });
  it('un rythme inconnu, venu d’une version plus récente, n’est pas perdu', () => { const s = start({ due: D, repeat: 'siècle' }); expect(others(go(s, toggleTask(s, 't', D)))[0]).toMatchObject({ repeat: 'siècle', due: D }); expect(nextDue(D, 'siècle', D, null)).toBe(D); });
});
