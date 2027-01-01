/** L'échange avec Outlook et Google Agenda. Les fichiers imitent ce que ces applications écrivent, avec des exemples inventés. */
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { stepsOf } from '../../src/coeur/actions';
import { inZone, instant, readIcs, writeIcs } from '../../src/coeur/ics';
import { importOps, readForeign } from '../../src/coeur/importer';
import { applyOps, checkOps, emptyState, stamp, type Op, type State, type TaskRow } from '../../src/coeur/schema';

process.env.TZ = 'Pacific/Noumea';
// Jeudi 14 janvier 2027, 10:20.
const NOW = new Date(2027, 0, 14, 10, 20), go = (s: State, ops: Op[]) => { checkOps(ops); return applyOps(s, stamp(s, ops)); };
const cal = (lines: string, id = '-//Google Inc//Google Calendar 70.9054//EN', name = 'Famille') => `BEGIN:VCALENDAR\r\nPRODID:${id}\r\nVERSION:2.0\r\nX-WR-CALNAME:${name}\r\n${lines.trim().replace(/\r?\n/g, '\r\n')}\r\nEND:VCALENDAR\r\n`;
const read = (text: string, past = false, name = 'famille.ics') => { const x = readForeign([{ name, bytes: strToU8(text) }], NOW, undefined, past), s = go(emptyState(), importOps(emptyState(), x)); return { x, s, list: Object.values(s.lists).map((l) => l.name), task: (t: string) => Object.values(s.tasks).find((k) => k.title === t)! }; };
const event = (title: string, more: string) => `BEGIN:VEVENT\nUID:${title}@exemple.fr\nSUMMARY:${title}\n${more}\nEND:VEVENT\n`;
const base = { list_id: 'tasks', done: false, done_at: null, star: false, my_day: null, due: null, start_at: null, end_at: null, reminder: null, repeat: null, repeat_day: null, note: '', level: null, categories: '', position: 1 };
const with_ = (...tasks: (Partial<TaskRow> & { id: string; title: string })[]) => go(go(emptyState(), [{ table: 'lists', id: 'm', set: { name: 'Maison, jardin', position: 1 } }, { table: 'categories', id: 'c', set: { name: 'Bruit', color: '#3DAA6D', position: 1 } }]), tasks.map(({ id, ...t }, i) => ({ table: 'tasks', id, set: { ...base, position: i, ...t } }) as Op));
const lines = (v: string) => v.replace(/\r\n /g, '').split('\r\n'), of = (v: string, title: string) => { const l = lines(v), i = l.indexOf('SUMMARY:' + title); return l.slice(l.lastIndexOf('BEGIN:VEVENT', i), l.indexOf('END:VEVENT', i)); }, pick = (v: string, title: string, key: string) => of(v, title).find((l) => l.startsWith(key));

