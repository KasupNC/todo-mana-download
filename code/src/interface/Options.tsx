/** Options, en bas à gauche : celles qu'on voit toujours, celles derrière la flèche, et leur ordre. */
import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent } from 'react';
import { supportNews } from '../coeur/support';
import { Dots, Icon, IconButton, type IconName } from './icons';
import { useMenu } from './Menu';
import { save, useApp } from './store';

const ALL: [string, string, IconName][] = [['settings', 'Paramètres', 'set'], ['backup', 'Sauvegarder', 'save'], ['sync', 'Gestion du compte', 'cloud'], ['feedback', 'Support technique', 'feed'], ['help', 'Manuel d’utilisation', 'book'], ['versions', 'Release Notes', 'news'], ['don', 'Faire un don', 'heart']];
/** L'ordre choisi, complété par les options arrivées depuis. */
export const orderOf = (chosen: string[]) => [...new Set(chosen.filter((v) => ALL.some((x) => x[0] === v))), ...ALL.map((x) => x[0]).filter((v) => !chosen.includes(v))];
/** Hauteur d'une rangée, et options par rangée. */
const SHAPE = { tuiles: { high: 66, per: 3 }, lignes: { high: 34, per: 1 } };
/** Place gardée au reste du menu de gauche. */
const REST = 330;

export function Options({ view, go, news }: { view: string; go: (v: string) => void; news: boolean }) {
  const { cloud, settings: o, state } = useApp(), shape = SHAPE[o.optLayout] ?? SHAPE.tuiles, kept = o.optLayout === 'tuiles' ? 'optTiles' : 'optLines', fresh = supportNews(state), all = fresh.replies + fresh.notices;
  const [open, setOpen] = useState(false), [sorting, setSorting] = useState(false), { box, key } = useMenu(open, () => setOpen(false)), [room, setRoom] = useState(400), [pull, setPull] = useState<number | null>(null), [drag, setDrag] = useState<{ id: string; order: string[] } | null>(null);
  useLayoutEffect(() => { const nav = box.current!.closest('nav')!, look = new ResizeObserver(() => setRoom(nav.offsetHeight - REST)); setRoom(nav.offsetHeight - REST); look.observe(nav); return () => look.disconnect(); }, [box]);
  const order = drag?.order ?? orderOf(o.optOrder), there = (v: string) => (v !== 'sync' || cloud.open) && (v !== 'don' || !!cloud.don) && (v !== 'feedback' || cloud.feedback || Object.keys(state.feedback).length > 0);
  const rows = order.filter(there).map((id) => { const [, label, icon] = ALL.find((x) => x[0] === id)!, support = id === 'feedback' && all > 0;
    return { id, label, icon, tag: support ? (fresh.notices ? (all > 1 ? `${all} nouveaux` : '1 avis') : all > 1 ? `${all} réponses` : '1 réponse') : id === 'versions' && news ? 'Nouveau' : '', short: support ? String(all) : 'Nouveau', hot: support ? (fresh.notices ? 'Support' : 'Réponse') : 'Nouveau' }; });
  const most = Math.ceil(rows.length / shape.per), fit = Math.max(1, Math.min(most, Math.floor(room / shape.high))), lines = Math.max(0, Math.min(fit, pull ?? o[kept])), shown = rows.slice(0, lines * shape.per), hidden = rows.slice(shown.length);
  const mark = hidden.find((r) => r.tag), here = !open && !sorting && hidden.some((r) => r.id === view);

  const setLines = (n: number) => save(kept, Math.max(0, Math.min(fit, n)));
  const start = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button) return;
    e.preventDefault(); setOpen(false); setSorting(false);
    const el = e.currentTarget, y = e.clientY, from = lines; let now = from;
    const move = (x: globalThis.PointerEvent) => { now = Math.max(0, Math.min(fit, Math.round(from + (y - x.clientY) / shape.high))); setPull(now); };
    const end = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end); setPull(null); if (now !== from) save(kept, now); };
    el.setPointerCapture(e.pointerId); el.addEventListener('pointermove', move); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  };
  const splitKey = (e: KeyboardEvent) => { const to = { ArrowUp: lines + 1, ArrowDown: lines - 1, Home: 0, End: fit }[e.key]; if (to !== undefined) { e.preventDefault(); setLines(to); } };

  const moved = (list: string[], id: string, to: string) => { const i = list.indexOf(to), rest = list.filter((x) => x !== id); rest.splice(i, 0, id); return rest; };
  const dnd = (id: string) => ({
    draggable: true, 'data-opt': id, style: drag?.id === id ? { opacity: 0.4 } : undefined,
    onDragStart: (e: DragEvent) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ALL.find((x) => x[0] === id)![1]); setDrag({ id, order }); },
    onDragOver: (e: DragEvent) => { if (!drag) return; e.preventDefault(); if (drag.id !== id) setDrag({ ...drag, order: moved(drag.order, drag.id, id) }); },
    onDrop: (e: DragEvent) => { if (drag) e.preventDefault(); },
    onDragEnd: () => { if (drag) save('optOrder', drag.order); setDrag(null); },
  });
  const pick = (id: string) => () => { setOpen(false); go(id); }, cur = (id: string) => (id === view ? 'page' as const : undefined);
  const sort = () => { setOpen(false); setSorting(true); };
  return (
    <div className="low" ref={box} onKeyDown={key}>
      <div className={'split' + (pull !== null ? ' on' : '')} role="separator" tabIndex={0} aria-orientation="horizontal" aria-label="Hauteur des options" aria-valuemin={0} aria-valuemax={fit} aria-valuenow={lines} aria-valuetext={shown.length > 1 ? `${shown.length} options affichées` : shown.length ? '1 option affichée' : 'Aucune option affichée'} data-tip="Glissez pour afficher ou cacher des options" onPointerDown={start} onKeyDown={splitKey}><i aria-hidden="true" /></div>
      {shown.length > 0 && (o.optLayout === 'tuiles'
        ? <div className="tiles">{shown.map((r) => <button key={r.id} type="button" className={'hov' + (r.id === view ? ' on' : '')} aria-current={cur(r.id)} onClick={pick(r.id)} {...dnd(r.id)}><Icon n={r.icon} /><span>{r.label}</span>{r.tag && <i role="img" aria-label={r.tag} data-tip={r.tag} />}</button>)}</div>
        : <div className="lines">{shown.map((r) => <button key={r.id} type="button" className={'ni hov' + (r.id === view ? ' on' : '')} aria-current={cur(r.id)} onClick={pick(r.id)} {...dnd(r.id)}><Icon n={r.icon} /><span className="grow cut">{r.label}</span>{r.tag && <span className="tag" aria-label={r.tag}>{r.short}</span>}</button>)}</div>)}
      {open && <div className="ctx more" role="menu" aria-label="Options">{hidden.map((r) => <button key={r.id} type="button" role="menuitem" tabIndex={-1} className={'hov' + (r.id === view ? ' on' : '')} aria-current={cur(r.id)} onClick={pick(r.id)}><Icon n={r.icon} /><span className="grow">{r.label}</span>{r.tag && <span className="tag">{r.tag}</span>}</button>)}{hidden.length > 0 && <div className="sep" role="separator" />}<button type="button" role="menuitem" tabIndex={-1} className="hov" onClick={sort}><Icon n="sort" /><span className="grow">Organiser les options</span></button></div>}
      {sorting && <Sorting rows={rows} fold={shown.length} dnd={dnd} move={(id, to) => save('optOrder', moved(order, id, to))} close={() => setSorting(false)} />}
      <button type="button" className={'ni hov' + (here ? ' on' : '')} aria-haspopup="menu" aria-expanded={open} onClick={() => { setSorting(false); setOpen(!open && !sorting); }} style={open || sorting ? { background: 'var(--soft)' } : undefined}><Dots /><span className="grow">Options</span>{mark && !open && !sorting && !here && <span className="tag">{mark.hot}</span>}<Icon n={open || sorting ? 'down' : 'up'} size={18} w={2.2} /></button>
    </div>
  );
}

