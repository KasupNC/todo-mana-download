/** Une tâche en quelques touches (2027-01-01) : la petite fenêtre du raccourci de Windows, et la partie « Raccourcis » de Paramètres. */
import { useEffect, useRef, useState } from 'react';
import { addTask } from '../coeur/actions';
import { isShortcut, keysOf, QUICK, shortcutOf } from '../coeur/raccourcis';
import { addDays } from '../coeur/jours';
import { DEFAULT_LIST, sorted } from '../coeur/schema';
import { Icon, Logo } from './icons';
import { current, mana, run, save, useApp } from './store';
import { cssVars, useAccent } from './theme';

export function QuickWindow() {
  const { state, settings: o, today } = useApp(), box = useRef<HTMLInputElement>(null), [title, setTitle] = useState(''), [day, setDay] = useState<string | null>(null), [star, setStar] = useState(false), [done, setDone] = useState(''), tomorrow = addDays(today, 1), list = state.lists[o.quickList] ? o.quickList : DEFAULT_LIST;
  const close = () => mana.closeQuick?.();
  useEffect(() => {
    const focus = () => box.current?.focus(), key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
    // Un clic ailleurs ferme la fenêtre, sauf si une tâche est commencée.
    const blur = () => { if (!box.current?.value.trim()) close(); };
    focus(); window.addEventListener('focus', focus); window.addEventListener('blur', blur); window.addEventListener('keydown', key);
    return () => { window.removeEventListener('focus', focus); window.removeEventListener('blur', blur); window.removeEventListener('keydown', key); };
  }, []);
  const add = (more: boolean) => {
    const v = title.trim().replace(/\s+/g, ' '); if (!v) { box.current?.focus(); return; }
    run(addTask(current(), { list, title: v, due: day, star }, o.newFirst).ops);
    if (!more) { close(); return; }
    setTitle(''); setDone(v); box.current?.focus();
  };
  const chip = (d: string, name: string) => <button type="button" className={'chip' + (day === d ? ' on' : '')} aria-pressed={day === d} onClick={() => { setDay(day === d ? null : d); box.current?.focus(); }}>{name}</button>;
  return (
    <div className="app rapide" style={cssVars(useAccent())}>
      <form onSubmit={(e) => { e.preventDefault(); add(false); }}>
        <div className="row"><Logo size={24} /><input ref={box} className="grow" aria-label="Nouvelle tâche" placeholder="Nouvelle tâche" maxLength={2000} value={title} onChange={(e) => { setTitle(e.target.value); setDone(''); }} onKeyDown={(e) => { if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); add(true); } }} />
          <button type="button" className="ib s" aria-label="Fermer" data-tip="Fermer" onClick={close}><Icon n="close" size={16} /></button></div>
        <div className="wrap choix"><select className="sel" aria-label="Liste de la tâche" value={list} onChange={(e) => { save('quickList', e.target.value); box.current?.focus(); }}><option value={DEFAULT_LIST}>Tâches</option>{sorted(state.lists).map((l) => <option key={l.id} value={l.id}>{(l.emoji ? l.emoji + ' ' : '') + l.name}</option>)}</select>
          {chip(today, 'Aujourd’hui')}{chip(tomorrow, 'Demain')}<button type="button" className={'chip' + (star ? ' on' : '')} aria-label="Important" data-tip="Important" aria-pressed={star} onClick={() => { setStar(!star); box.current?.focus(); }}><Icon n="star" size={18} fill={star ? 'currentColor' : 'none'} /></button>
          <button className="btn go" disabled={!title.trim()}>Ajouter</button></div>
        <p className="mut" role="status">{done ? `Ajoutée : ${done}` : 'Entrée pour ajouter, Maj + Entrée pour en écrire une autre, Échap pour fermer.'}</p>
      </form>
    </div>
  );
}

