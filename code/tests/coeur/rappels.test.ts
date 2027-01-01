import { describe, expect, it } from 'vitest';
import { deleteTask, dueReminders, rang, ringAgain, ringStop, setEvery, toggleTask } from '../../src/coeur/actions';
import { rhythm, span } from '../../src/coeur/dates';
import { readBackup, restoreOps, writeBackup } from '../../src/coeur/formats';
import { applyOps, emptyState, inverseOps, type Op, type State } from '../../src/coeur/schema';
import { plainXml, reminderXml, tagOf } from '../../src/windows/toast';

const at = (time: string) => new Date(`2026-12-25T${time}:00`), day = (time: string) => `2026-12-25T${time}`;
const start = (...more: Op[]) => applyOps(emptyState(), [{ table: 'tasks', id: 'a', set: { list_id: 'tasks', title: 'Arroser', reminder: day('14:00') } }, ...more]);
const due = (s: State, time: string) => dueReminders(s, day(time)).map((t) => t.id);
const ring = (s: State, time: string) => applyOps(s, rang(s, s.tasks.a!, at(time)));

describe('répéter la notification d’un rappel', () => {
  it('sonne une seule fois sans répétition, et encore une fois après « Répéter »', () => {
    let s = start();
    expect(due(s, '13:59')).toEqual([]); expect(due(s, '14:00')).toEqual(['a']);
    s = ring(s, '14:00'); expect(due(s, '20:00')).toEqual([]);
    s = applyOps(s, ringAgain('a', 5, at('14:01'))); expect(due(s, '14:05')).toEqual([]); expect(due(s, '14:06')).toEqual(['a']);
    s = ring(s, '14:06'); expect(due(s, '20:00')).toEqual([]);
  });
  it('revient sans réponse, jusqu’à « Arrêter »', () => {
    let s = start(...setEvery(start(), 'a', 2));
    for (const t of ['14:00', '14:02', '14:04']) { expect(due(s, t)).toEqual(['a']); s = ring(s, t); expect(due(s, t)).toEqual([]); }
    s = applyOps(s, ringStop(s, 'a')); expect(due(s, '20:00')).toEqual([]); expect(ringStop(s, 'a')).toEqual([]);
    expect(s.alarms.a!.every).toBe(2);
    // un nouveau rappel repart avec le même rythme
    s = applyOps(s, [{ table: 'tasks', id: 'a', set: { reminder: day('18:00') } }]); expect(due(s, '18:00')).toEqual(['a']); expect(ring(s, '18:00').alarms.a!.next).toBe(day('18:02'));
  });
  it('un délai choisi une fois ne change pas le rythme ; changer le rythme déplace le prochain retour', () => {
    let s = ring(start(...setEvery(start(), 'a', 2)), '14:00');
    s = applyOps(s, ringAgain('a', 30, at('14:00'))); expect(s.alarms.a).toMatchObject({ every: 2, next: day('14:30') });
    s = applyOps(s, setEvery(s, 'a', 10, at('14:05'))); expect(s.alarms.a).toMatchObject({ every: 10, next: day('14:15') });
    s = applyOps(s, setEvery(s, 'a', 0, at('14:05'))); expect(s.alarms.a).toMatchObject({ every: 0, next: null });
  });
  it('une tâche terminée ne sonne plus ; la suivante d’une tâche répétée garde le rythme', () => {
    let s = ring(start({ table: 'tasks', id: 'a', set: { due: '2026-12-25', repeat: 'jour' } }, ...setEvery(start(), 'a', 5)), '14:00');
    s = applyOps(s, toggleTask(s, 'a', '2026-12-25')); expect(due(s, '20:00')).toEqual([]);
    const next = Object.values(s.tasks).find((t) => !t.done)!; expect(next.reminder).toBe('2026-12-26T14:00'); expect(s.alarms[next.id]).toMatchObject({ every: 5, next: null });
  });
  it('suppression, annulation et sauvegarde', () => {
    const s = start(...setEvery(start(), 'a', 15)), del = deleteTask(s, 'a'), gone = applyOps(s, del);
    expect(gone.alarms).toEqual({}); expect(applyOps(gone, inverseOps(s, del)).alarms.a!.every).toBe(15);
    for (const f of ['todomana', 'json'] as const) { const b = readBackup(f, writeBackup(s, f, {})); expect(applyOps(emptyState(), restoreOps(emptyState(), b, 'add')).alarms.a).toMatchObject({ every: 15, next: null }); }
  });
  it('durées en toutes lettres', () => {
    expect([1, 2, 60, 90, 120].map(span)).toEqual(['1 minute', '2 minutes', '1 heure', '1 heure 30', '2 heures']);
    expect([1, 2, 60, 120].map(rhythm)).toEqual(['toutes les minutes', 'toutes les 2 minutes', 'toutes les heures', 'toutes les 2 heures']);
  });
});

describe('notification de Windows', () => {
  it('liste d’abord, délai choisi d’avance, réponses relues, textes sans danger', () => {
    const x = reminderXml('a-1', 'Pain & <b>"beurre"</b>\u0007 \uD800 🥖', 'Rappel de 14:00\nTâches', ['Dans 2 minutes', 'Dans 1 heure'], 1, 'Notification.Mail');
    expect(x.indexOf('<input')).toBeLessThan(x.indexOf('<action ')); expect(x).toContain('defaultInput="1"'); expect(x).toContain('<selection id="1" content="Dans 1 heure"/>');
    expect(x).toContain('<text>Pain &#38; &#60;b&#62;&#34;beurre&#34;&#60;/b&#62;    🥖</text>');
    const args = [...x.matchAll(/(?:launch|arguments)="([^"]+)"/g)].map((m) => m[1]!.replaceAll('&#38;', '&')); expect(args).toEqual(['type=click&tag=a-1', 'type=action&action=0&tag=a-1', 'type=action&action=1&tag=a-1']);
    expect(args.map(tagOf)).toEqual(['a-1', 'a-1', 'a-1']); expect(tagOf('')).toBe('');
    expect(x).toContain('<audio src="ms-winsoundevent:Notification.Mail"/>'); const quiet = plainXml('3 rappels', 'a & b', ''); expect(quiet).toContain('<audio silent="true"/>'); expect(quiet).toContain('a &#38; b');
  });
});
