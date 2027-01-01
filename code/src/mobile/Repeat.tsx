/** « Répéter la tâche » : le rythme dans la page d'une tâche, et les panneaux où on le choisit. Les règles sont dans interface/repeter.ts, communes avec Windows. */
import { useEffect, type ReactNode } from 'react';
import { setDay } from '../coeur/actions';
import { dayLabel, fromIso, NTH, onDay, readRule, repeatLabel, REPEATS, unitName, upcoming, WEEK, weekday, writeRule } from '../coeur/dates';
import type { TaskRow } from '../coeur/schema';
import { cap, kindOf, origin, simple, skipping, UNITS, useRule } from '../interface/repeter';
import { current, run, runWithUndo, useApp } from '../interface/store';
import { words } from '../langues/mots';
import { sheet, shut } from './nav';
import { choose, Fact } from './parts';

const dates = (list: string[], today: string) => list.map((d) => cap(dayLabel(d, today))).join(' · ');

/** « settle » : le rythme vient d'être choisi, une date changée ensuite le règle encore. */
export function RepeatFacts({ t, today, settle }: { t: TaskRow; today: string; settle: () => void }) {
  const { state } = useApp(), x = readRule(t.repeat), skip = skipping(state, t, today), from = origin(t, today), kind = kindOf(t);
  const custom = () => sheet('Répéter la tâche', <Form id={t.id} settle={settle} />);
  /** À côté de « Chaque semaine », le jour que cela donnerait. */
  const hint: Record<string, string> = { semaine: WEEK[weekday(from) - 1]!, mois: words().onDay(fromIso(from).getDate()).slice(2), an: words().dayMonth(fromIso(from).getDate(), words().months[fromIso(from).getMonth()]!) };
  const pick = (v: string) => { const now = current().tasks[t.id]; if (!now) return; if (v === 'perso') return custom(); if (v === kindOf(now)) return; settle(); run(simple(now, v, today)); };
  return (<>
    <Fact icon="loop" label="Répéter la tâche" value={repeatLabel(t.repeat, t)} none="Jamais" clear={() => run(simple(t, '', today))}
      go={() => (kind === 'perso' ? custom() : choose({ title: 'Répéter la tâche', rows: [['', 'Jamais'], ...REPEATS.map(([k, name]) => (hint[k] ? ([k, name, hint[k]] as const) : ([k, name] as const))), ['perso', 'Autre rythme']], now: kind, pick }))} />
    {x && t.due && !t.done && <div className="sub col"><p><span className="mut">Prochaines dates</span><br />{dates(upcoming(x, t.due, today, t.repeat_day), today)}</p>{x.after && <p className="mut">Si vous la terminez le jour prévu.</p>}
      {x.planned && <p>Déplacée pour cette fois. Elle était prévue {onDay(x.planned, today)}.</p>}
      <div className="wrap">{x.planned && <button type="button" className="btn alt" onClick={() => run(setDay(t, t.due, true))}>Garder ce jour ensuite</button>}{skip && <button type="button" className="btn alt" onClick={() => runWithUndo(skip.ops, `Prochaine date : ${onDay(skip.to, today)}.`)}>Passer cette fois</button>}</div></div>}
  </>);
}

function Part({ label, children }: { label: string; children: ReactNode }) { return <div className="part" role="group" aria-label={label}><p className="lab">{label}</p>{children}</div>; }
function Chips<K>({ rows, now, pick }: { rows: readonly (readonly [K, string])[]; now: K; pick: (k: K) => void }) { return <div className="chips">{rows.map(([k, name]) => <button key={String(k)} type="button" aria-pressed={now === k} onClick={() => pick(k)}>{name}</button>)}</div>; }

