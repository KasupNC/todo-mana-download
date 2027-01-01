/** Les pages de tâches : une vue ou une liste, une tâche ouverte, et l'ajout rapide. */
import { useRef, useState, type CSSProperties } from 'react';
import { addTask, EVERY_MAX, listName, nextOf, ringStop, setEvery, stepsOf, toggleTask, WAITS } from '../coeur/actions';
import { categoriesOf, levelName } from '../coeur/categories';
import { listPaper, listSheet, type Accent } from '../coeur/colors';
import { addDays, dayLabel, inMinutes, isoMinute, low, onDay, rhythm } from '../coeur/dates';
import { abs, at, saved } from '../coeur/horaire';
import { DEFAULT_LIST, lastPosition, newId, sorted, type State, type StepRow, type TaskRow } from '../coeur/schema';
import type { Settings } from '../coeur/settings';
import { buildView, SMART, taskMeta } from '../coeur/views';
import { Marks } from '../interface/Categories';
import { backgroundOf, wallOf } from '../interface/fonds';
import { output } from '../interface/Print';
import { current, options, run, runWithUndo, save, say, useApp } from '../interface/store';
import { askToss, toss } from '../interface/trash';
import { clock } from '../langues/langue';
import { categoriesFor, chooseLevel } from './Categories';
import { Files } from './Files';
import { listMenu } from './Lists';
import { back, go, leave, openers, sheet, shut, shutAll, useLook, usePhone, type Place } from './nav';
import { askName, Body, choose, Ck, Fact, Grow, Head, I, menu, T, Text, useHold, useLine, type Act, type Sign } from './parts';
import { homeSign, pinTo } from './Pins';
import { phone } from './pont';
import { RepeatFacts } from './Repeat';
import { chooseDue, moment, ScheduleFacts } from './Schedule';
import { PickBar, PickHead, useSeveral, type Several } from './Several';
import { useSort, type Sort } from './sort';

/** Fond et couleur d'écriture d'une page de tâches : l'image choisie, la couleur de la liste, ou le fond de l'application. */
export function lookOf(view: string, s: State, accent: Accent, dark: boolean): { style: CSSProperties; white: boolean; plain: boolean } {
  const list = view.startsWith('l:') ? s.lists[view.slice(2)] : undefined, wall = SMART.includes(view) || view.startsWith('l:') ? wallOf(backgroundOf(view)) : null;
  if (!wall) return { style: { background: list ? listSheet(list.color, accent, dark) : 'var(--sheet)' }, white: dark, plain: !list };
  const white = dark || wall.tone === 'd', veil = dark ? 'linear-gradient(rgba(14,12,24,.62),rgba(14,12,24,.5))' : white ? 'linear-gradient(rgba(10,8,30,.42),rgba(10,8,30,0) 45%)' : 'linear-gradient(rgba(255,255,255,.5),rgba(255,255,255,0) 40%)';
  return { style: { background: `${veil}, ${wall.url} ${wall.pos} / cover no-repeat`, color: white ? '#FFFFFF' : '#1E1A36' }, white, plain: false };
}
export const fullName = (s: State, id: string): string => (s.lists[id]?.emoji ? s.lists[id]!.emoji + ' ' : '') + listName(s, id);
export const lists = (s: State) => [DEFAULT_LIST, ...sorted(s.lists).map((l) => l.id)].map((id) => [id, fullName(s, id)] as const);
export function toggle(t: TaskRow, today: string): void {
  const ops = toggleTask(current(), t.id, today), next = t.repeat ? nextOf(t, today) : null;
  if (t.done) run(ops); else runWithUndo(ops, next ? `Tâche terminée. La prochaine est prévue ${onDay(next, today)}.` : t.repeat && t.due ? 'Tâche terminée. C’était la dernière fois.' : 'Tâche terminée.');
}
export function Star({ t }: { t: TaskRow }) { return <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill={t.star ? 'var(--star)' : 'none'} stroke={t.star ? 'var(--staredge)' : 'currentColor'} strokeWidth="1.8" strokeLinejoin="round"><path d="M12 3.3l2.7 5.5 6 .9-4.35 4.25 1 6L12 17.1l-5.4 2.85 1-6L3.3 9.7l6-.9z" /></svg>; }
const starred = (t: TaskRow) => run([{ table: 'tasks', id: t.id, set: { star: !t.star } }]);

