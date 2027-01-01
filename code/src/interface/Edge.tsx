/** Les deux bords à glisser : à droite du menu de gauche, et à gauche du détail d'une tâche. */
import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { DETAIL, SIDEBAR, widths } from '../coeur/settings';
import { save, useApp } from './store';
import { useWidth } from './theme';

type Which = 'sideWidth' | 'detWidth';
export interface Fit { wide: number; least: number; most: number }
/** Largeurs du menu et du détail dans cette fenêtre, et ce qu'il faut pour les changer. Pendant le geste, rien n'est encore enregistré. */
export function usePanes(): { side: number; det: number; edge: (w: Which) => EdgeProps } {
  const { settings: o } = useApp(), total = useWidth(), [pull, setPull] = useState<{ which: Which; to: number } | null>(null);
  const want = { sideWidth: o.sideWidth, detWidth: o.detWidth }; if (pull) want[pull.which] = pull.to;
  const w = widths(total, want.sideWidth, want.detWidth);
  return { side: w.side, det: w.det, edge: (which) => ({ which, wide: which === 'sideWidth' ? w.side : w.det, least: which === 'sideWidth' ? SIDEBAR.min : DETAIL.min, most: which === 'sideWidth' ? w.sideMost : w.detMost, pull: (to) => setPull(to === null ? null : { which, to }) }) };
}
export interface EdgeProps extends Fit { which: Which; pull: (to: number | null) => void }
const STEP = 16;
export function Edge({ which, wide, least, most, pull }: EdgeProps) {
  const [on, setOn] = useState(false), left = which === 'sideWidth', way = left ? 1 : -1, what = left ? 'le menu' : 'le détail';
  if (most <= least) return null; // la fenêtre est trop étroite pour élargir quoi que ce soit
  const fit = (n: number) => Math.round(Math.max(least, Math.min(most, n)));
  const start = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button) return;
    e.preventDefault(); setOn(true);
    const el = e.currentTarget, x = e.clientX; let now = wide;
    const move = (m: globalThis.PointerEvent) => { now = fit(wide + (m.clientX - x) * way); pull(now); };
    const end = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end); setOn(false); if (now !== wide) save(which, now); pull(null); };
    el.setPointerCapture(e.pointerId); el.addEventListener('pointermove', move); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  };
  const key = (e: KeyboardEvent) => { const to = { ArrowRight: wide + STEP * way, ArrowLeft: wide - STEP * way, Home: least, End: most }[e.key]; if (to !== undefined) { e.preventDefault(); save(which, fit(to)); } };
  return <div className={'edge ' + (left ? 'r' : 'l') + (on ? ' on' : '')} role="separator" tabIndex={0} aria-orientation="vertical" aria-label={'Largeur ' + (left ? 'du menu' : 'du détail')} aria-valuemin={least} aria-valuemax={most} aria-valuenow={wide} data-tip={`Glissez pour élargir ${what}. Double-clic : largeur d’origine`} onPointerDown={start} onDoubleClick={() => save(which, least)} onKeyDown={key} />;
}