describe('échange de calendrier : écrire', () => {
  it('une tâche par événement, seulement ce qui est planifié et à faire', () => {
    const s = go(with_({ id: 'a', title: 'Tailler; la haie', list_id: 'm', due: '2027-01-18', start_at: '2027-01-18T14:00', end_at: '2027-01-18T15:30', reminder: '2027-01-18T13:45', note: 'Prendre l’échelle\nChez Camille', categories: 'c', level: 'haute' }, { id: 'b', title: 'Anniversaire', due: '2027-01-20', reminder: '2027-01-20T09:00' }, { id: 'c', title: 'Voyage', due: '2027-02-05', start_at: '2027-02-01', end_at: '2027-02-05' }, { id: 'd', title: 'Appeler', due: '2027-01-19', start_at: '2027-01-19T08:00' }, { id: 'e', title: 'Un jour' }, { id: 'f', title: 'Finie', due: '2027-01-18', done: true, done_at: '2027-01-10T00:00:00.000Z' }), [{ table: 'steps', id: 'x', set: { task_id: 'a', text: 'Couper', done: true, categories: '', position: 1 } }, { table: 'steps', id: 'y', set: { task_id: 'a', text: 'Ramasser', done: false, categories: '', position: 2 } }]);
    const v = writeIcs(s, 'Todo Mana', NOW, 'Pacific/Noumea'), l = lines(v); expect(l.filter((x) => x.startsWith('SUMMARY')).length).toBe(4); expect(v.endsWith('END:VCALENDAR\r\n')).toBe(true); for (const x of v.split('\r\n')) expect(strToU8(x).length).toBeLessThanOrEqual(75);
    expect(l).toEqual(expect.arrayContaining(['TZID:Pacific/Noumea', 'TZOFFSETTO:+1100']));
    const t = 'Tailler\\; la haie'; expect(['UID', 'DTSTART', 'DTEND', 'DESCRIPTION', 'CATEGORIES', 'PRIORITY', 'TRANSP', 'TRIGGER', 'DTSTAMP'].map((k) => pick(v, t, k))).toEqual(['UID:a@todo-mana', 'DTSTART;TZID=Pacific/Noumea:20270118T140000', 'DTEND;TZID=Pacific/Noumea:20270118T153000', 'DESCRIPTION:Prendre l’échelle\\nChez Camille\\n\\n☑ Couper\\n☐ Ramasser', 'CATEGORIES:Maison\\, jardin,Bruit', 'PRIORITY:1', 'TRANSP:OPAQUE', 'TRIGGER:-P0DT0H15M0S', 'DTSTAMP:20270113T232000Z']);
    expect(['DTSTART', 'DTEND', 'TRANSP', 'TRIGGER'].map((k) => pick(v, 'Anniversaire', k))).toEqual(['DTSTART;VALUE=DATE:20270120', 'DTEND;VALUE=DATE:20270121', 'TRANSP:TRANSPARENT', 'TRIGGER:P0DT9H0M0S']); expect(pick(v, 'Voyage', 'DTEND')).toBe('DTEND;VALUE=DATE:20270206'); expect(pick(v, 'Appeler', 'DTEND')).toBe('DTEND;TZID=Pacific/Noumea:20270119T083000');
    // Relu par Todo Mana, sur un autre PC : tout revient, liste et étapes comprises. Sur le même PC : rien n'est ajouté.
    const r = read(v), a = r.task('Tailler; la haie'); expect(r.x.from).toBe('Todo Mana'); expect(r.list).toEqual(['Maison, jardin']); expect(a).toMatchObject({ due: '2027-01-18', start_at: '2027-01-18T14:00', end_at: '2027-01-18T15:30', reminder: '2027-01-18T13:45', note: 'Prendre l’échelle\nChez Camille', level: 'haute' }); expect(stepsOf(r.s, a.id).map((e) => [e.text, e.done])).toEqual([['Couper', true], ['Ramasser', false]]);
    expect(r.task('Anniversaire')).toMatchObject({ list_id: 'tasks', due: '2027-01-20', start_at: null, end_at: null, reminder: '2027-01-20T09:00' }); expect(r.task('Voyage')).toMatchObject({ due: '2027-02-05', start_at: '2027-02-01', end_at: '2027-02-05' }); expect(a.id).not.toBe('a'); expect(importOps(s, r.x)).toEqual([]);
  });
  it('les répétitions, et celles qu’un agenda ne connaît pas', () => {
    const rule = (repeat: string, x: Partial<TaskRow> = {}) => { const v = writeIcs(with_({ id: 'r', title: 'R', due: '2027-01-18', repeat, ...x }), 'T', NOW, 'Europe/Paris'); return pick(v, 'R', 'RRULE'); };
    expect(['jour', 'jour;n=3', 'ouvres', 'semaine;n=2;jours=1,4;fin=2027-06-28', 'semaine;fois=4', 'mois', 'an'].map((r) => rule(r))).toEqual(['FREQ=DAILY', 'FREQ=DAILY;INTERVAL=3', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;WKST=MO', 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH;UNTIL=20270628;WKST=MO', 'FREQ=WEEKLY;COUNT=4;WKST=MO', 'FREQ=MONTHLY;BYMONTHDAY=18', 'FREQ=YEARLY'].map((r) => 'RRULE:' + r));
    expect(rule('mois', { due: '2027-01-31', repeat_day: 31 })).toBe('RRULE:FREQ=MONTHLY;BYMONTHDAY=-1'); expect(rule('mois;le=-1,5', { due: '2027-01-29' })).toBe('RRULE:FREQ=MONTHLY;BYDAY=-1FR'); expect(rule('semaine;n=2;fini')).toBeUndefined();
    // De nuit : le début est la veille de l'échéance, le rythme de l'agenda aussi. La fin s'écrit en heure universelle.
    expect(rule('semaine;n=2;jours=2;fin=2027-06-29', { due: '2027-01-19', start_at: '2027-01-18T22:00', end_at: '2027-01-19T02:00' })).toBe('RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO;UNTIL=20270628T200000Z;WKST=MO');
    const v = writeIcs(with_({ id: 'p', title: 'P', due: '2027-01-20', repeat: 'semaine;jours=1;prevu=2027-01-18', repeat_day: 18 }), 'T', NOW, 'UTC'); expect(lines(v).filter((l) => /^(UID|DTSTART|RRULE)/.test(l))).toEqual(['UID:p@todo-mana', 'DTSTART;VALUE=DATE:20270120', 'UID:p-suite@todo-mana', 'DTSTART;VALUE=DATE:20270125', 'RRULE:FREQ=WEEKLY;BYDAY=MO;WKST=MO']);
  });
  it('décrit l’heure d’été et d’hiver, et la relit', () => {
    const v = writeIcs(with_({ id: 'a', title: 'A', due: '2027-07-05', start_at: '2027-07-05T09:00', end_at: '2027-07-05T10:00' }), 'T', NOW, 'Europe/Paris'), l = lines(v), z = l.slice(l.indexOf('BEGIN:VTIMEZONE'), l.indexOf('END:VTIMEZONE') + 1);
    expect(z).toEqual(['BEGIN:VTIMEZONE', 'TZID:Europe/Paris', 'BEGIN:DAYLIGHT', 'DTSTART:20260329T020000', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT', 'BEGIN:STANDARD', 'DTSTART:20261025T030000', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD', 'END:VTIMEZONE']);
    // 09:00 à Paris en juillet : 18:00 à Nouméa. Le même fichier sous un nom inconnu se lit avec sa description.
    for (const x of [v, v.replaceAll('Europe/Paris', 'Romance Standard Time')]) expect(readIcs(x)[0]!.events[0]!.span).toEqual({ s: { d: '2027-07-05', h: '18:00' }, e: { d: '2027-07-05', h: '19:00' } });
    for (const zone of ['America/New_York', 'Australia/Sydney', 'America/Sao_Paulo', 'Africa/Casablanca', 'Asia/Kolkata', 'America/St_Johns']) for (const d of ['2027-01-20', '2027-04-02', '2027-07-05', '2027-11-20']) { const y = writeIcs(with_({ id: 'a', title: 'A', due: d, start_at: d + 'T09:00' }), 'T', NOW, zone), known = readIcs(y)[0]!.events[0]!.span; expect(readIcs(y.replaceAll(zone, 'Chez moi'))[0]!.events[0]!.span, zone + d).toEqual(known); }
    expect(inZone(instant('2027-07-05T09:00', 'Europe/Paris')!, 'Pacific/Noumea')).toBe('2027-07-05T18:00'); expect(instant('2027-07-05T09:00', 'Chez moi')).toBeNull();
  });
});

