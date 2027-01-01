/** Clic droit dans un texte : Annuler, Couper, Copier, Coller, Tout sélectionner. Le texte garde le clavier et sa sélection. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { EditDo, EditMenu as Can } from '../coeur/bridge';
import { editing } from './editing';
import { Icon, type IconName } from './icons';
import { mana } from './store';

const ALL: [EditDo, string, IconName, string][] = [['undo', 'Annuler', 'undo', 'Ctrl+Z'], ['cut', 'Couper', 'cut', 'Ctrl+X'], ['copy', 'Copier', 'copy', 'Ctrl+C'], ['paste', 'Coller', 'paste', 'Ctrl+V'], ['selectAll', 'Tout sélectionner', 'pick', 'Ctrl+A']];
export function EditMenu() {
  const [can, setCan] = useState<Can | null>(null), [here, setHere] = useState(-1), box = useRef<HTMLDivElement>(null), rows = ALL.filter(([k]) => can && k in can.can);
  useEffect(() => mana.onEditMenu((c) => { const e = editing(); setHere(-1); setCan(e && 'undo' in c.can ? { ...c, can: { ...c.can, undo: e.canUndo() } } : c); }), []);
  const pick = (k: EditDo) => { setCan(null); const e = k === 'undo' ? editing() : null; if (e) e.undo(); else mana.edit(k); };
  useEffect(() => {
    if (!can) return;
    const close = () => setCan(null), out = (e: Event) => { if (!box.current?.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => {
      const free = rows.map(([k], i) => (can.can[k] ? i : -1)).filter((i) => i >= 0), n = free.indexOf(here), to = e.key === 'ArrowDown' ? free[(n + 1) % free.length] : e.key === 'ArrowUp' ? free.at(n < 1 ? -1 : n - 1) : undefined;
      if (to !== undefined) setHere(to); else if (e.key === 'Enter' && here >= 0) pick(rows[here]![0]); else { close(); if (e.key !== 'Escape') return; }
      e.preventDefault(); e.stopPropagation();
    };
    window.addEventListener('pointerdown', out, true); window.addEventListener('keydown', key, true); window.addEventListener('blur', close); window.addEventListener('resize', close); window.addEventListener('wheel', close, true);
    return () => { window.removeEventListener('pointerdown', out, true); window.removeEventListener('keydown', key, true); window.removeEventListener('blur', close); window.removeEventListener('resize', close); window.removeEventListener('wheel', close, true); };
  });
  useLayoutEffect(() => { const b = box.current; if (b && can) { b.style.left = Math.max(4, Math.min(can.x, innerWidth - b.offsetWidth - 4)) + 'px'; b.style.top = Math.max(4, Math.min(can.y, innerHeight - b.offsetHeight - 4)) + 'px'; } }, [can]);
  return can && <div ref={box} className="ctx edit scr" role="menu" aria-label="Modifier le texte" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()}>
    {rows.map(([k, label, icon, keys], i) => <button key={k} type="button" role="menuitem" tabIndex={-1} className={'hov' + (i === here ? ' here' : '')} disabled={!can.can[k]} onClick={() => pick(k)}><Icon n={icon} size={18} /><span className="grow">{label}</span><kbd>{keys}</kbd></button>)}</div>;
}

/** Menu de l'icône près de l'horloge : une petite fenêtre à lui seul, au même style que les autres menus. */
export function TrayWindow() {
  const [items, setItems] = useState<Awaited<ReturnType<typeof mana.trayMenu>>>([]), box = useRef<HTMLDivElement>(null);
  useEffect(() => { void mana.trayMenu().then(setItems); box.current?.focus(); }, []);
  const all = () => [...(box.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])];
  return <div ref={box} className="ctx tray" role="menu" aria-label="Todo Mana" tabIndex={-1} onKeyDown={(e) => {
    const l = all(), i = l.indexOf(document.activeElement as HTMLElement), to = { ArrowDown: i + 1, ArrowUp: i < 0 ? -1 : i - 1, Home: 0, End: -1 }[e.key];
    if (e.key === 'Escape') window.close(); else if (to !== undefined) { e.preventDefault(); l.at(to % l.length)?.focus(); }
  }}>{items.map((m, i) => (m ? <button key={i} type="button" role="menuitem" className="hov" disabled={!m.enabled} onClick={() => mana.trayPick(i)}><Icon n={m.icon as IconName} size={18} /><span className="cut">{m.label}</span></button> : <div key={i} className="sep" role="separator" />))}</div>;
}