interface Line { id: string; label: string; icon: IconName }
/** « Organiser les options » : côte à côte ou en lignes, et leur ordre, à la souris ou avec les flèches. */
function Sorting({ rows, fold, dnd, move, close }: { rows: Line[]; fold: number; dnd: (id: string) => object; move: (id: string, to: string) => void; close: () => void }) {
  const { settings: o } = useApp(), box = useRef<HTMLElement>(null), shut = useRef(close);
  shut.current = close;
  useEffect(() => {
    box.current?.querySelector<HTMLElement>('.ib')?.focus();
    const out = (e: Event) => { if (!box.current?.parentElement?.contains(e.target as Node)) shut.current(); };
    window.addEventListener('pointerdown', out, true); return () => window.removeEventListener('pointerdown', out, true);
  }, []);
  // Le bouton garde le clavier quand son option change de place ; arrivé au bout, l'autre flèche le reçoit.
  const step = (id: string, to: string, up: boolean) => { move(id, to); requestAnimationFrame(() => { const b = box.current?.querySelectorAll<HTMLButtonElement>(`[data-opt="${id}"] .ib`); (b?.[up ? 0 : 1]?.disabled ? b[up ? 1 : 0] : b?.[up ? 0 : 1])?.focus(); }); };
  return (
    <section ref={box} className="ctx sorting scr" role="dialog" aria-labelledby="sorth" onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); box.current?.parentElement?.querySelector<HTMLElement>(':scope > .ni')?.focus(); } }}>
      <div className="row"><h2 id="sorth" className="grow">Organiser les options</h2><IconButton label="Fermer" n="close" size={18} className="s" onClick={close} /></div>
      <div className="seg" role="group" aria-label="Présentation">{([['tuiles', 'Côte à côte', 'tiles'], ['lignes', 'En lignes', 'all']] as const).map(([k, label, icon]) => <button key={k} type="button" aria-pressed={o.optLayout === k} onClick={() => save('optLayout', k)}><Icon n={icon} size={18} w={2} />{label}</button>)}</div>
      <p className="mut">Glissez une option pour changer l’ordre. Les premières restent visibles.</p>
      {rows.map((r, i) => <div key={r.id} style={{ display: 'contents' }}>{i === fold && <div className="fold">Derrière la flèche</div>}
        <div className="orow" {...dnd(r.id)}><Grip /><Icon n={r.icon} size={19} /><span className="grow">{r.label}</span>
          <button type="button" className="ib s" aria-label={`Monter « ${r.label} »`} data-tip="Monter" disabled={!i} onClick={() => step(r.id, rows[i - 1]!.id, true)}><Icon n="up" size={17} w={2.2} /></button>
          <button type="button" className="ib s" aria-label={`Descendre « ${r.label} »`} data-tip="Descendre" disabled={i === rows.length - 1} onClick={() => step(r.id, rows[i + 1]!.id, false)}><Icon n="down" size={17} w={2.2} /></button></div></div>)}
    </section>
  );
}
const Grip = () => <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" style={{ flex: 'none' }}>{[8.5, 15.5].flatMap((x) => [6, 12, 18].map((y) => <circle key={x + '-' + y} cx={x} cy={y} r="1.9" />))}</svg>;
