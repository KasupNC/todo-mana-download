/** Le tableau de bord : des modules à choisir et à ranger. Chacun montre le début d'une page. */
import type { CSSProperties } from 'react';
import { pinContent } from '../coeur/actions';
import { boardOf, moduleContent, modules, moveModule, ROWS, shownModules, swapModule, type Module } from '../coeur/board';
import { longDay } from '../coeur/dates';
import { setting } from '../coeur/settings';
import { current, options, run, runWithUndo, save, useApp } from '../interface/store';
import { go, sheet, useLook, type Place } from './nav';
import { Body, Ck, Head, I, type Sign } from './parts';
import { edit } from './Pins';
import { lookOf, toggle } from './Tasks';

export const onBoard = (id: string): boolean => boardOf(current(), options()).includes(id);
export function swapBoard(id: string): void { const s = current(), board = boardOf(s, options()); runWithUndo([setting('board', swapModule(s, board, id))], board.includes(id) ? 'Retirée du tableau de bord' : 'Ajoutée au tableau de bord'); }
const label = (m: Module) => (m.emoji ? m.emoji + ' ' : '') + m.name;

export function BoardPage({ place }: { place: Place }) {
  const { state, settings: o, today } = useApp(), { accent, dark } = useLook(), shown = shownModules(state, o), pick = () => sheet('Modules du tableau de bord', <Chooser />);
  return (<>
    <Head place={place} title="Tableau de bord" sub={longDay(today)} acts={[{ label: 'Choisir les modules', icon: 'mods', main: true, go: pick }]} />
    <Body place={place} className="col">
      {shown.map((m) => {
        const c = moduleContent(state, m.id, o, today), look = lookOf(m.id, state, accent, dark), other = m.group === 'Autres', style: CSSProperties = other ? { background: 'var(--card)', color: 'var(--ink)' } : look.plain ? { background: 'var(--acc)', color: 'var(--accink)' } : look.style, rest = c.total - ROWS;
        const row = (key: string, sign: Sign, text: string, open: () => void) => <div key={key} className="l"><span className="ib"><I n={sign} /></span><button type="button" className="cut" onClick={open}>{text}</button></div>;
        return (
          <section key={m.id} className="mod" style={style} data-mod={m.id} aria-label={m.name}><div><h2><button type="button" className="cut" onClick={() => go(m.id)}>{label(m)}</button></h2><span className="n">{c.count || ''}</span></div>
            <div className="card in" style={other ? { boxShadow: 'inset 0 0 0 1px var(--line)' } : undefined}>
              {c.tasks.slice(0, ROWS).map((t) => <div key={t.id} className="l"><button type="button" className="ib" role="checkbox" aria-checked={t.done} aria-label={(t.done ? 'Remettre à faire : ' : 'Terminer : ') + t.title} onClick={() => toggle(t, today)}><Ck on={t.done} small /></button><button type="button" className={'cut' + (t.done ? ' struck' : '')} onClick={() => go('task', t.id)}>{t.title}</button></div>)}
              {c.notes.slice(0, ROWS).map((n) => row(n.id, 'note', n.title || 'Sans titre', () => go('note', n.id)))}
              {c.pins.slice(0, ROWS).map((p) => { const x = pinContent(state, p); return row(p.id, 'pin', x.head || x.items[0]?.text || x.text?.split('\n').find((l) => l.trim()) || 'Pense-bête vide', () => edit(p.id)); })}
              {!c.total && row('none', 'done', c.empty, () => go(m.id))}
              {rest > 0 && <button type="button" className="more" onClick={() => go(m.id)}>{rest > 1 ? `${rest} autres` : '1 autre'}</button>}
            </div></section>); })}
      {!shown.length && <p className="card empty">Votre tableau de bord est vide. Ajoutez vos premiers modules avec le bouton en haut à droite.</p>}
    </Body>
  </>);
}
/** Les modules affichés, dans leur ordre, puis tous les autres. */
function Chooser() {
  const { state, settings: o } = useApp(), board = boardOf(state, o), shown = shownModules(state, o), rest = modules(state, o).filter((m) => !shown.some((x) => x.id === m.id));
  return (<><h2 style={{ paddingBottom: 2 }}>Modules du tableau de bord</h2><p className="mut small" style={{ padding: '0 8px 8px' }}>Les flèches changent l’ordre.</p>
    <div className="scr">{[...shown, ...rest].map((m) => { const on = shown.includes(m), up = shown[shown.indexOf(m) - 1]; return (
      <div key={m.id} className="li" style={{ minHeight: 54, paddingLeft: 8 }}><span className="grow cut" style={{ fontWeight: 600 }}>{label(m)}</span>{on && up && <button type="button" className="ib" aria-label={'Monter ' + m.name} onClick={() => save('board', moveModule(board, m.id, up.id))}><I n="raise" /></button>}
        <button type="button" role="switch" aria-checked={on} aria-label={m.name} style={{ flex: 'none', display: 'grid', placeItems: 'center', width: 66, height: 48, minHeight: 48, padding: 0 }} onClick={() => run([setting('board', swapModule(state, board, m.id))])}><span className="sw"><i /></span></button></div>); })}</div></>);
}
