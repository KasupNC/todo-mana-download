import { clock, low } from '../langues/langue';
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { discard } from '../coeur/corbeille';
import { EVERY_MAX, listName, reminderFrom, ringStop, setDay, setEvery, stepsOf, WAITS } from '../coeur/actions';
import { LEVELS } from '../coeur/categories';
import { listPaper } from '../coeur/colors';
import { dayLabel, isoMinute, rhythm } from '../coeur/dates';
import { DEFAULT_LIST, lastPosition, newId, sorted, type StepRow, type TaskRow } from '../coeur/schema';
import { Attachments } from './Attachments';
import { CategoryDialog, Marks } from './Categories';
import { Check, Grip, Icon, IconButton } from './icons';
import { ContextMenu, type MenuItem } from './Menu';
import { Repeat } from './Repeat';
import { deleteSteps, StepsMenu, useSeveral, type At, type Several } from './Several';
import { useSort, type Sort } from './sort';
import { askToss } from './trash';
import { current, mana, run, runWithUndo, say, useApp } from './store';
import { pin } from './Tasks';
import { useAccent } from './theme';
import { Schedule } from './Schedule';
import { DayField, HourField } from './When';

export function Detail({ t, close, go, style, edge }: { t: TaskRow; close: () => void; go: (v: string) => void; style?: CSSProperties; /** Bord à glisser. */ edge?: ReactNode }) {
  const { state, settings, today } = useApp(), accent = useAccent(), [title, setTitle] = useState(t.title), [step, setStep] = useState(''), [cats, setCats] = useState(false), head = useRef<HTMLTextAreaElement>(null), fresh = useRef(false);
  useEffect(() => setTitle(t.title), [t.id, t.title]);
  const set = (x: Partial<Omit<TaskRow, 'id'>>) => run([{ table: 'tasks', id: t.id, set: x }]);
  const inDay = t.my_day === today, rem = t.reminder ?? '', steps = stepsOf(state, t.id), sort = useSort('steps', steps.map((e) => ({ id: e.id, zone: t.id })));
  const date = (d: string) => { if (!d && t.repeat) runWithUndo(setDay(t, null), 'Sans échéance, la tâche ne se répète plus.'); else run(setDay(t, d || null, fresh.current)); };
  const [menu, setMenu] = useState<At | null>(null), many = useSeveral(steps.map((e) => e.id), { remove: (ids) => deleteSteps(ids, () => many.clear()) });
  const addStep = () => { const text = step.trim(); if (!text) return; run([{ table: 'steps', id: newId(), set: { task_id: t.id, text, position: lastPosition(steps) } }]); setStep(''); };
  return (
    <aside className="det" aria-label="Détail de la tâche" style={style}>{edge}
      <div className="top"><textarea ref={head} aria-label="Titre de la tâche" rows={1} value={title} maxLength={2000} onChange={(e) => { const v = e.target.value.replace(/\n/g, ' '); setTitle(v); if (v.trim()) set({ title: v }); }} onBlur={() => setTitle(t.title)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }} /><IconButton label="Renommer la tâche" n="pencil" size={18} onClick={() => { head.current?.focus(); head.current?.select(); }} /><IconButton label="Fermer le détail" n="close" size={18} onClick={close} /></div>
      <div className="in scr">
        <div className="box" style={{ padding: '4px 0' }} {...sort.area}>{steps.map((e) => <Step key={e.id} e={e} many={many} group={setMenu} sort={steps.length > 1 ? sort : undefined} />)}
          <div className="step"><button type="button" aria-label="Ajouter l’étape" onClick={addStep}><Icon n="plus" size={17} w={2.2} /></button><input aria-label="Nouvelle étape" placeholder="Ajouter une étape" value={step} maxLength={2000} style={{ height: 38 }} onChange={(e) => setStep(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addStep(); }} /></div></div>
        <button type="button" className={'wide' + (inDay ? ' on' : '')} aria-pressed={inDay} onClick={() => set({ my_day: inDay ? null : today })}><Icon n="day" size={18} w={1.9} />{inDay ? 'Dans Ma journée' : 'Ajouter à Ma journée'}</button>
        <div className="box opts">
          <Schedule t={t} today={today} date={date} fresh={fresh} />
          <div className="two"><div className="l"><span className="k">Rappel</span><DayField label="Jour du rappel" value={rem.slice(0, 10)} today={today} change={(d) => set({ reminder: reminderFrom(d, rem.slice(11), t.due, isoMinute()) })} />
            {rem && <button type="button" className="ib x hov" aria-label="Retirer le rappel" data-tip="Retirer le rappel" onClick={() => set({ reminder: null })}><Icon n="close" size={14} /></button>}</div>
            <div className="l"><span className="k" /><HourField label="Heure du rappel" value={rem.slice(11)} change={(h) => set({ reminder: reminderFrom(rem.slice(0, 10), h, t.due, isoMinute()) })} />{rem && <span style={{ width: 20 }} />}</div>
            {rem && <Again t={t} />}</div>
          {!t.done && <Repeat t={t} today={today} settle={() => { fresh.current = true; }} />}
          <label><span className="k">Liste</span><select value={state.lists[t.list_id] ? t.list_id : DEFAULT_LIST} onChange={(e) => { set({ list_id: e.target.value }); say(`Tâche déplacée dans « ${listName(state, e.target.value)} »`); }}><option value={DEFAULT_LIST}>Tâches</option>{sorted(state.lists).map((l) => <option key={l.id} value={l.id}>{(l.emoji ? l.emoji + ' ' : '') + l.name}</option>)}</select></label>
          <label><span className="k">Criticité</span><select value={t.level ?? ''} onChange={(e) => set({ level: e.target.value || null })}><option value="">Aucune</option>{LEVELS.map(([k, name]) => <option key={k} value={k}>{name}</option>)}</select></label>
          <div className="catr"><span className="k">Catégories</span><button type="button" className="hov" aria-haspopup="dialog" onClick={() => setCats(true)}>{t.categories ? 'Modifier' : 'Choisir'}</button>{t.categories && <Marks x={{ categories: t.categories }} />}</div>
        </div>
        {menu && many.ids.length > 1 && <StepsMenu key={menu.x + '-' + menu.y} ids={many.ids} at={menu} close={() => setMenu(null)} clear={() => { setMenu(null); many.clear(); }} />}
        {cats && <CategoryDialog table="tasks" ids={[t.id]} close={() => setCats(false)} />}
        <Attachments task={t.id} go={go} />
        <textarea className="note" aria-label="Note de la tâche" placeholder="Ajouter une note" value={t.note} onChange={(e) => set({ note: e.target.value })} />
      </div>
      <div className="foot"><IconButton label="Supprimer la tâche" n="trash" size={19} onClick={() => askToss('task', [t.id], t.title, 'Tâche supprimée', { before: close })} />{settings.usePins && <button type="button" className="btn" style={{ fontSize: 14, padding: '0 14px' }} onClick={() => pin('task', t.id, listPaper(state.lists[t.list_id]?.color, accent))}>Épingler en pense-bête</button>}</div>
    </aside>
  );
}

