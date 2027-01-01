/** Fichiers fabriqués d'après la documentation et des lecteurs publics : aucun vrai export n'a encore été essayé. */
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { stepsOf } from '../../src/coeur/actions';
import { categoriesOf } from '../../src/coeur/categories';
import { BadFile, writeBackup, writeCsv } from '../../src/coeur/formats';
import { importOps, readForeign, ruled, spoken, type Source } from '../../src/coeur/importer';
import { applyOps, checkOps, DEFAULT_LIST, emptyState, stamp, type Op, type State } from '../../src/coeur/schema';

const NOW = new Date(2026, 11, 28, 12), file = (name: string, text: string): Source => ({ name, bytes: strToU8(text) });
const go = (s: State, ops: Op[]) => { checkOps(ops); return applyOps(s, stamp(s, ops)); };
const read = (...f: Source[]) => { const x = readForeign(f, NOW), s = go(emptyState(), importOps(emptyState(), x)); return { x, s, task: (t: string) => { const r = Object.values(s.tasks).find((k) => k.title === t); if (!r) throw new Error(t + ' absente : ' + Object.values(s.tasks).map((k) => k.title).join()); return r; }, list: (n: string) => Object.values(s.lists).find((l) => l.name === n)!, labels: (r: { categories: string }) => categoriesOf(s, r).map((c) => c.name) }; };
const steps = (s: State, id: string) => stepsOf(s, id).map((e) => (e.done ? '[x] ' : '[ ] ') + e.text);

const TICK = `\ufeff"Date: 2026-12-20+0000"
"Version: 7.1"
"Status: \n0 Normal\n1 Completed\n2 Archived"
"Folder Name","List Name","Title","Kind","Tags","Content","Is Check list","Start Date","Due Date","Reminder","Repeat","Priority","Status","Created Time","Completed Time","Order","Timezone","Is All Day","Is Floating","Column Name","Column Order","View Mode","taskId","parentId"
"Maison","Courses","Farine","TEXT","cuisine, marché","Bio
si possible","N","2027-01-11T23:00:00+0000","2027-01-11T23:00:00+0000","","RRULE:FREQ=WEEKLY;BYDAY=MO,TH","5","0","2026-12-01T10:00:00+0000","","2","Europe/Berlin","true","false","À acheter",,"list","1",""
"Maison","Courses","Liste du marché","CHECKLIST","","▫Pommes
▪Poires","Y","","","","","0","0","2026-12-01T10:00:00+0000","","1","Europe/Berlin","","false",,,"list","2",""
"","Inbox","Vide-grenier","TEXT","","","N","","","","RRULE:FREQ=WEEKLY;INTERVAL=2","1","2","2026-12-01T10:00:00+0000","2026-12-02T10:00:00+0000","3","Europe/Berlin","","false",,,"list","3",""
"","Inbox","Tables","TEXT","","Deux grandes","N","","","","","0","1","","","1","Europe/Berlin","","false",,,"list","4","3"
"","Inbox","Chaises","TEXT","","","N","","","","","0","0","","","2","Europe/Berlin","","false",,,"list","5","4"
"","Inbox","Recette","NOTE","","Mélanger","N","","","","","0","0","","","9","Europe/Berlin","","false",,,"list","6",""
`;

