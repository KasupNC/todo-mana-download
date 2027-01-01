/**
 * Le début et la fin d'une tâche (0.4.9.2). « start_at » et « end_at » sont un jour (AAAA-MM-JJ), ou un jour et une heure (AAAA-MM-JJTHH:MM). Ils sont facultatifs.
 * L'échéance reste la référence : c'est le jour de la fin. Tout ce qui déplace l'échéance (répétition, « Passer cette fois », une version plus ancienne) déplace donc aussi l'horaire :
 * il est relu à partir d'elle. Sans échéance, il n'y a pas d'horaire.
 */
import { clock } from '../langues/langue.ts';
import { words } from '../langues/mots.ts';
import { isDay, isMinute, longDay, low, weekday } from './jours.ts';

/** « h » vide : sans heure. */
export interface Point { d: string; h: string }
/** Du début à la fin. Sans fin : une heure seule, sans durée, ou une seule journée. */
export interface Span { s: Point; e: Point | null }
export interface Dated { due: string | null; start_at: string | null; end_at: string | null }

const two = (n: number) => String(n).padStart(2, '0');
/** Un jour en nombre, pour compter sans fuseau ni heure d'été. */
export const num = (d: string): number => { const [y, m, j] = d.split('-').map(Number); return Math.round(Date.UTC(y!, m! - 1, j!) / 864e5); };
export const iso = (n: number): string => new Date(n * 864e5).toISOString().slice(0, 10);
export const mins = (h: string): number => (h ? Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5)) : 0);
export const hm = (n: number): string => `${two(Math.floor(n / 60) % 24)}:${two(n % 60)}`;
/** Un moment en minutes, et l'inverse. */
export const abs = (p: Point): number => num(p.d) * 1440 + mins(p.h);
export const at = (n: number): Point => ({ d: iso(Math.floor(n / 1440)), h: hm(((n % 1440) + 1440) % 1440) });

const read = (v: unknown): Point | null => (isMinute(v) ? { d: v.slice(0, 10), h: v.slice(11) } : isDay(v) ? { d: v, h: '' } : null);
const write = (p: Point | null): string | null => p && (p.h ? `${p.d}T${p.h}` : p.d);
/** Le dernier jour occupé. Une tâche qui finit à minuit n'occupe pas le jour qui commence. */
export function lastDay({ s, e }: Span): string { return !e ? s.d : e.h === '00:00' && e.d > s.d ? iso(num(e.d) - 1) : e.d; }
export function shift({ s, e }: Span, days: number): Span { const mv = (p: Point): Point => ({ ...p, d: iso(num(p.d) + days) }); return days ? { s: mv(s), e: e && mv(e) } : { s, e }; }

/** L'horaire d'une tâche, ou « null » si elle n'en a pas. */
export function spanOf(t: Dated): Span | null {
  const x = isDay(t.due) ? joined(t.start_at, t.end_at) : null; return x && shift(x, num(t.due!) - num(lastDay(x)));
}
/** Un début et une fin qui vont ensemble : une fin impossible est laissée de côté. */
function joined(start: unknown, end: unknown): Span | null { const s = read(start), e = read(end); return s && { s, e: e && !e.h === !s.h && abs(e) > abs(s) ? e : null }; }
/** L'échéance, le début et la fin lus dans un fichier. Un début sans échéance en donne une. */
export function fromParts(due: unknown, start: unknown, end: unknown): Dated {
  const d = isDay(due) ? due : null, x = joined(start, end), y = x && (d ? shift(x, num(d) - num(lastDay(x))) : x); return y ? saved(y) : { due: d, start_at: null, end_at: null };
}
/** Ce qu'on enregistre pour cet horaire. */
export const saved = (x: Span): Dated => ({ start_at: write(x.s), end_at: write(x.e), due: lastDay(x) });
/** L'horaire d'une tâche dont l'échéance change. Rien si elle n'en a pas. */
export function followed(t: Dated, due: string | null): Partial<Dated> {
  if (!t.start_at && !t.end_at) return {};
  const x = due ? spanOf({ ...t, due }) : null; return x ? { start_at: write(x.s), end_at: write(x.e) } : { start_at: null, end_at: null };
}

// ---------------------------------------------------------------- début, durée et fin sont liés

