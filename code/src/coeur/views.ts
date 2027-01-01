/** Contenu des écrans de tâches : quelles tâches, dans quel ordre, sous quels titres. */
import { low, many } from '../langues/langue';
import { filesOf, listName, pinOn, stepsOf } from './actions';
import { addDays, dayLabel, isoDay, longDay, onDay, reminderLabel, repeatLabel, returnDay } from './dates';
import { hoursText, lastDay, spanOf } from './horaire';
import { DEFAULT_LIST, sorted, type NoteRow, type State, type TaskRow } from './schema';
import type { Settings } from './settings';

export interface TaskGroup { key: string; title: string; tasks: TaskRow[] }
export interface TaskView { title: string; subtitle: string; emoji: string; groups: TaskGroup[]; notes: NoteRow[]; empty: string; canAdd: boolean; showList: boolean }
export const SMART = ['day', 'star', 'plan', 'all', 'done'];

const plain = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’]/g, '\'').toLowerCase();
const count = (n: number) => n + (many(n) ? ' tâches à faire' : ' tâche à faire');

export function buildView(s: State, view: string, search: string, o: Settings, today: string): TaskView {
  const all = sorted(s.tasks), open = all.filter((t) => !t.done), q = plain(search.trim());
  const doneList = (a: TaskRow[]) => a.filter((t) => t.done).sort((x, y) => ((x.done_at ?? '') < (y.done_at ?? '') ? 1 : -1));
  const order = (a: TaskRow[]) => (o.starFirst ? [...a.filter((t) => t.star), ...a.filter((t) => !t.star)] : a);
  const lists = [{ id: DEFAULT_LIST, name: 'Tâches', emoji: '' }, ...sorted(s.lists)];
  const out = (v: Partial<TaskView>): TaskView => {
    const r = { title: '', subtitle: '', emoji: '', groups: [], notes: [], empty: '', canAdd: true, showList: true, ...v };
    r.groups = r.groups.filter((g) => g.tasks.length);
    return r;
  };
  if (q) {
    const words = q.split(/\s+/), hit = (...t: string[]) => { const x = plain(t.join(' ')); return words.every((w) => x.includes(w)); };
    const steps: Record<string, string> = {}, named = Object.fromEntries(Object.values(s.categories).map((c) => [c.id, c.name])), labels = (v: string) => v.split(',').map((c) => named[c] ?? '').join(' ');
    for (const e of Object.values(s.steps)) steps[e.task_id] = `${steps[e.task_id] ?? ''} ${e.text} ${labels(e.categories)}`;
    const found = all.filter((t) => hit(t.title, t.note, steps[t.id] ?? '', labels(t.categories), t.level ? 'criticité ' + t.level : ''));
    return out({ title: 'Résultats', subtitle: `« ${search.trim()} »`, canAdd: false, groups: [{ key: 'q', title: '', tasks: found.filter((t) => !t.done) }, { key: 'qd', title: 'Terminées', tasks: doneList(found) }], notes: o.useNotes ? sorted(s.notes).filter((n) => hit(n.title, n.body)) : [], empty: o.useNotes ? 'Aucune tâche et aucune note ne correspondent à cette recherche.' : 'Aucune tâche ne correspond à cette recherche.' });
  }
  if (view.startsWith('l:')) {
    const id = view.slice(2), mine = all.filter((t) => t.list_id === id), todo = mine.filter((t) => !t.done);
    return out({ title: listName(s, id), emoji: s.lists[id]?.emoji ?? '', subtitle: count(todo.length), showList: false, groups: [{ key: 'o', title: '', tasks: order(todo) }, { key: 'd' + id, title: 'Terminées', tasks: doneList(mine) }], empty: 'Cette liste est vide. Ajoutez une première tâche.' });
  }
  if (view === 'day') {
    const mine = all.filter((t) => t.my_day === today);
    return out({ title: 'Ma journée', subtitle: longDay(today), groups: [{ key: 'o', title: '', tasks: order(mine.filter((t) => !t.done)) }, { key: 'dday', title: 'Terminées', tasks: doneList(mine) }], empty: 'Rien de prévu. Ajoutez ce que vous voulez faire aujourd’hui.' });
  }
  if (view === 'star') return out({ title: 'Important', groups: [{ key: 'o', title: '', tasks: open.filter((t) => t.star) }], empty: 'Marquez une tâche d’une étoile pour la retrouver ici.' });
  if (view === 'plan') {
    const p = open.filter((t) => t.due).sort((a, b) => (a.due! < b.due! ? -1 : a.due! > b.due! ? 1 : 0)), tomorrow = addDays(today, 1);
    return out({ title: 'Planifié', groups: [
      { key: 'p0', title: 'En retard', tasks: p.filter((t) => t.due! < today) }, { key: 'p1', title: 'Aujourd’hui', tasks: p.filter((t) => t.due === today) },
      { key: 'p2', title: 'Demain', tasks: p.filter((t) => t.due === tomorrow) }, { key: 'p3', title: 'Plus tard', tasks: p.filter((t) => t.due! > tomorrow) }], empty: 'Les tâches qui ont une échéance apparaissent ici.' });
  }
  const label = (x: { name: string; emoji: string }) => (x.emoji ? x.emoji + ' ' : '') + x.name, known = new Set(lists.map((x) => x.id)), home = (t: TaskRow) => (known.has(t.list_id) ? t.list_id : DEFAULT_LIST);
  if (view === 'done') return out({ title: 'Effectuées', canAdd: false, groups: lists.map((x) => ({ key: 'f' + x.id, title: label(x), tasks: doneList(all.filter((t) => home(t) === x.id)) })), empty: 'Les tâches terminées apparaissent ici.' });
  return out({ title: 'Toutes', groups: lists.map((x) => ({ key: 'a' + x.id, title: label(x), tasks: order(open.filter((t) => home(t) === x.id)) })), empty: all.length ? 'Tout est fait.' : 'Aucune tâche pour le moment.' });
}

