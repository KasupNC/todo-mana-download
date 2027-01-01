import { strFromU8, strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { addPin, addTask, comeBack, deleteList, deleteTask, dissolveGroup, moveList, pinContent, pinFor, reminderFrom, stepsOf, toggleTask } from '../../src/coeur/actions';
import { ACCENTS, fromHsv, inkOn, ratio, toHsv } from '../../src/coeur/colors';
import { dayLabel, isDay, isMinute, isRepeat, nextDue, onDays, repeatFrom, repeatLabel, returnDay } from '../../src/coeur/dates';
import { parseCsv, readBackup, restoreOps, writeBackup, writeCsv, type Format } from '../../src/coeur/formats';
import { applyOps, checkOps, emptyState, inverseOps, sorted, stamp, type Op, type State } from '../../src/coeur/schema';
import { almost, DEFAULTS, phrase, readSettings, setting } from '../../src/coeur/settings';
import { buildView, counts, taskMeta } from '../../src/coeur/views';

const T = '2026-12-23';
let clock = 0;
const go = (s: State, ops: Op[]) => applyOps(s, stamp(s, ops, new Date(Date.UTC(2026, 0, 1, 0, 0, clock++)).toISOString()));
function sample(): State {
  let s = emptyState();
  s = go(s, [
    { table: 'list_groups', id: 'g1', set: { name: 'Maison', position: 1 } },
    { table: 'lists', id: 'courses', set: { name: 'Courses', emoji: '🛒', color: 'menthe', group_id: 'g1', position: 1 } },
    { table: 'lists', id: 'rando', set: { name: 'Randonnée; "été"', color: 'corail', background: 'image:img1', position: 2 } },
    { table: 'tasks', id: 'a', set: { list_id: 'courses', title: 'Pain complet', position: 1, my_day: T } },
    { table: 'tasks', id: 'b', set: { list_id: 'courses', title: 'Citrons', position: 2, done: true, done_at: '2026-12-22T01:00:00.000Z' } },
    { table: 'tasks', id: 'c', set: { list_id: 'rando', title: 'Réserver le refuge', star: true, due: '2026-12-22', reminder: '2026-12-22T09:30', repeat: 'mois', note: '=1+1\nLigne "deux"; fin', position: 3 } },
    { table: 'tasks', id: 'd', set: { list_id: 'tasks', title: 'Vétérinaire', due: '2026-12-24', position: 4 } },
    { table: 'steps', id: 'c1', set: { task_id: 'c', text: 'Comparer', done: true, position: 1 } },
    { table: 'steps', id: 'c2', set: { task_id: 'c', text: 'Appeler', position: 2 } },
    { table: 'notes', id: 'n1', set: { title: 'Curry', body: 'Oignon\n# pas un titre\n\\# déjà échappé\n\nLaisser mijoter', position: 1 } },
    { table: 'notes', id: 'n2', set: { title: 'Plombier', body: '', position: 2 } },
    { table: 'files', id: 'img1', set: { kind: 'image', name: 'fond.webp', mime: 'image/webp', size: 3, tone: 'l' } },
    { table: 'files', id: 'f1', set: { kind: 'attachment', task_id: 'c', name: 'plan.pdf', size: 4 } },
    setting('accent', 'violet'), setting('backgrounds', { day: 'aube' }),
  ]);
  s = go(s, pinFor(s, 'list', 'courses', '#93DDBB', false).ops);
  return go(s, addPin(s, { kind: 'text', text: 'Atlas pour Sami', color: '#93CCF7' }, true).ops);
}
const FILES = { img1: new Uint8Array([1, 2, 3]), f1: new Uint8Array([4, 5, 6, 7]) };
const n = (x: object) => Object.keys(x).length;

describe('dates', () => {
  it('avance les répétitions sans passer par le passé', () => {
    expect(nextDue('2026-12-20', 'jour', T, null)).toBe(T);
    expect(nextDue(T, 'jour', T, null)).toBe('2026-12-24');
    expect(nextDue('2026-12-25', 'ouvres', T, null)).toBe('2026-12-28');
    expect(nextDue('2026-12-01', 'semaine', T, null)).toBe('2026-12-29');
    expect(nextDue('2027-01-31', 'mois', T, 31)).toBe('2027-02-28');
    expect(nextDue('2027-02-28', 'mois', T, 31)).toBe('2027-03-31');
    expect(nextDue('2028-02-29', 'an', T, 29)).toBe('2029-02-28');
  });
  it('refuse les dates impossibles', () => { expect(isDay('2026-02-30')).toBe(false); expect(isDay('2026-02-28')).toBe(true); expect(isMinute('2026-02-28T24:00')).toBe(false); });
  it('nomme les jours proches', () => { expect(dayLabel(T, T)).toBe('Aujourd’hui'); expect(dayLabel('2026-12-24', T)).toBe('Demain'); expect(dayLabel('2027-01-05', T)).toContain('2027'); });
  it('déduit le jour d’un rappel', () => {
    expect(reminderFrom('', '14:00', null, T + 'T10:00')).toBe(T + 'T14:00');
    expect(reminderFrom('', '08:00', null, T + 'T10:00')).toBe('2026-12-24T08:00');
    expect(reminderFrom('', '08:00', '2026-12-30', T + 'T10:00')).toBe('2026-12-30T08:00');
    expect(reminderFrom('2026-12-31', '', null, T + 'T10:00')).toBe('2026-12-31T09:00');
  });
});

describe('modifications', () => {
  it('annule exactement ce qui a été fait', () => {
    const s = sample();
    for (const ops of [deleteList(s, 'courses'), deleteTask(s, 'c'), dissolveGroup(s, 'g1'), toggleTask(s, 'c', T), moveList(s, 'rando', 'g1', 'courses')]) {
      const all = stamp(s, ops), after = applyOps(s, all);
      expect(after).not.toEqual(s);
      expect(applyOps(after, inverseOps(s, all))).toEqual(s);
    }
  });
  it('ne modifie pas l’état d’origine', () => { const s = sample(), copy = structuredClone(s); applyOps(s, deleteList(s, 'courses')); expect(s).toEqual(copy); });
  it('refuse les données invalides', () => {
    for (const bad of [[{ table: 'x', id: '1', set: {} }], [{ table: 'tasks', id: '', set: {} }], [{ table: 'tasks', id: '1', set: { done: 'oui' } }], [{ table: 'tasks', id: '1', set: { ['title" = 1; --']: 'x' } }], [{ table: '__proto__', id: '1', set: {} }], 'x']) expect(() => checkOps(bad)).toThrow();
    expect(() => checkOps([{ table: 'tasks', id: '1', set: { due: null, title: 'ok' } }])).not.toThrow();
  });
  it('supprime aussi les pense-bêtes et les étapes liés', () => { const s = sample(), a = applyOps(s, deleteList(s, 'courses')); expect(n(a.pins)).toBe(1); const b = applyOps(s, deleteTask(s, 'c')); expect(n(b.steps)).toBe(0); expect(b.files.f1).toBeUndefined(); });
});

describe('tâches', () => {
  it('crée la suivante quand on termine une tâche répétée', () => {
    const s = sample(), a = applyOps(s, stamp(s, toggleTask(s, 'c', T))), next = Object.values(a.tasks).find((t) => !s.tasks[t.id])!;
    expect(a.tasks.c).toMatchObject({ done: true, repeat: null });
    expect(next).toMatchObject({ title: 'Réserver le refuge', done: false, due: '2027-01-22', reminder: '2027-01-22T09:30', repeat: 'mois', repeat_day: 22, list_id: 'rando' });
    expect(stepsOf(a, next.id).map((e) => e.done)).toEqual([false, false]);
    expect(a.files.f1!.task_id).toBe(next.id);
  });
  it('répète les jours choisis de la semaine', () => {
    expect([1, 4].map((d) => repeatLabel(onDays([d])))).toEqual(['Chaque lundi', 'Chaque jeudi']); expect(repeatLabel(onDays([7]))).toBe('Chaque dimanche');
    expect([[4, 1], [5, 1, 3], [1, 2, 3, 4, 5], [1, 2, 3, 4, 5, 6, 7]].map((d) => repeatLabel(onDays(d)))).toEqual(['Chaque lundi et jeudi', 'Chaque lun., mer. et ven.', 'Du lundi au vendredi', 'Chaque jour']);
    for (const r of ['jour', 'ouvres', 'mois', 'an', 'jours:7', 'jours:1,4', 'jours:1,3,6']) { expect(isRepeat(r)).toBe(true); expect(repeatFrom(repeatLabel(r))).toBe(r); }
    for (const r of ['jours:', 'jours:8', 'jours:1,', 'autre', null, 3]) expect(isRepeat(r)).toBe(false); expect(repeatFrom('Chaque lune')).toBeNull(); expect(repeatFrom('')).toBeNull();
    // Le 22 décembre 2026 est un mardi.
    expect(nextDue('2026-12-22', 'jours:7', '2026-12-22', null)).toBe('2026-12-27'); expect(nextDue('2026-12-22', 'jours:2,4', '2026-12-22', null)).toBe('2026-12-24'); expect(nextDue('2026-12-24', 'jours:2,4', '2026-12-24', null)).toBe('2026-12-29'); expect(nextDue('2026-12-06', 'jours:7', '2026-12-22', null)).toBe('2026-12-27');
  });
  it('fait revenir une tâche répétée sans échéance', () => {
    const at = (d: string) => new Date(d + 'T10:00:00'), s0 = sample(), s = go(s0, [{ table: 'tasks', id: 'c', set: { due: null, repeat: 'jours:7', reminder: '2026-12-22T09:30', my_day: '2026-12-22' } }]), a = go(s, toggleTask(s, 'c', '2026-12-22', at('2026-12-22')));
    expect(n(a.tasks)).toBe(n(s.tasks)); expect(a.tasks.c).toMatchObject({ done: true, repeat: 'jours:7' }); expect(taskMeta(a, a.tasks.c!, false, '2026-12-22').text).toContain('Revient le dimanche 27 décembre'); expect(taskMeta(a, a.tasks.c!, false, '2026-12-26').text).toContain('Revient demain');
    expect(comeBack(a, '2026-12-26')).toEqual([]);
    const b = go(a, comeBack(a, '2026-12-27')); expect(b.tasks.c).toMatchObject({ done: false, done_at: null, my_day: null, due: null, repeat: 'jours:7', reminder: '2026-12-27T09:30' }); expect(stepsOf(b, 'c').every((e) => !e.done)).toBe(true); expect(comeBack(b, '2026-12-28')).toEqual([]);
    expect(go(a, comeBack(a, '2027-01-12')).tasks.c!.reminder).toBe('2027-01-10T09:30');
    expect(['jour', 'ouvres', 'jours:2', 'mois', 'an'].map((r) => returnDay('2026-12-25', r))).toEqual(['2026-12-26', '2026-12-28', '2026-12-29', '2027-01-01', '2027-01-01']);
    // Un rythme venu d'une version plus récente : la tâche reste terminée, sans boucler.
    expect(comeBack(go(a, [{ table: 'tasks', id: 'c', set: { repeat: 'lune' } }]), '2028-01-01')).toEqual([]);
    // Rouverte à la main, ou terminée de nouveau le jour même : rien d'étrange.
    const c = go(b, toggleTask(b, 'c', '2026-12-27', at('2026-12-27'))); expect(comeBack(c, '2026-12-27')).toEqual([]); expect(go(c, toggleTask(c, 'c', '2026-12-27')).tasks.c).toMatchObject({ done: false, repeat: 'jours:7' });
  });
  it('range les écrans', () => {
    const s = sample(), o = readSettings(s), titles = (v: string, q = '') => buildView(s, v, q, o, T).groups.map((g) => [g.title, g.tasks.map((t) => t.id).join()]);
    expect(titles('l:courses')).toEqual([['', 'a'], ['Terminées', 'b']]);
    expect(titles('day')).toEqual([['', 'a']]);
    expect(titles('plan')).toEqual([['En retard', 'c'], ['Demain', 'd']]);
    expect(titles('all')).toEqual([['Tâches', 'd'], ['🛒 Courses', 'a'], ['Randonnée; "été"', 'c']]);
    expect(titles('done')).toEqual([['🛒 Courses', 'b']]);
    expect(titles('all', 'reserver')).toEqual([['', 'c']]);
    expect(titles('all', 'APPELER')).toEqual([['', 'c']]);
    expect(buildView(s, 'all', 'mijoter', o, T).notes.map((x) => x.id)).toEqual(['n1']);
    expect(buildView(s, 'day', '', o, '2026-12-24').groups).toEqual([]);
    expect(taskMeta(s, s.tasks.c!, true, T)).toMatchObject({ late: true, text: expect.stringContaining('1 sur 2') });
    expect(counts(s, o, T)).toMatchObject({ day: 1, star: 1, plan: 2, all: 3, done: 0, 'l:courses': 1 });
    expect(counts(s, { ...o, doneCount: true }, T).done).toBe(1);
    // Une fonction éteinte ne compte plus, et un pense-bête suit sa note.
    const p = { ...s, pins: { l: { kind: 'list' }, n: { kind: 'note' }, t: { kind: 'text' } } } as unknown as State; expect(counts(p, o, T).pins).toBe(3); expect(counts(p, { ...o, useNotes: false }, T).pins).toBe(2); expect(counts(p, { ...o, usePins: false }, T).pins).toBe(0);
  });
  it('place les nouvelles tâches en haut ou en bas', () => { const s = sample(), o = { ...DEFAULTS, starFirst: false }; for (const first of [true, false]) { const r = addTask(s, { list: 'courses', title: 'Riz' }, first), a = go(s, r.ops), ids = buildView(a, 'l:courses', '', o, T).groups[0]!.tasks.map((t) => t.id); expect(ids[first ? 0 : 1]).toBe(r.id); } });
});

describe('listes et pense-bêtes', () => {
  it('déplace une liste avant une autre', () => { let s = sample(); s = go(s, [{ table: 'lists', id: 'x', set: { name: 'X', group_id: 'g1', position: 2 } }]); s = go(s, moveList(s, 'rando', 'g1', 'x')); expect(sorted(s.lists).filter((l) => l.group_id === 'g1').map((l) => l.id)).toEqual(['courses', 'rando', 'x']); });
  it('garde un seul pense-bête par liste', () => {
    let s = sample(); const first = pinFor(s, 'list', 'courses', '#FFFFFF', false);
    expect(first).toMatchObject({ what: 'there', ops: [] });
    s = go(s, [{ table: 'pin_windows', id: first.id, set: { shown: false } }]);
    const again = pinFor(s, 'list', 'courses', '#FFFFFF', false); expect(again).toMatchObject({ what: 'back', id: first.id });
    expect(pinContent(s, s.pins[first.id]!)).toMatchObject({ head: '🛒 Courses', items: [{ text: 'Pain complet', done: false }, { text: 'Citrons', done: true }] });
  });
  it('garde un texte lisible sur toutes les couleurs', () => { for (let h = 0; h < 360; h += 20) for (const s of [0, 0.4, 1]) for (const v of [0, 0.3, 0.6, 1]) { const c = fromHsv(h, s, v); expect(ratio(c, inkOn(c))).toBeGreaterThanOrEqual(4.5); } for (const [, , c] of ACCENTS) { const x = toHsv(c); expect(ratio(fromHsv(x.h, x.s, x.v), c)).toBeLessThan(1.05); } });
});

describe('phrase à retaper avant de supprimer', () => {
  const wanted = 'Oui, j’efface tout !', same = (t: string) => phrase(t) === phrase(wanted);
  it('demande les mêmes majuscules, accents et ponctuation', () => {
    for (const t of ['oui, j’efface tout !', 'Oui j’efface tout !', 'Oui, j’efface tout', 'Oui, j’éfface tout !', 'Oui, j’efface tout ! !']) { expect(same(t), t).toBe(false); expect(almost(t, wanted), t).toBe(true); }
    for (const t of ['', ' ', '!', 'Oui', 'Oui, j’efface tou !', 'Non']) { expect(same(t), t).toBe(false); expect(almost(t, wanted), t).toBe(false); }
  });
  it('accepte ce qui dépend du clavier : apostrophe droite, espace insécable, accent composé', () => { for (const t of [wanted, "Oui, j'efface tout !", ' Oui, j’efface  tout\u00a0! ']) expect(same(t), t).toBe(true); expect(phrase('e\u0301té')).toBe(phrase('été')); });
});

describe('sauvegarde et restauration', () => {
  const back = (s: State, f: Format, into: State, mode: 'add' | 'swap') => { const b = readBackup(f, writeBackup(s, f, FILES)), ops = restoreOps(into, b, mode); checkOps(ops); return go(into, ops); };
  const strip = (s: State) => JSON.parse(JSON.stringify({ ...s, reminded: 0, feedback: 0 }, (k, v) => (['updated_at', 'created_at', 'position', 'settings'].includes(k) ? undefined : v)));
  it('.todomana rend tout, réglages compris', () => {
    const s = sample(), r = back(s, 'todomana', emptyState(), 'swap');
    expect(strip(r)).toEqual(strip(s)); expect(readSettings(r)).toMatchObject({ accent: 'violet', backgrounds: { day: 'aube' } });
    expect(readBackup('todomana', writeBackup(s, 'todomana', FILES)).files.f1).toEqual(FILES.f1);
  });
  it('.json rend les données sans les images', () => { const s = sample(), r = back(s, 'json', emptyState(), 'add'); expect(n(r.tasks)).toBe(4); expect(n(r.steps)).toBe(2); expect(n(r.pins)).toBe(2); expect(r.lists.rando!.background).toBeNull(); expect(n(r.files)).toBe(0); });
  it('ajouter une seconde fois ne crée pas de doublon', () => { const s = sample(); for (const f of ['todomana', 'json', 'csv', 'md'] as Format[]) { const once = back(s, f, s, 'add'); expect([n(once.tasks), n(once.notes), n(once.lists), n(once.pins)], f).toEqual([4, 2, 2, 2]); } });
  it('ajouter ne change pas une tâche modifiée depuis', () => { const s = sample(), later = go(s, [{ table: 'tasks', id: 'a', set: { title: 'Pain de seigle' } }, ...deleteTask(s, 'd')]), r = back(s, 'todomana', later, 'add'); expect(r.tasks.a!.title).toBe('Pain de seigle'); expect(r.tasks.d!.title).toBe('Vétérinaire'); });
  it('remplacer ne garde que le fichier', () => { const s = sample(), other = go(emptyState(), [{ table: 'tasks', id: 'z', set: { list_id: 'tasks', title: 'Ancienne' } }, { table: 'notes', id: 'zn', set: { title: 'Ancienne note' } }]); expect(Object.keys(back(s, 'json', other, 'swap').tasks).sort()).toEqual(['a', 'b', 'c', 'd']); expect(n(back(s, 'csv', other, 'swap').notes)).toBe(1); expect(back(s, 'md', other, 'swap').tasks.z).toBeDefined(); expect(back(s, 'md', other, 'swap').notes.zn).toBeUndefined(); });
  it('un fichier restauré revient sur cet appareil, ou en ligne si la personne y a droit', () => {
    const s = sample(), place = (from: string, online: boolean, now = emptyState()) => { const src = go(s, [{ table: 'files', id: 'f1', set: { place: from } }]), b = readBackup('todomana', writeBackup(src, 'todomana', FILES)); return go(now, restoreOps(now, b, 'swap', 'ici', online)).files.f1?.place; };
    expect(place('', true)).toBe(''); expect(place('', false)).toBe('ici'); expect(place('ailleurs', true)).toBe('ici'); expect(place('ici', false)).toBe('ici');
    // Resté sur un autre appareil : la sauvegarde ne le contient pas, sa ligne reste.
    const far = go(s, [{ table: 'files', id: 'f1', set: { place: 'portable' } }]), b = readBackup('todomana', writeBackup(far, 'todomana', { img1: FILES.img1! })); expect(go(far, restoreOps(far, b, 'swap', 'ici', true)).files.f1).toMatchObject({ place: 'portable', task_id: 'c' });
  });
  it('.csv garde listes, dates, étapes et notes', () => {
    const r = back(sample(), 'csv', emptyState(), 'add'), t = Object.values(r.tasks).find((x) => x.title === 'Réserver le refuge')!;
    expect(t).toMatchObject({ star: true, due: '2026-12-22', reminder: '2026-12-22T09:30', repeat: 'mois', note: '=1+1\nLigne "deux"; fin' });
    expect(r.lists[t.list_id]!.name).toBe('Randonnée; "été"'); expect(stepsOf(r, t.id).map((e) => [e.text, e.done])).toEqual([['Comparer', true], ['Appeler', false]]);
    expect(writeCsv(sample())).toContain("\"'=1+1");
  });
  it('.csv relu après Excel (dates françaises, virgules)', () => { const b = readBackup('csv', strToU8('Tâche,Échéance,Terminée\r\n"Pain, complet",24/12/2026,VRAI\r\n')); expect(Object.values(b.state.tasks)[0]).toMatchObject({ title: 'Pain, complet', due: '2026-12-24', done: true, list_id: 'tasks' }); expect(parseCsv('a;b\n1;"x\ny"')).toEqual([['a', 'b'], ['1', 'x\ny']]); });
  it('.md garde le texte des notes', () => { const r = back(sample(), 'md', emptyState(), 'add'); expect(sorted(r.notes).map((x) => [x.title, x.body])).toEqual([['Curry', 'Oignon\n# pas un titre\n\\# déjà échappé\n\nLaisser mijoter'], ['Plombier', '']]); });
  it('refuse les fichiers abîmés ou étrangers', () => {
    expect(() => readBackup('todomana', strToU8('pas un zip'))).toThrow('abîmé'); expect(() => readBackup('todomana', zipSync({ 'a.txt': strToU8('x') }))).toThrow('ne vient pas');
    expect(() => readBackup('json', strToU8('{'))).toThrow('abîmé'); expect(() => readBackup('json', strToU8('{"a":1}'))).toThrow('ne vient pas'); expect(() => readBackup('json', strToU8('{"application":"Todo Mana","version":99}'))).toThrow('plus récente'); expect(() => readBackup('csv', strToU8('a;b\n1;2'))).toThrow('Tâche');
    const cut = writeBackup(sample(), 'todomana', FILES); expect(() => readBackup('todomana', cut.slice(0, cut.length / 2))).toThrow();
  });
  it('nettoie un JSON trafiqué', () => {
    const b = readBackup('json', strToU8(JSON.stringify({ application: 'Todo Mana', version: 1, taches: [{ id: '../../x', titre: 5, liste: 'absente', echeance: '2026-99-99', repetition: 'toujours' }, null, 3], pense_betes: [{ genre: 'list', cible: 'absente' }, { couleur: 'red;x', texte: 'ok' }] }))), t = Object.values(b.state.tasks);
    expect(t).toHaveLength(1); expect(t[0]).toMatchObject({ title: 'Tâche', list_id: 'tasks', due: null, repeat: null }); expect(t[0]!.id).not.toContain('/'); expect(Object.values(b.state.pins)).toMatchObject([{ color: '#FFD94A' }]); expect(() => checkOps(restoreOps(emptyState(), b, 'add'))).not.toThrow();
  });
  it('écrit un JSON lisible', () => { const j = JSON.parse(strFromU8(writeBackup(sample(), 'json', {}))); expect(j.taches[0]).toMatchObject({ titre: 'Pain complet', terminee: false }); expect(j.reglages).toBeUndefined(); });
});
