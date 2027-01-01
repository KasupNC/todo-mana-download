/** Un pense-bête posé sur le bureau : chacun est une petite fenêtre Windows. */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { pinContent } from '../coeur/actions';
import { inkOn } from '../coeur/colors';
import { retyped } from '../coeur/notes';
import type { Op } from '../coeur/schema';
import { ColorPicker } from './ColorPicker';
import { Icon } from './icons';
import { PinLines } from './PinLines';
import { mana, run, useApp } from './store';
import { cssVars, useAccent } from './theme';

const Dots = () => <svg aria-hidden="true" width="18" height="10" fill="currentColor">{[3, 9, 15].flatMap((x) => [2, 8].map((y) => <circle key={x + '-' + y} cx={x} cy={y} r="1.3" />))}</svg>;
const Fold = () => <svg className="fold" aria-hidden="true" width="18" height="18" viewBox="0 0 20 20"><path d="M20 0L0 20V4a4 4 0 0 1 4-4z" fill="rgba(30,26,54,.2)" /></svg>;
const shade = (ink: string) => (ink === '#FFFFFF' ? 'rgba(255,255,255,.18)' : 'rgba(30,26,54,.12)');

/** Verrouillé : le papier reste à sa place, sans rien de ce qu'il dit. Un clic demande le code (2026-12-31). */
export function ShutPin({ id, color }: { id: string; color: string }) {
  const ink = inkOn(color);
  return (
    <section className="pw" aria-label="Pense-bête verrouillé" style={{ background: color, color: ink }}>
      <div className="ph" style={{ background: shade(ink) }}><span className="grip" style={{ display: 'grid', placeItems: 'center' }}><Dots /></span></div>
      <button type="button" className="mask" onClick={() => mana.askCode?.(id)}><Icon n="lock" size={34} w={1.8} /><span>Verrouillé</span><small>Cliquez pour saisir votre code.</small></button><Fold />
    </section>
  );
}

export function PinWindow({ id }: { id: string }) {
  const { state } = useApp(), p = state.pins[id], [flash, setFlash] = useState(0), text = useRef<HTMLTextAreaElement>(null), named = useRef(false);
  useEffect(() => { mana.onFlash(() => setFlash((n) => n + 1)); if (text.current && !text.current.value) text.current.focus(); }, []);
  if (!p) return null;
  const win = state.pin_windows[id], c = pinContent(state, p), ink = inkOn(p.color), white = ink === '#FFFFFF';
  const soft = shade(ink), back = white ? '#1E1A36' : '#FFFFFF';
  // La barre du haut n'a aucun texte (2026-12-30) : elle sert à déplacer le papier et porte ses boutons. Le titre est sur le papier, et celui d'une note ou d'un texte libre s'y modifie.
  const own = p.kind === 'note' || p.kind === 'text';
  // Sans titre, le papier reste nu. Un titre qu'on vide garde sa ligne tant que le pense-bête est ouvert.
  if (c.head) named.current = true;
  const title = own && <input className="pt" aria-label="Titre du pense-bête" placeholder="Titre" maxLength={p.kind === 'note' ? 2000 : 60} value={c.head} onChange={(e) => run([p.kind === 'note' ? { table: 'notes', id: p.ref!, set: { title: e.target.value } } : { table: 'pins', id, set: { title: e.target.value } }])} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); text.current?.focus(); } }} />;
  const put = (set: Extract<Op, { table: 'pin_windows' }>['set']) => run([{ table: 'pin_windows', id, set }]);
  const edit = (v: string) => run([p.kind === 'note' ? { table: 'notes', id: p.ref!, set: retyped(state.notes[p.ref!]!, v) } : { table: 'pins', id, set: { text: v } }]);
  const nudge = (e: KeyboardEvent) => { const d = ({ ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] } as Record<string, [number, number]>)[e.key]; if (d) { e.preventDefault(); mana.nudgePin(id, d[0], d[1]); } };
  return (
    <section key={flash} className={'pw' + (flash ? ' flash' : '')} aria-label="Pense-bête" style={{ background: p.color, color: ink }}>
      <div className="ph" style={{ background: soft }}>
        <button type="button" className="grip" aria-label="Déplacer le pense-bête avec les flèches du clavier" onKeyDown={nudge}><Dots /></button>
        <span className="grow" />
        <button type="button" className="tp" aria-label="Garder au premier plan" data-tip={win?.top ? 'Ne plus garder au premier plan' : 'Garder au premier plan'} aria-pressed={!!win?.top} onClick={() => put({ top: !win?.top })} style={win?.top ? { background: ink, color: back } : undefined}><Icon n="top" size={17} w={2} /></button>
        <button type="button" aria-label="Changer la couleur" data-tip="Changer la couleur" onClick={() => mana.openPicker(id)}><Icon n="drop" size={17} w={2} /></button>
        <button type="button" aria-label="Retirer du bureau" data-tip="Retirer du bureau" onClick={() => put({ shown: false })}><Icon n="close" size={17} w={2} /></button>
      </div>
      {title && named.current && <div className="in">{title}</div>}
      {c.text !== null ? <textarea ref={text} aria-label="Texte du pense-bête" placeholder="Écrire ici" value={c.text} onChange={(e) => edit(e.target.value)} />
        : <div className="its scr"><PinLines p={p} desk title /></div>}
      <Fold />
    </section>
  );
}

export function PickerWindow({ id }: { id: string }) {
  const p = useApp().state.pins[id], a = useAccent();
  return p ? <div style={cssVars(a)}><ColorPicker color={p.color} onPick={(color) => run([{ table: 'pins', id, set: { color } }])} onClose={() => mana.closePicker()} /></div> : null;
}