export function Keys({ keys }: { keys: string[] }) { return <span className="keys">{keys.map((k, i) => <span key={k}>{i > 0 && <span aria-hidden="true">+</span>}<kbd>{k}</kbd></span>)}</span>; }
/** Taper le raccourci voulu. Pendant ce temps, l'ancien ne répond plus. */
function Recorder({ close }: { close: () => void }) {
  const [bad, setBad] = useState(false), box = useRef<HTMLButtonElement>(null), shut = useRef(close); shut.current = close;
  useEffect(() => { mana.holdQuick?.(true); box.current?.focus(); const out = () => shut.current(); window.addEventListener('blur', out); return () => { window.removeEventListener('blur', out); mana.holdQuick?.(false); }; }, []);
  return <button ref={box} type="button" className="btn line rec" onBlur={close} onKeyDown={(e) => {
    if (e.key === 'Tab') return; e.preventDefault(); e.stopPropagation(); if (e.key === 'Escape') { close(); return; } if (/^(Control|Alt|AltGraph|Shift|Meta)$/.test(e.key)) return;
    const s = shortcutOf(e); if (!s) { setBad(true); return; } save('quickKeys', s); close();
  }}>{bad ? 'Il faut deux touches parmi Ctrl, Alt et Maj, puis une lettre ou un chiffre.' : 'Tapez le nouveau raccourci…'}</button>;
}
export function ShortcutSettings() {
  const { settings: o, lock } = useApp(), [typing, setTyping] = useState(false), [taken, setTaken] = useState(false), keys = isShortcut(o.quickKeys) ? o.quickKeys : QUICK;
  useEffect(() => { if (!o.quickOn || typing) { setTaken(false); return; } let on = true; const t = setTimeout(() => void mana.quickReady?.().then((ok) => { if (on) setTaken(!ok); }), 250); return () => { on = false; clearTimeout(t); }; }, [o.quickOn, o.quickKeys, typing]);
  const rows: [string, string[]][] = [['Nouvelle tâche', ['Ctrl', 'N']], ...(o.useNotes ? [['Nouvelle note', ['Ctrl', 'Maj', 'N']]] as [string, string[]][] : []), ...(o.usePins ? [['Nouveau pense-bête', ['Ctrl', 'Maj', 'P']]] as [string, string[]][] : []), ['Rechercher', ['Ctrl', 'F']], ['Annuler la dernière action', ['Ctrl', 'Z']], ['Imprimer la page ouverte', ['Ctrl', 'P']],
    ['Ouvrir une page du menu, de haut en bas, sans compter la « Corbeille »', ['Ctrl', '1…9']], ['Ouvrir « Paramètres »', ['Ctrl', ',']], ...(lock.kind ? [['Verrouiller Todo Mana', ['Ctrl', 'L']]] as [string, string[]][] : []), ['Ouvrir le manuel', ['F1']], ['Renommer la tâche choisie', ['F2']], ['Supprimer les lignes choisies', ['Suppr']], ['Fermer le détail d’une tâche', ['Échap']]];
  return <>
    <section><h3>Depuis tous vos programmes</h3><div className="box"><div className="set"><span className="grow">Créer une tâche avec un raccourci de Windows<small>Une petite fenêtre s’ouvre par-dessus votre travail, tant que Todo Mana est ouvert, même fenêtre fermée.</small></span><button type="button" className="switch" role="switch" aria-checked={o.quickOn} aria-label="Créer une tâche avec un raccourci de Windows" onClick={() => save('quickOn', !o.quickOn)}><i /></button></div>
      {o.quickOn && <div className="set" style={{ flexWrap: 'wrap' }}><span className="grow">Raccourci{taken && <small className="late" role="alert">Un autre programme utilise déjà ce raccourci. Choisissez-en un autre.</small>}</span>{typing ? <Recorder close={() => setTyping(false)} /> : <><Keys keys={keysOf(keys)} /><button type="button" className="btn line" onClick={() => setTyping(true)}>Changer</button>{keys !== QUICK && <button type="button" className="btn line" onClick={() => save('quickKeys', QUICK)}>Rétablir</button>}</>}</div>}</div></section>
    <section><h3>Dans Todo Mana</h3><div className="box">{rows.map(([name, k]) => <div key={name} className="set key"><span className="grow">{name}</span><Keys keys={k} /></div>)}</div></section>
  </>;
}
