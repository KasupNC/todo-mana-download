/** Page « Corbeille » : ce qui a été supprimé depuis trente jours, à restaurer un par un ou d'un coup (2027-01-01). */
import { useState, type MouseEvent } from 'react';
import { BIN_DAYS, binOf, daysLeft, type BinKind, type BinRow } from '../coeur/corbeille';
import { isoDay } from '../coeur/dates';
import { dayLabel, low } from '../coeur/jours';
import { Icon } from './icons';
import { ContextMenu, type MenuItem } from './Menu';
import { useApp } from './store';
import { about, blocked, destroy, restore, SIGN } from './trash';

/** Le clic droit sur « Corbeille », dans le menu de gauche. */
export function binMenu(all: BinRow[], open: () => void): MenuItem[] {
  return [{ icon: 'open', label: 'Ouvrir la Corbeille', go: open }, ...(all.length ? [{ icon: 'undo', label: 'Tout restaurer', go: () => restore(all) }, { icon: 'trash', label: 'Vider la Corbeille', red: true, go: () => destroy(all, true) }] as MenuItem[] : [])];
}

export function BinPage() {
  const { state, today } = useApp(), all = binOf(state), [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null), m = menu && state.bin[menu.id];
  const open = (id: string) => (e: MouseEvent) => { e.preventDefault(); const b = e.currentTarget.getBoundingClientRect(), hand = !e.clientX && !e.clientY; setMenu({ id, x: hand ? b.left + 40 : e.clientX, y: hand ? b.bottom : e.clientY }); };
  return (
    <main className="main">
      <div className="head"><div style={{ flex: '1 1 240px' }}><h1>Corbeille</h1><div className="sub">{`Ce que vous supprimez reste ici ${BIN_DAYS} jours.`}</div></div>
        {all.length > 0 && <div className="wrap" style={{ gap: 8 }}><button type="button" className="btn" onClick={() => restore(all)}><Icon n="undo" size={18} w={2} />Tout restaurer</button><button type="button" className="btn line" onClick={() => destroy(all, true)}><Icon n="trash" size={18} />Vider</button></div>}</div>
      <div className="scr bin">
        {all.length ? <ul aria-label="Éléments supprimés">{all.map((r) => { const name = r.name || 'Sans titre', no = blocked(r), left = daysLeft(r); return (
          <li key={r.id} data-kind={r.kind} onContextMenu={open(r.id)}><Icon n={SIGN[r.kind as BinKind] ?? 'note'} />
            <span className="grow"><b className="cut">{name}</b><span className="mut">{about(r)}</span></span>
            <span className="mut since"><span>{`Supprimé : ${low(dayLabel(isoDay(new Date(r.at)), today))}`}</span><span>{left > 1 ? `Encore ${left} jours` : 'Dernier jour'}</span></span>
            <button type="button" className="ib" aria-label={'Restaurer ' + name} data-tip={no || 'Restaurer'} aria-disabled={!!no} onClick={() => restore([r])}><Icon n="undo" size={19} w={2} /></button>
            <button type="button" className="ib" aria-label={`Supprimer définitivement ${name}`} data-tip="Supprimer définitivement" onClick={() => destroy([r])}><Icon n="trash" size={19} /></button></li>); })}</ul>
          : <div className="empty">La Corbeille est vide.</div>}
      </div>
      {menu && m && <ContextMenu key={menu.x + '-' + menu.y} label={m.name || 'Sans titre'} sign={<Icon n={SIGN[m.kind as BinKind] ?? 'note'} size={18} />} x={menu.x} y={menu.y} close={() => setMenu(null)} items={[{ icon: 'undo', label: 'Restaurer', go: () => restore([m]) }, { icon: 'trash', label: 'Supprimer définitivement', red: true, go: () => destroy([m]) }]} />}
    </main>
  );
}
