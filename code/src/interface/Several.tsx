/**
 * Plusieurs tâches, ou plusieurs étapes, choisies avec Ctrl + clic (Maj + clic : une suite), puis changées ensemble.
 * 2026-12-29 : aucun menu ni barre en plus. Les lignes choisies sont colorées ; le clic droit habituel et la touche Suppr agissent sur toutes.
 */
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { listName, setDay, toggleTask } from '../coeur/actions';
import { LEVELS } from '../coeur/categories';
import { DEFAULT_LIST, sorted, type Op, type StepRow, type TaskRow } from '../coeur/schema';
import { CategoryDialog } from './Categories';
import { Dialog } from './Dialog';
import { Icon } from './icons';
import { ContextMenu, type MenuItem } from './Menu';
import { current, run, runWithUndo, useApp } from './store';
import { askToss, toss } from './trash';
import { DayField } from './When';

export interface Several { ids: string[]; has: (id: string) => boolean; clear: () => void; /** Le prochain Maj + clic partira d'ici. */ from: (id: string) => void; /** À poser sur chaque ligne : Ctrl ou Maj + clic la choisit, au lieu de son effet habituel. */ line: (id: string) => { onMouseDownCapture: (e: MouseEvent) => void; onClickCapture: (e: MouseEvent) => void } }
/** « order » : les lignes visibles, de haut en bas. « seed » : celle qui était déjà ouverte compte comme choisie. */
export function useSeveral(order: string[], { seed, start, remove }: { seed?: string | null; /** Le choix commence. */ start?: () => void; /** Touche Suppr. */ remove: (ids: string[]) => void }): Several {
  const [all, setAll] = useState<string[]>([]), anchor = useRef<string | null>(null), ids = order.filter((id) => all.includes(id)), now = useRef({ ids, remove }); now.current = { ids, remove };
  const choose = (id: string, e: MouseEvent) => {
    const was = ids.length ? ids : seed && order.includes(seed) ? [seed] : [], a = order.indexOf(anchor.current ?? was[0] ?? id), b = order.indexOf(id);
    if (e.shiftKey && a >= 0) setAll([...new Set([...(e.ctrlKey ? was : []), ...order.slice(Math.min(a, b), Math.max(a, b) + 1)])]);
    else { anchor.current = id; setAll(was.includes(id) ? was.filter((x) => x !== id) : [...was, id]); }
    // À la souris, le clavier quitte la case où l'on écrivait : la touche Suppr s'adresse alors aux lignes choisies.
    if (e.detail && document.activeElement instanceof HTMLElement && document.activeElement !== document.body) document.activeElement.blur();
    start?.();
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const { ids, remove } = now.current; if (!ids.length || document.querySelector('.ask, .ctx, .when, select:open')) return;
      if (e.key === 'Escape') { e.preventDefault(); setAll([]); } else if (e.key === 'Delete' && !(e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable=true]')) { e.preventDefault(); remove(ids); }
    };
    window.addEventListener('keydown', key, true); return () => window.removeEventListener('keydown', key, true);
  }, []);
  /** Maj + clic dans un texte qu'on est en train d'écrire garde son sens : choisir des lettres. */
  const mine = (e: MouseEvent) => e.button === 0 && (e.ctrlKey || (e.shiftKey && document.activeElement !== e.target));
  return { ids, has: (id) => ids.includes(id), clear: () => setAll([]), from: (id) => { anchor.current = id; }, line: (id) => ({ onMouseDownCapture: (e) => { if (mine(e)) e.preventDefault(); }, onClickCapture: (e) => { if (!mine(e)) return; e.preventDefault(); e.stopPropagation(); choose(id, e); } }) };
}

