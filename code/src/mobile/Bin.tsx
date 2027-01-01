/** La « Corbeille » : ce qui a été supprimé depuis trente jours, à restaurer un par un ou d'un coup. Mêmes règles que sur Windows : src/interface/trash.ts. */
import { BIN_DAYS, binOf, daysLeft, type BinKind, type BinRow } from '../coeur/corbeille';
import { dayLabel, isoDay, low } from '../coeur/dates';
import { current, useApp } from '../interface/store';
import { about, blocked, destroy, restore, SIGN } from '../interface/trash';
import { go, type Place } from './nav';
import { Body, Head, I, menu, useHold } from './parts';

/** Dans « Listes », juste sous « Tâches », et d'une autre couleur, comme sur Windows (2027-01-01). */
export function BinLine() {
  const hold = useHold(() => { const all = binOf(current()); menu('Corbeille', [{ icon: 'open', label: 'Ouvrir la Corbeille', go: () => go('bin') }, all.length > 0 && { icon: 'undo', label: 'Tout restaurer', go: () => restore(binOf(current())) }, all.length > 0 && { icon: 'trash', label: 'Vider la Corbeille', red: true, go: () => destroy(binOf(current()), true) }]); });
  return <div className="li tobin"><button type="button" onClick={() => go('bin')} {...hold}><I n="trash" /><span className="grow cut">Corbeille</span></button></div>;
}
export function BinPage({ place }: { place: Place }) {
  const { state, today } = useApp(), all = binOf(state);
  return (<>
    <Head place={place} title="Corbeille" sub={`Ce que vous supprimez reste ici ${BIN_DAYS} jours.`} />
    <Body place={place} className="col">
      {all.length > 0 && <div className="two"><button type="button" className="btn" onClick={() => restore(all)}><I n="undo" size={20} w={2} />Tout restaurer</button><button type="button" className="btn alt" onClick={() => destroy(all, true)}><I n="trash" size={20} />Vider</button></div>}
      {all.length ? <ul className="card bin" aria-label="Éléments supprimés">{all.map((r) => <Gone key={r.id} r={r} today={today} />)}</ul> : <p className="card empty">La Corbeille est vide.</p>}
    </Body>
  </>);
}
function Gone({ r, today }: { r: BinRow; today: string }) {
  const name = r.name || 'Sans titre', no = blocked(r), left = daysLeft(r), open = () => menu(name, [{ icon: 'undo', label: 'Restaurer', go: () => restore([r]) }, { icon: 'trash', label: 'Supprimer définitivement', red: true, go: () => destroy([r]) }]), hold = useHold(open);
  return (
    <li className="row" data-kind={r.kind}><button type="button" className="t" onClick={open} {...hold}><I n={SIGN[r.kind as BinKind] ?? 'note'} /><span className="grow"><b className="block">{name}</b><small>{about(r)}</small><small>{`Supprimé : ${low(dayLabel(isoDay(new Date(r.at)), today))}`} · {left > 1 ? `Encore ${left} jours` : 'Dernier jour'}</small></span></button>
      <button type="button" className="ib" aria-label={'Restaurer ' + name} aria-disabled={!!no} onClick={() => restore([r])}><I n="undo" w={2} /></button></li>
  );
}
