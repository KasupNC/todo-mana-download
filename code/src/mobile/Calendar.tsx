/** « Calendrier » sur le téléphone : une journée heure par heure, une semaine en liste, un mois à parcourir. Les calculs sont dans coeur/calendrier.ts, communs avec Windows. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { putAt } from '../coeur/actions';
import { isLate, itemsIn, monday, monthGrid, split, type Item, type Slot } from '../coeur/calendrier';
import { inkOn, listEdge, listPaper } from '../coeur/colors';
import { addDays, addMonths, fromIso, longDay, low, weekday } from '../coeur/dates';
import { abs, at, daysText, hm, hoursText, iso, lengthShort, lengthText, num, placeText, saved, shortDay } from '../coeur/horaire';
import type { TaskRow } from '../coeur/schema';
import { output } from '../interface/Print';
import { current, runWithUndo, useApp } from '../interface/store';
import { clock, dateText } from '../langues/langue';
import { words } from '../langues/mots';
import { go, useLook, type Place } from './nav';
import { Body, choose, Ck, Head, I, menu, T, useHold } from './parts';
import { fullName, openAdd, taskMenu, toggle } from './Tasks';

type View = 'day' | 'week' | 'month';
const VIEWS: [View, string][] = [['day', 'Jour'], ['week', 'Semaine'], ['month', 'Mois']];
const BEFORE: Record<View, string> = { day: 'Jour précédent', week: 'Semaine précédente', month: 'Mois précédent' }, AFTER: Record<View, string> = { day: 'Jour suivant', week: 'Semaine suivante', month: 'Mois suivant' };
/** Hauteur d'une heure. */
const H = 60;
/** « 09:00 », ou « 9 AM » : la colonne des heures est étroite. */
const short = (m: number) => clock(hm(m)).replace(':00 ', ' ');
const minute = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
/** La vue et le jour où l'on était, quand on revient d'une tâche. */
const kept = new WeakMap<Place, { view: View; day: string }>();
let last: View = 'day';

/** Le nom de la période, comme on le dirait. L'année seulement si ce n'est pas celle-ci. */
function period(view: View, day: string, today: string): string {
  if (view === 'day') return longDay(day, day.slice(0, 4) !== today.slice(0, 4));
  if (view === 'month') return T(dateText(fromIso(day), { month: 'long', year: 'numeric' }));
  const a = monday(day), part = (d: string): [number, string, number] => [Number(d.slice(8)), words().months[Number(d.slice(5, 7)) - 1]!, Number(d.slice(0, 4))]; return words().week7(part(a), part(addDays(a, 6)));
}
const order = (x: Item, y: Item) => Number(y.w.kind === 'band') - Number(x.w.kind === 'band') || (x.w.m0 ?? -1) - (y.w.m0 ?? -1) || Number(x.t.done) - Number(y.t.done) || x.t.position - y.t.position;
const on = (items: Item[], d: string) => items.filter((x) => x.w.a <= num(d) && x.w.b >= num(d)).sort(order);

