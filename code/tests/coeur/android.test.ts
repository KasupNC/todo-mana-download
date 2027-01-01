/**
 * Les widgets et les rappels d'Android suivent les mêmes règles que l'écran, écrites une deuxième fois dans android/…/Regles.kt.
 * Ici, le code commun écrit des exemples dans regles.json ; RegleTest.kt les rejoue avec le code d'Android.
 * Après un changement voulu : npx vitest run --root . tests/coeur/android.test.ts -u, puis les essais d'Android.
 */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { comeBack, dated, dueReminders,  pinContent, pinOn, rang, ringAgain, ringStop, toggleTask, PIN_KIND } from '../../src/coeur/actions';
import { ACCENTS, inkOn, mix, PAPER } from '../../src/coeur/colors';
import { dayLabel, isoMinute, low, nextDate, nextDue, readRule, REPEATS, returnDay, rhythm } from '../../src/coeur/dates';
import { identity } from '../../src/coeur/identite';
import { applyOps, emptyState, stamp, type Op } from '../../src/coeur/schema';
import { readSettings } from '../../src/coeur/settings';
import { buildView } from '../../src/coeur/views';
import { clock, setLocale } from '../../src/langues/langue';
import { pattern } from '../../src/langues/texte';

const today = '2026-12-26', now = new Date(2026, 11, 26, 14, 30), at = now.toISOString();
const put = (table: Op['table'], id: string, set: object) => ({ table, id, set }) as Op;
const born = (n: number) => ({ created_at: `2026-12-0${n}T00:00:00.000Z`, updated_at: `2026-12-0${n}T00:00:00.000Z` });
const state = applyOps(emptyState(), [
  put('lists', 'l1', { name: 'Courses', emoji: '🛒', color: 'menthe', position: 2, ...born(1) }), put('lists', 'l2', { name: 'À lire', position: 1, ...born(1) }),
  put('tasks', 't1', { list_id: 'l1', title: 'Pain', my_day: today, position: 3, ...born(3) }), put('tasks', 't2', { list_id: 'l1', title: 'Citrons', my_day: today, star: true, position: 3, ...born(2) }),
  put('tasks', 't3', { list_id: 'l1', title: 'Riz', my_day: today, done: true, done_at: '2026-12-26T01:00:00.000Z', position: 1, ...born(1) }), put('tasks', 't4', { list_id: 'tasks', title: 'Sel', my_day: today, done: true, done_at: '2026-12-26T02:00:00.000Z', position: 1.5, ...born(1) }),
  put('tasks', 'r1', { list_id: 'tasks', title: 'Loyer', due: '2026-10-31', repeat: 'mois', repeat_day: 31, reminder: '2026-10-30T18:15', note: 'Virement', level: 'haute', categories: 'c1', star: true, my_day: today, position: 9, ...born(1) }),
  put('tasks', 'r2', { list_id: 'l2', title: 'Arroser', repeat: 'ouvres', reminder: '2026-12-26T14:29', position: 10, ...born(1) }), put('tasks', 'r3', { list_id: 'l2', title: 'Plus tard', reminder: '2026-12-26T14:31', position: 11, ...born(1) }),
  put('tasks', 'r4', { list_id: 'l2', title: 'Revient', reminder: '2026-12-26T14:00', position: 12, ...born(1) }), put('tasks', 'r5', { list_id: 'l2', title: 'Déjà montré', reminder: '2026-12-26T13:00', position: 13, ...born(1) }), put('tasks', 'r6', { list_id: 'l2', title: 'Terminé', done: true, done_at: at, reminder: '2026-12-26T13:00', position: 14, ...born(1) }),
  // Répétées sans échéance : à cocher, revenue aujourd'hui, revenue plusieurs fois, pas encore revenue, rythme inconnu.
  put('tasks', 'b0', { list_id: 'l2', title: 'Plantes', repeat: 'jours:3,6', reminder: '2026-12-26T18:00', position: 15, ...born(1) }), put('tasks', 'b1', { list_id: 'l2', title: 'Poubelles', repeat: 'jours:6', done: true, done_at: '2026-12-24T03:00:00.000Z', my_day: '2026-12-24', reminder: '2026-12-19T07:00', position: 16, ...born(1) }),
  put('tasks', 'b2', { list_id: 'l2', title: 'Journal', repeat: 'jour', done: true, done_at: '2026-12-20T03:00:00.000Z', reminder: '2026-12-20T21:00', position: 17, ...born(1) }), put('tasks', 'b3', { list_id: 'l2', title: 'Compteur', repeat: 'mois', done: true, done_at: '2026-12-20T03:00:00.000Z', position: 18, ...born(1) }),
  put('tasks', 'b4', { list_id: 'l2', title: 'Futur', repeat: 'siècle', done: true, done_at: '2026-12-20T03:00:00.000Z', position: 19, ...born(1) }), put('tasks', 'b5', { list_id: 'l2', title: 'Avec échéance', repeat: 'jours:1,4', due: '2026-12-24', position: 20, ...born(1) }),
  // Les rythmes de la 0.4.6.1, avec un début et une fin : à compter, la dernière fois, date changée pour une fois, compté du jour où elle est terminée, dernier jour passé.
  put('tasks', 'd1', { list_id: 'l2', title: 'Marché', repeat: 'semaine;n=2;jours=1,4;fois=3', due: '2026-12-24', start_at: '2026-12-24T09:00', end_at: '2026-12-24T10:30', reminder: '2026-12-24T08:30', position: 21, ...born(1) }), put('tasks', 'd2', { list_id: 'l2', title: 'Dernière', repeat: 'mois;fois=1', due: '2026-12-26', position: 22, ...born(1) }),
  put('tasks', 'd3', { list_id: 'l2', title: 'Vendredi', repeat: 'mois;le=-1,5;prevu=2026-12-25', due: '2026-12-29', start_at: '2026-12-28', end_at: '2026-12-29', position: 23, ...born(1) }), put('tasks', 'd4', { list_id: 'l2', title: 'Filtre', repeat: 'mois;n=3;fini', due: '2026-11-30', position: 24, ...born(1) }),
  put('tasks', 'd5', { list_id: 'l2', title: 'Finie', repeat: 'jour;fin=2026-12-25', due: '2026-12-24', position: 25, ...born(1) }), put('tasks', 'd6', { list_id: 'l2', title: 'Nuit', repeat: 'an', repeat_day: 31, due: '2026-12-31', start_at: '2026-12-31T22:00', end_at: '2027-01-01T00:00', position: 26, ...born(1) }),
  // Répétées sans date, à faire : elles en reçoivent une.
  put('tasks', 'e1', { list_id: 'l2', title: 'Compteur', repeat: 'mois', position: 27, ...born(1) }), put('tasks', 'e2', { list_id: 'l2', title: 'Anniversaire', repeat: 'an', position: 28, ...born(1) }), put('tasks', 'e3', { list_id: 'l2', title: 'Vitres', repeat: 'jours:2,4', position: 29, ...born(1) }), put('tasks', 'e4', { list_id: 'l2', title: 'Loyer', repeat: 'mois', repeat_day: 31, position: 30, ...born(1) }), put('tasks', 'e5', { list_id: 'l2', title: 'Premier mardi', repeat: 'mois;le=1,2', position: 31, ...born(1) }),
  put('steps', 's3', { task_id: 'b1', text: 'Verre', done: true, position: 1, ...born(1) }), put('steps', 's4', { task_id: 'b1', text: 'Papier', position: 2, ...born(1) }),
  put('steps', 's2', { task_id: 'r1', text: 'Vérifier', done: true, position: 2, ...born(1) }), put('steps', 's1', { task_id: 'r1', text: 'Ouvrir la banque', categories: 'c1,c2', position: 1, ...born(1) }),
  put('files', 'f1', { kind: 'attachment', task_id: 'r1', name: 'bail.pdf', size: 12, position: 1, ...born(1) }), put('files', 'f2', { kind: 'image', name: 'fond.jpg', size: 12, position: 2, ...born(1) }),
  put('reminded', 'r4', { at: '2026-12-26T14:00' }), put('alarms', 'r4', { every: 5, next: '2026-12-26T14:30' }), put('reminded', 'r5', { at: '2026-12-26T13:00' }), put('alarms', 'r1', { every: 60, next: null }), put('alarms', 'r5', { every: 0, next: null }),
  put('categories', 'c1', { name: 'Maison', color: '#3DAA6D', position: 1, ...born(1) }), put('categories', 'c2', { name: 'Banque', color: '#2F6FDE', position: 2, ...born(1) }),
  put('notes', 'n1', { title: 'Curry', body: 'Oignon, ail.\nTomates.', position: 1, ...born(1) }),
  put('pins', 'p1', { kind: 'list', ref: 'l1', color: '#93DDBB', position: 1, ...born(1) }), put('pins', 'p2', { kind: 'task', ref: 'r1', color: '#2F6FDE', position: 2, ...born(1) }), put('pins', 'p3', { kind: 'task', ref: 't1', color: '#FFD94A', position: 3, ...born(1) }),
  put('pins', 'p4', { kind: 'note', ref: 'n1', color: '#C9B6F5', position: 4, ...born(1) }), put('pins', 'p5', { kind: 'text', title: 'Clés', text: 'Sous le pot', color: '#123456', position: 5, ...born(1) }), put('pins', 'p6', { kind: 'task', ref: 'zz', color: '#FFD94A', position: 6, ...born(1) }), put('pins', 'p7', { kind: 'list', ref: 'tasks', color: '#FFD94A', position: 7, ...born(1) }),
]);
/** Les identifiants neufs ne sont jamais les mêmes : on les numérote. */
function named(ops: Op[]): unknown {
  const ids: string[] = [];
  return JSON.parse(JSON.stringify(ops).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, (id) => { if (!ids.includes(id)) ids.push(id); return 'neuf' + (ids.indexOf(id) + 1); }));
}

