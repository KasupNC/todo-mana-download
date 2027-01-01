/** L'échéance d'une tâche ou, si on le veut, son début, sa durée et sa fin. Les trois sont liés, avec les règles de coeur/horaire.ts, communes avec Windows. */
import { useState } from 'react';
import { dropSpan, setDay, setSpan } from '../coeur/actions';
import { addDays, dayLabel, isDay } from '../coeur/dates';
import { DAYS, daysText, hm, length, LENGTHS, lengthText, mins, spanOf, suggested, withEnd, withLength, withStart, type Span } from '../coeur/horaire';
import type { TaskRow } from '../coeur/schema';
import { current, run, runWithUndo, useApp } from '../interface/store';
import { clock } from '../langues/langue';
import { sheet, shut } from './nav';
import { choose, Fact, T } from './parts';

export const dues = (today: string) => [[today, 'Aujourd’hui'], [addDays(today, 1), 'Demain'], [addDays(today, 7), 'Dans une semaine'], ['', 'Pas d’échéance']] as [string, string][];
export function chooseDue(now: string | null, today: string, pick: (d: string | null) => void): void { choose({ title: 'Échéance', rows: dues(today), now: now ?? '', pick: (d) => pick(d || null), other: { label: 'Autre date', type: 'date', value: now ?? '', done: pick } }); }
/** « Demain à 09:00 » */
export const moment = (at: string, today: string): string => { const day = T(dayLabel(at.slice(0, 10), today)); return at.length > 10 ? `${day} à ${clock(at.slice(11, 16))}` : day; };

/** « fresh » : le rythme vient d'être choisi, il suit encore la date. */
export function ScheduleFacts({ t, today, fresh }: { t: TaskRow; today: string; fresh: () => boolean }) {
  const { settings } = useApp(), x = spanOf(t), now = () => current().tasks[t.id];
  const day = (d: string | null) => { const t = now(); if (!t) return; if (!d && t.repeat) runWithUndo(setDay(t, null), 'Sans échéance, la tâche ne se répète plus.'); else run(setDay(t, d, fresh())); };
  const set = (to: Span) => { const t = now(); if (t) run(setSpan(t, to, fresh())); };
  if (!x) return (<>
    <Fact icon="plan" label="Échéance" value={t.due ? dayLabel(t.due, today) : ''} none="Aucune" go={() => chooseDue(t.due, today, day)} clear={() => day(null)} />
    <Fact icon="clock" label="Début et fin" value="" none="Aucun" go={() => { const n = new Date(); set(suggested(t.due, today, n.getHours() * 60 + n.getMinutes())); }} /></>);
  const { s, e } = x, n = length(x), timed = !!s.h, text = (k: number) => (timed ? (k ? lengthText(k) : 'Aucune') : daysText(k)), choices = [...(timed ? [0, ...LENGTHS] : DAYS), ...(n > 0 && !(timed ? LENGTHS : DAYS).includes(n) ? [n] : [])], at = (p: { d: string; h: string }) => moment(p.h ? `${p.d}T${p.h}` : p.d, today);
  return (<>
    <Fact icon="clock" label="Début" value={at(s)} none="" go={() => sheet('Début', <Moment title="Début" at={s} hourless make={(d, h) => withStart(x, d, h)} done={set} />)} clear={() => run(dropSpan(t))} remove="Retirer le début et la fin" />
    <Fact icon="wide" label="Durée" value={n ? text(n) : ''} none="Aucune" go={() => choose({ title: 'Durée', rows: choices.map((k) => [k, text(k)] as const), now: n, pick: (k) => set(withLength(x, k)), other: timed ? { label: 'Autre durée, en minutes', type: 'number', value: '', done: (v) => { const k = Math.round(Number(v)); if (k >= 1 && k <= 60000) set(withLength(x, k)); } } : undefined })} />
    <Fact icon="plan" label="Fin" value={e ? at(e) : timed ? '' : at(s)} none="Aucune" go={() => sheet('Fin', <Moment title="Fin" at={e ?? { d: s.d, h: timed ? hm(Math.min(1439, mins(s.h) + 60)) : '' }} timed={timed} make={(d, h) => withEnd(x, d, h)} done={set} />)} />
    <div className="sub"><p className="mut">{e?.h === '00:00' && e.d !== t.due ? 'Finie à minuit, la tâche a pour échéance le jour d’avant.' : 'Le jour de la fin est aussi l’échéance.'}{settings.useCalendar && ' La tâche s’affiche à ces heures dans le Calendrier.'}</p></div></>);
}

/** Un jour et une heure. « make » : ce que ce moment donne, ou null s'il est impossible. « hourless » : on peut se passer d'heure. « timed » : faux, seulement un jour. */
function Moment({ title, at, hourless, timed = true, make, done }: { title: string; at: { d: string; h: string }; hourless?: boolean; timed?: boolean; make: (d: string, h: string) => Span | null; done: (x: Span) => void }) {
  const { today } = useApp(), [d, setD] = useState(at.d), [h, setH] = useState(at.h), [off, setOff] = useState(hourless && !at.h), hour = off || !timed ? '' : h, ready = isDay(d) && d >= '1970' && (off || !timed || !!h), x = ready ? make(d, hour) : null;
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (x) { shut(); done(x); } }}><h2>{title}</h2><div className="chips">{([['Aujourd’hui', today], ['Demain', addDays(today, 1)]] as const).map(([name, v]) => <button key={v} type="button" aria-pressed={d === v} onClick={() => setD(v)}>{name}</button>)}{hourless && <button type="button" aria-pressed={!!off} onClick={() => { setOff(!off); if (!h) setH('09:00'); }}>Sans heure</button>}</div>
      <div className={timed && !off ? 'two' : ''}><label className="lab">Jour<input className="fld" type="date" value={d} onChange={(e) => setD(e.target.value)} /></label>{timed && !off && <label className="lab">Heure<input className="fld" type="time" value={h} onChange={(e) => setH(e.target.value)} /></label>}</div>
      <p className="late small" role="status" style={{ minHeight: 34, padding: '8px 4px 0' }}>{ready && !x && 'La fin est avant le début. Choisissez une fin plus tard.'}</p>
      <button className="btn full" disabled={!x}>Enregistrer</button></form>);
}
