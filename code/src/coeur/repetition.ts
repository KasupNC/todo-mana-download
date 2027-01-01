/**
 * La répétition d'une tâche (refaite dans la 0.4.6.1). Une tâche répétée a toujours une date ; la cocher prépare la suivante.
 * Le rythme tient dans le texte « repeat », et le jour du mois dans « repeat_day ». Les rythmes d'avant gardent leur écriture : jour, ouvres, semaine, mois, an, jours:1,4.
 * Les autres s'écrivent « semaine;n=2;jours=1,4;fin=2027-06-30 » : une version plus ancienne ne les connaît pas, mais les garde tels quels.
 */
import { lang, type Lang } from '../langues/langue.ts';
import { everyLang, words } from '../langues/mots.ts';
import { addDays, addMonths, fromIso, isDay, weekday } from './jours.ts';

export type Unit = 'jour' | 'semaine' | 'mois' | 'an';
export interface Rule {
  unit: Unit; /** Tous les n jours, semaines, mois ou ans. */ n: number;
  /** Jours de la semaine, 1 : lundi. */ days: number[];
  /** Chaque mois, « le premier lundi » : [1, 1] ; -1 : le dernier. */ nth: [number, number] | null;
  /** Compté à partir du jour où la tâche est terminée, et non de la date prévue. */ after: boolean;
  /** Dernier jour possible. */ until: string | null; /** Nombre de fois restantes, celle-ci comprise. */ left: number | null;
  /** La date du rythme, quand celle de la tâche a été changée pour cette fois seulement. */ planned: string | null;
}
export const EVERY_N = 99, TIMES = 999;
export const NTH = words().nth;
export const REPEATS: [string, string][] = Object.entries(words().repeats);
/** « jour » ou « jours ». */
export const unitName = (u: Unit, n: number) => words().units[u][n > 1 ? 1 : 0];
export const newRule = (unit: Unit, x: Partial<Rule> = {}): Rule => ({ unit, n: 1, days: [], nth: null, after: false, until: null, left: null, planned: null, ...x });

const WORK = [1, 2, 3, 4, 5], daysOf = (v: string) => (/^[1-7](,[1-7])*$/.test(v) ? [...new Set(v.split(',').map(Number))].sort() : null);
const count = (v: string, max: number) => (/^[1-9]\d{0,2}$/.test(v) && Number(v) <= max ? Number(v) : null);

/** « null » : aucun rythme, ou un rythme que cette version ne connaît pas. */
export function readRule(r: unknown): Rule | null {
  if (typeof r !== 'string') return null;
  if (r === 'ouvres') return newRule('semaine', { days: WORK });
  if (r.startsWith('jours:')) { const days = daysOf(r.slice(6)); return days && newRule('semaine', { days }); }
  const [unit, ...rest] = r.split(';'); if (!['jour', 'semaine', 'mois', 'an'].includes(unit!)) return null;
  const x = newRule(unit as Unit);
  for (const p of rest) {
    const [k, v = ''] = p.split('=') as [string, string?];
    if (k === 'n') { const n = count(v, EVERY_N); if (!n) return null; x.n = n; }
    else if (k === 'jours' && unit === 'semaine') { const d = daysOf(v); if (!d) return null; x.days = d; }
    else if (k === 'le' && unit === 'mois') { const m = /^(-1|[1-4]),([1-7])$/.exec(v); if (!m) return null; x.nth = [Number(m[1]), Number(m[2])]; }
    else if (k === 'fini' && !v) x.after = true;
    else if (k === 'fin' && isDay(v)) x.until = v;
    else if (k === 'fois') { const n = count(v, TIMES); if (!n) return null; x.left = n; }
    else if (k === 'prevu' && isDay(v)) x.planned = v;
    else return null;
  }
  return x;
}
/** L'écriture la plus simple : celle d'avant, quand elle suffit. */
export function writeRule(x: Rule): string {
  const days = x.unit === 'semaine' && !x.after ? [...new Set(x.days)].sort() : [], nth = x.unit === 'mois' && !x.after ? x.nth : null;
  const more = [x.n !== 1 && 'n=' + x.n, days.length > 0 && 'jours=' + days.join(), nth && 'le=' + nth.join(), x.after && 'fini', x.until && 'fin=' + x.until, x.left !== null && 'fois=' + x.left, x.planned && 'prevu=' + x.planned].filter(Boolean);
  return days.length && more.length === 1 ? (days.join() === WORK.join() ? 'ouvres' : onDays(days)) : [x.unit, ...more].join(';');
}
export function isRepeat(r: unknown): r is string { return !!readRule(r); }