/** Le rappel revient tant qu'on ne répond pas : le rythme choisi et, si elle est en train de revenir, son arrêt. */
function Again({ t }: { t: TaskRow }) {
  const { state, settings, today } = useApp(), a = state.alarms[t.id], every = a?.every ?? 0, [free, setFree] = useState(every > 0 && !WAITS.includes(every)), [typed, setTyped] = useState(String(every || 3));
  const pick = (v: string) => { setFree(v === 'autre'); if (v === 'autre') setTyped(String(every || 3)); run(setEvery(state, t.id, v === 'autre' ? every || 3 : Number(v))); };
  const type = (v: string) => { setTyped(v); const n = Math.round(Number(v)); if (n >= 1 && n <= EVERY_MAX) run(setEvery(state, t.id, n)); };
  return (
    <div className="again"><label htmlFor="again">Rappeler</label>
      <select id="again" value={free ? 'autre' : String(every)} onChange={(e) => pick(e.target.value)}><option value="0">Une seule fois</option>{WAITS.map((n) => <option key={n} value={n}>{rhythm(n).replace(/^./, (c) => c.toUpperCase())}</option>)}<option value="autre">Autre durée</option></select>
      {free && <label className="row" style={{ gap: 8, marginTop: 6, fontWeight: 400 }}>Toutes les<input type="number" min={1} max={EVERY_MAX} aria-label="Minutes entre deux notifications" value={typed} style={{ flex: 'none', width: 70 }} onChange={(e) => type(e.target.value)} onBlur={() => setTyped(String(state.alarms[t.id]?.every || 3))} />minutes</label>}
      {every > 0 && !settings.notify && <p className="mut">Les rappels sont coupés dans Paramètres.</p>}
      {a?.next && !t.done && <div className="ringing" role="status"><Icon n="bell" size={18} /><span className="grow">Revient {a.next.slice(0, 10) === today ? '' : low(dayLabel(a.next.slice(0, 10), today)) + ' '}à {clock(a.next.slice(11))}</span><button type="button" className="btn" onClick={() => run(ringStop(state, t.id))}>Arrêter</button></div>}
    </div>
  );
}