/** Le menu du clic droit sur Windows : un appui long ici. */
export function taskMenu(t: TaskRow, today: string, sort?: Sort, several?: Several): void {
  const inDay = t.my_day === today, set = (x: Partial<Omit<TaskRow, 'id'>>) => { if (current().tasks[t.id]) run([{ table: 'tasks', id: t.id, set: x }]); }, up = sort?.step(t.id, -1), down = sort?.step(t.id, 1);
  menu(t.title, [
    { icon: 'pencil', label: 'Renommer', go: () => askName({ title: 'Renommer la tâche', yes: 'Renommer', value: t.title, done: (title) => set({ title }) }) },
    { icon: 'day', label: inDay ? 'Retirer de Ma journée' : 'Ajouter à Ma journée', go: () => set({ my_day: inDay ? null : today }) },
    { icon: 'tag', label: 'Catégories', go: () => categoriesFor('tasks', t.id) }, { icon: 'flag', label: 'Criticité', go: () => chooseLevel(current().tasks[t.id] ?? t) },
    !!up && { icon: 'raise', label: 'Monter', go: up }, !!down && { icon: 'lower', label: 'Descendre', go: down }, !!several && { icon: 'pick', label: 'Choisir plusieurs tâches', go: () => several.start(t.id) },
    { icon: 'trash', label: 'Supprimer la tâche', red: true, go: () => askToss('task', [t.id], t.title, 'Tâche supprimée') },
  ]);
}
/** « sort » absent : cette ligne ne se déplace pas, l'appui long ouvre seulement son menu. « several » : la page permet d'en choisir plusieurs. */
export function TaskCard({ t, showList, sort, several }: { t: TaskRow; showList: boolean; sort?: Sort; several?: Several }) {
  const { state, today } = useApp(), m = taskMeta(state, t, showList, today), open = () => taskMenu(t, today, sort, several), hold = useHold(open), text = <><span className={'n' + (t.done ? ' struck' : '')}>{t.title}</span>{m.text && <span className={'m' + (m.late ? ' late' : '')}>{m.text}</span>}<Marks x={t} /></>;
  if (several?.on) return <button type="button" className={'card task choice' + (several.has(t.id) ? ' chosen' : '')} data-task={t.id} role="checkbox" aria-checked={several.has(t.id)} onClick={() => several.flip(t.id)}><span className="ib"><span className={'tick' + (several.has(t.id) ? ' on' : '')}>{several.has(t.id) && <I n="check" size={17} w={3} />}</span></span><span className="t">{text}</span></button>;
  return (
    <div className={'card task' + (sort?.look(t.id) ?? '')} data-task={t.id} {...(sort ? { 'data-sort': t.id, ref: sort.still, ...sort.grab(t.id, open) } : hold)}><button type="button" className="ib" role="checkbox" aria-checked={t.done} aria-label={(t.done ? 'Remettre à faire : ' : 'Terminer : ') + t.title} onClick={() => toggle(t, today)}><Ck on={t.done} /></button>
      <button type="button" className="t" onClick={() => go('task', t.id)}>{text}</button>
      <button type="button" className="ib" aria-pressed={t.star} aria-label={(t.star ? 'Retirer de Important : ' : 'Ajouter à Important : ') + t.title} onClick={() => starred(t)}><Star t={t} /></button></div>
  );
}

