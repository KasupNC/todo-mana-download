/** « Calendrier » (maquette validée le 2026-12-31) : les tâches qui ont une échéance ou un début, par jour, par semaine ou par mois. Les calculs sont dans coeur/calendrier.ts. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent as Press, type RefObject } from 'react';
import { addTask, putAt, stepsOf, toggleTask } from '../coeur/actions';
import { isLate, itemsIn, lanes, monday, monthGrid, split, whenOf, type Item, type When } from '../coeur/calendrier';
import { inkOn, listEdge, listPaper } from '../coeur/colors';
import { addDays, addMonths, fromIso, longDay, low, repeatLabel, weekday } from '../coeur/dates';
import { abs, at, daysText, hm, hoursText, iso, lengthShort, lengthText, mins, num, placeText, saved, shift, shortDay, spanOf, withLength, type Dated } from '../coeur/horaire';
import { DEFAULT_LIST, sorted, type TaskRow } from '../coeur/schema';
import { clock, dateText } from '../langues/langue';
import { words } from '../langues/mots';
import { Icon, IconButton } from './icons';
import { exportAgenda } from './Import';
import { ContextMenu } from './Menu';
import { PrintButtons } from './Print';
import { current, mana, options, run, runWithUndo, useApp } from './store';
import { toggled } from './Tasks';
import { useAccent } from './theme';
import { Month, Panel } from './When';

type View = 'day' | 'week' | 'month';
const VIEWS: [View, string][] = [['day', 'Jour'], ['week', 'Semaine'], ['month', 'Mois']];
const BEFORE: Record<View, string> = { day: 'Jour précédent', week: 'Semaine précédente', month: 'Mois précédent' }, AFTER: Record<View, string> = { day: 'Jour suivant', week: 'Semaine suivante', month: 'Mois suivant' };
/** Hauteur d'une heure. */
const H = 56;
const cap = (v: string) => v[0]!.toUpperCase() + v.slice(1), px = (n: number) => n + 'px';
/** « 09:00 », ou « 9 AM » : la colonne des heures est étroite. */
const short = (m: number) => clock(hm(m)).replace(':00 ', ' ');

/** Où est la souris : la colonne (ou le jour du mois), les minutes de la journée, et si elle est dans la ligne « Journée ». */
interface Spot { col: number; m: number; strip: boolean }
type Find = (e: { clientX: number; clientY: number }) => Spot;
/** La case où l'on ajoute une tâche. « h » vide : sans heure. « x », « y » : où ouvrir la petite fenêtre, ou « x2 », son bord droit s'il n'y a pas la place. */
interface Quick { d: string; h: string; x: number; x2: number; y: number }
/** Ce que les deux dessins de la page ont en commun. */
interface Ctx {
  items: (from: number, to: number) => Item[]; today: string; quick: Quick | null; title: string; now: number;
  sel: string | null; held: string | null; open: (id: string) => void; toggle: (t: TaskRow) => void; grab: (e: Press, x: Item, how: 'move' | 'size', find: Find, view: View) => void;
  add: (e: MouseEvent, q: Quick) => void; day: (d: string) => void;
}

/** La taille d'un élément, suivie quand la fenêtre ou le détail change. */
function useSize(el: RefObject<HTMLElement | null>, first: [number, number]): [number, number] {
  const [size, setSize] = useState(first);
  useLayoutEffect(() => { const look = () => { const e = el.current; if (e?.offsetWidth) setSize((s) => (s[0] === e.offsetWidth && s[1] === e.offsetHeight ? s : [e.offsetWidth, e.offsetHeight])); }, o = new ResizeObserver(look); look(); o.observe(el.current!); return () => o.disconnect(); }, [el]);
  return size;
}
const minute = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
function useNow(): number { const [n, setN] = useState(minute); useEffect(() => { const t = setInterval(() => setN(minute()), 15000); return () => clearInterval(t); }, []); return n; }

