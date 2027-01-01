/**
 * Imprimer ou enregistrer en PDF une liste, une note ou le calendrier (2027-01-01) : deux icônes, et la feuille elle-même.
 * La feuille est dessinée dans la même fenêtre, invisible à l'écran : seule l'impression la montre, et cache le reste (« @media print » dans impression.css). Toujours claire, même avec le thème sombre.
 */
import { useEffect, useRef, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { listName, stepsOf } from '../coeur/actions';
import { itemsIn, monday, monthGrid, type Item } from '../coeur/calendrier';
import { listEdge } from '../coeur/colors';
import { fromIso } from '../coeur/dates';
import { hoursText, iso, num } from '../coeur/horaire';
import { htmlOf, linesOf } from '../coeur/notes';
import type { TaskRow } from '../coeur/schema';
import { buildView, taskMeta } from '../coeur/views';
import { dateText } from '../langues/langue';
import './impression.css';
import { Icon } from './icons';
import { mana, say, useApp } from './store';
import { useAccent } from './theme';

/** Ce qu'on imprime. « title » : le titre de la feuille, et le nom proposé pour le PDF. */
export type Sheet = { what: 'list'; view: string; title: string } | { what: 'note'; id: string; title: string } | { what: 'cal'; view: 'day' | 'week' | 'month'; day: string; title: string };
let sheet: Sheet | null = null; const subs = new Set<() => void>();
const put = (s: Sheet | null) => { sheet = s; flushSync(() => subs.forEach((f) => f())); };

/** « mode » ne compte pas sur un téléphone : Android propose lui-même une imprimante ou un fichier PDF. */
export async function output(s: Sheet, mode: 'print' | 'pdf' = 'print'): Promise<void> {
  if (sheet || !mana.print) return;
  const title = document.title;
  try {
    put(s); document.title = s.title; await document.fonts.ready; await new Promise((r) => setTimeout(r, 60));
    const r = await mana.print(mode, s.title, s.what === 'cal' && s.view !== 'day');
    if (r.problem) say(r.problem); else if (r.file) say(`PDF enregistré : ${r.file}`);
  } catch { say(mode === 'pdf' ? 'Le PDF n’a pas pu être enregistré.' : 'L’impression n’a pas pu commencer.'); } finally { document.title = title; put(null); }
}
/** Les deux icônes. Ctrl + P imprime ce qu'elles montrent. « before » : enregistrer d'abord ce qu'on est en train d'écrire. */
export function PrintButtons({ sheet: s, className = 'ib', size = 20, before }: { sheet: Sheet; className?: string; size?: number; before?: () => void }) {
  const now = useRef<(mode: 'print' | 'pdf') => void>(() => {}); now.current = (mode) => { before?.(); void output(s, mode); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (!e.ctrlKey || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'p') return; e.preventDefault(); if (!document.querySelector('.body[inert]')) now.current('print'); };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, []);
  if (!mana.print) return null;
  const button = (mode: 'print' | 'pdf', label: string) => <button type="button" className={className} data-print={mode} aria-label={label} data-tip={mode === 'print' ? label + ' (Ctrl+P)' : label} onMouseDown={(e) => e.preventDefault()} onClick={() => now.current(mode)}><Icon n={mode} size={size} /></button>;
  return <>{button('print', 'Imprimer')}{button('pdf', 'Enregistrer en PDF')}</>;
}

/** À poser une fois par fenêtre. */
export function PrintHost() {
  const s = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => sheet);
  return s && createPortal(<div className={'feuille' + (s.what === 'cal' && s.view !== 'day' ? ' large' : '')} aria-hidden="true">{s.what === 'list' ? <ListSheet view={s.view} /> : s.what === 'note' ? <NoteSheet id={s.id} /> : <CalSheet {...s} />}</div>, document.body);
}

