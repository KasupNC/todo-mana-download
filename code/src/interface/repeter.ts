/** « Répéter » une tâche : les choix et leurs règles, communs à Windows (Repeat.tsx) et au téléphone (mobile/Repeat.tsx). Rien n'est dessiné ici. */
import { useState } from 'react';
import { setRule, skipOnce } from '../coeur/actions';
import { EVERY_N, firstDate, fromIso, isDay, newRule, readRule, TIMES, upcoming, weekday, writeRule, type Rule, type Unit } from '../coeur/dates';
import type { Op, State, TaskRow } from '../coeur/schema';
import { run } from './store';

export const cap = (v: string) => v[0]!.toUpperCase() + v.slice(1);
export const UNITS: Unit[] = ['jour', 'semaine', 'mois', 'an'];
/** Ce qui fait le rythme, sans la fin ni une date déplacée. */
const beat = (x: Rule) => writeRule({ ...x, until: null, left: null, planned: null });
/** Là où une répétition commence : l'échéance, sinon le jour du rappel, sinon aujourd'hui. */
export const origin = (t: TaskRow, today: string) => t.due ?? (t.reminder && t.reminder.slice(0, 10) >= today ? t.reminder.slice(0, 10) : today);
/** Le choix de la liste qui correspond à cette tâche : « » jamais, un rythme simple, ou « perso ». */
export function kindOf(t: TaskRow): string {
  const x = readRule(t.repeat); if (!x) return t.repeat ? 'perso' : '';
  return ['jour', 'ouvres', 'mois', 'an'].includes(beat(x)) && !x.until && !x.left ? beat(x) : x.unit === 'semaine' && x.n === 1 && !x.after && !x.until && !x.left ? 'semaine' : 'perso';
}
/** Un rythme simple, choisi dans la liste. « semaine » commence par un seul jour. */
export const simple = (t: TaskRow, v: string, today: string): Op[] => { const from = origin(t, today); return setRule(t, v === 'semaine' ? newRule('semaine', { days: [weekday(from)] }) : readRule(v), from); };
/** « Passer cette fois » : les modifications, et la date suivante. Null : c'est la dernière. */
export function skipping(s: State, t: TaskRow, today: string): { ops: Op[]; to: string } | null { const ops = skipOnce(s, t.id, today), to = ops[0]?.table === 'tasks' ? ops[0].set?.due : null; return to ? { ops, to } : null; }

/** Le formulaire « Autre rythme ». « settle » : le rythme vient d'être choisi, une date changée ensuite le règle encore. */
export function useRule(t: TaskRow, today: string, settle: () => void, close: () => void) {
  const old = readRule(t.repeat), start = origin(t, today), [x, setX] = useState<Rule>(old ? { ...old, planned: null, days: old.unit === 'semaine' && !old.days.length ? [weekday(start)] : old.days } : newRule('semaine', { days: [weekday(start)] }));
  const [n, setN] = useState(String(x.n)), [times, setTimes] = useState(String(x.left ?? 10)), [from, setFrom] = useState(start), [day, setDay] = useState(t.repeat_day ?? fromIso(old?.planned ?? start).getDate()), [end, setEnd] = useState<'' | 'date' | 'fois'>(x.until ? 'date' : x.left ? 'fois' : '');
  const set = (v: Partial<Rule>) => setX({ ...x, ...v }), whole = (v: string, max: number) => (/^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= max ? Number(v) : null);
  const every = whole(n, EVERY_N), left = whole(times, TIMES), dated = x.unit === 'mois' && !x.nth ? day : null, fromOk = isDay(from), here = weekday(fromOk ? from : today);
  const rule: Rule = { ...x, n: every ?? 1, until: end === 'date' ? x.until : null, left: end === 'fois' ? left : null }, first = fromOk ? firstDate(rule, from, dated) : today;
  const bad = !every ? `Choisissez un nombre de 1 à ${EVERY_N}.` : !fromOk ? 'Choisissez la date de départ.' : end === 'fois' && !left ? `Choisissez un nombre de fois de 1 à ${TIMES}.` : end === 'date' && !x.until ? 'Choisissez la date de fin.' : end === 'date' && x.until! < first ? 'La date de fin est avant la première date.' : '';
  return {
    x, set, n, setN, times, setTimes, from, day, end, setEnd, every, rule, first, dated, bad, here, /** Les prochaines dates de ce rythme. */ next: upcoming(rule, first, today, dated),
    pickUnit: (unit: Unit) => set({ unit, days: unit === 'semaine' ? (x.days.length ? x.days : [here]) : [], nth: null }),
    flip: (d: number) => { const days = x.days.includes(d) ? x.days.filter((v) => v !== d) : [...x.days, d].sort(); if (days.length) set({ days }); },
    /** Le jour du mois, ou « le premier lundi ». */
    pickDay: (d: number) => { setDay(d); set({ nth: null }); }, pickNth: (k: number, w = x.nth?.[1] ?? here) => set({ nth: [k, w] }),
    // Le jour suit la date de départ, tant qu'on n'en a pas choisi un autre.
    move: (d: string) => { setFrom(d); if (!isDay(d)) return; if (x.unit === 'mois' && !x.nth && day === fromIso(from).getDate()) setDay(fromIso(d).getDate()); if (x.unit === 'semaine' && fromOk && x.days.join() === String(weekday(from))) set({ days: [weekday(d)] }); },
    count: (after: boolean) => set({ after, ...(after ? { nth: null } : x.unit === 'semaine' && !x.days.length ? { days: [here] } : {}) }),
    done: () => {
      if (bad) return;
      // Seule la fin a changé : la date de la tâche ne bouge pas, même déplacée pour cette fois.
      if (old && t.due && from === start && beat(rule) === beat(old) && (dated === null || dated === (t.repeat_day ?? fromIso(old.planned ?? t.due).getDate()))) run([{ table: 'tasks', id: t.id, set: { repeat: writeRule({ ...rule, planned: old.planned }) } }]);
      else { settle(); run(setRule(t, rule, from, dated)); }
      close();
    },
  };
}