describe('échange de calendrier : lire', () => {
  it('Google Agenda : à venir seulement, dans l’heure du PC', () => {
    const v = cal(event('Dentiste', 'DTSTART:20270119T220000Z\nDTEND:20270119T230000Z\nLOCATION:12 rue des Lilas\\, Nouméa\nDESCRIPTION:Apporter<br>la carte &amp\\; <a href="https://exemple.fr">https://exemple.fr</a>\nATTENDEE;CN="Durand, Camille";ROLE=REQ-PARTICIPANT:mailto:camille@exemple.fr\nBEGIN:VALARM\nACTION:DISPLAY\nTRIGGER:-P0DT0H30M0S\nEND:VALARM') + event('Vide-grenier', 'DTSTART;VALUE=DATE:20270123\nDTEND;VALUE=DATE:20270124') + event('Stage', 'DTSTART;VALUE=DATE:20270201\nDTEND;VALUE=DATE:20270206') + event('Vieux', 'DTSTART:20260119T220000Z\nDTEND:20260119T230000Z') + event('Annulé', 'DTSTART:20270119T220000Z\nSTATUS:CANCELLED') + event('Réunion', 'DTSTART;TZID=Europe/Paris:20270125T183000\nDURATION:PT45M'));
    const { x, list, task, s } = read(v); expect(x.from).toBe('Google Agenda'); expect(list).toEqual(['Famille']); expect(Object.values(s.tasks).map((t) => t.title)).toEqual(['Dentiste', 'Vide-grenier', 'Stage', 'Réunion']); expect(x.past).toBe(1); expect(x.missed).toEqual(['Les participants et les fichiers joints aux événements ne sont pas repris.', 'Un événement déjà passé n’est pas repris.']);
    expect(task('Dentiste')).toMatchObject({ due: '2027-01-20', start_at: '2027-01-20T09:00', end_at: '2027-01-20T10:00', reminder: '2027-01-20T08:30', note: 'Apporter\nla carte & https://exemple.fr\n\nLieu : 12 rue des Lilas, Nouméa', repeat: null }); expect(task('Vide-grenier')).toMatchObject({ due: '2027-01-23', start_at: null, end_at: null }); expect(task('Stage')).toMatchObject({ due: '2027-02-05', start_at: '2027-02-01', end_at: '2027-02-05' }); expect(task('Réunion')).toMatchObject({ start_at: '2027-01-26T04:30', end_at: '2027-01-26T05:15' });
    const all = read(v, true); expect(all.task('Vieux')).toMatchObject({ done: true, due: '2026-01-20' }); expect(all.x.missed.length).toBe(1);
    expect(read(cal(event('A', 'DTSTART:20270119T220000Z'), undefined, 'camille@exemple.fr')).list).toEqual(['Google Agenda']); expect(Object.keys(readForeign([{ name: 'agendas.zip', bytes: zipSync({ 'a.ics': strToU8(v), 'b.ics': strToU8(v) }) }], NOW).backup.state.lists).length).toBe(1);
  });
  it('les séries reprennent à la prochaine date, dans le jour du PC', () => {
    const r = (name: string, rule: string, start = 'DTSTART;TZID=Europe/Paris:20250106T200000\nDTEND;TZID=Europe/Paris:20250106T210000') => read(cal(event(name, `${start}\nRRULE:${rule}`)));
    // Lundi 20:00 à Paris : mardi 06:00 à Nouméa.
    expect(r('Chorale', 'FREQ=WEEKLY;BYDAY=MO').task('Chorale')).toMatchObject({ due: '2027-01-19', start_at: '2027-01-19T06:00', end_at: '2027-01-19T07:00', repeat: 'jours:2' });
    expect(r('Fini', 'FREQ=WEEKLY;BYDAY=MO;UNTIL=20261231T000000Z').x.past).toBe(1); expect(r('Court', 'FREQ=WEEKLY;COUNT=3').x.past).toBe(1);
    expect(r('Loyer', 'FREQ=MONTHLY;BYMONTHDAY=-1', 'DTSTART;VALUE=DATE:20270131').task('Loyer')).toMatchObject({ due: '2027-01-31', repeat: 'mois', repeat_day: 31 }); expect(r('Bail', 'FREQ=MONTHLY;COUNT=20', 'DTSTART;VALUE=DATE:20260305').task('Bail')).toMatchObject({ due: '2027-02-05', repeat: 'mois;fois=9' });
    expect(r('Fête', 'FREQ=YEARLY', 'DTSTART;VALUE=DATE:19800214').task('Fête')).toMatchObject({ due: '2027-02-14', repeat: 'an' }); expect(r('Cours', 'FREQ=MONTHLY;BYDAY=2TU', 'DTSTART;VALUE=DATE:20260113').task('Cours')).toMatchObject({ due: '2027-02-09', repeat: 'mois;le=2,2' });
    // Un rythme inconnu : la date est gardée, la règle est écrite dans la note.
    expect(r('Rare', 'FREQ=YEARLY;BYMONTH=1,6', 'DTSTART;VALUE=DATE:20270120').task('Rare')).toMatchObject({ due: '2027-01-20', repeat: null, note: 'Répétition : FREQ=YEARLY;BYMONTH=1,6' });
    const one = read(cal(event('Yoga', 'DTSTART;VALUE=DATE:20270118\nRRULE:FREQ=WEEKLY\nEXDATE;VALUE=DATE:20270125') + event('Yoga', 'RECURRENCE-ID;VALUE=DATE:20270201\nDTSTART;VALUE=DATE:20270202'))); expect(Object.keys(one.s.tasks).length).toBe(1); expect(one.x.missed.join()).toMatch('une seule fois');
  });
  it('Outlook : fuseau décrit dans le fichier, catégories, et un deuxième import n’ajoute rien', () => {
    const zone = 'BEGIN:VTIMEZONE\nTZID:Romance Standard Time\nBEGIN:STANDARD\nDTSTART:16010101T030000\nTZOFFSETFROM:+0200\nTZOFFSETTO:+0100\nRRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=10\nEND:STANDARD\nBEGIN:DAYLIGHT\nDTSTART:16010101T020000\nTZOFFSETFROM:+0100\nTZOFFSETTO:+0200\nRRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=3\nEND:DAYLIGHT\nEND:VTIMEZONE\n';
    const v = cal(zone + event('Hiver', 'DTSTART;TZID="Romance Standard Time":20270120T090000\nDTEND;TZID="Romance Standard Time":20270120T100000\nCATEGORIES:Travail\nPRIORITY:5') + event('Été', 'DTSTART;TZID=Romance Standard Time:20270720T090000\nRRULE:FREQ=WEEKLY;BYDAY=TU'), '-//Microsoft Corporation//Outlook 16.0 MIMEDIR//EN', 'Calendrier'), { x, s, task } = read(v);
    expect(x.from).toBe('Outlook'); expect(task('Hiver')).toMatchObject({ start_at: '2027-01-20T19:00', level: null }); expect(task('Été').start_at).toBe('2027-07-20T18:00'); expect(Object.values(s.categories).map((c) => c.name)).toEqual(['Travail']);
    // Une tâche faite, et une autre avancée par sa répétition, ne reviennent pas.
    const later = go(s, [{ table: 'tasks', id: task('Hiver').id, set: { done: true, done_at: NOW.toISOString() } }, { table: 'tasks', id: task('Été').id, set: { due: '2027-07-27' } }]); expect(importOps(later, readForeign([{ name: 'a.ics', bytes: strToU8(v) }], NOW))).toEqual([]);
  });
  it('une tâche d’agenda (VTODO), et un fichier abîmé', () => {
    const v = cal('BEGIN:VTODO\nUID:1\nSUMMARY:En retard\nDUE;VALUE=DATE:20270105\nEND:VTODO\nBEGIN:VTODO\nUID:2\nSUMMARY:Faite\nSTATUS:COMPLETED\nCOMPLETED:20270102T100000Z\nEND:VTODO\nBEGIN:VTODO\nUID:3\nSUMMARY:Sans date\nEND:VTODO', '-//Autre//FR', ''), { x, s, list, task } = read(v, false, 'jardin.ics'); expect([x.from, x.past, list, Object.keys(s.tasks).length]).toEqual(['Calendrier', 0, ['jardin'], 3]); expect(task('En retard')).toMatchObject({ due: '2027-01-05', done: false }); expect(task('Faite').done).toBe(true);
    expect(() => readForeign([{ name: 'a.ics', bytes: strToU8('BEGIN:VCAL') }], NOW)).toThrow(); expect(readForeign([{ name: 'a.ics', bytes: strToU8('BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:X\nDTSTART:20271340T990000\nEND:VEVENT') }], NOW).backup.state.tasks).toEqual({});
  });
});