/** Durées proposées, en minutes, ou en jours pour une tâche sans heure. */
export const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240], DAYS = [1, 2, 3, 4, 5, 7, 14];
/** Durée en minutes, zéro si elle n'en a pas ; en jours si elle n'a pas d'heure. */
export function length({ s, e }: Span): number { return s.h ? (e ? abs(e) - abs(s) : 0) : e ? num(e.d) - num(s.d) + 1 : 1; }
/** Changer le début garde la durée. Une première heure donne une durée d'une heure. */
export function withStart(x: Span, d: string, h: string): Span {
  const { s: old, e } = x, s = { d, h }, days = num(lastDay(x)) - num(old.d);
  if (!h) return { s, e: days > 0 ? { d: iso(num(d) + days), h: '' } : null };
  if (!old.h) return { s, e: days > 0 ? { d: iso(num(d) + days), h } : at(abs(s) + 60) };
  return { s, e: e && at(abs(s) + abs(e) - abs(old)) };
}
/** Changer la durée déplace la fin. */
export function withLength({ s }: Span, n: number): Span { return { s, e: s.h ? (n > 0 ? at(abs(s) + n) : null) : n > 1 ? { d: iso(num(s.d) + n - 1), h: '' } : null }; }
/** Changer la fin recalcule la durée. « null » : cette fin est avant le début. */
export function withEnd({ s }: Span, d: string, h: string): Span | null {
  if (!d) return { s, e: null };
  const hour = !s.h ? '' : h || (d > s.d ? s.h : hm(Math.min(1439, mins(s.h) + 60))), e = { d, h: hour }, n = abs(e) - abs(s);
  return n < 0 || (s.h && !n) ? null : { s, e: n ? e : null };
}
/** L'horaire proposé par « Ajouter un début et une fin » : la prochaine heure pleine aujourd'hui, 9 heures un autre jour, pendant une heure. */
export function suggested(due: string | null, today: string, now: number): Span {
  const d = due ?? today, s = { d, h: d === today ? hm(Math.min(1380, Math.ceil(now / 60) * 60)) : '09:00' };
  return { s, e: at(abs(s) + 60) };
}

// ---------------------------------------------------------------- en toutes lettres

const NB = '\u00a0', count = (n: number, [one, many]: [string, string]) => `${n} ${n > 1 ? many : one}`;
/** « 1 heure 30 », « 1 jour 10 heures ». */
export function lengthText(n: number): string {
  const w = words(), d = Math.floor(n / 1440), h = Math.floor((n % 1440) / 60), m = n % 60;
  return [d && count(d, w.units.jour), h && count(h, w.hour) + (m ? w.half(two(m)) : ''), m && !h && count(m, w.minute)].filter(Boolean).join(' ');
}
/** Quand la place manque : « 1 h 30 », « 45 min », « 1 j 10 h ». */
export function lengthShort(n: number): string {
  const d = Math.floor(n / 1440), h = Math.floor((n % 1440) / 60), m = n % 60;
  return [d && d + NB + words().d, h && h + NB + 'h' + (m && !d ? NB + two(m) : ''), m && !h && m + NB + 'min'].filter(Boolean).join(NB);
}
export const daysText = (n: number): string => count(n, words().units.jour);
/** « 09:00 à 11:00 », ou « 09:00 ». Vide sans heure. */
export function hoursText({ s, e }: Span): string { return !s.h ? '' : e ? `${clock(s.h)} à ${clock(e.h)}` : clock(s.h); }
/** « sam. 16 » */
export const shortDay = (d: string): string => `${words().short[weekday(d) - 1]} ${Number(d.slice(8))}`;
/** Pour dire où une tâche vient d'être placée. */
export function placeText(t: Dated): string {
  const x = spanOf(t), day = (d: string) => low(longDay(d)); if (!x) return `${day(t.due!)}, sans heure`;
  const { s, e } = x, last = lastDay(x);
  if (!s.h) return e ? `du ${day(s.d)} au ${day(e.d)}` : `${day(s.d)}, sans heure`;
  return !e || last === s.d ? `${day(s.d)}, ${hoursText(x)}` : `${day(s.d)} à ${clock(s.h)}, jusqu’au ${day(e.d)} à ${clock(e.h)}`;
}