// ---------------------------------------------------------------- les dates

function nthDay(month: string, [k, day]: [number, number]): string {
  if (k < 0) { let d = addMonths(month, 0, 31); while (weekday(d) !== day) d = addDays(d, -1); return d; }
  const first = month.slice(0, 8) + '01'; return addDays(first, ((day - weekday(first) + 7) % 7) + (k - 1) * 7);
}
/** La date du rythme qui suit « d ». */
function step(x: Rule, d: string, day: number): string {
  if (x.unit === 'jour') return addDays(d, x.n);
  if (x.unit === 'semaine') {
    if (!x.days.length) return addDays(d, 7 * x.n);
    const here = weekday(d), later = x.days.find((w) => w > here);
    return later ? addDays(d, later - here) : addDays(d, 7 * x.n - here + x.days[0]!);
  }
  if (x.unit === 'mois' && x.nth) return nthDay(addMonths(d, x.n, 1), x.nth);
  return addMonths(d, x.unit === 'mois' ? x.n : 12 * x.n, day);
}
/** La première date du rythme, ce jour-là ou après. */
export function firstDate(x: Rule, from: string, day: number | null): string {
  if (x.after || x.unit === 'jour' || x.unit === 'an') return from;
  if (x.unit === 'semaine') { let d = from; while (x.days.length && !x.days.includes(weekday(d))) d = addDays(d, 1); return d; }
  const here = (m: string) => (x.nth ? nthDay(m, x.nth) : addMonths(m, 0, day ?? fromIso(from).getDate()));
  return here(from) >= from ? here(from) : here(addMonths(from, 1, 1));
}
/** La date après celle-ci, jamais dans le passé. « done » : le jour où la tâche est terminée. « null » : il n'y en a plus. */
export function nextDate(x: Rule, due: string, done: string, day: number | null): string | null {
  if (x.left === 1) return null;
  const base = x.planned ?? due, anchor = day ?? fromIso(base).getDate(); let d = base;
  if (x.after) d = step({ ...x, days: [], nth: null }, done, fromIso(done).getDate());
  else for (let i = 0; i < 40000 && (i === 0 || d < done || d <= due); i++) d = step(x, d, anchor);
  return x.until && d > x.until ? null : d;
}
/** Les prochaines dates, celle de la tâche d'abord, si chacune est terminée le jour prévu. */
export function upcoming(x: Rule, due: string, today: string, day: number | null, n = 3): string[] {
  const out = [due]; let rule = x;
  while (out.length < n) { const last = out.at(-1)!, d = nextDate(rule, last, last < today ? today : last, day ?? fromIso(x.planned ?? due).getDate()); if (!d) break; out.push(d); rule = { ...rule, planned: null, left: rule.left && rule.left - 1 }; }
  return out;
}
/** Changer la date de la tâche ne dérange pas son rythme : inutile de le signaler. */
export function fits(x: Rule, d: string, day: number | null): boolean { return x.after || (x.n === 1 && x.unit !== 'an' && firstDate(x, d, day) === d); }
/** Le même rythme, réglé sur cette date. */
export function follow(x: Rule, d: string): { rule: Rule; day: number } {
  const n = fromIso(d).getDate(), last = fromIso(addDays(d, 7)).getMonth() !== fromIso(d).getMonth();
  return { day: n, rule: { ...x, planned: null, days: !x.days.length || x.days.includes(weekday(d)) ? x.days : [weekday(d)], nth: x.nth && [last && (x.nth[0] < 0 || n > 28) ? -1 : Math.ceil(n / 7), weekday(d)] } };
}

// ---------------------------------------------------------------- en toutes lettres

