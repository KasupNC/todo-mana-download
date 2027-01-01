/** Menus : « Options », en bas à gauche, et ceux qui s'ouvrent d'un clic droit. */
import { useEffect, useRef, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { Icon, type IconName } from './icons';

/** Un menu ouvert reçoit le clavier et se ferme dès qu'on clique ailleurs. Échap rend le clavier à ce qui l'avait avant. */
export function useMenu(open: boolean, close: () => void): { box: RefObject<HTMLDivElement | null>; key: (e: KeyboardEvent) => void } {
  const box = useRef<HTMLDivElement>(null), before = useRef<HTMLElement | null>(null), shut = useRef(close);
  const items = () => [...(box.current?.querySelectorAll<HTMLElement>('[role^=menuitem]') ?? [])];
  shut.current = close;
  useEffect(() => {
    if (!open) return;
    before.current = document.activeElement as HTMLElement | null; items()[0]?.focus();
    const out = (e: Event) => { if (!box.current?.contains(e.target as Node)) shut.current(); }, gone = () => shut.current();
    window.addEventListener('pointerdown', out, true); window.addEventListener('blur', gone); window.addEventListener('resize', gone);
    return () => { window.removeEventListener('pointerdown', out, true); window.removeEventListener('blur', gone); window.removeEventListener('resize', gone); };
  }, [open]);
  const key = (e: KeyboardEvent) => {
    if (!open) return;
    const all = items(), i = all.indexOf(document.activeElement as HTMLElement), to = { ArrowDown: i + 1, ArrowUp: i < 0 ? -1 : i - 1, Home: 0, End: -1 }[e.key];
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); before.current?.focus(); }
    else if (e.key === 'Tab') close();
    else if (to !== undefined) { e.preventDefault(); all.at(to % all.length)?.focus(); }
  };
  return { box, key };
}

export interface MenuItem { icon: IconName; label: string; go: () => void; red?: boolean; /** Au lieu d'une action : des réponses courtes, sur la même ligne. */ choices?: { name: string; on: boolean; go: () => void }[] }
const WIDE = 256;
/** Menu du clic droit, avec le nom de ce qu'il concerne, posé là où se trouve la souris sans dépasser de la fenêtre. */
export function ContextMenu({ label, sign, x, y, items, close }: { label: string; /** Dessin devant le nom. */ sign?: ReactNode; x: number; y: number; items: MenuItem[]; close: () => void }) {
  const { box, key } = useMenu(true, close), style: CSSProperties = { left: Math.max(8, Math.min(x, innerWidth - WIDE - 8)), top: Math.max(8, Math.min(y, innerHeight - items.length * 38 - 58)), width: WIDE };
  return <div ref={box} className="ctx" role="menu" aria-label={label} style={style} onKeyDown={key} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}><div className="name" aria-hidden="true">{sign}<span className="cut">{label}</span></div>{items.map((m) => m.choices ? <div key={m.label} className="picks" role="group" aria-label={m.label}><Icon n={m.icon} />{m.choices.map((c) => <button key={c.name} type="button" role="menuitemradio" tabIndex={-1} aria-checked={c.on} aria-label={`${m.label} : ${c.name}`} className={'chip' + (c.on ? ' on' : '')} onClick={() => { close(); c.go(); }}>{c.name}</button>)}</div> : <button key={m.label} type="button" role="menuitem" tabIndex={-1} className={'hov' + (m.red ? ' late' : '')} onClick={() => { close(); m.go(); }}><Icon n={m.icon} />{m.label}</button>)}</div>;
}