/** Le nom de la période, comme on le dirait. */
function period(view: View, day: string): string {
  if (view === 'day') return longDay(day, true);
  if (view === 'month') return cap(dateText(fromIso(day), { month: 'long', year: 'numeric' }));
  const a = monday(day), part = (d: string): [number, string, number] => [Number(d.slice(8)), words().months[Number(d.slice(5, 7)) - 1]!, Number(d.slice(0, 4))]; return words().week7(part(a), part(addDays(a, 6)));
}

export function CalendarPage({ sel, pick, go }: { sel: string | null; pick: (id: string | null) => void; go: (v: string) => void }) {
  const { state, today } = useApp(), now = useNow(), [view, setView] = useState<View>('week'), [day, setDay] = useState(today), [quick, setQuick] = useState<Quick | null>(null), [title, setTitle] = useState(''), [choosing, setChoosing] = useState(false), [swap, setSwap] = useState<{ x: number; y: number } | null>(null), [drag, setDrag] = useState<{ id: string; to: Dated } | null>(null);
  const what = useRef<HTMLSpanElement>(null), dropped = useRef(-1e3), busy = useRef(false), stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  const close = useCallback(() => setQuick(null), []), first = day.slice(0, 8) + '01', move = (n: number) => { setQuick(null); setDay(view === 'month' ? addMonths(first, n, 1) : addDays(day, view === 'day' ? n : 7 * n)); };
  // Pendant le geste, la tâche est déjà à sa nouvelle place, mais rien n'est enregistré.
  const items = (from: number, to: number) => {
    const all = itemsIn(state.tasks, from, to, today); if (!drag || !state.tasks[drag.id]) return all;
    const t = { ...state.tasks[drag.id]!, ...drag.to }, w = whenOf(t); return [...all.filter((x) => x.next || x.t.id !== drag.id), ...(w && w.a <= to && w.b >= from ? [{ t, w, next: false }] : [])];
  };
  /** Le clic qui finit un geste, ou qui ferme une petite fenêtre, ne fait rien d'autre. */
  const muted = () => performance.now() - dropped.current < 60 || busy.current;
  const grab: Ctx['grab'] = (e, x, how, find, v) => {
    if (e.button || x.next || x.t.done || (e.target as Element).closest('.ck')) return;
    if (how === 'size') e.stopPropagation();
    const { t, w } = x, from = find(e), x0 = e.clientX, y0 = e.clientY; let going = false, to: Dated | null = null;
    const move = (m: PointerEvent) => {
      if (!going && Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return;
      going = true; const p = find(m), days = p.col - from.col, near = (n: number, step: number, most: number) => Math.max(0, Math.min(most, Math.round(n / step) * step));
      const slide = (): Dated => (w.span ? saved(shift(w.span, days)) : { due: iso(w.b + days), start_at: null, end_at: null });
      if (how === 'size') to = saved(withLength(w.span!, Math.max(15, near(p.m, 15, 1440) - w.m0!)));
      else if (v === 'month' || w.kind === 'band' || (p.strip && w.kind === 'day')) to = slide();
      else if (p.strip) to = { due: iso(w.a + days), start_at: null, end_at: null };
      else if (w.kind === 'day') { const s = { d: iso(w.a + days), h: hm(near(p.m, 30, 1380)) }; to = saved({ s, e: at(abs(s) + 60) }); }
      else { const s = { d: iso(w.a + days), h: hm(near(w.m0! + p.m - from.m, 15, Math.min(1425, 1440 - w.len))) }; to = saved({ s, e: w.len ? at(abs(s) + w.len) : null }); }
      setDrag({ id: t.id, to });
    };
    const end = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', end); window.removeEventListener('keydown', key, true); stop.current = null; if (going) { dropped.current = performance.now(); setDrag(null); } };
    const up = () => {
      end(); const there = to, now = current().tasks[t.id]; if (!going || !there || !now) return;
      const after = { ...now, ...there }, x = spanOf(after), was = spanOf(now); if (now.due === after.due && JSON.stringify(x) === JSON.stringify(was)) return;
      runWithUndo(putAt(now, there), how === 'size' ? `Durée : ${lengthText(abs(x!.e!) - abs(x!.s))}.` : `Déplacée : ${placeText(after)}.`);
    };
    const key = (k: KeyboardEvent) => { if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); end(); } };
    stop.current?.(); stop.current = end; window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', end); window.addEventListener('keydown', key, true);
  };
  const ctx: Ctx = {
    items, today, quick, title, now, sel, held: drag?.id ?? null, grab,
    open: (id) => { if (!muted()) pick(sel === id ? null : id); },
    toggle: (t) => { const ops = toggleTask(current(), t.id, today), said = toggled(t, today); if (said) runWithUndo(ops, said); else run(ops); },
    add: (e, q) => { if (muted() || (e.target as Element).closest('.ev, button')) return; setTitle(''); setQuick(q); }, day: (d) => { if (muted()) return; setQuick(null); setDay(d); setView('day'); },
  };
  const plus = (e: MouseEvent) => { const b = e.currentTarget.getBoundingClientRect(), a = monday(day), d = view === 'day' ? day : view === 'week' ? (today >= a && today <= addDays(a, 6) ? today : a) : today.slice(0, 7) === day.slice(0, 7) ? today : first; setTitle(''); setQuick({ d, h: '', x: b.right - 320, x2: b.right, y: b.bottom + 8 }); };
  return (
    <main className="main caln" onPointerDownCapture={(e) => { busy.current = (!!quick || choosing) && !(e.target as Element).closest('.when'); }}>
      <div className="head"><div style={{ flex: '1 1 300px', minWidth: 0 }}><h1>Calendrier</h1>
        <div className="per"><IconButton className="s" label={BEFORE[view]} n="left" size={18} onClick={() => move(-1)} /><IconButton className="s" label={AFTER[view]} n="right" size={18} onClick={() => move(1)} />
          <span ref={what}><button type="button" className="what hov" aria-haspopup="dialog" data-tip="Choisir une date" onClick={() => setChoosing(!choosing)}><span aria-live="polite">{period(view, day)}</span><Icon n="down" size={15} w={2.4} /></button>
            {choosing && <Panel at={what} label="Choisir une date" className="cal" close={() => setChoosing(false)}><Month value={day} today={today} pick={(d) => { setChoosing(false); setDay(d); }} /></Panel>}</span></div></div>
        <div className="ctl"><button type="button" className="btn line" onClick={() => { setQuick(null); setDay(today); }}>Aujourd’hui</button>
          <div className="seg" role="group" aria-label="Affichage du calendrier">{VIEWS.map(([k, name]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => { setQuick(null); setView(k); }}>{name}</button>)}</div>
          <PrintButtons sheet={{ what: 'cal', view, day, title: period(view, day) }} className="ib card" />
          {mana.saveAgenda && <button type="button" className="ib card" aria-label="Échanger avec Outlook ou Google Agenda" data-tip="Échanger avec Outlook ou Google Agenda" aria-haspopup="menu" aria-expanded={!!swap} onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); setSwap({ x: b.left, y: b.bottom + 6 }); }}><Icon n="swap" size={20} /></button>}
          <button type="button" id="add" className="btn plus" aria-label="Ajouter une tâche" data-tip="Ajouter une tâche" onClick={plus}><Icon n="plus" size={20} w={2.2} /></button></div>
      </div>
      {swap && <ContextMenu label="Outlook et Google Agenda" sign={<Icon n="cal" size={18} />} x={swap.x} y={swap.y} close={() => setSwap(null)} items={[{ icon: 'send', label: 'Exporter mes tâches', go: () => void exportAgenda() }, { icon: 'inbox', label: 'Importer un calendrier', go: () => go('backup:importer') }]} />}
      <section className={'paper' + (drag ? ' moving' : '')} aria-label={period(view, day)}>{view === 'month' ? <MonthView first={first} c={ctx} /> : <Grid key={view} from={view === 'day' ? day : monday(day)} n={view === 'day' ? 1 : 7} c={ctx} />}</section>
      {quick && <QuickAdd key={quick.d + quick.h + quick.x} q={quick} title={title} setTitle={setTitle} close={close} />}
    </main>
  );
}

