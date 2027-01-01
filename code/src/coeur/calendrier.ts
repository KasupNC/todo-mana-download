/** Le « Calendrier » (0.4.9.2) : quand chaque tâche a lieu, et où elle se place dans la page. Rien n'est dessiné ici : voir interface/Calendar.tsx. */
import { fromIso, nextDate, readRule } from './dates.ts';
import { iso, lastDay, length, mins, num, spanOf, type Dated, type Span } from './horaire.ts';
import type { State, TaskRow } from './schema.ts';

/**
 * « day » : sans heure, en haut de sa journée. « time » : de telle heure à telle heure. « open » : une heure, sans durée. « band » : sur plusieurs jours, avec ou sans heures.
 * « a » et « b » : le premier et le dernier jour, en nombre. « m0 » et « m1 » : les minutes dans la journée. « len » : la durée en minutes.
 */
export interface When { kind: 'day' | 'time' | 'open' | 'band'; a: number; b: number; m0?: number; m1?: number; len: number; span: Span | null }
/** Place d'une tâche sans durée, en minutes : assez pour son titre. */
export const SHORT = 30;
export function whenOf(t: Dated): When | null {
  if (!t.due) return null;
  const x = spanOf(t), b = num(x ? lastDay(x) : t.due); if (!x) return { kind: 'day', a: b, b, len: 0, span: null };
  const { s, e } = x, a = num(s.d), len = s.h ? length(x) : 0;
  if (!s.h) return { kind: b > a ? 'band' : 'day', a, b, len, span: x };
  if (!e) return { kind: 'open', a, b: a, m0: mins(s.h), m1: mins(s.h) + SHORT, len, span: x };
  return b === a ? { kind: 'time', a, b, m0: mins(s.h), m1: mins(s.h) + len, len, span: x } : { kind: 'band', a, b, len, span: x };
}

/** « next » : une prochaine fois d'une tâche répétée, qui n'existe pas encore. */
export interface Item { t: TaskRow; w: When; next: boolean }
/** Au-delà, une tâche de chaque jour regardée dans vingt ans bloquerait la page. */
const FAR = 4000;
/** Les tâches qui touchent ces jours, avec les prochaines fois des tâches répétées. */
export function itemsIn(tasks: State['tasks'], from: number, to: number, today: string): Item[] {
  const out: Item[] = [];
  for (const t of Object.values(tasks)) {
    const w = whenOf(t); if (!w) continue;
    if (w.a <= to && w.b >= from) out.push({ t, w, next: false });
    let rule = t.done ? null : readRule(t.repeat), due = t.due!; if (!rule) continue;
    const day = t.repeat_day ?? fromIso(rule.planned ?? due).getDate(), long = w.b - w.a;
    for (let i = 0; i < FAR; i++) {
      const d: string | null = nextDate(rule, due, due < today ? today : due, day); if (!d || num(d) - long > to) break;
      if (num(d) >= from) { const again = whenOf({ ...t, due: d }); if (again) out.push({ t, w: again, next: true }); }
      due = d; rule = { ...rule, planned: null, left: rule.left && rule.left - 1 };
    }
  }
  return out;
}
export const isLate = (x: Item, today: string): boolean => !x.t.done && !x.next && x.w.b < num(today);

/** Une bande ou une tâche sans heure : ses colonnes « c0 » à « c1 », et sa ligne « r ». */
export interface Lane extends Item { c0: number; c1: number; r: number }
export function lanes(items: Item[], from: number, to: number): Lane[] {
  const rows: Lane[][] = [], all = items.map((x): Lane => ({ ...x, c0: Math.max(x.w.a, from) - from, c1: Math.min(x.w.b, to) - from, r: 0 }))
    .sort((x, y) => Number(y.w.b > y.w.a) - Number(x.w.b > x.w.a) || x.c0 - y.c0 || Number(x.t.done) - Number(y.t.done) || Number(x.next) - Number(y.next) || x.t.position - y.t.position);
  for (const x of all) { while (rows[x.r]?.some((y) => y.c0 <= x.c1 && y.c1 >= x.c0)) x.r++; (rows[x.r] ??= []).push(x); }
  return all;
}

/** Une tâche avec une heure : sa place dans la largeur du jour, de 0 à 1. « over » : posée sur la précédente. « see » : minutes visibles avant la suivante. « end » : elle touche le bord droit. */
export interface Slot extends Item { m0: number; m1: number; left: number; wide: number; over: boolean; see: number; end: boolean }
/** Deux tâches en même temps : la seconde se pose sur la première si le titre du dessous reste lisible, sinon elles se partagent la largeur. « share » : toujours partager. */
export function split(items: Item[], share: boolean): Slot[] {
  type Work = Slot & { c: number; bot: number };
  const all = items.map((x): Work => ({ ...x, m0: x.w.m0!, m1: x.w.m1!, bot: Math.max(x.w.m1!, x.w.m0! + SHORT), c: 0, left: 0, wide: 1, over: false, see: 1440, end: true })).sort((x, y) => x.m0 - y.m0 || y.m1 - x.m1 || x.t.position - y.t.position);
  let group: Work[] = [], end = -1;
  const close = () => {
    const n = Math.max(0, ...group.map((g) => g.c + 1)), stack = !share && n > 1 && n < 4 && group.every((g) => group.every((h) => h.c <= g.c || h.m0 >= g.bot || h.m0 - g.m0 >= SHORT));
    for (const g of group) {
      g.over = stack && g.c > 0; g.left = stack ? g.c * 0.24 : g.c / n; g.wide = stack ? 1 - g.left : 1 / n; g.end = stack || g.c === n - 1;
      if (stack) g.see = Math.min(1440, ...group.filter((h) => h.c > g.c && h.m0 < g.bot).map((h) => h.m0 - g.m0));
    }
    group = [];
  };
  for (const x of all) {
    if (x.m0 >= end) close();
    const used = group.filter((g) => g.bot > x.m0).map((g) => g.c); while (used.includes(x.c)) x.c++;
    group.push(x); end = Math.max(end, x.bot);
  }
  close(); return all;
}

/** Les jours d'un mois, par semaines entières : le premier jour montré, et le nombre de semaines. */
export function monthGrid(first: string): { from: number; rows: number } {
  const a = num(first), start = a - ((a + 3) % 7), next = new Date(Date.UTC(Number(first.slice(0, 4)), Number(first.slice(5, 7)), 1)), last = num(next.toISOString().slice(0, 10)) - 1;
  return { from: start, rows: Math.ceil((last - start + 1) / 7) };
}
export const monday = (d: string): string => iso(num(d) - ((num(d) + 3) % 7));