/** Une vue toute faite n'a ni nom à changer, ni groupe : seulement son fond et sa feuille. */
export function viewMenu(view: string, title: string): void { menu(title, [{ icon: 'palette', label: 'Personnaliser', go: () => go('cz', view) }, { icon: 'print', label: 'Imprimer ou enregistrer en PDF', go: () => void output({ what: 'list', view, title }) }]); }
export function TasksPage({ place }: { place: Place }) {
  const { state, settings: o, today } = useApp(), { accent } = useLook(), view = place.view, id = view.startsWith('l:') ? view.slice(2) : null, own = id ? state.lists[id] : undefined, v = buildView(state, view, '', o, today);
  const shown = v.groups.filter((g) => !g.title || !o.shut[g.key]), several = useSeveral(shown.flatMap((g) => g.tasks.map((t) => t.id)));
  const acts: (Act | false)[] = [view === 'plan' && o.useCalendar && { label: 'Voir le calendrier', icon: 'cal', go: () => go('cal') }, !!own && o.usePins && { label: homeSign(state, 'list', own.id) === 'homeDone' ? 'Retirer la liste de l’écran d’accueil' : 'Poser la liste sur l’écran d’accueil', icon: homeSign(state, 'list', own.id), go: () => pinTo('list', own.id, listPaper(own.color, accent)) },
    { label: 'Plus d’actions', icon: 'more', go: () => (own ? listMenu(own.id) : viewMenu(view, v.title)) }];
  // « Terminées » se range par date de fin : on n'y change pas l'ordre. Une tâche ne se range qu'avec celles de sa zone, sinon elle reviendrait aussitôt à sa place.
  const loose = view === 'done' ? [] : v.groups.flatMap((g) => g.tasks.filter((t) => !t.done).map((t) => ({ id: t.id, zone: [g.key, view === 'plan' && t.due, o.starFirst && view !== 'plan' && t.star].join() }))), sort = useSort('tasks', loose), free = new Set(loose.map((x) => x.id)), by = (t: TaskRow) => (free.has(t.id) ? sort : undefined);
  return (<>
    {several.on ? <PickHead s={several} total={shown.reduce((n, g) => n + g.tasks.length, 0)} /> : <Head place={place} title={v.title} sub={v.subtitle} emoji={v.emoji} acts={acts} />}
    <Body place={place}>
      {!v.groups.length && <p className="card empty">{v.empty}</p>}
      {v.groups.map((g) => { const open = !g.title || !o.shut[g.key]; return (
        <section key={g.key} className="tasks" style={g.title ? { gap: 0 } : undefined}>{g.title && <h2 style={{ font: 'inherit' }}><button type="button" className="fold" aria-expanded={open} onClick={() => save('shut', { ...o.shut, [g.key]: open })}><I n={open ? 'down' : 'right'} size={20} /><span className="cut">{g.title}</span> <span className="mut">{g.tasks.length}</span></button></h2>}
          {open && (g.title ? <div className="tasks" style={{ margin: 0 }}>{g.tasks.map((t) => <TaskCard key={t.id} t={t} showList={v.showList && view !== 'all' && view !== 'done'} sort={by(t)} several={several} />)}</div> : g.tasks.map((t) => <TaskCard key={t.id} t={t} showList={v.showList} sort={by(t)} several={several} />))}</section>); })}
    </Body>
    {several.on ? <PickBar s={several} /> : v.canAdd && <div className="addbar"><button type="button" className="card" onClick={() => openAdd(view)}><I n="plus" w={2.4} /><span className="mut">Ajouter une tâche</span></button></div>}
  </>);
}

// ---------------------------------------------------------------- choisir une date, un rappel, un rythme