export function taskMeta(s: State, t: TaskRow, showList: boolean, today: string): { text: string; late: boolean } {
  const steps = stepsOf(s, t.id), files = filesOf(s, t.id).length, late = !!t.due && t.due < today && !t.done;
  // Terminée et sans échéance, une tâche répétée attend son prochain jour.
  const back = t.done && t.repeat && !t.due && t.done_at ? returnDay(isoDay(new Date(t.done_at)), t.repeat) : '';
  // L'heure, quand la tâche tient dans sa journée.
  const x = spanOf(t), hours = x && lastDay(x) === x.s.d ? hoursText(x) : '', day = t.due ? dayLabel(t.due, today) + (hours && ', ' + hours) : '';
  const parts = [showList && listName(s, t.list_id), steps.length > 0 && `${steps.filter((e) => e.done).length} sur ${steps.length}`,
    day && (late ? 'En retard, ' + low(day) : day), t.reminder && !t.done && reminderLabel(t.reminder, today), repeatLabel(t.repeat), back > today && 'Revient ' + onDay(back, today),
    files > 0 && (files > 1 ? files + ' fichiers' : '1 fichier'), t.note.trim() && 'Note'];
  return { text: parts.filter(Boolean).join('  ·  '), late };
}

export function counts(s: State, o: Settings, today: string): Record<string, number> {
  const open = Object.values(s.tasks).filter((t) => !t.done), n: Record<string, number> = {
    day: open.filter((t) => t.my_day === today).length, star: open.filter((t) => t.star).length, plan: open.filter((t) => t.due).length, all: open.length,
    done: o.doneCount ? Object.keys(s.tasks).length - open.length : 0, notes: Object.keys(s.notes).length, pins: Object.values(s.pins).filter((p) => pinOn(o, p)).length,
  };
  for (const t of open) n['l:' + t.list_id] = (n['l:' + t.list_id] ?? 0) + 1;
  return n;
}