const tasks = (n: number) => `${n} tâches`;
export function deleteTasks(ids: string[], after: () => void): void {
  const s = current(), all = ids.map((id) => s.tasks[id]).filter((t) => !!t); if (!all.length) return;
  askToss('task', all.map((t) => t.id), all.map((t) => t.title).join(', '), all.length > 1 ? `${all.length} tâches supprimées` : 'Tâche supprimée', { before: after });
}
export interface At { x: number; y: number }
/** Le menu se ferme avant d'agir. Une action qui ouvre une fenêtre la met à sa place ; sinon, tout s'en va. */
function useOpen<K extends string>(close: () => void) { const [open, setOpen] = useState<K | 'menu' | 'gone'>('menu'); useEffect(() => { if (open === 'gone') close(); }, [open]); return [open, setOpen] as const; }
/** Le clic droit sur plusieurs tâches. */
export function TasksMenu({ ids, at, close, clear }: { ids: string[]; at: At; close: () => void; clear: () => void }) {
  const { state, today } = useApp(), [open, setOpen] = useOpen<'due' | 'list' | 'cats'>(close), all = ids.map((id) => state.tasks[id]).filter((t): t is TaskRow => !!t), n = all.length, finished = all.every((t) => t.done), inDay = all.every((t) => t.my_day === today);
  const set = (v: Partial<TaskRow>) => run(all.map((t): Op => ({ table: 'tasks', id: t.id, set: v })));
  if (!n || open === 'gone') return null;
  if (open === 'cats') return <CategoryDialog table="tasks" ids={ids} close={close} />;
  if (open === 'due') return <DueDialog all={all} close={close} />;
  if (open === 'list') return <Dialog title={`Déplacer ${tasks(n)}`} close={close}><div className="box catl">{[{ id: DEFAULT_LIST, name: 'Tâches', emoji: '' }, ...sorted(state.lists)].map((l) => <button key={l.id} type="button" className="hov pickl" onClick={() => { close(); clear(); runWithUndo(all.map((t): Op => ({ table: 'tasks', id: t.id, set: { list_id: l.id } })), `${tasks(n)} dans « ${listName(state, l.id)} »`); }}>{l.emoji && <span aria-hidden="true">{l.emoji}</span>}{l.name}</button>)}</div>
    <div className="wrap" style={{ justifyContent: 'flex-end', marginTop: 18 }}><button type="button" className="btn line" onClick={close}>Annuler</button></div></Dialog>;
  const items: MenuItem[] = [
    { icon: finished ? 'undo' : 'done', label: finished ? 'Rouvrir' : 'Terminer', go: () => { clear(); runWithUndo(all.filter((t) => finished || !t.done).flatMap((t) => toggleTask(current(), t.id, today)), finished ? `${n} tâches rouvertes` : `${n} tâches terminées`); } },
    { icon: 'day', label: inDay ? 'Retirer de Ma journée' : 'Ajouter à Ma journée', go: () => set({ my_day: inDay ? null : today }) },
    { icon: 'plan', label: 'Échéance', go: () => setOpen('due') }, { icon: 'inbox', label: 'Déplacer vers une liste', go: () => setOpen('list') }, { icon: 'tag', label: 'Catégories', go: () => setOpen('cats') },
    { icon: 'flag', label: 'Criticité', go: () => {}, choices: LEVELS.map(([k, name]) => { const on = all.every((t) => t.level === k); return { name, on, go: () => set({ level: on ? null : k }) }; }) },
    { icon: 'trash', label: `Supprimer ${tasks(n)}`, red: true, go: () => deleteTasks(ids, clear) },
  ];
  return <ContextMenu label={tasks(n)} sign={<Icon n="all" size={18} />} x={at.x} y={at.y} items={items} close={() => setOpen('gone')} />;
}
function DueDialog({ all, close }: { all: TaskRow[]; close: () => void }) {
  const { today } = useApp(), same = all.every((t) => t.due === all[0]!.due) ? all[0]!.due ?? '' : '', [day, setDate] = useState(same), again = all.filter((t) => t.repeat).length;
  const go = (due: string | null) => { close(); runWithUndo(all.flatMap((t) => setDay(t, due)), due ? 'Échéance changée' : 'Échéance retirée'); };
  return <Dialog title={`Échéance de ${tasks(all.length)}`} close={close}><div className="sform rset"><div className="rl"><div className="wrap"><DayField label="Échéance" value={day} today={today} change={setDate} /></div></div>
    {again > 0 && <p className="mut">Une tâche répétée change de date pour cette fois seulement. Sans échéance, elle ne se répète plus.</p>}
    <div className="wrap" style={{ justifyContent: 'flex-end', gap: 8 }}><button type="button" className="btn line" onClick={close}>Annuler</button>{all.some((t) => t.due) && <button type="button" className="btn line" onClick={() => go(null)}>Retirer l’échéance</button>}<button type="button" className="btn" disabled={!day} onClick={() => go(day)}>Appliquer</button></div></div></Dialog>;
}

export function deleteSteps(ids: string[], after: () => void): void { after(); toss('step', ids, ids.length > 1 ? `${ids.length} étapes supprimées` : 'Étape supprimée'); }
/** Le clic droit sur plusieurs étapes. */
export function StepsMenu({ ids, at, close, clear }: { ids: string[]; at: At; close: () => void; clear: () => void }) {
  const { state } = useApp(), [open, setOpen] = useOpen<'cats'>(close), all = ids.map((id) => state.steps[id]).filter((e): e is StepRow => !!e), n = all.length, done = all.every((e) => e.done);
  if (!n || open === 'gone') return null;
  if (open === 'cats') return <CategoryDialog table="steps" ids={ids} close={close} />;
  return <ContextMenu label={`${n} étapes`} sign={<Icon n="all" size={18} />} x={at.x} y={at.y} close={() => setOpen('gone')} items={[
    { icon: done ? 'undo' : 'done', label: done ? 'Décocher' : 'Cocher', go: () => run(all.map((e): Op => ({ table: 'steps', id: e.id, set: { done: !done } }))) },
    { icon: 'tag', label: 'Catégories', go: () => setOpen('cats') }, { icon: 'trash', label: `Supprimer ${n} étapes`, red: true, go: () => deleteSteps(ids, clear) },
  ]} />;
}
