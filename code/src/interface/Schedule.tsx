/** Dans le détail d'une tâche : son échéance ou, si on le veut, son début, sa durée et sa fin. Les trois sont liés (maquette du calendrier, 2026-12-31). */
import { useState, type RefObject } from 'react';
import { dropSpan, setSpan } from '../coeur/actions';
import { DAYS, daysText, length, LENGTHS, lengthShort, lengthText, mins, spanOf, suggested, withEnd, withLength, withStart, type Span } from '../coeur/horaire';
import type { TaskRow } from '../coeur/schema';
import { Icon } from './icons';
import { run, useApp } from './store';
import { DayField, HourField } from './When';

const Gap = () => <i style={{ width: 20, flex: 'none' }} />;
/** « date » : change l'échéance seule. « fresh » : le rythme vient d'être choisi, il suit encore la date. */
export function Schedule({ t, today, date, fresh }: { t: TaskRow; today: string; date: (d: string) => void; fresh: RefObject<boolean> }) {
  const { settings } = useApp(), [bad, setBad] = useState(false), [free, setFree] = useState(false), x = spanOf(t);
  const set = (to: Span | null): boolean => { setBad(!to); if (!to) return false; run(setSpan(t, to, fresh.current)); return true; };
  const begin = () => { const n = new Date(); setFree(false); set(suggested(t.due, today, n.getHours() * 60 + n.getMinutes())); };
  if (!x) return (<>
    <div><label className="k" htmlFor="due">Échéance</label><DayField id="due" label="Échéance" value={t.due ?? ''} today={today} change={date} />{t.due && <button type="button" className="ib x hov" aria-label="Retirer l’échéance" data-tip="Retirer l’échéance" onClick={() => date('')}><Icon n="close" size={14} /></button>}</div>
    <div className="addw"><button type="button" className="btn line" onClick={begin}><Icon n="clock" size={18} />Ajouter un début et une fin</button>
      {settings.useCalendar && <p className="mut">{t.due ? 'Sans horaire, la tâche s’affiche en haut de sa journée dans le Calendrier.' : 'Avec une échéance ou un début, la tâche s’affiche dans le Calendrier.'}</p>}</div></>);
  const { s, e } = x, n = length(x), timed = !!s.h, choices = timed ? LENGTHS : DAYS, other = free && timed, midnight = e?.h === '00:00' && e.d !== t.due;
  const lengthen = (v: string) => { setFree(v === 'autre'); if (v !== 'autre') set(withLength(x, Number(v))); else if (!n) set(withLength(x, 60)); };
  const part = (v: string, most: number) => Math.max(0, Math.min(most, Math.round(Number(v)) || 0));
  return (<>
    <div className="two"><div className="l"><label className="k" htmlFor="start">Début</label><DayField id="start" label="Jour du début" value={s.d} today={today} strict change={(d) => (d ? set(withStart(x, d, s.h)) : false)} />
      <button type="button" className="ib x hov" aria-label="Retirer le début et la fin" data-tip="Retirer le début et la fin" onClick={() => { setBad(false); run(dropSpan(t)); }}><Icon n="close" size={14} /></button></div>
      <div className="l"><span className="k" /><HourField label="Heure du début" value={s.h} strict none="Sans heure" change={(h) => set(withStart(x, s.d, h))} /><Gap /></div></div>
    <div className="two"><div className="l"><label className="k" htmlFor="long">Durée</label><select id="long" value={other ? 'autre' : String(n)} onChange={(v) => lengthen(v.target.value)}>
      {timed && <option value="0">Aucune</option>}{choices.map((k) => <option key={k} value={k}>{timed ? lengthText(k) : daysText(k)}</option>)}{n > 0 && !choices.includes(n) && <option value={n}>{timed ? lengthText(n) : daysText(n)}</option>}{timed && <option value="autre">Autre durée</option>}</select><Gap /></div>
      {other && <div className="l durx"><span className="k" /><label><input type="number" min={0} max={999} aria-label="Heures" value={Math.floor(n / 60)} onChange={(v) => set(withLength(x, part(v.target.value, 999) * 60 + (n % 60)))} /><span>h</span></label><label><input type="number" min={0} max={59} step={5} aria-label="Minutes" value={n % 60} onChange={(v) => set(withLength(x, Math.floor(n / 60) * 60 + part(v.target.value, 59)))} /><span>min</span></label></div>}</div>
    <div className="two"><div className="l"><label className="k" htmlFor="end">Fin</label><DayField id="end" label="Jour de la fin" value={e?.d ?? (timed ? '' : s.d)} today={today} strict change={(d) => { setFree(false); return set(withEnd(x, d, e?.h ?? '')); }} /><Gap /></div>
      {timed && <div className="l"><span className="k" /><HourField label="Heure de la fin" value={e?.h ?? ''} strict after={!e || e.d === s.d ? s.h : undefined} more={(h) => lengthShort(mins(h) - mins(s.h) + (e && e.d !== s.d ? length({ s: { ...s, h: '00:00' }, e: { ...e, h: '00:00' } }) : 0))} change={(h) => { setFree(false); return set(h ? withEnd(x, e?.d ?? s.d, h) : withLength(x, 0)); }} /><Gap /></div>}
      <p className={'sumw' + (bad ? ' bad' : '')} role="status">{bad ? 'La fin est avant le début. Choisissez une fin plus tard.' : midnight ? 'Finie à minuit, la tâche a pour échéance le jour d’avant.' : 'Le jour de la fin est aussi l’échéance.'}</p></div></>);
}