function Step({ e, sort, many, group }: { e: StepRow; many: Several; /** Clic droit sur plusieurs étapes choisies. */ group: (at: At) => void; /** Absent : elle est seule. */ sort?: Sort }) {
  const [text, setText] = useState(e.text), [menu, setMenu] = useState<{ x: number; y: number; typing: boolean } | null>(null), [cats, setCats] = useState(false), box = useRef<HTMLTextAreaElement>(null), del = () => run(discard(current(), 'step', [e.id]));
  useEffect(() => setText(e.text), [e.text]);
  // Les catégories d'une étape ne s'ouvrent que par un clic droit (2026-12-28). Un texte sélectionné garde son menu « Couper, Copier, Coller ».
  const open = (x: MouseEvent) => {
    if (many.has(e.id) && many.ids.length > 1) { x.preventDefault(); group({ x: x.clientX, y: x.clientY }); return; }
    many.clear();
    const t = box.current!, typing = document.activeElement === t; if (x.target === t && typing && t.selectionStart !== t.selectionEnd) return;
    x.preventDefault(); const b = x.currentTarget.getBoundingClientRect(), hand = !x.clientX && !x.clientY; setMenu({ x: hand ? b.left + 40 : x.clientX, y: hand ? b.bottom : x.clientY, typing });
  };
  const items: MenuItem[] = [{ icon: 'tag', label: 'Catégories', go: () => setCats(true) }, ...(menu?.typing ? [{ icon: 'paste', label: 'Coller', go: () => { box.current?.focus(); mana.edit('paste'); } } as MenuItem] : []), { icon: 'trash', label: 'Supprimer l’étape', red: true, go: del }];
  return <div className={'step' + (many.has(e.id) ? ' many' : '') + (sort?.look(e.id) ?? '')} {...many.line(e.id)} {...sort?.spot(e.id)} onContextMenu={open} onMouseDown={(x) => { if (x.button === 2 && document.activeElement !== box.current) x.preventDefault(); }}><button type="button" aria-label={(e.done ? 'Rouvrir : ' : 'Terminer : ') + e.text} aria-pressed={e.done} onClick={() => run([{ table: 'steps', id: e.id, set: { done: !e.done } }])}><Check on={e.done} size={18} /></button>
    <span className="grow stx"><textarea ref={box} rows={1} aria-label="Texte de l’étape" className={e.done ? 'struck' : ''} value={text} maxLength={2000} onFocus={() => { many.clear(); many.from(e.id); }} onChange={(x) => setText(x.target.value.replace(/\n/g, ' '))} onBlur={() => { const v = text.trim(); if (!v) del(); else if (v !== e.text) run([{ table: 'steps', id: e.id, set: { text: v } }]); }} onKeyDown={(x) => { if (x.key === 'Enter') { x.preventDefault(); x.currentTarget.blur(); } }} /><Marks x={e} /></span>
    {sort && <button type="button" className="grip" aria-label={`Déplacer « ${e.text} », flèches du clavier`} data-tip="Glisser pour déplacer" onKeyDown={sort.nudge(e.id)} {...sort.handle(e.id)}><Grip /></button>}<IconButton className="s" label="Supprimer l’étape" n="close" size={13} onClick={del} />
    {menu && <ContextMenu key={menu.x + '-' + menu.y} label={e.text} sign={<Check on={e.done} size={18} />} x={menu.x} y={menu.y} items={items} close={() => setMenu(null)} />}{cats && <CategoryDialog table="steps" ids={[e.id]} close={() => setCats(false)} />}</div>;
}
