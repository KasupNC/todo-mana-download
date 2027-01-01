/** Page « Pense-bêtes » : chaque papier s'écrit sur place. Il montre le même contenu que sur le bureau. */
import { useRef, useState } from 'react';
import { addPin, pinContent, pinOn } from '../coeur/actions';
import { INK, inkOn, nextPaper } from '../coeur/colors';
import { sorted, type Op, type PinRow } from '../coeur/schema';
import { retyped } from '../coeur/notes';
import { ColorPicker } from './ColorPicker';
import { Icon } from './icons';
import { Add } from './Pages';
import { PinLines } from './PinLines';
import { askToss } from './trash';
import { run, say, useApp } from './store';

export function PinsPage() {
  const { state, settings: o } = useApp(), all = sorted(state.pins), pins = all.filter((p) => pinOn(o, p)), [pk, setPk] = useState<{ id: string; x: number; y: number } | null>(null), picked = pk && state.pins[pk.id];
  const add = () => { const r = addPin(state, { color: nextPaper(all.at(-1)?.color) }, o.pinsOnTop); run(r.ops); say('Pense-bête posé sur le bureau'); };
  const palette = (id: string, r: DOMRect) => setPk({ id, x: r.right + 278 < innerWidth ? r.right + 10 : r.left - 278 > 0 ? r.left - 278 : (innerWidth - 268) / 2, y: Math.max(8, Math.min(r.top, innerHeight - 384)) });
  return (
    <main className="main">
      <div className="head"><div style={{ flex: '1 1 240px' }}><h1>Pense-bêtes</h1><div className="sub">Écrivez ici ou sur le bureau : le contenu est le même.</div></div><Add kind="pin" label="Nouveau pense-bête" onClick={add} /></div>
      <div className="scr" style={{ flex: 1, padding: '0 28px 24px', display: 'flex', flexDirection: 'column' }}>
        {pins.length ? <div className="pg">{pins.map((p) => <Paper key={p.id} p={p} palette={palette} />)}</div>
          : <div className="empty">{o.useNotes ? 'Aucun pense-bête. Créez-en un ici, depuis une liste, une tâche ou une note.' : 'Aucun pense-bête. Créez-en un ici, depuis une liste ou une tâche.'}</div>}
      </div>
      {pk && picked && <><button type="button" className="back" style={{ position: 'fixed', zIndex: 64 }} aria-label="Fermer la palette" tabIndex={-1} onClick={() => setPk(null)} /><ColorPicker key={pk.id} pop color={picked.color} style={{ left: pk.x, top: pk.y }} onPick={(color) => run([{ table: 'pins', id: pk.id, set: { color } }])} onClose={() => setPk(null)} /></>}
    </main>
  );
}

function Paper({ p, palette }: { p: PinRow; palette: (id: string, at: DOMRect) => void }) {
  const { state } = useApp(), body = useRef<HTMLTextAreaElement>(null), c = pinContent(state, p), ink = inkOn(p.color), white = ink === '#FFFFFF', soft = white ? 'rgba(255,255,255,.18)' : 'rgba(30,26,54,.12)', shown = !!state.pin_windows[p.id]?.shown;
  const desk = shown ? 'Retirer du bureau' : 'Poser sur le bureau', name = c.head || c.items[0]?.text || c.text?.split('\n').find((l) => l.trim()) || 'Pense-bête vide';
  const put = (table: 'pins' | 'notes', id: string, set: Record<string, string>) => run([{ table, id, set } as Op]);
  const title = p.kind === 'note' ? { value: c.head, put: (v: string) => put('notes', p.ref!, { title: v }) } : p.kind === 'text' ? { value: p.title, put: (v: string) => put('pins', p.id, { title: v }) } : null;
  return (
    <section className="pc" aria-label={'Pense-bête : ' + name} style={{ background: p.color, color: ink }}>
      <div className="x scr">
        {title ? <input className="pt" aria-label="Titre du pense-bête" placeholder="Titre" maxLength={p.kind === 'note' ? 2000 : 60} value={title.value} onChange={(e) => title.put(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); body.current?.focus(); } }} />
          : null}
        {c.text !== null ? <textarea ref={body} aria-label="Texte du pense-bête" placeholder="Écrire ici" value={c.text} onChange={(e) => (p.kind === 'note' ? put('notes', p.ref!, { ...retyped(state.notes[p.ref!]!, e.target.value) }) : put('pins', p.id, { text: e.target.value }))} />
          : <PinLines p={p} />}
      </div>
      <div className="a"><button type="button" aria-label={desk} data-tip={desk} style={shown ? { background: soft } : { background: ink, color: white ? INK : '#FFFFFF' }} onClick={() => run([{ table: 'pin_windows', id: p.id, set: { shown: !shown } }])}><Icon n={shown ? 'deskOff' : 'deskOn'} size={21} /></button>
        <button type="button" aria-label="Changer la couleur" data-tip="Changer la couleur" style={{ background: soft }} onClick={(e) => palette(p.id, e.currentTarget.closest('.pc')!.getBoundingClientRect())}><Icon n="drop" /></button>
        <button type="button" aria-label="Supprimer le pense-bête" data-tip="Supprimer le pense-bête" style={{ background: soft }} onClick={() => askToss('pin', [p.id], name, 'Pense-bête supprimé')}><Icon n="trash" /></button></div>
    </section>
  );
}