function chooseReminder(now: string | null, today: string, pick: (r: string | null) => void): void {
  const time = isoMinute(), hour = inMinutes(60), rows: [string, string, string?][] = [[hour, 'Dans une heure', clock(hour.slice(11))], ...(time < today + 'T18:00' ? [[today + 'T18:00', 'Ce soir', clock('18:00')] as [string, string, string]] : []), [addDays(today, 1) + 'T09:00', 'Demain matin', clock('09:00')], [addDays(today, 7) + 'T09:00', 'Dans une semaine', clock('09:00')], ['', 'Pas de rappel']];
  const done = (r: string | null) => { pick(r); if (r) void ready(r); };
  choose({ title: 'Rappel', rows, now: now ?? '', pick: (r) => done(r || null), other: { label: 'Autre moment', type: 'datetime-local', value: now ?? '', done: (v) => done(v.slice(0, 16)) } });
}
/** Un rappel ne sert à rien si Android ou la personne l'a coupé : on le dit au moment où elle en règle un. */
async function ready(r: string): Promise<void> {
  if (r <= isoMinute()) return say('Ce moment est déjà passé : ce rappel ne sonnera pas.');
  if (!options().notify) return say('Les rappels sont coupés dans Paramètres.');
  if (!phone.state.notifications && !(await phone.askNotifications())) say('Android ne montre pas vos rappels. Activez « Rappels » dans « Paramètres ».');
}
function chooseRhythm(every: number, pick: (n: number) => void): void {
  const rows = [[0, 'Une seule fois'] as const, ...WAITS.map((n) => [n, T(rhythm(n))] as const), ...(every && !WAITS.includes(every) ? [[every, T(rhythm(every))] as const] : [])];
  choose({ title: 'Répéter la notification', note: 'Elle revient tant que vous ne touchez pas « Arrêter ».', rows, now: every, pick, other: { label: 'Autre durée, en minutes', type: 'number', value: '', done: (v) => { const n = Math.round(Number(v)); if (n >= 1 && n <= EVERY_MAX) pick(n); else say(`Choisissez une durée entre 1 et ${EVERY_MAX} minutes.`); } } });
}

// ---------------------------------------------------------------- une tâche ouverte