/** « Autre rythme » : tout se règle ici, avec un résumé et les prochaines dates. */
function Form({ id, settle }: { id: string; settle: () => void }) { const { state, today } = useApp(), t = state.tasks[id], gone = !t || t.done; useEffect(() => { if (gone) shut(); }, [gone]); return gone ? null : <Rhythm t={t} today={today} settle={settle} />; }
function Rhythm({ t, today, settle }: { t: TaskRow; today: string; settle: () => void }) {
  const f = useRule(t, today, settle, () => shut()), { x, day, end, bad, rule, first, dated } = f, week = WEEK.map((w, i) => [i + 1, w] as const), nth = x.nth ? NTH.find(([k]) => k === x.nth![0])![1] : '';
  return (<><h2>Répéter la tâche</h2><div className="scr rset">
    <Part label="Rythme"><div className="nb"><span>{x.unit === 'semaine' ? 'Toutes les' : 'Tous les'}</span><input className="fld" inputMode="numeric" aria-label="Nombre" maxLength={2} value={f.n} onFocus={(e) => e.target.select()} onChange={(e) => f.setN(e.target.value.trim())} /></div>
      <Chips rows={UNITS.map((u) => [u, unitName(u, f.every ?? 2)])} now={x.unit} pick={f.pickUnit} /></Part>
    {!x.after && x.unit === 'semaine' && <div className="week" role="group" aria-label="Jours de la semaine">{week.map(([d, name]) => <button key={d} type="button" aria-label={cap(name)} aria-pressed={x.days.includes(d)} onClick={() => f.flip(d)}>{words().short[d - 1]}</button>)}</div>}
    {!x.after && x.unit === 'mois' && <Part label="Jour du mois"><Chips rows={[[false, 'Le même jour'], [true, 'Le même jour de la semaine']]} now={!!x.nth} pick={(on) => (on ? f.pickNth(Math.min(4, Math.ceil(fromIso(first).getDate() / 7)), weekday(first)) : f.pickDay(day))} />
      {x.nth ? <div className="two"><button type="button" className="fld" onClick={() => choose({ title: 'Jour du mois', rows: NTH.map(([k, n]) => [k, cap(n)] as const), now: x.nth![0], pick: (k) => f.pickNth(k) })}>{cap(nth)}</button><button type="button" className="fld" onClick={() => choose({ title: 'Jour de la semaine', rows: week.map(([d, n]) => [d, cap(n)] as const), now: x.nth![1], pick: (d) => f.pickNth(x.nth![0], d) })}>{cap(WEEK[x.nth[1] - 1]!)}</button></div>
        : <><button type="button" className="fld" onClick={() => choose({ title: 'Jour du mois', rows: Array.from({ length: 31 }, (_, i) => [i + 1, i ? String(i + 1) : words().first] as const), now: day, pick: f.pickDay })}>{day === 1 ? words().first : day}</button>{day > 28 && <p className="mut small">Ou le dernier jour des mois plus courts.</p>}</>}</Part>}
    <label className="part lab">À partir du<input className="fld" type="date" value={f.from} onChange={(e) => f.move(e.target.value)} /></label>
    <Part label="La suivante se compte"><Chips rows={[[false, 'De la date prévue'], [true, 'Du jour où je la termine']]} now={x.after} pick={f.count} />
      <p className="mut small">{x.after ? 'Pour arroser une plante, par exemple : si vous le faites en retard, la suivante se décale aussi.' : 'Pour un loyer, par exemple : la date suivante ne bouge pas, même si vous terminez en avance ou en retard.'}</p></Part>
    <Part label="Fin"><Chips rows={[['', 'Jamais'], ['date', 'À une date'], ['fois', 'Après un nombre de fois']]} now={end} pick={f.setEnd} />
      {end === 'date' && <input className="fld" type="date" aria-label="Date de fin" value={x.until ?? ''} onChange={(e) => f.set({ until: e.target.value || null })} />}
      {end === 'fois' && <div className="nb"><input className="fld" inputMode="numeric" aria-label="Nombre de fois" maxLength={3} value={f.times} onFocus={(e) => e.target.select()} onChange={(e) => f.setTimes(e.target.value.trim())} /><span>{words().times}</span></div>}</Part></div>
    <div className="resume" role="status">{bad ? <p className="late">{bad}</p> : <><b className="block">{repeatLabel(writeRule(rule), { due: first, repeat_day: dated })}</b><p className="mut small">{dates(f.next, today)}</p></>}</div>
    <button type="button" className="btn full" disabled={!!bad} onClick={f.done}>Enregistrer</button></>);
}