describe('importer', () => {
  it('TickTick : dossiers, listes, étapes, priorité, dates et répétition', () => {
    const { x, s, task, list, labels } = read(file('TickTick-backup.csv', TICK)); expect(x.from).toBe('TickTick'); expect(x.info).toBe('3 tâches, 1 liste, 1 note');
    const f = task('Farine'), g = Object.values(s.list_groups)[0]!; expect(g.name).toBe('Maison'); expect(list('Courses').group_id).toBe(g.id);
    expect(f).toMatchObject({ list_id: list('Courses').id, star: false, level: 'haute', due: '2027-01-12', repeat: 'jours:1,4', done: false, created_at: '2026-12-01T10:00:00.000Z' }); expect(f.note).toBe('Bio\nsi possible\n\nSection : À acheter'); expect(labels(f)).toEqual(['cuisine', 'marché']); expect(new Set(Object.values(s.categories).map((c) => c.color)).size).toBe(2);
    expect(steps(s, task('Liste du marché').id)).toEqual(['[ ] Pommes', '[x] Poires']); expect(task('Liste du marché').position).toBeLessThan(f.position);
    const v = task('Vide-grenier'); expect(v).toMatchObject({ list_id: DEFAULT_LIST, done: true, done_at: '2026-12-02T10:00:00.000Z', level: 'basse', repeat: null }); expect(steps(s, v.id)).toEqual(['[x] Tables', '[ ] Chaises']); expect(v.note).toBe('Étape « Tables » : Deux grandes');
    expect(Object.values(s.notes).map((n) => [n.title, n.body])).toEqual([['Recette', 'Mélanger']]);
  });
  it('TickTick : une heure et un rappel', () => {
    const at = new Date(2027, 1, 3, 14, 30), iso = at.toISOString().slice(0, 19) + '+0000', row = `"List Name","Title","Status","Start Date","Due Date","Reminder","Is All Day","Timezone"\n"Courses","Appeler","0","${iso}","${iso}","-PT30M","false","Asia/Tokyo"\n"Courses","À l’heure","0","${iso}","${iso}","PT0S","false",""\n`;
    const { task } = read(file('a.csv', row)); expect(task('Appeler')).toMatchObject({ due: '2027-02-03', reminder: '2027-02-03T14:00' }); expect(task('À l’heure').reminder).toBe('2027-02-03T14:30');
  });
  it('Todoist : un fichier par projet, sections, sous-tâches, étiquettes et dates en toutes lettres', () => {
    const csv = (sep: string) => ['TYPE,CONTENT,DESCRIPTION,PRIORITY,INDENT,AUTHOR,RESPONSIBLE,DATE,DATE_LANG,TIMEZONE', 'task,Arroser @balcon,Le soir,1,1,Camille (1),,every monday,en,', 'task,Remplir l’arrosoir @balcon,,4,2,Camille (1),,,,', 'note,Demander à Paul,,,,Camille (1),,,,', ',,,,,,,,,', 'section,Verger,,,,,,,,', 'task,Tailler,,4,1,Camille (1),,15 mars 2027 à 9h30,fr,', 'task,Traiter,,3,1,Camille (1),,every 3 weeks,en,'].join('\n').replaceAll(',', sep);
    for (const sep of [',', ';']) {
      const { x, s, task, list, labels } = read(file('Jardin [2301234567].csv', csv(sep))); expect(x.from).toBe('Todoist'); expect(Object.keys(s.tasks)).toHaveLength(3); expect(list('Jardin')).toBeTruthy();
      expect(task('Arroser')).toMatchObject({ star: false, level: 'haute', repeat: 'jours:1', due: null, note: 'Le soir\n\nDemander à Paul' }); expect(labels(task('Arroser'))).toEqual(['balcon']); expect(labels(stepsOf(s, task('Arroser').id)[0]!)).toEqual(['balcon']); expect(steps(s, task('Arroser').id)).toEqual(['[ ] Remplir l’arrosoir']);
      expect(task('Tailler')).toMatchObject({ level: null, due: '2027-03-15', reminder: '2027-03-15T09:30', note: 'Section : Verger' }); expect(task('Traiter')).toMatchObject({ level: 'basse', repeat: 'semaine;n=3', note: 'Section : Verger' });
    }
  });
  it('Google Tasks et Google Keep, dans le même fichier compressé', () => {
    const tasks = { kind: 'tasks#taskLists', items: [{ kind: 'tasks#tasks', id: 'L', title: 'Mes tâches', items: [{ kind: 'tasks#task', id: 'a', title: 'Dentiste', notes: 'Apporter la carte', status: 'needsAction', due: '2027-01-05T00:00:00Z' }, { kind: 'tasks#task', id: 'b', parent: 'a', title: 'Appeler', status: 'completed' }, { kind: 'tasks#task', id: 'c', title: 'Jetée', deleted: true, status: 'needsAction' }] }, { kind: 'tasks#tasks', title: 'Travail', items: [{ id: 'd', title: 'Bilan', status: 'completed', completed: '2026-12-01T08:00:00Z' }] }] };
    const zip = zipSync({ 'Takeout/Tasks/Tasks.json': strToU8(JSON.stringify(tasks)), 'Takeout/Keep/Curry.json': strToU8(JSON.stringify({ title: 'Curry', textContent: 'Oignon\nCoco', isTrashed: false, isArchived: true, attachments: [{ filePath: 'x.jpg' }], createdTimestampUsec: 1700000000000000 })), 'Takeout/Keep/Valise.json': strToU8(JSON.stringify({ title: 'Valise', isTrashed: false, isPinned: true, listContent: [{ text: 'Maillot', isChecked: true }, { text: 'Lunettes', isChecked: false }], labels: [{ name: 'vacances' }] })), 'Takeout/Keep/Vieux.json': strToU8(JSON.stringify({ title: 'Vieux', textContent: 'x', isTrashed: true })), 'Takeout/Keep/Curry.html': strToU8('<p>') });
    const { x, s, task, list, labels } = read({ name: 'takeout.zip', bytes: zip }); expect(x.from).toBe('Google Tasks, Google Keep'); expect(x.missed.some((m) => m.includes('corbeille'))).toBe(true); expect(x.missed.some((m) => m.includes('images'))).toBe(true);
    expect(task('Dentiste')).toMatchObject({ list_id: DEFAULT_LIST, due: '2027-01-05', note: 'Apporter la carte' }); expect(steps(s, task('Dentiste').id)).toEqual(['[x] Appeler']); expect(task('Bilan')).toMatchObject({ list_id: list('Travail').id, done: true, done_at: '2026-12-01T08:00:00.000Z' });
    expect(steps(s, task('Valise').id)).toEqual(['[x] Maillot', '[ ] Lunettes']); expect(task('Valise')).toMatchObject({ star: true, list_id: list('Google Keep').id, note: '' }); expect(labels(task('Valise'))).toEqual(['vacances']); expect(Object.keys(s.tasks)).toHaveLength(3); expect(Object.values(s.notes).map((n) => [n.title, n.body])).toEqual([['Curry', 'Oignon\nCoco']]);
  });
  it('Trello : un tableau devient un groupe, ses colonnes des listes', () => {
    const due = new Date(2027, 0, 10, 18), board = { name: 'Vide-grenier', lists: [{ id: 'l2', name: 'Fait', pos: 2 }, { id: 'l1', name: 'À faire', pos: 1 }, { id: 'l3', name: 'Vieux', closed: true, pos: 3 }], cards: [{ id: 'c1', idList: 'l1', name: 'Affiches', desc: 'En couleur', pos: 1, due: due.toISOString(), dueReminder: 60, labels: [{ name: '', color: 'red' }], attachments: [{ name: 'plan', url: 'https://exemple.fr/plan.pdf' }] }, { id: 'c2', idList: 'l2', name: 'Salle', dueComplete: true, pos: 1 }, { id: 'c3', idList: 'l1', name: 'Archivée', closed: true }, { id: 'c4', idList: 'l3', name: 'Perdue' }], checklists: [{ idCard: 'c1', name: 'Imprimeur', pos: 2, checkItems: [{ name: 'Devis', state: 'incomplete', pos: 1 }] }, { idCard: 'c1', name: 'Texte', pos: 1, checkItems: [{ name: 'Date', state: 'complete', pos: 1 }] }] };
    const { x, s, task, list, labels } = read(file('board.json', JSON.stringify(board))); expect(x.from).toBe('Trello'); expect(Object.values(s.list_groups).map((g) => g.name)).toEqual(['Vide-grenier']); expect(Object.keys(s.lists)).toHaveLength(2);
    expect(task('Affiches')).toMatchObject({ list_id: list('À faire').id, due: '2027-01-10', reminder: '2027-01-10T17:00', note: 'En couleur\n\nHeure : 18:00\nPièces jointes :\nhttps://exemple.fr/plan.pdf' }); expect(labels(task('Affiches'))).toEqual(['Rouge']); expect(steps(s, task('Affiches').id)).toEqual(['[x] Texte : Date', '[ ] Imprimeur : Devis']); expect(task('Salle').done).toBe(true); expect(x.missed[0]).toBe('Les 2 cartes archivées de Trello ne sont pas reprises.');
  });
  it('un tableau quelconque : colonnes devinées, puis corrigées', () => {
    const f = file('taches.csv', 'Sujet;Projet;Date limite;Statut;Priorité;Remarques\nPeindre;Maison;05/01/2027;Terminé;Haute;Deux couches\nPoncer;Maison;un jour;En cours;Basse;\n'), { x, s, task, list } = read(f);
    expect(x.from).toBe('Tableau'); expect(x.table!.columns).toMatchObject({ title: 0, list: 1, due: 2, done: 3, star: -1, level: 4, note: 5, steps: -1 }); expect(task('Peindre')).toMatchObject({ list_id: list('Maison').id, due: '2027-01-05', done: true, level: 'haute', note: 'Deux couches' }); expect(task('Poncer')).toMatchObject({ due: null, done: false, level: 'basse', note: 'Échéance : un jour' }); expect(Object.keys(s.tasks)).toHaveLength(2);
    const y = readForeign([f], NOW, { ...x.table!.columns, title: 5, note: 0 }); expect(Object.values(y.backup.state.tasks).map((t) => [t.title, t.note])).toEqual([['Deux couches', 'Peindre']]);
    // Un tableau d'un vieil Excel, sans en-tête connu : la première colonne sert de nom.
    const old = new Uint8Array([...'Bidule,Truc\nCaf'].map((c) => c.charCodeAt(0)).concat(0xe9, 0x2c, 0x31)); expect(Object.values(readForeign([{ name: 'v.csv', bytes: old }], NOW).backup.state.tasks)[0]!.title).toBe('Café');
  });
  it('n’efface rien, retrouve les listes du même nom, et un deuxième import n’ajoute rien', () => {
    const mine = go(emptyState(), [{ table: 'list_groups', id: 'g', set: { name: 'maison', position: 1 } }, { table: 'lists', id: 'c', set: { name: 'Courses', color: 'menthe', group_id: 'g', position: 1 } }, { table: 'tasks', id: 't', set: { list_id: 'c', title: 'Sel', position: 1 } }]);
    const f = readForeign([file('t.csv', TICK)], NOW), s = go(mine, importOps(mine, f)); expect(s.tasks.t).toEqual(mine.tasks.t); expect(s.lists.c).toEqual(mine.lists.c); expect(Object.keys(s.lists)).toEqual(['c']); expect(Object.keys(s.list_groups)).toEqual(['g']); expect(Object.values(s.tasks).find((t) => t.title === 'Farine')!.list_id).toBe('c');
    expect(importOps(s, readForeign([file('t.csv', TICK)], NOW))).toEqual([]);
  });
  it('refuse en clair ce qui n’est pas un export', () => {
    const says = (f: Source) => { try { readForeign([f], NOW); } catch (e) { expect(e).toBeInstanceOf(BadFile); return (e as Error).message; } return ''; }, s = go(emptyState(), [{ table: 'tasks', id: 't', set: { list_id: DEFAULT_LIST, title: 'Sel', position: 1 } }]);
    expect(says(file('a.csv', writeCsv(s)))).toMatch('vient de Todo Mana'); expect(says({ name: 'a.json', bytes: writeBackup(s, 'json', {}) })).toMatch('vient de Todo Mana'); expect(says({ name: 'a.todomana', bytes: writeBackup(s, 'todomana', {}) })).toMatch('vient de Todo Mana');
    expect(says(file('a.json', '{"a":1}'))).toMatch('ne reconnaît pas'); expect(says(file('a.json', '{"a":'))).toMatch('abîmé'); expect(says(file('a.csv', ''))).toMatch('vide'); expect(says(file('a.pdf', '%PDF-1.4\nx'))).toMatch('ne reconnaît pas'); expect(says({ name: 'a.zip', bytes: new Uint8Array([0x50, 0x4b, 3, 4, 0]) })).toMatch('abîmé');
    const two = readForeign([file('a.json', '{"a":1}'), file('t.csv', TICK)], NOW); expect(two.missed).toContain('Un fichier n’a pas été reconnu.');
  });
});