export function TaskPage({ place }: { place: Place }) {
  const { state, settings: o, today } = useApp(), { accent } = useLook(), { notifications } = usePhone(), t = state.tasks[place.id];
  return t ? <Opened place={place} t={t} state={state} o={o} today={today} accent={accent} notifications={notifications} /> : <Gone place={place} what="Cette tâche n’existe plus." />;
}
function Opened({ place, t, state, o, today, accent, notifications }: { place: Place; t: TaskRow; state: State; o: Settings; today: string; accent: Accent; notifications: boolean }) {
  const alive = () => !!current().tasks[t.id], set = (x: Partial<Omit<TaskRow, 'id'>>) => { if (alive()) run([{ table: 'tasks', id: t.id, set: x }]); };
  const steps = stepsOf(state, t.id), inDay = t.my_day === today, alarm = state.alarms[t.id], every = alarm?.every ?? 0, list = state.lists[t.list_id] ? t.list_id : DEFAULT_LIST;
  const step = useLine((text) => { if (alive()) run([{ table: 'steps', id: newId(), set: { task_id: t.id, text, position: lastPosition(stepsOf(current(), t.id)) } }]); });
  const drop = () => askToss('task', [t.id], t.title, 'Tâche supprimée', { before: back });
  const sort = useSort('steps', steps.map((e) => ({ id: e.id, zone: t.id })));
  /** Le rythme vient d'être choisi dans cette page : une date changée juste après le règle encore. */
  const fresh = useRef(false), quiet = t.reminder && !t.done && (!o.notify || !notifications);
  return (<>
    <Head place={place} sub={fullName(state, list)} edit={<Grow label="Titre de la tâche" value={t.title} save={(title) => set({ title })} />} acts={[{ label: t.star ? 'Retirer de Important' : 'Ajouter à Important', icon: 'star', draw: <Star t={t} />, on: t.star, go: () => starred(t) }]} />
    <Body place={place} className="col" label="Détail de la tâche">
      <button type="button" className="row card" role="checkbox" aria-checked={t.done} onClick={() => toggle(t, today)}><Ck on={t.done} /><b>{t.done ? 'Terminée' : 'Marquer comme terminée'}</b></button>
      <section className="card" aria-label="Étapes">{steps.map((e) => <StepLine key={e.id} e={e} sort={sort} />)}
        <form className="step" onSubmit={(e) => { e.preventDefault(); step.done(); }}><span className="ib"><I n="plus" /></span><input aria-label="Ajouter une étape" placeholder="Ajouter une étape" value={step.value} maxLength={2000} enterKeyHint="done" onChange={(e) => step.set(e.target.value)} onBlur={step.done} />{step.value.trim() && <button className="add" onPointerDown={(e) => e.preventDefault()}>Ajouter</button>}</form></section>
      <button type="button" className="row card" aria-pressed={inDay} style={{ fontWeight: 700, ...(inDay ? { background: 'var(--acc)', color: 'var(--accink)' } : {}) }} onClick={() => set({ my_day: inDay ? null : today })}><I n="day" />{inDay ? 'Dans Ma journée' : 'Ajouter à Ma journée'}</button>
      <section className="card" aria-label="Dates et rangement">
        <Fact icon="bell" label="Rappel" value={t.reminder ? moment(t.reminder, today) : ''} none="Aucun" go={() => chooseReminder(t.reminder, today, (reminder) => set({ reminder }))} clear={() => set({ reminder: null })} />
        {quiet && <div className="sub late"><span className="grow">{o.notify ? 'Android ne montre pas les notifications de Todo Mana.' : 'Les rappels sont coupés dans Paramètres.'}</span><button type="button" className="btn alt" onClick={() => go('part', 'tasks')}>Régler</button></div>}
        {t.reminder && <Fact icon="undo" label="Répéter la notification" value={every ? T(rhythm(every)) : ''} none="Une seule fois" go={() => chooseRhythm(every, (n) => { if (alive()) run(setEvery(current(), t.id, n)); })} />}
        {alarm?.next && !t.done && <div className="sub" role="status"><span className="grow">{alarm.next.slice(0, 10) === today ? `Revient à ${clock(alarm.next.slice(11))}` : `Revient ${low(dayLabel(alarm.next.slice(0, 10), today))} à ${clock(alarm.next.slice(11))}`}</span><button type="button" className="btn" onClick={() => run(ringStop(current(), t.id))}>Arrêter</button></div>}
        <ScheduleFacts t={t} today={today} fresh={() => fresh.current} />
        <RepeatFacts t={t} today={today} settle={() => { fresh.current = true; }} />
        <Fact icon="flag" label="Criticité" value={levelName(t.level)} none="Aucune" go={() => chooseLevel(t)} clear={() => set({ level: null })} />
        <Fact icon="tag" label="Catégories" value={categoriesOf(state, t).length > 0 && <Marks x={{ categories: t.categories }} />} none="Aucune" go={() => categoriesFor('tasks', t.id)} />
        <Fact icon="all" label="Liste" value={fullName(state, list)} none="" go={() => choose({ title: 'Liste', rows: lists(state), now: list, pick: (l) => { set({ list_id: l }); say(`Tâche déplacée dans « ${listName(current(), l)} »`); } })} />
      </section>
      <Files owner={t.id} off="Retirer de la tâche" />
      <Text area label="Note de la tâche" placeholder="Ajouter une note" grow className="card area" value={t.note} save={(note) => set({ note })} />
    </Body>
    <div className="foot"><button type="button" className="ib" aria-label="Supprimer la tâche" onClick={drop}><I n="trash" /></button>{o.usePins && <button type="button" className="btn grow" onClick={() => pinTo('task', t.id, listPaper(state.lists[t.list_id]?.color, accent))}><I n={homeSign(state, 'task', t.id)} />{homeSign(state, 'task', t.id) === 'homeDone' ? 'Retirer de l’écran d’accueil' : 'Poser sur l’écran d’accueil'}</button>}</div>
  </>);
}
/** Une étape. Son menu, à droite, se déplace aussi avec le doigt. Un appui long sur la case l'ouvre de même ; le texte garde l'appui long d'Android, qui sélectionne. */
function StepLine({ e, sort }: { e: StepRow; sort: Sort }) {
  const drop = () => toss('step', [e.id], 'Étape supprimée'), up = sort.step(e.id, -1), down = sort.step(e.id, 1);
  // Les catégories d'une étape ne sont que dans son menu, comme par le clic droit de Windows (2026-12-28).
  const open = () => menu(e.text, [{ icon: 'tag', label: 'Catégories', go: () => categoriesFor('steps', e.id) }, !!up && { icon: 'raise', label: 'Monter', go: up }, !!down && { icon: 'lower', label: 'Descendre', go: down }, { icon: 'trash', label: 'Supprimer l’étape', red: true, go: drop }]), hold = useHold(open);
  return (
    <div className={'step' + sort.look(e.id)} data-sort={e.id}><button type="button" className="ib" role="checkbox" aria-checked={e.done} aria-label={(e.done ? 'Remettre à faire : ' : 'Terminer : ') + e.text} onClick={() => run([{ table: 'steps', id: e.id, set: { done: !e.done } }])} {...hold}><Ck on={e.done} small /></button>
      <span className="grow stx"><Grow label="Texte de l’étape" className={e.done ? 'struck' : ''} value={e.text} save={(text) => { if (current().steps[e.id]) run([{ table: 'steps', id: e.id, set: { text } }]); }} /><Marks x={e} /></span>
      <button type="button" className="ib grip" aria-label={'Actions pour l’étape : ' + e.text} {...sort.grab(e.id, open, true)} onClick={open}><I n="more" w={3} /></button></div>
  );
}
/** La page de quelque chose qui vient d'être supprimé, ici ou sur un autre appareil. */
export function Gone({ place, what }: { place: Place; what: string }) { return <><Head place={place} title="" /><Body place={place} className="col"><p className="card empty">{what}</p><button type="button" className="btn alt" onClick={() => leave(place.n)}>Retour</button></Body></>; }