const Box = ({ on }: { on: boolean }) => <svg className="case" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="4" />{on && <path d="M7.500 12.300l3 3 6-6.300" />}</svg>;
/** Une tâche, avec ses étapes et sa note. */
function Task({ t, showList, extra }: { t: TaskRow; showList: boolean; extra?: ReactNode }) {
  const { state, today } = useApp(), m = taskMeta(state, { ...t, note: '' }, showList, today), steps = stepsOf(state, t.id);
  return <li className={t.done ? 'fait' : ''}><Box on={t.done} /><div><b>{t.title}{t.star && <span className="etoile"> ★</span>}</b>{(extra ?? m.text) && <small>{extra ?? m.text}</small>}
    {steps.length > 0 && <ul>{steps.map((e) => <li key={e.id} className={e.done ? 'fait' : ''}><Box on={e.done} /><div>{e.text}</div></li>)}</ul>}{t.note.trim() && <p>{t.note.trim()}</p>}</div></li>;
}
function ListSheet({ view }: { view: string }) {
  const { state, settings, today } = useApp(), v = buildView(state, view, '', settings, today), groups = v.groups.filter((g) => !g.title || !settings.shut[g.key]);
  return <><h1>{v.emoji && v.emoji + ' '}{v.title}</h1>{v.subtitle && <p className="sous">{v.subtitle}</p>}{groups.map((g) => <section key={g.key}>{g.title && <h2>{g.title}</h2>}<ul>{g.tasks.map((t) => <Task key={t.id} t={t} showList={v.showList} />)}</ul></section>)}{!groups.length && <p className="sous">{v.empty}</p>}</>;
}
function NoteSheet({ id }: { id: string }) {
  const n = useApp().state.notes[id]; if (!n) return null;
  return <><h1>{n.title.trim() || 'Sans titre'}</h1><div className="corps" dangerouslySetInnerHTML={{ __html: htmlOf(linesOf(n)).replace(/<p><\/p>/g, '<p><br></p>') }} /></>;
}

/** Un jour en liste, avec les détails ; une semaine ou un mois en tableau. Une tâche de plusieurs jours est écrite dans chacun. */
function CalSheet({ view, day, title }: { view: 'day' | 'week' | 'month'; day: string; title: string }) {
  const { state, today } = useApp(), accent = useAccent(), grid = view === 'month' ? monthGrid(day.slice(0, 8) + '01') : null, from = grid ? grid.from : num(view === 'week' ? monday(day) : day), n = grid ? grid.rows * 7 : view === 'week' ? 7 : 1, all = itemsIn(state.tasks, from, from + n - 1, today);
  const when = (x: Item) => (x.w.span ? hoursText(x.w.span) : ''), of = (d: number) => all.filter((x) => x.w.a <= d && x.w.b >= d).sort((x, y) => (x.w.kind === 'time' || x.w.kind === 'open' ? x.w.m0! : -1) - (y.w.kind === 'time' || y.w.kind === 'open' ? y.w.m0! : -1) || x.t.position - y.t.position);
  const color = (t: TaskRow): CSSProperties => ({ borderColor: listEdge(state.lists[t.list_id]?.color, accent) });
  const cell = (d: number) => of(d).map((x) => <div key={x.t.id + x.w.a} className={'fois' + (x.t.done ? ' fait' : '')} style={color(x.t)}>{x.w.kind !== 'band' && when(x) && <i>{when(x)}</i>}{x.t.title}</div>);
  if (view === 'day') return <><h1>{title}</h1>{all.length ? <ul>{of(from).map((x) => <Task key={x.t.id + x.w.a} t={x.t} showList extra={[x.w.kind === 'band' ? '' : when(x), listName(state, x.t.list_id)].filter(Boolean).join('  ·  ')} />)}</ul> : <p className="sous">Aucune tâche ce jour-là.</p>}</>;
  const rows = Array.from({ length: n / 7 }, (_, r) => from + r * 7), name = (d: number) => dateText(fromIso(iso(d)), { weekday: 'long' });
  return <><h1>{title}</h1><table className={view === 'week' ? 'semaine' : 'mois'}><thead><tr>{Array.from({ length: 7 }, (_, i) => <th key={i}>{name(from + i)}{view === 'week' && <b>{Number(iso(from + i).slice(8))}</b>}</th>)}</tr></thead>
    <tbody>{rows.map((a) => <tr key={a}>{Array.from({ length: 7 }, (_, i) => a + i).map((d) => <td key={d} className={grid && iso(d).slice(0, 7) !== day.slice(0, 7) ? 'dehors' : ''}>{grid && <b className="num">{Number(iso(d).slice(8))}</b>}{cell(d)}</td>)}</tr>)}</tbody></table></>;
}
