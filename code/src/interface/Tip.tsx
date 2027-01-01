/** Info-bulles : le texte de « data-tip » s'affiche près d'un élément quand la souris s'y arrête ou quand le clavier y arrive. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const DELAY = 450;
export function Tips() {
  const [at, setAt] = useState<HTMLElement | null>(null), box = useRef<HTMLDivElement>(null), text = at?.dataset.tip ?? '';
  useEffect(() => {
    let timer = 0, now: HTMLElement | null = null;
    const show = (el: HTMLElement | null, wait: number) => { if (el === now) return; now = el; clearTimeout(timer); if (!el) { setAt(null); return; } timer = window.setTimeout(() => { if (el.isConnected) setAt(el); }, wait); };
    const over = (e: Event) => show((e.target as Element).closest<HTMLElement>('[data-tip]'), DELAY), hide = () => show(null, 0);
    // Un clic ferme la bulle, et la souris doit sortir puis revenir pour la rouvrir.
    const down = () => { clearTimeout(timer); setAt(null); };
    const focus = (e: Event) => { const el = e.target as HTMLElement; if (el.dataset?.tip && el.matches(':focus-visible')) show(el, 0); }, key = (e: KeyboardEvent) => { if (e.key === 'Escape') down(); };
    const all: [string, (e: never) => void][] = [['pointerover', over], ['pointerdown', down], ['contextmenu', down], ['focusin', focus], ['focusout', hide], ['scroll', hide], ['dragstart', down], ['keydown', key]];
    for (const [n, f] of all) document.addEventListener(n, f as EventListener, true);
    document.documentElement.addEventListener('pointerleave', hide); window.addEventListener('blur', hide);
    return () => { clearTimeout(timer); for (const [n, f] of all) document.removeEventListener(n, f as EventListener, true); document.documentElement.removeEventListener('pointerleave', hide); window.removeEventListener('blur', hide); };
  }, []);
  // Sous l'élément, ou au-dessus s'il n'y a pas la place, sans jamais sortir de la fenêtre : un pense-bête est petit.
  useLayoutEffect(() => {
    const b = box.current;
    if (!b || !at) return;
    const r = at.getBoundingClientRect(), w = b.offsetWidth, h = b.offsetHeight, under = r.bottom + 7 + h <= innerHeight - 6;
    b.style.left = Math.max(6, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 6)) + 'px';
    b.style.top = (under ? r.bottom + 7 : Math.max(6, r.top - h - 7)) + 'px';
    if (text === at.getAttribute('aria-label')) return;
    at.setAttribute('aria-describedby', 'bulle'); return () => at.removeAttribute('aria-describedby');
  }, [at, text]);
  return at && text ? <div ref={box} id="bulle" className="bulle" role="tooltip">{text}</div> : null;
}