export function CalendarPage({ place }: { place: Place }) {
  const { state, today } = useApp(), [now, setNow] = useState(() => kept.get(place) ?? { view: last, day: today }), { view, day } = now;
  const set = (x: Partial<typeof now>) => { const y = { ...now, ...x }; kept.set(place, y); last = y.view; setNow(y); }, move = (n: number) => set({ day: view === 'month' ? addMonths(day, n, fromIso(day).getDate()) : addDays(day, view === 'day' ? n : 7 * n) });
  // Un doigt qui glisse vers la gauche ou la droite change de période.
  const from = useRef<{ x: number; y: number } | null>(null), swipe = { onPointerDown: (e: PointerEvent) => { from.current = { x: e.clientX, y: e.clientY }; }, onPointerCancel: () => { from.current = null; }, onPointerUp: (e: PointerEvent) => { const f = from.current, dx = f ? e.clientX - f.x : 0; from.current = null; if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(e.clientY - f!.y)) move(dx < 0 ? 1 : -1); } };
  const grid = monthGrid(day.slice(0, 8) + '01'), a = view === 'day' ? num(monday(day)) : view === 'week' ? num(monday(day)) : grid.from, items = itemsIn(state.tasks, a, a + (view === 'month' ? grid.rows * 7 : 7) - 1, today), add = (d: string, h = '') => openAdd('cal', { d, h });
  const seek = () => choose({ title: 'Choisir une date', rows: [[today, 'Aujourd’hui']], now: day, pick: (d) => set({ day: d }), other: { label: 'Autre date', type: 'date', value: day, done: (d) => set({ day: d }) } });
  const mid = view === 'week' ? (today >= monday(day) && today <= addDays(monday(day), 6) ? today : monday(day)) : day;
  return (<>
    <Head place={place} sub="Calendrier" edit={<h1 className="per"><button type="button" onClick={seek}><span aria-live="polite">{period(view, day, today)}</span> <I n="down" size={18} w={2.4} /></button></h1>}
      acts={[{ label: 'Revenir à aujourd’hui', icon: 'plan', draw: <span className="tdy">{Number(today.slice(8))}</span>, go: () => set({ day: today }) }, { label: 'Ajouter une tâche', icon: 'plus', main: true, go: () => add(mid) }, { label: 'Plus d’actions', icon: 'more', go: () => menu('Calendrier', [{ icon: 'print', label: 'Imprimer ou enregistrer en PDF', go: () => void output({ what: 'cal', view, day, title: period(view, day, today) }) }, { icon: 'send', label: 'Exporter vers Outlook ou Google Agenda', go: () => go('backup', 'agenda') }, { icon: 'inbox', label: 'Importer un calendrier', go: () => go('backup', 'importer') }]) }]} />
    <div className="calbar"><button type="button" className="ib" aria-label={BEFORE[view]} onClick={() => move(-1)}><I n="left" /></button><div className="seg grow" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))' }} role="group" aria-label="Affichage du calendrier">{VIEWS.map(([k, name]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => set({ view: k })}>{name}</button>)}</div><button type="button" className="ib" aria-label={AFTER[view]} onClick={() => move(1)}><I n="right" /></button></div>
    {view === 'day' ? <div className="cald" {...swipe}><Week day={day} today={today} items={items} pick={(d) => set({ day: d })} /><Day key={day} day={day} today={today} items={on(items, day)} add={add} /></div>
      : view === 'week' ? <Body place={place} className="col"><div className="weeks" {...swipe}>{Array.from({ length: 7 }, (_, i) => iso(a + i)).map((d) => <Agenda key={d} d={d} today={today} items={on(items, d)} add={add} see={() => set({ view: 'day', day: d })} />)}</div></Body>
        : <Body place={place} className="col"><div {...swipe}><MonthGrid day={day} today={today} items={items} pick={(d) => set({ day: d })} /></div><Agenda d={day} today={today} items={on(items, day)} add={add} see={() => set({ view: 'day' })} /></Body>}
  </>);
}

/** Les sept jours de la semaine, au-dessus de la journée. Un point : il y a quelque chose ce jour-là. */
function Week({ day, today, items, pick }: { day: string; today: string; items: Item[]; pick: (d: string) => void }) {
  const a = num(monday(day));
  return <div className="days7" role="group" aria-label="Jours de la semaine">{Array.from({ length: 7 }, (_, i) => iso(a + i)).map((d) => <button key={d} type="button" aria-label={longDay(d)} aria-pressed={d === day} aria-current={d === today ? 'date' : undefined} onClick={() => pick(d)}><small>{words().letters[weekday(d) - 1]}</small><b>{Number(d.slice(8))}</b><i className={on(items, d).some((x) => !x.t.done) ? 'has' : ''} /></button>)}</div>;
}

