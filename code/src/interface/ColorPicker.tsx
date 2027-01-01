import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { ACCENTS, fromHsv, isHex, toHsv } from '../coeur/colors';
import { IconButton } from './icons';

const at = (n: number) => Math.min(1, Math.max(0, n));
export function ColorPicker({ title = 'Couleur du pense-bête', color, onPick, onClose, pop, style }: { title?: string; color: string; onPick: (c: string) => void; onClose: () => void; pop?: boolean; style?: CSSProperties }) {
  const [c, setC] = useState(() => ({ ...toHsv(color), draft: color }));
  const knob = useRef<HTMLButtonElement>(null);
  useEffect(() => { knob.current?.focus({ preventScroll: true }); }, []);
  const tone = (x: Partial<{ h: number; s: number; v: number }>) => setC((o) => { const n = { ...o, ...x }; n.draft = fromHsv(n.h, n.s, n.v); onPick(n.draft); return n; });
  const exact = (v: string) => { setC({ ...toHsv(v), draft: v }); onPick(v); };
  const drag = (e: PointerEvent<HTMLDivElement>) => { const b = e.currentTarget.getBoundingClientRect(); tone({ s: at((e.clientX - b.left) / b.width), v: 1 - at((e.clientY - b.top) / b.height) }); };
  const keys = (e: KeyboardEvent) => { const d = ({ ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, 0.02], ArrowDown: [0, -0.02] } as Record<string, [number, number]>)[e.key]; if (d) { e.preventDefault(); tone({ s: at(c.s + d[0]), v: at(c.v + d[1]) }); } };
  const hex = fromHsv(c.h, c.s, c.v);
  return (
    <section className={'pk' + (pop ? ' pop' : '')} aria-label={title} style={style} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } }}>
      <div className="row" style={{ height: 28 }}><strong className="grow">{title}</strong><IconButton className="s" label="Fermer la palette" n="close" size={16} onClick={onClose} /></div>
      <div className="sv" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag(e); }} onPointerMove={(e) => { if (e.buttons & 1) drag(e); }}
        style={{ backgroundColor: fromHsv(c.h, 1, 1), backgroundImage: 'linear-gradient(to top,#000,rgba(0,0,0,0)),linear-gradient(to right,#fff,rgba(255,255,255,0))' }}>
        <button ref={knob} type="button" aria-label="Nuance, à régler avec les flèches du clavier" onKeyDown={keys} style={{ left: c.s * 100 + '%', top: (1 - c.v) * 100 + '%', background: hex }} />
      </div>
      <input className="hue" type="range" min={0} max={359} aria-label="Teinte" value={c.h} onChange={(e) => tone({ h: Number(e.target.value) })} />
      <div className="row" style={{ gap: 10 }}><span aria-hidden="true" style={{ width: 40, height: 40, flex: 'none', borderRadius: 9, background: hex, boxShadow: 'inset 0 0 0 1px var(--line)' }} />
        <label htmlFor="hex" style={{ fontWeight: 600, fontSize: 14 }}>Code</label>
        <input id="hex" className="field grow" value={c.draft} maxLength={7} spellCheck={false} onChange={(e) => { const v = e.target.value.trim(), h = (v[0] === '#' ? v : '#' + v).toUpperCase(); if (isHex(h)) exact(h); else setC({ ...c, draft: v }); }} /></div>
      <div className="six">{ACCENTS.map(([k, label, v]) => <button key={k} type="button" aria-label={label} data-tip={label} style={{ background: v }} onClick={() => exact(v)} />)}</div>
    </section>
  );
}