/** La petite fenêtre « Nouvelle tâche », à côté de la case choisie. */
function QuickAdd({ q, title, setTitle, close }: { q: Quick; title: string; setTitle: (v: string) => void; close: () => void }) {
  const { state } = useApp(), [list, setList] = useState(DEFAULT_LIST), box = useRef<HTMLDivElement>(null), s = { d: q.d, h: q.h }, place = q.h ? saved({ s, e: at(abs(s) + 60) }) : { due: q.d, start_at: null, end_at: null };
  useLayoutEffect(() => { const b = box.current!, w = b.offsetWidth; b.style.left = px(Math.max(8, q.x + w <= innerWidth - 8 ? q.x : Math.min(q.x2 - w, innerWidth - w - 8))); b.style.top = px(Math.max(8, Math.min(q.y, innerHeight - b.offsetHeight - 8))); b.querySelector('input')!.focus({ preventScroll: true }); }, [q]);
  useEffect(() => { const out = (e: Event) => { if (!box.current?.contains(e.target as Node)) close(); }; window.addEventListener('pointerdown', out, true); window.addEventListener('resize', close); return () => { window.removeEventListener('pointerdown', out, true); window.removeEventListener('resize', close); }; }, [close]);
  const add = () => { const v = title.trim(); if (!v) return; close(); runWithUndo(addTask(current(), { list: current().lists[list] ? list : DEFAULT_LIST, title: v, ...place }, options().newFirst).ops, `Tâche ajoutée : ${placeText(place)}.`); };
  return (
    <div ref={box} className="when quick" role="dialog" aria-label="Nouvelle tâche" onKeyDown={(e) => { if (e.key === 'Escape' && !box.current?.querySelector('select:open')) { e.preventDefault(); e.stopPropagation(); close(); document.getElementById('add')?.focus(); } }}>
      <input className="field" aria-label="Titre de la tâche" placeholder="Titre de la tâche" value={title} maxLength={2000} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} />
      <div className="qw"><Icon n="clock" size={18} /><span>{cap(placeText(place))}</span></div>
      <select aria-label="Liste" value={list} onChange={(e) => setList(e.target.value)}><option value={DEFAULT_LIST}>Tâches</option>{sorted(state.lists).map((l) => <option key={l.id} value={l.id}>{(l.emoji ? l.emoji + ' ' : '') + l.name}</option>)}</select>
      <button type="button" className="btn" disabled={!title.trim()} onClick={add}>Ajouter</button>
    </div>);
}