/** Pour une tâche sur plusieurs jours : ses jours, avec leurs heures s'il y en a. */
function when({ w }: Item): string {
  const { s, e } = w.span ?? { s: null, e: null }; if (!s || w.kind === 'day') return '';
  return w.kind === 'time' ? `${hoursText(w.span!)} · ${lengthShort(w.len)}` : w.kind === 'open' ? clock(hm(w.m0!)) : s.h ? `${shortDay(s.d)}, ${clock(s.h)} à ${shortDay(e!.d)}, ${clock(e!.h)}` : daysText(w.b - w.a + 1);
}
function useColors(t: TaskRow): CSSProperties { const { state } = useApp(), { accent } = useLook(), c = state.lists[t.list_id]?.color, paper = listPaper(c, accent); return { '--pc': paper, '--pi': inkOn(paper), '--pe': listEdge(c, accent) } as CSSProperties; }
/** Une tâche dans une liste de jours. « next » : une prochaine fois, qui n'existe pas encore. */
function Line({ x, today }: { x: Item; today: string }) {
  const { state } = useApp(), { t, next } = x, late = isLate(x, today), hold = useHold(() => taskMenu(t, today)), meta = [when(x), next ? 'Prochaine fois' : late ? 'En retard' : '', fullName(state, t.list_id)].filter(Boolean).join(' · ');
  return <div className={'card task cline' + (next ? ' soft' : '')} style={useColors(t)} {...hold}>{next ? <span className="ib"><I n="loop" size={20} /></span> : <button type="button" className="ib" role="checkbox" aria-checked={t.done} aria-label={(t.done ? 'Remettre à faire : ' : 'Terminer : ') + t.title} onClick={() => toggle(t, today)}><Ck on={t.done} /></button>}
    <button type="button" className="t" onClick={() => go('task', t.id)}><span className={'n' + (t.done ? ' struck' : '')}>{t.title}</span><span className={'m' + (late ? ' late' : '')}>{meta}</span></button></div>;
}
function Agenda({ d, today, items, add, see }: { d: string; today: string; items: Item[]; add: (d: string) => void; see: () => void }) {
  const name = longDay(d);
  return <section className="agenda" aria-label={name}><div><h2><button type="button" className={d === today ? 'now' : ''} aria-label={`Voir le ${low(name)}`} onClick={see}>{name}</button></h2><button type="button" className="ib" aria-label={`Ajouter une tâche le ${low(name)}`} onClick={() => add(d)}><I n="plus" size={22} /></button></div>
    {items.length ? items.map((x) => <Line key={x.t.id + x.w.b} x={x} today={today} />) : <p className="mut small">Rien de prévu.</p>}</section>;
}

function MonthGrid({ day, today, items, pick }: { day: string; today: string; items: Item[]; pick: (d: string) => void }) {
  const { state } = useApp(), { accent } = useLook(), { from, rows } = monthGrid(day.slice(0, 8) + '01');
  return <div className="card mon"><div aria-hidden="true">{words().letters.map((l, i) => <span key={i}>{l}</span>)}</div><div>{Array.from({ length: rows * 7 }, (_, i) => iso(from + i)).map((d) => { const all = on(items, d); return (
    <button key={d} type="button" className={d.slice(0, 7) === day.slice(0, 7) ? '' : 'far'} aria-label={all.length ? `${longDay(d)}, ${all.length > 1 ? `${all.length} tâches` : '1 tâche'}` : longDay(d)} aria-pressed={d === day} aria-current={d === today ? 'date' : undefined} onClick={() => pick(d)}><b>{Number(d.slice(8))}</b>
      <span aria-hidden="true">{all.slice(0, 3).map((x) => <i key={x.t.id + x.w.b} className={x.t.done || x.next ? 'soft' : ''} style={{ background: listEdge(state.lists[x.t.list_id]?.color, accent) }} />)}</span></button>); })}</div></div>;
}