/** « Toutes les 2 semaines, le lundi, jusqu’au 30 juin 2027 ». Avec la tâche, le jour du mois ou de l'année est écrit aussi. */
export function repeatLabel(r: string | null, t?: { due: string | null; repeat_day: number | null }, l: Lang = lang()): string {
  const x = readRule(r); if (!x) return '';
  const w = words(l), and = (v: string[]) => (v.length > 1 ? v.slice(0, -1).join(', ') + w.and : '') + v.at(-1), full = (iso: string) => { const d = fromIso(iso); return w.date(d.getDate(), w.months[d.getMonth()]!, d.getFullYear()); };
  const days = x.days, base = x.planned ?? t?.due, day = t?.repeat_day ?? (base ? fromIso(base).getDate() : null);
  const on = x.nth ? w.onNth(w.nth.find(([k]) => k === x.nth![0])![1], w.week[x.nth[1] - 1]!) : x.unit === 'mois' && day ? w.onDay(day) : x.unit === 'an' && base && day ? w.onDate(day, w.months[fromIso(base).getMonth()]!) : '';
  let text: string;
  if (x.after) text = w.after(x.n, w.units[x.unit][x.n > 1 ? 1 : 0]);
  else if (x.unit === 'semaine' && days.length && (x.n === 1 || days.length === 7)) text = x.n > 1 ? `${w.every(x.n, w.units.semaine[1], 'semaine')}, ${w.daily}` : days.length === 7 ? w.repeats.jour! : days.join() === WORK.join() ? w.repeats.ouvres! : w.each + and(days.map((d) => (days.length > 2 ? w.short : w.week)[d - 1]!));
  else if (x.n === 1) text = w.repeats[x.unit] + on;
  else text = w.every(x.n, w.units[x.unit][1], x.unit) + (days.length ? ', ' + and(days.map((d) => w.the + w.week[d - 1])) : on);
  return text + (x.until ? w.until(full(x.until)) : '') + (x.left ? w.left(x.left) : '');
}
/** L'inverse de repeatLabel, pour relire un tableau, écrit dans une langue ou une autre. */
export function repeatFrom(label: string): string | null { for (const l of everyLang()) { const r = repeatIn(label, l); if (r) return r; } return null; }
function repeatIn(label: string, l: Lang): string | null {
  const flat = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/’/g, '\'').toLowerCase().trim(), w = words(l), g = w.read, find = (list: string[], v: string) => list.findIndex((k) => flat(k) === v);
  let text = flat(label), m: RegExpExecArray | null; const cut = (r: RegExp) => { m = r.exec(text); if (m) text = text.slice(0, m.index); return m; }, x = newRule('jour');
  if (cut(g.last)) x.left = 1; else if (cut(g.left)) x.left = Number(m![1]);
  if (cut(g.until)) { const [d, k, y] = g.order.map((i) => m![i]!) as [string, string, string]; x.until = `${y}-${String(find(w.months, k) + 1).padStart(2, '0')}-${d.padStart(2, '0')}`; }
  const known = Object.entries(w.repeats).find(([, v]) => flat(v) === text), done = () => { const r = writeRule(x); return isRepeat(r) ? r : null; }, unit = (v: string) => (Object.keys(w.units) as Unit[]).find((u) => w.units[u].some((k) => flat(k) === v));
  if (known) { if (known[0] === 'ouvres') { x.unit = 'semaine'; x.days = WORK; } else x.unit = known[0] as Unit; return done(); }
  if ((m = g.after.exec(text))) { const u = unit(m[2]!); if (!u) return null; x.n = Number(m[1]); x.unit = u; x.after = true; return done(); }
  if ((m = g.every.exec(text))) {
    x.n = Number(m[1] ?? 1); x.unit = (m[2] ? unit(m[2]) : 'mois')!; if (!m[3]) return done();
    if (x.unit === 'mois') { const p = g.nth.exec(m[3]), k = p ? w.nth.find((v) => flat(v[1]) === p[1])?.[0] : undefined, d = p ? find(w.week, p[2]!) + 1 : 0; if (!k || !d) return null; x.nth = [k, d]; return done(); }
    x.days = m[3] === g.daily ? [1, 2, 3, 4, 5, 6, 7] : m[3].split(g.and).map((d) => find(w.week, d.replace(g.the, '')) + 1); return x.unit === 'semaine' && x.days.every(Boolean) ? done() : null;
  }
  x.unit = 'semaine'; x.days = text.replace(g.each, '').split(g.and).map((d) => Math.max(find(w.week, d), find(w.short, d)) + 1);
  return x.days.every(Boolean) ? done() : null;
}

/** Les jours choisis d'une semaine : 1 pour lundi, 7 pour dimanche. */
export function onDays(days: number[]): string { return 'jours:' + [...new Set(days)].sort().join(','); }
/** Prochaine échéance d'une tâche répétée : après l'échéance actuelle, et jamais dans le passé. */
export function nextDue(due: string, repeat: string, today: string, day: number | null): string { const x = readRule(repeat); return x ? nextDate({ ...x, until: null, left: null }, due, today, day)! : due; }
/** Une tâche répétée sans échéance revient à faire ce jour-là : le jour suivant du rythme, le 1er du mois ou le 1er janvier. */
export function returnDay(done: string, repeat: string): string { return repeat === 'mois' ? addMonths(done.slice(0, 8) + '01', 1, 1) : repeat === 'an' ? `${Number(done.slice(0, 4)) + 1}-01-01` : nextDue(done, repeat, done, null); }