// ---------------------------------------------------------------- une tâche

const size = (w: When) => lengthShort(w.len);
/** Pour une bande : ses jours, avec leurs heures s'il y en a. */
const bandLong = (w: When) => { const { s, e } = w.span!; return s.h ? `${shortDay(s.d)}, ${clock(s.h)} à ${shortDay(e!.d)}, ${clock(e!.h)}` : daysText(w.b - w.a + 1); };
/** Le texte le plus complet qui tient dans la place. « room » : largeur, « high » : hauteur. */
function fit(w: When, room: number, high: number): string {
  if (w.kind === 'open') return clock(hm(w.m0!));
  const all = `${hoursText(w.span!)} · ${size(w)}`, mid = `${clock(hm(w.m0!))} · ${size(w)}`;
  return all.length * 5.5 < room ? all : high > 62 && hoursText(w.span!).length * 6 < room ? `${hoursText(w.span!)}\n${size(w)}` : mid.length * 5.5 < room ? mid : size(w);
}
function bandText({ t, w }: Item, room: number): string {
  const left = (room - t.title.length * 7) / 6, { s, e } = w.span!; if (!s.h) { const n = bandLong(w); return n.length < left ? n : ''; }
  return [`${bandLong(w)} · ${size(w)}`, `${clock(s.h)} à ${words().short[weekday(e!.d) - 1]} ${clock(e!.h)} · ${size(w)}`, size(w)].find((v) => v.length < left) ?? '';
}
/** « meta » : la ligne sous le titre, ou à sa droite. « find » : où est la souris, pour la déplacer. */
function Card({ x, look, style, meta, sizing, find, view, c }: { x: Item; look: string; style: CSSProperties; meta: string; sizing?: boolean; find: Find; view: View; c: Ctx }) {
  const { state } = useApp(), accent = useAccent(), { t, w, next } = x, l = state.lists[t.list_id], paper = listPaper(l?.color, accent), late = isLate(x, c.today), held = c.held === t.id && !next, on = c.sel === t.id && !next, rhythm = repeatLabel(t.repeat, t);
  const list = l ? (l.emoji ? l.emoji + ' ' : '') + l.name : 'Tâches', when = w.kind === 'time' ? `${hoursText(w.span!)} · ${lengthText(w.len)}` : w.kind === 'open' ? `À ${clock(hm(w.m0!))}, sans durée` : w.kind === 'band' ? bandLong(w) + (w.len ? ` · ${lengthText(w.len)}` : '') : 'Sans heure';
  const tip = [t.title, when, list + (next ? ` · Prochaine fois, ${low(rhythm)}` : rhythm && ` · ${rhythm}`), late && 'En retard'].filter(Boolean).join('\n');
  return (
    <div className={'ev ' + look + (t.done || next ? ' soft' : '') + (on ? ' cur' : '') + (held ? ' held' : '')} data-ev={next ? undefined : t.id} data-tip={c.held ? undefined : tip} style={{ '--pc': paper, '--pi': inkOn(paper), '--pe': listEdge(l?.color, accent), ...style } as CSSProperties} onPointerDown={(e) => c.grab(e, x, 'move', find, view)}>
      <span className="bg" />
      {next ? <span className="rp"><Icon n="update" size={15} w={2} /></span> : <button type="button" className="ck" aria-label={(t.done ? 'Rouvrir : ' : 'Terminer : ') + t.title} aria-pressed={t.done} onClick={() => c.toggle(t)}><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"><rect x="2.5" y="2.5" width="19" height="19" rx="5" strokeWidth="2.1" />{t.done && <path d="M7 12.5l3.5 3.5L17.5 8.5" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />}</svg></button>}
      <button type="button" className="go" aria-pressed={next ? undefined : on} onClick={() => c.open(t.id)}><span className={'tt' + (t.done ? ' off' : '')}>{late && <span className="evl" role="img" aria-label="En retard"><Icon n="alert" size={14} w={2.2} /></span>}{t.title}</span>{meta && <span className="mm">{meta}</span>}</button>
      {sizing && <span className="rz" onPointerDown={(e) => c.grab(e, x, 'size', find, view)} />}
    </div>);
}
/** La place de la tâche qu'on est en train d'ajouter. */
function Blank({ look, style, title, meta }: { look?: string; style: CSSProperties; title: string; meta: string }) { return <div className={'ev blank ' + (look ?? '')} style={style}><span className="bg" /><span className="go"><span className="tt">{title || 'Nouvelle tâche'}</span>{meta && <span className="mm">{meta}</span>}</span></div>; }

// ---------------------------------------------------------------- jour et semaine

function Grid({ from, n, c }: { from: string; n: number; c: Ctx }) {
  const { state } = useApp(), a = num(from), b = a + n - 1, items = c.items(a, b), T = num(c.today), day = n === 1, view: View = day ? 'day' : 'week', pct = 100 / n, q = c.quick && num(c.quick.d) >= a && num(c.quick.d) <= b ? c.quick : null;
  const box = useRef<HTMLDivElement>(null), stick = useRef<HTMLDivElement>(null), cols = useRef<HTMLDivElement>(null), [wide] = useSize(cols, [1000, 0]);
  // À l'ouverture et à chaque changement de date, la grille montre la journée à partir de 7 h 30, ou plus tôt si une tâche commence avant ; trop étroite pour la semaine, elle commence par aujourd'hui.
  const early = Math.min(1440, ...items.filter((x) => x.w.m0 !== undefined && x.w.a >= a).map((x) => x.w.m0!)); useLayoutEffect(() => { const e = box.current!; e.scrollTop = (Math.max(0, Math.min(450, early - 20)) / 60) * H; e.scrollLeft = T > a && T <= b ? ((T - a) * (e.scrollWidth - 56)) / n : 0; }, [from]);
  const column = (x: number) => { const r = cols.current!.getBoundingClientRect(); return Math.max(0, Math.min(n - 1, Math.floor((x - r.left) / (r.width / n)))); };
  const find: Find = (e) => ({ col: column(e.clientX), m: ((e.clientY - cols.current!.getBoundingClientRect().top) / H) * 60, strip: e.clientY < stick.current!.getBoundingClientRect().bottom });
  // Une tâche glissée près du bord fait défiler la grille.
  useEffect(() => { if (!c.held) return; let y = -1; const see = (e: PointerEvent) => { y = e.clientY; }, t = setInterval(() => { const r = box.current!.getBoundingClientRect(), top = stick.current!.getBoundingClientRect().bottom; if (y < 0 || y < top) return; const by = y > r.bottom - 34 ? 12 : y < top + 24 ? -12 : 0; if (by) box.current!.scrollTop += by; }, 30); window.addEventListener('pointermove', see); return () => { clearInterval(t); window.removeEventListener('pointermove', see); }; }, [c.held]);
  const quick = (d: string, h: string, col: number, y: number): Quick => { const r = cols.current!.getBoundingClientRect(); return { d, h, x: day ? r.left + 300 : r.left + ((col + 1) * r.width) / n + 6, x2: day ? r.right : r.left + (col * r.width) / n - 6, y }; };
  const top = lanes(items.filter((x) => x.w.m0 === undefined), a, b), grid = { '--c': n } as CSSProperties, name = (t: TaskRow) => { const l = state.lists[t.list_id]; return l ? (l.emoji ? l.emoji + ' ' : '') + l.name : 'Tâches'; };
  return (
    <div className="gridbox" ref={box}><div style={{ minWidth: day ? 0 : 720 }}>
      <div className="stick" ref={stick}>
        {!day && <div className="dh" style={grid}><i />{Array.from({ length: n }, (_, i) => iso(a + i)).map((d) => <button key={d} type="button" className={'hov' + (d === c.today ? ' now' : '')} aria-current={d === c.today ? 'date' : undefined} data-tip={`Voir le ${low(longDay(d))}`} onClick={() => c.day(d)}>{words().short[weekday(d) - 1]} <b>{Number(d.slice(8))}</b></button>)}</div>}
        <div className="strip" style={grid}><span className="lbl">Journée</span>
          <div className="lanes" onClick={(e) => { const col = column(e.clientX); c.add(e, quick(iso(a + col), '', col, e.clientY)); }}>
            {top.map((x) => <Card key={x.t.id + x.w.b} x={x} look={'one' + (x.w.a < a ? ' cutl' : '') + (x.w.b > b ? ' cutr' : '')} style={{ gridColumn: `${x.c0 + 1} / span ${x.c1 - x.c0 + 1}`, gridRow: x.r + 1 }} meta={x.w.kind === 'band' ? bandText(x, (wide * (x.c1 - x.c0 + 1)) / n - 44) : day ? name(x.t) : ''} find={find} view={view} c={c} />)}
            {q && !q.h && <Blank look="one" title={c.title} meta="" style={{ gridColumn: num(q.d) - a + 1, gridRow: Math.max(0, ...top.filter((x) => x.c0 <= num(q.d) - a && x.c1 >= num(q.d) - a).map((x) => x.r + 1)) + 1 }} />}</div></div>
      </div>
      <div className="tg" style={{ height: 24 * H }}>
        {Array.from({ length: 23 }, (_, i) => <span key={i} className="hr" style={{ top: (i + 1) * H - 8 }}>{short((i + 1) * 60)}</span>)}
        {T >= a && T <= b && <div className="nowh" style={{ top: (c.now / 60) * H - 9 }}><span>{clock(hm(c.now)).replace(/ [AP]M$/, '')}</span></div>}
        <div className="gc" ref={cols} onClick={(e) => { const p = find(e), m = Math.max(0, Math.min(1380, Math.floor(p.m / 30) * 30)); c.add(e, quick(iso(a + p.col), hm(m), p.col, cols.current!.getBoundingClientRect().top + (m / 60) * H)); }}>
          {T >= a && T <= b && !day && <div className="tod" style={{ left: (T - a) * pct + '%', width: pct + '%' }} />}
          {Array.from({ length: n }, (_, i) => <i key={i} className="vl" style={{ left: i * pct + '%' }} />)}
          {Array.from({ length: n }, (_, i) => split(items.filter((x) => x.w.m0 !== undefined && x.w.a === a + i), day).map((x) => {
            const free = x.w.kind === 'open', h = (Math.max(30, Math.min(x.m1, 1440) - x.m0) / 60) * H - 3, seen = Math.min(h, (x.see / 60) * H - 2), one = seen < (day ? 48 : 38), two = !one && seen < 50, w = pct * x.wide, room = (wide * w) / 100 - 42, steps = day ? stepsOf(state, x.t.id) : [];
            const meta = day ? [free ? `À ${clock(hm(x.m0))}` : `${hoursText(x.w.span!)} · ${lengthText(x.w.len)}`, name(x.t), steps.length > 0 && `${steps.filter((e) => e.done).length} étapes sur ${steps.length}`].filter(Boolean).join(' · ') : one ? (room > 88 ? fit(x.w, 0, 0) : '') : fit(x.w, room, seen);
            const lines = Math.max(1, Math.floor((seen - (day ? 30 : meta.includes('\n') ? 40 : 25)) / (day ? 18.75 : 16.25)));
            return <Card key={x.t.id + x.w.b} x={x} look={(one ? 'one' : two ? 'two' : '') + (day ? ' tall' : '') + (free ? ' free' : '') + (x.over ? ' ov' : '') + (room < 56 ? ' thin' : '') + (h >= 50 ? ' fold' : '')} meta={meta} sizing={!free && !x.next && !x.t.done} find={find} view={view} c={c}
              style={{ top: (x.m0 / 60) * H + 2, height: h, left: `calc(${i * pct + x.left * pct}% + 3px)`, width: `calc(${w}% - ${x.end ? 8 : 5}px)`, '--n': lines } as CSSProperties} />; }))}
          {q?.h && <Blank title={c.title} meta={hoursText({ s: q, e: at(abs(q) + 60) })} style={{ top: (mins(q.h) / 60) * H + 2, height: H - 3, left: `calc(${(num(q.d) - a) * pct}% + 3px)`, width: `calc(${pct}% - 8px)` }} />}
          {T >= a && T <= b && <div className="nowl" style={{ top: (c.now / 60) * H - 1, left: (T - a) * pct + '%', width: pct + '%' }} />}
        </div>
      </div>
    </div></div>);
}

// ---------------------------------------------------------------- mois

function MonthView({ first, c }: { first: string; c: Ctx }) {
  const { from, rows } = monthGrid(first), all = c.items(from, from + rows * 7 - 1), box = useRef<HTMLDivElement>(null), [wide, high] = useSize(box, [1000, 640]), room = high / rows - 34, pct = 100 / 7, w7 = words();
  const find: Find = (e) => { const r = box.current!.getBoundingClientRect(), in_ = (v: number, most: number) => Math.max(0, Math.min(most - 1, Math.floor(v * most))); return { col: in_((e.clientX - r.left) / r.width, 7) + 7 * in_((e.clientY - r.top) / r.height, rows), m: 0, strip: false }; };
  return (
    <div className="month"><div className="mh">{w7.week.map((w, i) => <span key={i}>{wide < 700 ? w7.short[i] : cap(w)}</span>)}</div>
      <div className="mg" ref={box}>{Array.from({ length: rows }, (_, r) => {
        const w0 = from + r * 7, bands = lanes(all.filter((x) => x.w.kind === 'band' && x.w.a <= w0 + 6 && x.w.b >= w0), w0, w0 + 6);
        return (<div key={w0} className="mw" style={{ top: (r * 100) / rows + '%', height: 100 / rows + '%' }}>
          {Array.from({ length: 7 }, (_, i) => { const d = iso(w0 + i), n = Number(d.slice(8)), see = `Voir le ${low(longDay(d))}`; return <div key={d} data-day={d} className={'mday' + (d.slice(0, 7) === first.slice(0, 7) ? '' : ' far') + (d === c.today ? ' today' : '')} style={{ left: i * pct + '%', width: pct + '%' }} onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); c.add(e, { d, h: '', x: b.right + 6, x2: b.left - 6, y: b.top }); }}>
            <button type="button" className={'num hov' + (d === c.today ? ' now' : '')} aria-label={see} data-tip={see} aria-current={d === c.today ? 'date' : undefined} onClick={() => c.day(d)}><b>{n > 1 ? n : wide < 700 ? w7.first : w7.dayMonth(1, w7.months[Number(d.slice(5, 7)) - 1]!)}</b></button></div>; })}
          {bands.map((x) => { const l = x.w.a < w0, e = x.w.b > w0 + 6; return <Card key={x.t.id + x.w.b} x={x} look={'one' + (l ? ' cutl' : '') + (e ? ' cutr' : '')} meta={bandText(x, (wide * (x.c1 - x.c0 + 1)) / 7 - 48)} find={find} view="month" c={c} style={{ top: 32 + x.r * 27, height: 24, left: `calc(${x.c0 * pct}% + ${l ? 0 : 4}px)`, width: `calc(${(x.c1 - x.c0 + 1) * pct}% - ${(l ? 0 : 4) + (e ? 0 : 5)}px)` }} />; })}
          {Array.from({ length: 7 }, (_, i) => {
            const n = w0 + i, d = iso(n), used = Math.max(0, ...bands.filter((x) => x.c0 <= i && x.c1 >= i).map((x) => x.r + 1)), list = all.filter((x) => x.w.kind !== 'band' && x.w.a === n).sort((x, y) => (x.w.m0 ?? -1) - (y.w.m0 ?? -1) || x.t.position - y.t.position);
            // Tout avec ses heures si la case est assez haute, sinon une ligne par tâche, puis « + 3 autres ».
            const free = room - used * 27, tall = (x: Item) => (x.w.m0 !== undefined ? 42 : 27), roomy = list.reduce((s, x) => s + tall(x), 0) <= free, shown = roomy || list.length * 27 <= free ? list.length : Math.max(0, Math.floor((free - 20) / 27)), rest = list.length - shown; let y = 32 + used * 27;
            return [...list.slice(0, shown).map((x) => { const h = roomy ? tall(x) - 3 : 24, top = y; y += h + 3; return <Card key={x.t.id + x.w.b} x={x} look={h > 24 ? 'two' : 'one'} meta={x.w.m0 === undefined ? '' : h > 24 ? fit(x.w, wide / 7 - 44, 0) : wide > 900 ? clock(hm(x.w.m0)) : ''} find={find} view="month" c={c} style={{ top, height: h, left: `calc(${i * pct}% + 4px)`, width: `calc(${pct}% - 9px)` }} />; }),
              rest > 0 && <button key={'+' + d} type="button" className="mre hov" aria-label={`Voir toutes les tâches du ${low(longDay(d))}`} style={{ top: y, left: `calc(${i * pct}% + 4px)` }} onClick={() => c.day(d)}>{rest > 1 ? `+ ${rest} autres` : `+ ${rest} autre`}</button>]; })}
        </div>); })}</div></div>);
}
