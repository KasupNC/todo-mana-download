/** « À activer dans votre compte » : la petite bulle qui s'ouvre sous « En ligne » quand ce choix est éteint. */
import { useEffect, useRef } from 'react';
import { TURN_ON } from './compte';
import { Icon, IconButton } from './icons';

const WIDE = 312;
/** « at » : le bouton cliqué, que la bulle montre du doigt. */
export function Reserved({ at, close, go }: { at: HTMLElement; close: () => void; go: (v: string) => void }) {
  const box = useRef<HTMLElement>(null), shut = useRef(close), b = at.getBoundingClientRect(), w = Math.min(WIDE, innerWidth - 16), mid = (b.left + b.right) / 2;
  const left = Math.max(8, Math.min(mid - w / 2, innerWidth - w - 8)), under = b.bottom + 230 < innerHeight, tip = Math.max(18, Math.min(mid - left, w - 18));
  shut.current = close;
  useEffect(() => {
    box.current?.querySelector<HTMLElement>('.btn')?.focus({ preventScroll: true });
    const out = (e: Event) => { if (!box.current?.contains(e.target as Node)) shut.current(); }, gone = () => shut.current();
    window.addEventListener('pointerdown', out, true); window.addEventListener('resize', gone);
    return () => { window.removeEventListener('pointerdown', out, true); window.removeEventListener('resize', gone); };
  }, []);
  return (
    <section ref={box} className="tip" role="dialog" aria-labelledby="tiph" aria-describedby="tipp" style={{ left, width: w, ...(under ? { top: b.bottom + 12 } : { bottom: innerHeight - b.top + 12 }) }} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); at.focus(); } }}>
      <svg aria-hidden="true" width="24" height="12" viewBox="0 0 24 12" style={{ left: tip - 12, ...(under ? { top: -11 } : { bottom: -11, transform: 'scaleY(-1)' }) }}><path d="M0 12L12 0l12 12z" /></svg>
      <div className="row" style={{ gap: 10 }}><Icon n="cloud" w={2} /><strong id="tiph" className="grow" style={{ fontSize: 16 }}>{TURN_ON.title}</strong><IconButton className="s" label="Fermer" n="close" size={15} onClick={close} /></div>
      <p id="tipp">{TURN_ON.text}</p><button type="button" className="btn" onClick={() => go('sync')}>Ouvrir « Gestion du compte »</button>
    </section>
  );
}
