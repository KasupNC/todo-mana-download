/** Plusieurs tâches changées ensemble. Le mode commence par le menu d'une tâche, « Choisir plusieurs tâches » ; toucher une ligne la choisit, et la barre du bas agit sur toutes. */
import { useEffect, useState } from 'react';
import { listName, setDay, toggleTask } from '../coeur/actions';
import type { Op, State, TaskRow } from '../coeur/schema';
import { current, run, runWithUndo, useApp } from '../interface/store';
import { askToss } from '../interface/trash';
import { categoriesFor, levelFor } from './Categories';
import { setPicking } from './nav';
import { choose, I, menu, type Sign } from './parts';
import { chooseDue } from './Schedule';
import { lists } from './Tasks';

export interface Several { on: boolean; ids: string[]; has: (id: string) => boolean; flip: (id: string) => void; start: (id: string) => void; all: () => void; stop: () => void }
/** « order » : les tâches visibles. Une tâche qui quitte la page n'est plus choisie. */
export function useSeveral(order: string[]): Several {
  const [picked, set] = useState<string[] | null>(null), ids = order.filter((id) => picked?.includes(id)), on = picked !== null, stop = () => set(null);
  // « Retour » quitte d'abord ce mode.
  useEffect(() => { setPicking(on ? stop : null); return () => setPicking(null); }, [on]);
  return { on, ids, has: (id) => ids.includes(id), flip: (id) => set(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]), start: (id) => { set([id]); navigator.vibrate?.(12); }, all: () => set(ids.length === order.length ? [] : order), stop };
}
const tasks = (n: number) => (n > 1 ? `${n} tâches` : '1 tâche'), rows = (s: State, ids: string[]) => ids.map((id) => s.tasks[id]).filter((t): t is TaskRow => !!t);

export function PickHead({ s, total }: { s: Several; total: number }) {
  return <header className="head picking"><button type="button" className="ib" aria-label="Ne plus choisir" onClick={s.stop}><I n="close" /></button><div><h1 aria-live="polite">{s.ids.length ? tasks(s.ids.length) : 'Choisissez des tâches'}</h1></div><button type="button" className="btn alt" onClick={s.all}>{s.ids.length === total ? 'Tout retirer' : 'Tout choisir'}</button></header>;
}
export function PickBar({ s }: { s: Several }) {
  const { state, today } = useApp(), all = rows(state, s.ids), n = all.length, finished = n > 0 && all.every((t) => t.done), inDay = n > 0 && all.every((t) => t.my_day === today), same = (k: 'due' | 'list_id') => (n && all.every((t) => t[k] === all[0]![k]) ? all[0]![k] : null);
  const set = (v: Partial<TaskRow>, text: string) => runWithUndo(all.map((t): Op => ({ table: 'tasks', id: t.id, set: v })), text);
  const done = () => { s.stop(); runWithUndo(all.filter((t) => finished || !t.done).flatMap((t) => toggleTask(current(), t.id, today)), finished ? (n > 1 ? `${n} tâches rouvertes` : 'Tâche rouverte') : n > 1 ? `${n} tâches terminées` : 'Tâche terminée.'); };
  const due = () => chooseDue(same('due'), today, (d) => runWithUndo(rows(current(), s.ids).flatMap((t) => setDay(t, d)), d ? 'Échéance changée' : 'Échéance retirée'));
  const move = () => choose({ title: `Déplacer ${tasks(n)}`, rows: lists(state), now: same('list_id'), pick: (l) => { s.stop(); set({ list_id: l }, `${tasks(n)} dans « ${listName(current(), l)} »`); } });
  const drop = () => askToss('task', s.ids, all.map((t) => t.title).join(', '), n > 1 ? `${n} tâches supprimées` : 'Tâche supprimée', { before: s.stop });
  const more = () => menu(tasks(n), [{ icon: 'tag', label: 'Catégories', go: () => categoriesFor('tasks', s.ids) }, { icon: 'flag', label: 'Criticité', go: () => levelFor(all, (level) => run(s.ids.filter((id) => current().tasks[id]).map((id): Op => ({ table: 'tasks', id, set: { level } })))) }, { icon: 'trash', label: `Supprimer ${tasks(n)}`, red: true, go: drop }]);
  const act = (icon: Sign, label: string, go: () => void) => <button type="button" disabled={!n} onClick={go}><I n={icon} w={icon === 'more' ? 3 : 1.8} />{label}</button>;
  return <div className="many" role="toolbar" aria-label="Actions pour les tâches choisies">{act(finished ? 'undo' : 'done', finished ? 'Rouvrir' : 'Terminer', done)}{act('day', inDay ? 'Retirer' : 'Ma journée', () => set({ my_day: inDay ? null : today }, inDay ? 'Retirées de Ma journée' : 'Ajoutées à Ma journée'))}{act('plan', 'Échéance', due)}{act('inbox', 'Déplacer', move)}{act('more', 'Plus', more)}</div>;
}
