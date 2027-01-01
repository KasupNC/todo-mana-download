/** « Répéter » une tâche : le rythme dans le détail, et la fenêtre où on le règle en entier, avec un résumé et les prochaines dates. Les règles sont dans repeter.ts. */
import { words } from '../langues/mots';
import { useState, type ReactNode } from 'react';
import { setDay } from '../coeur/actions';
import { dayLabel, EVERY_N, NTH, onDay, readRule, repeatLabel, REPEATS, TIMES, upcoming, WEEK, writeRule, unitName, type Unit } from '../coeur/dates';
import type { TaskRow } from '../coeur/schema';
import { Dialog } from './Dialog';
import { cap, kindOf, simple, skipping, UNITS, useRule } from './repeter';
import { run, runWithUndo, useApp } from './store';
import { DayField } from './When';

function Dates({ list, today }: { list: string[]; today: string }) { return <><p className="mut">Prochaines dates</p><ol className="next" aria-label="Prochaines dates">{list.map((d) => <li key={d}>{cap(dayLabel(d, today))}</li>)}</ol></>; }

/** « settle » : le rythme vient d'être choisi ici, une date changée ensuite le règle encore. */
export function Repeat({ t, today, settle }: { t: TaskRow; today: string; settle: () => void }) {
  const { state } = useApp(), [open, setOpen] = useState(false), x = readRule(t.repeat), skip = skipping(state, t, today);
  const choose = (v: string) => { if (v === 'perso') { setOpen(true); return; } settle(); run(simple(t, v, today)); };
  return (
    <div className="rep"><label className="k" htmlFor="rep">Répéter</label><select id="rep" value={kindOf(t)} onChange={(e) => choose(e.target.value)}><option value="">Jamais</option>{REPEATS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}<option value="perso">Autre rythme</option></select>
      {x && t.due && <div className="sum"><p>{repeatLabel(t.repeat, t)}</p><Dates list={upcoming(x, t.due, today, t.repeat_day)} today={today} />
        {x.after && <p className="mut">Si vous la terminez le jour prévu.</p>}
        {x.planned && <p className="moved">Déplacée pour cette fois. Elle était prévue {onDay(x.planned, today)}. <button type="button" className="link" onClick={() => run(setDay(t, t.due, true))}>Garder ce jour ensuite</button></p>}
        <div className="wrap"><button type="button" className="btn line" aria-label="Régler le rythme" data-tip="Régler le rythme" onClick={() => setOpen(true)}>Régler</button><button type="button" className="btn line" disabled={!skip} data-tip={skip ? 'Aller à la date suivante, sans terminer la tâche' : 'C’est la dernière date'} onClick={() => runWithUndo(skip!.ops, `Prochaine date : ${onDay(skip!.to, today)}.`)}>Passer cette fois</button></div></div>}
      {open && <RepeatDialog t={t} today={today} settle={settle} close={() => setOpen(false)} />}</div>
  );
}

function Line({ label, children }: { label: string; children: ReactNode }) { return <div className="rl"><span className="lab">{label}</span><div className="wrap">{children}</div></div>; }

function RepeatDialog({ t, today, settle, close }: { t: TaskRow; today: string; settle: () => void; close: () => void }) {
  const f = useRule(t, today, settle, close), { x, day, end, bad, rule, first, dated } = f, female = x.unit === 'semaine';
  return (
    <Dialog title="Répéter la tâche" close={close}><div className="sform rset">
      <Line label="Rythme"><span>{female ? 'Toutes les' : 'Tous les'}</span><input type="number" className="field" min={1} max={EVERY_N} aria-label="Nombre" value={f.n} onChange={(e) => f.setN(e.target.value)} /><select className="field" aria-label="Unité" value={x.unit} onChange={(e) => f.pickUnit(e.target.value as Unit)}>{UNITS.map((k) => <option key={k} value={k}>{unitName(k, f.every ?? 2)}</option>)}</select></Line>
      {!x.after && x.unit === 'semaine' && <div className="wk" role="group" aria-label="Jours de la semaine">{WEEK.map((name, i) => { const on = x.days.includes(i + 1); return <button key={name} type="button" className={'hov' + (on ? ' on' : '')} aria-pressed={on} aria-label={cap(name)} data-tip={cap(name)} onClick={() => f.flip(i + 1)}>{words().short[i]}</button>; })}</div>}
      {!x.after && x.unit === 'mois' && <Line label="Jour"><span>Le</span><select className="field" aria-label="Jour du mois" value={x.nth ? 'n' + x.nth[0] : String(day)} onChange={(e) => { const v = e.target.value; if (v[0] === 'n') f.pickNth(Number(v.slice(1))); else f.pickDay(Number(v)); }}>{NTH.map(([k, name]) => <option key={k} value={'n' + k}>{name}</option>)}{Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i ? i + 1 : words().first}</option>)}</select>
        {x.nth ? <select className="field" aria-label="Jour de la semaine" value={x.nth[1]} onChange={(e) => f.pickNth(x.nth![0], Number(e.target.value))}>{WEEK.map((w, i) => <option key={w} value={i + 1}>{w}</option>)}</select> : <span>du mois{day > 28 ? ', ou le dernier jour des mois plus courts' : ''}</span>}</Line>}
      <Line label="À partir du"><DayField label="À partir du" value={f.from} today={today} change={f.move} /></Line>
      <Line label="La suivante se compte"><div className="seg" role="group" aria-label="La suivante se compte">{[[false, 'De la date prévue'], [true, 'Du jour où je la termine']].map(([k, name]) => <button key={String(k)} type="button" aria-pressed={x.after === k} onClick={() => f.count(k as boolean)}>{name}</button>)}</div>
        <span className="mut why">{x.after ? 'Pour arroser une plante, par exemple : si vous le faites en retard, la suivante se décale aussi.' : 'Pour un loyer, par exemple : la date suivante ne bouge pas, même si vous terminez en avance ou en retard.'}</span></Line>
      <Line label="Fin"><select className="field" aria-label="Fin de la répétition" value={end} onChange={(e) => f.setEnd(e.target.value as typeof end)}><option value="">Jamais</option><option value="date">À une date</option><option value="fois">Après un nombre de fois</option></select>
        {end === 'date' && <DayField label="Date de fin" value={x.until ?? ''} today={today} change={(d) => f.set({ until: d || null })} />}
        {end === 'fois' && <><input type="number" className="field" min={1} max={TIMES} aria-label="Nombre de fois" value={f.times} onChange={(e) => f.setTimes(e.target.value)} /><span>{words().times}</span></>}</Line>
      <div className="note sum" role="status">{bad ? <p>{bad}</p> : <><p>{repeatLabel(writeRule(rule), { due: first, repeat_day: dated })}</p><Dates list={f.next} today={today} />{rule.after && <p className="mut">Si vous la terminez le jour prévu.</p>}</>}</div>
      <div className="wrap" style={{ justifyContent: 'flex-end', gap: 8 }}><button type="button" className="btn line" onClick={close}>Annuler</button><button type="button" className="btn" disabled={!!bad} onClick={f.done}>Enregistrer</button></div>
    </div></Dialog>
  );
}