// ---------------------------------------------------------------- ajout rapide

/** « start » : le jour, et parfois l'heure, touchés dans le calendrier. */
export interface Start { d: string; h: string }
export function openAdd(view: string, start?: Start): void { shutAll(); sheet('Nouvelle tâche', <Add view={view} start={start} />); }
openers.add = openAdd;
function Add({ view, start }: { view: string; start?: Start }) {
  const { state, settings: o, today } = useApp(), [title, setTitle] = useState(''), [x, setX] = useState(() => ({ list: view.startsWith('l:') && state.lists[view.slice(2)] ? view.slice(2) : DEFAULT_LIST, due: start?.d ?? (view === 'plan' ? today : null), hour: start?.h ?? '', reminder: null as string | null, day: view === 'day', star: view === 'star' }));
  const set = (y: Partial<typeof x>) => setX((z) => ({ ...z, ...y }));
  const chip = (icon: Sign, label: string, on: boolean, act: () => void) => <button key={icon} type="button" aria-pressed={on} onClick={act}><I n={icon} size={20} /><span className="cut">{label}</span></button>;
  const send = () => {
    if (!title.trim()) return;
    // Une heure touchée dans le calendrier : la tâche dure une heure, comme sur Windows.
    const s = x.due && x.hour ? { d: x.due, h: x.hour } : null, when = s ? saved({ s, e: at(abs(s) + 60) }) : { due: x.due }, { id, ops } = addTask(current(), { list: x.list, title: title.trim(), my_day: x.day ? today : null, star: x.star, ...when }, o.newFirst);
    run(x.reminder ? [...ops, { table: 'tasks', id, set: { reminder: x.reminder } }] : ops); shut(); say(`Tâche ajoutée dans « ${listName(current(), x.list)} »`);
  };
  return (
    <form className="new" onSubmit={(e) => { e.preventDefault(); send(); }}><input autoFocus aria-label="Nouvelle tâche" placeholder="Que voulez-vous faire ?" value={title} maxLength={2000} enterKeyHint="done" onChange={(e) => setTitle(e.target.value)} />
      <div className="chips">{x.due && x.hour && chip('clock', moment(`${x.due}T${x.hour}`, today), true, () => set({ hour: '' }))}{chip('all', fullName(state, x.list), false, () => choose({ title: 'Liste', rows: lists(state), now: x.list, pick: (list) => set({ list }) }))}{chip('plan', x.due ? T(dayLabel(x.due, today)) : 'Échéance', !!x.due, () => chooseDue(x.due, today, (due) => set({ due })))}
        {chip('bell', x.reminder ? moment(x.reminder, today) : 'Rappel', !!x.reminder, () => chooseReminder(x.reminder, today, (reminder) => set({ reminder })))}{chip('day', 'Ma journée', x.day, () => set({ day: !x.day }))}{chip('star', 'Important', x.star, () => set({ star: !x.star }))}</div>
      <button className="btn high full" disabled={!title.trim()}>Ajouter</button></form>
  );
}