it('écrit les exemples que les essais d’Android rejouent', async () => {
  const settings = (x: Record<string, unknown>) => applyOps(state, Object.entries(x).map(([k, v]) => put('settings', k, { value: JSON.stringify(v) })));
  const day = (x: Record<string, unknown>) => { const s = settings(x); return { settings: s.settings, ids: buildView(s, 'day', '', readSettings(s), today).groups.flatMap((g) => g.tasks.map((t) => t.id)) }; };
  const colors = [...ACCENTS.map((a) => a[2]), ...Object.values(PAPER), '#000000', '#FFFFFF', '#808080', '#123456'];
  const examples = {
    today, minute: isoMinute(now), now: 'heure locale', state,
    toggle: Object.fromEntries(['t1', 't3', 'r1', 'r2', 'b0', 'b5', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'absente'].map((id) => [id, JSON.parse(JSON.stringify(named(toggleTask(state, id, today, now))).replaceAll(at, 'maintenant'))])),
    due: ['2026-12-26T12:59', '2026-12-26T14:28', '2026-12-26T14:29', '2026-12-26T14:30', '2026-12-26T14:31'].map((m) => [m, dueReminders(state, m).map((t) => t.id)]),
    rang: Object.fromEntries(['r1', 'r2', 'r4', 'r5'].map((id) => [id, rang(state, state.tasks[id]!, now)])), again: ringAgain('r4', 45, now), stop: Object.fromEntries(['r1', 'r4', 'r2'].map((id) => [id, ringStop(state, id)])),
    comeBack: ['2026-12-24', '2026-12-26', '2027-01-01'].map((d) => [d, comeBack(state, d)]),
    dated: ['2026-12-26', '2027-01-01'].map((d) => [d, dated(state, d)]),
    // Chaque règle, écrite ou lue de travers, terminée à l'heure, en avance et en retard.
    rules: ['jour', 'jour;n=3', 'ouvres', 'jours:1,4', 'semaine', 'semaine;n=2', 'semaine;n=2;jours=1,4', 'semaine;jours=3;fin=2027-01-10', 'mois', 'mois;n=2', 'mois;le=1,1', 'mois;le=4,3;n=2', 'mois;le=-1,5', 'an', 'an;n=4', 'jour;n=2;fini', 'semaine;n=3;fini', 'mois;fini', 'an;fini', 'mois;fois=1', 'jour;fois=2', 'jour;prevu=2026-12-20', 'mois;prevu=2026-10-31',
      'semaine;n=0', 'jour;n=100', 'semaine;jours=8', 'jour;jours=1', 'mois;le=5,1', 'siècle', 'jour;fin=2027-02-30', 'jour;autre=1', 'jour;fini=1', '', 'jours:']
      .flatMap((r) => [['2026-12-24', '2026-12-26', null], ['2026-12-31', '2026-12-26', 31], ['2024-02-29', '2026-12-26', 29], ['2026-12-28', '2026-12-28', 30]].map(([due, done, day]) => { const x = readRule(r); return [r, due, done, day, x && nextDate(x, due as string, done as string, day as number | null), !x]; })),
    returnDay: [...REPEATS.map((r) => r[0]), 'jours:7', 'jours:2,5'].flatMap((r) => ['2026-12-26', '2026-01-31', '2024-12-31'].map((d) => [d, r, returnDay(d, r)])),
    nextDue: [...REPEATS.map((r) => r[0]), 'jours:1,4', 'jours:7', 'jours:9'].flatMap((r) => [['2026-01-31', null], ['2024-02-29', 29], ['2026-12-25', null], ['2027-03-05', 31], ['2026-12-26', 26]].map(([d, k]) => [d, r, k, nextDue(d as string, r, today, k as number | null)])),
    dayLabel: ['2026-12-26', '2026-12-27', '2026-12-25', '2026-12-28', '2026-11-03', '2027-01-01', '2025-08-09', '2026-02-10T08:00'].map((d) => [d, dayLabel(d, today)]),
    rhythm: [1, 2, 45, 60, 61, 90, 120, 125, 720].map((n) => [n, rhythm(n)]),
    pins: Object.values(state.pins).map((p) => { const c = pinContent(state, p); return [p.id, c.head, c.text, c.items.map((i) => [i.id, i.text, i.done, i.kind]), PIN_KIND[p.kind]]; }),
    pinOn: [{}, { usePins: false }, { useNotes: false }].map((x) => { const s = settings(x); return [s.settings, Object.values(s.pins).filter((p) => pinOn(readSettings(s), p)).map((p) => p.id)]; }),
    day: [day({}), day({ starFirst: false })],
    ink: colors.map((c) => [c, inkOn(c), mix(c, '#1E1A36', 0.1)]), accents: ACCENTS.map((a) => [a[0], a[2]]),
    stamp: JSON.parse(JSON.stringify(stamp(state, [put('tasks', 't1', { title: 'x' }), put('pins', 'nouveau', { title: 'x' }), put('alarms', 'r4', { next: null })], at)).replaceAll(at, 'maintenant')),
  };
  // Les mots, dans chaque langue. Ceux que l'écran prend dans ses catalogues viennent d'ici aussi.
  const words = (['fr-FR', 'en-US', 'en-GB', 'es-MX'] as const).map((l) => {
    setLocale(l); const o = { langue: l, day: ['2026-12-28', '2026-11-03', '2027-01-01', '2025-08-09', '2026-03-31'].map((d) => [d, dayLabel(d, today), low(dayLabel(d, today))]), rhythm: [1, 2, 45, 60, 61, 90, 120, 125, 720].map((n) => [n, rhythm(n)]), clock: ['00:05', '09:00', '12:30', '18:15'].map((h) => [h, clock(h)]),
      words: ['Aujourd’hui', 'Demain', 'Hier', 'Tâches', 'Tâche supprimée', 'Liste', 'Tâche', 'Notes', 'Rouvrir : ', 'Terminer : ', 'Répéter', 'Arrêter', 'Ma journée', 'Pense-bête'].map((w) => [w, pattern(w)]) };
    setLocale(undefined); return o;
  });
  Object.assign(examples, { langues: words });
  await expect(JSON.stringify(examples, null, 1) + '\n').toMatchFileSnapshot('../../android/app/src/test/resources/regles.json');
});

it('donne au logo d’Android les couleurs de chaque version', () => {
  const read = (canal: string) => { const xml = readFileSync(`android/app/src/${canal}/res/values/couleurs.xml`, 'utf8'); return Object.fromEntries((['feuille', 'pli', 'coche'] as const).map((n) => [n, new RegExp(`<color name="logo_${n}">(.*?)</color>`).exec(xml)?.[1]])); };
  for (const [canal, trial] of [['main', false], ['essai', true]] as const) { const { sheet, fold, mark } = identity(trial).logo; expect(read(canal)).toEqual({ feuille: sheet, pli: fold, coche: mark }); }
});