describe('dates et répétitions des autres applications', () => {
  it('comprend le français et l’anglais, et rend « null » dans le doute', () => {
    const d = (v: string) => { const r = spoken(v, NOW); return r && [r.due, r.hour, r.repeat].filter(Boolean).join(' '); };
    expect(['2027-01-05', '2027-01-05 09:30', '2027-01-05T09:30:00Z', '5 janv. 2027', 'Jan 5 2027', 'January 5, 2027 at 9am', '1er février', 'mardi 5 janvier 2027 à 18h', 'mars 3 2027', '12 mai 2pm'].map(d)).toEqual(['2027-01-05', '2027-01-05 09:30', '2027-01-05 09:30', '2027-01-05', '2027-01-05', '2027-01-05 09:00', '2027-02-01', '2027-01-05 18:00', '2027-03-03', '2027-05-12 14:00']);
    expect(['every day', 'tous les jours à 8h', 'every weekday', 'every! week', 'chaque mois', 'every year', 'every mon, thu', 'tous les lundis et jeudis', 'every 3 days', 'every other week', 'tous les 2 mois à 8h'].map(d)).toEqual(['jour', '08:00 jour', 'ouvres', 'semaine', 'mois', 'an', 'jours:1,4', 'jours:1,4', 'jour;n=3', 'semaine;n=2', '08:00 mois;n=2']);
    for (const v of ['', 'every 0 days', 'every 15th', 'demain', 'un jour', '31 fév 2027', 'Jan 2027', '30/02/2027']) expect(spoken(v, NOW), v).toBeNull();
  });
  it('lit une règle d’agenda', () => {
    expect(['FREQ=DAILY;INTERVAL=1', 'RRULE:FREQ=WEEKLY', 'RRULE:FREQ=WEEKLY;BYDAY=SU,SA', 'FREQ=MONTHLY;BYMONTHDAY=12', 'FREQ=YEARLY'].map((r) => ruled(r)[0])).toEqual(['jour', 'semaine', 'jours:6,7', 'mois', 'an']);
    expect(['DAILY;INTERVAL=3', 'WEEKLY;INTERVAL=2;BYDAY=MO,TH;UNTIL=20270630T000000Z', 'WEEKLY;COUNT=4', 'MONTHLY;BYDAY=1MO', 'MONTHLY;BYDAY=-1FR', 'MONTHLY;BYDAY=TU;BYSETPOS=2', 'DAILY;BYDAY=MO,TU,WE,TH,FR', 'YEARLY;INTERVAL=2'].map((r) => ruled('RRULE:FREQ=' + r))).toEqual(['jour;n=3', 'semaine;n=2;jours=1,4;fin=2027-06-30', 'semaine;fois=4', 'mois;le=1,1', 'mois;le=-1,5', 'mois;le=2,2', 'ouvres', 'an;n=2'].map((r) => [r, ''])); expect(ruled('RRULE:FREQ=MONTHLY;BYMONTHDAY=-1')[1]).toBe('Répétition : RRULE:FREQ=MONTHLY;BYMONTHDAY=-1'); for (const v of ['MONTHLY;BYDAY=MO', 'MONTHLY;BYDAY=1MO,3MO', 'MONTHLY;BYMONTHDAY=1,15', 'YEARLY;BYDAY=1MO', 'HOURLY', 'WEEKLY;INTERVAL=200', 'WEEKLY;BYDAY=XX']) expect(ruled('RRULE:FREQ=' + v)).toEqual([null, 'Répétition : RRULE:FREQ=' + v]);
  });
});
