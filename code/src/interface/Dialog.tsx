/**
 * Une étape dans sa propre fenêtre, au-dessus de la page : choisir un code, changer un mot de passe, activer une protection.
 * Elle se ferme avec « Annuler » ou Échap, jamais en cliquant à côté : la saisie serait perdue.
 */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cover } from './store';

export function Dialog({ title, close, big, wide, children }: { title: string; /** Absent quand il faut d'abord lire, noter ou répondre. */ close?: () => void; /** Pour des images. */ big?: boolean; /** Pour trois boutons sur une ligne. */ wide?: boolean; children: ReactNode }) {
  const box = useRef<HTMLElement>(null), [before] = useState(() => document.activeElement as HTMLElement | null);
  const stops = () => [...(box.current?.querySelectorAll<HTMLElement>('input:not([hidden]), select, textarea, button:not(:disabled)') ?? [])];
  // La page derrière ne répond plus. À la fermeture, le clavier revient au bouton qui a ouvert la fenêtre.
  useLayoutEffect(() => { cover(true); return () => { cover(false); setTimeout(() => { if (before?.isConnected && document.activeElement === document.body) before.focus(); }); }; }, [before]);
  // D'une étape à la suivante, le clavier reste dans la fenêtre.
  useEffect(() => {
    const el = box.current!, hold = () => { if (!el.contains(document.activeElement)) (stops()[0] ?? el).focus(); }, look = new MutationObserver(hold);
    hold(); look.observe(el, { childList: true, subtree: true }); return () => look.disconnect();
  }, []);
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close?.(); }
    else if (e.key === 'Tab') { e.preventDefault(); const all = stops(), i = all.indexOf(document.activeElement as HTMLElement); all.at((i + (e.shiftKey ? -1 : 1)) % all.length)?.focus(); }
    else if (e.ctrlKey) e.stopPropagation();
  };
  return createPortal(<div className="ask dlg" onKeyDown={key}><section ref={box} className={big ? 'big' : wide ? 'broad' : undefined} role="dialog" aria-modal="true" aria-labelledby="dlgh" tabIndex={-1}><h2 id="dlgh">{title}</h2><div className="scr">{children}</div></section></div>, document.querySelector('.app')!);
}