// ---------------------------------------------------------------- une journée, heure par heure

interface Grab { x: Item; el: HTMLElement; y: number; at: number; top: number; up: boolean; moved: boolean }
function Day({ day, today, items, add }: { day: string; today: string; items: Item[]; add: (d: string, h?: string) => void }) {
  const box = useRef<HTMLDivElement>(null), [now, setNow] = useState(minute), [lift, setLift] = useState<{ id: string; m0: number } | null>(null), g = useRef<Grab | null>(null), timer = useRef(0), frame = useRef(0), held = useRef(false), spot = useRef(0);
  useEffect(() => { const t = setInterval(() => setNow(minute()), 15000); return () => clearInterval(t); }, []);
  const free = items.filter((x) => x.w.m0 === undefined), timed = items.filter((x) => x.w.m0 !== undefined), early = Math.min(1440, ...timed.map((x) => x.w.m0!));
  // La grille s'ouvre sur la journée, ou sur la première tâche ; aujourd'hui, un peu avant maintenant.
  useLayoutEffect(() => { box.current!.scrollTop = (Math.max(0, Math.min(day === today ? Math.max(0, now - 60) : 450, early - 20)) / 60) * H; }, []);
  const stop = () => { clearTimeout(timer.current); cancelAnimationFrame(frame.current); g.current = null; setLift(null); };
  useEffect(() => stop, []);
  const follow = () => { const x = g.current; if (!x?.up || !x.moved) return; const { w } = x.x, m = w.m0! + ((x.at - x.y + box.current!.scrollTop - x.top) / H) * 60; spot.current = Math.max(0, Math.min(1425, 1440 - w.len, Math.round(m / 15) * 15)); setLift({ id: x.x.t.id, m0: spot.current }); };
  /** Près d'un bord, la grille avance toute seule. */
  const glide = () => { const x = g.current; if (!x?.up) return; const b = box.current!.getBoundingClientRect(), d = x.at < b.top + 60 ? -8 : x.at > b.bottom - 60 ? 8 : 0; if (d && x.moved) { box.current!.scrollTop += d; follow(); } frame.current = requestAnimationFrame(glide); };
  const still = useCallback((el: HTMLElement | null) => { if (!el) return; const f = (e: TouchEvent) => { if (g.current?.up) e.preventDefault(); }; el.addEventListener('touchmove', f, { passive: false }); return () => el.removeEventListener('touchmove', f); }, []);
  /** Un appui long soulève la tâche, le doigt la déplace. Relâchée sans avoir bougé, elle ouvre son menu. */
  const grab = (x: Item) => ({
    ref: still,
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      held.current = false; if (g.current) return stop(); if (e.button) return; const el = e.currentTarget, pointer = e.pointerId; g.current = { x, el, y: e.clientY, at: e.clientY, top: box.current!.scrollTop, up: false, moved: false };
      timer.current = window.setTimeout(() => { const y = g.current; if (!y) return; y.up = held.current = true; spot.current = x.w.m0!; setLift({ id: x.t.id, m0: x.w.m0! }); navigator.vibrate?.(12); try { el.setPointerCapture(pointer); } catch { /* le doigt vient de se lever */ } }, 380);
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const y = g.current; if (y?.el !== e.currentTarget) return; const far = Math.abs(e.clientY - y.y) > 8; y.at = e.clientY; if (!y.up) { if (far) stop(); return; }
      if (x.next || x.t.done) return; if (far && !y.moved) { y.moved = true; frame.current = requestAnimationFrame(glide); } follow();
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => {
      const y = g.current; if (y?.el !== e.currentTarget) return; const { up, moved } = y, m = spot.current; stop(); if (!up) return; e.stopPropagation(); setTimeout(() => { held.current = false; }, 350);
      if (!moved) { taskMenu(x.t, today); return; } const t = current().tasks[x.t.id]; if (!t || m === x.w.m0) return;
      const s = { d: day, h: hm(m) }, to = saved({ s, e: x.w.len ? at(abs(s) + x.w.len) : null }); runWithUndo(putAt(t, to), `Déplacée : ${placeText({ ...t, ...to })}.`);
    },
    onPointerCancel: stop, onLostPointerCapture: () => { if (g.current) stop(); }, onContextMenu: (e: MouseEvent) => e.preventDefault(), onClickCapture: (e: MouseEvent) => { if (held.current) { held.current = false; e.preventDefault(); e.stopPropagation(); } },
  });
  // Dans la page, les tâches gardent toujours le même ordre : un élément qu'on déplace dans le document perd le doigt qui le tient.
  const shown = timed.map((x) => (lift?.id === x.t.id && !x.next ? { ...x, w: { ...x.w, m0: lift.m0, m1: lift.m0 + (x.w.m1! - x.w.m0!) } } : x));
  return (<>
    {free.length > 0 && <div className="allday" aria-label="Journée" role="group">{free.map((x) => <Line key={x.t.id + x.w.b} x={x} today={today} />)}</div>}
    <div className="hours" ref={box}><div style={{ height: 24 * H }} onClick={(e) => { if ((e.target as Element).closest('.ev')) return; const y = e.clientY - e.currentTarget.getBoundingClientRect().top; add(day, hm(Math.max(0, Math.min(1380, Math.floor((y / H) * 2) * 30)))); }}>
      {Array.from({ length: 23 }, (_, i) => <span key={i} className="hr" style={{ top: (i + 1) * H - 9 }}>{short((i + 1) * 60)}</span>)}
      <div className="lanes">{split(shown, true).sort((a, b) => (a.t.id + a.w.b < b.t.id + b.w.b ? -1 : 1)).map((x) => <Block key={x.t.id + x.w.b} x={x} today={today} lifted={lift?.id === x.t.id && !x.next} drag={grab({ ...x, w: timed.find((y) => y.t.id === x.t.id && y.next === x.next)!.w })} style={{ top: (x.m0 / 60) * H + 1, height: (Math.max(30, Math.min(x.m1, 1440) - x.m0) / 60) * H - 2, left: `${x.left * 100}%`, width: `calc(${x.wide * 100}% - 4px)` }} />)}
        {day === today && <i className="nowl" style={{ top: (now / 60) * H }} />}</div></div></div></>);
}
function Block({ x, today, lifted, drag, style }: { x: Slot; today: string; lifted: boolean; drag: object; style: CSSProperties }) {
  const { state } = useApp(), { t, w, next } = x, long = w.len >= 45, meta: ReactNode = w.kind === 'time' ? `${hoursText({ s: { d: '', h: hm(w.m0!) }, e: { d: '', h: hm(w.m1!) } })} ${x.wide > 0.6 ? `· ${lengthText(w.len)}` : ''}` : `À ${clock(hm(w.m0!))}`;
  return <div className={'ev' + (t.done || next ? ' soft' : '') + (long ? '' : ' one') + (w.kind === 'open' ? ' free' : '') + (lifted ? ' lifted' : '')} style={{ ...useColors(t), ...style }} {...drag}>
    {next ? <span className="ib"><I n="loop" size={17} /></span> : <button type="button" className="ib" role="checkbox" aria-checked={t.done} aria-label={(t.done ? 'Remettre à faire : ' : 'Terminer : ') + t.title} onClick={() => toggle(t, today)}><Ck on={t.done} small /></button>}
    <button type="button" className="t" onClick={() => go('task', t.id)}><b className={t.done ? 'struck' : ''}>{isLate(x, today) && <I n="alert" size={15} w={2.2} />}{t.title}</b><small>{meta}{w.len >= 90 && <><br />{fullName(state, t.list_id)}</>}</small></button></div>;
}
