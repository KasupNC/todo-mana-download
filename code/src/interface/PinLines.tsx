/** Les lignes d'une liste ou d'une tâche épinglée : cocher, écrire, ajouter. Les mêmes sur le bureau et dans la page « Pense-bêtes ». */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { addTask, pinContent, stepsOf, toggleTask } from '../coeur/actions';
import { lastPosition, newId, type Op, type PinRow } from '../coeur/schema';
import { Check, Icon } from './icons';
import { run, useApp } from './store';

/** « title » : montrer le nom de la liste ou de la tâche au-dessus des lignes. Entrée passe toujours à la ligne à ajouter. */
export function PinLines({ p, title = true, desk }: { p: PinRow; title?: boolean; /** Sur le bureau : choisir le papier suffit pour écrire. */ desk?: boolean }) {
  const { state, settings: o, today } = useApp(), c = pinContent(state, p), task = p.kind === 'task' ? state.tasks[p.ref ?? ''] : undefined, list = p.kind === 'list', steps = task ? stepsOf(state, task.id) : [], fresh = useRef<HTMLInputElement>(null), can = list || !!task;
  const next = () => fresh.current?.focus();
  const add = (text: string) => run(list ? addTask(state, { list: p.ref!, title: text }, o.newFirst).ops : [{ table: 'steps', id: newId(), set: { task_id: task!.id, text, position: lastPosition(steps) } }]);
  // Le papier vient d'être choisi, et rien n'y est encore visé : on peut écrire tout de suite. La page ne bouge pas, pour que le clic tombe juste.
  useEffect(() => { if (!desk) return; const f = () => { if (document.activeElement === document.body) fresh.current?.focus({ preventScroll: true }); }; window.addEventListener('focus', f); return () => window.removeEventListener('focus', f); }, [desk]);
  return (<>
    {title && (task && steps.length ? <Line text={task.title} label="Titre de la tâche" strong next={next} save={(v) => run([{ table: 'tasks', id: task.id, set: { title: v } }])} /> : c.head && <strong>{c.head}</strong>)}
    {c.items.map((i) => <div key={i.id} className="li"><button type="button" aria-label={(i.done ? 'Rouvrir : ' : 'Terminer : ') + i.text} aria-pressed={i.done} onClick={() => run(i.kind === 'task' ? toggleTask(state, i.id, today) : [{ table: 'steps', id: i.id, set: { done: !i.done } }])}><Check on={i.done} size={18} plain /></button>
      <Line text={i.text} done={i.done} label={i.kind === 'task' ? 'Titre de la tâche' : 'Texte de l’étape'} next={next} save={(v) => run([{ table: i.kind === 'task' ? 'tasks' : 'steps', id: i.id, set: i.kind === 'task' ? { title: v } : { text: v } } as Op])} erase={i.kind === 'step' ? () => run([{ table: 'steps', id: i.id, set: null }]) : undefined} /></div>)}
    {can && <NewLine box={fresh} label={list ? 'Ajouter une tâche' : 'Ajouter une étape'} add={add} />}
    {desk && can && <div className="rest" onMouseDown={(e) => { e.preventDefault(); next(); }} />}
  </>);
}

/** Une ligne du papier : elle s'enregistre en la quittant ou avec Entrée. Vidée, une étape est retirée et une tâche retrouve son nom. */
function Line({ text, label, done, strong, save, erase, next }: { text: string; label: string; done?: boolean; strong?: boolean; save: (v: string) => void; erase?: () => void; next: () => void }) {
  const [draft, setDraft] = useState(text);
  useEffect(() => setDraft(text), [text]);
  const leave = () => { const v = draft.trim(); if (!v) { if (erase) erase(); else setDraft(text); } else if (v !== text) save(v); };
  return <textarea rows={1} aria-label={label} maxLength={2000} value={draft} className={strong ? 'pt' : undefined} style={done ? { textDecoration: 'line-through' } : undefined} onChange={(e) => setDraft(e.target.value.replace(/\n/g, ' '))} onBlur={leave} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); next(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setDraft(text); } }} />;
}
function NewLine({ box, label, add }: { box: RefObject<HTMLInputElement | null>; label: string; add: (text: string) => void }) {
  const [draft, setDraft] = useState(''), done = () => { const v = draft.trim(); if (v) { add(v); setDraft(''); setTimeout(() => { if (document.activeElement === box.current) box.current?.scrollIntoView({ block: 'nearest' }); }); } };
  return <div className="li new"><button type="button" aria-label={label} tabIndex={-1} onClick={() => { done(); box.current?.focus(); }}><Icon n="plus" size={17} w={2.2} /></button><input ref={box} aria-label={label} placeholder={label} maxLength={2000} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); done(); } }} /></div>;
}
