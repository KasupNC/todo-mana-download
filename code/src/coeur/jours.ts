/** Les jours, au format AAAA-MM-JJ, et les minutes, au format AAAA-MM-JJTHH:MM, toujours dans le fuseau de l'appareil. */
import { dateText, lang, low } from '../langues/langue.ts';
import { words } from '../langues/mots.ts';
export { low };

const two = (n: number) => String(n).padStart(2, '0');

export function isoDay(d = new Date()): string { return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; }
export function isoMinute(d = new Date()): string { return `${isoDay(d)}T${two(d.getHours())}:${two(d.getMinutes())}`; }
export function fromIso(iso: string): Date { const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return new Date(y!, m! - 1, d!, 12); }
export function addDays(iso: string, n: number): string { const d = fromIso(iso); d.setDate(d.getDate() + n); return isoDay(d); }
export function isDay(v: unknown): v is string { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && isoDay(fromIso(v)) === v; }
export function isMinute(v: unknown): v is string { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(v) && isDay(v.slice(0, 10)); }

/** Les jours, du lundi au dimanche, dans la langue de l'application. */
export const WEEK = words().week;
/** 1 : lundi, 7 : dimanche. */
export function weekday(iso: string): number { return fromIso(iso).getDay() || 7; }
/** Même jour du mois, n mois plus tard ; le 31 devient le dernier jour des mois plus courts. */
export function addMonths(iso: string, n: number, day: number): string {
  const d = fromIso(iso), first = new Date(d.getFullYear(), d.getMonth() + n, 1, 12), last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  first.setDate(Math.min(day, last));
  return isoDay(first);
}

export function dayDiff(a: string, b: string): number { return Math.round((fromIso(b).getTime() - fromIso(a).getTime()) / 86400000); }

export function dayLabel(iso: string, today: string): string {
  const n = dayDiff(today, iso);
  if (n === 0) return 'Aujourd’hui';
  if (n === 1) return 'Demain';
  if (n === -1) return 'Hier';
  const d = fromIso(iso);
  return dateText(d, { weekday: 'short', day: 'numeric', month: 'long', ...(d.getFullYear() !== fromIso(today).getFullYear() ? { year: 'numeric' } : {}) });
}
/** Dans une phrase : « demain », « le dimanche 3 janvier ». */
export function onDay(iso: string, today: string): string {
  const n = dayDiff(today, iso); if (n >= -1 && n <= 1) return low(dayLabel(iso, today));
  const year = iso.slice(0, 4) === today.slice(0, 4) ? '' : iso.slice(0, 4), l = lang();
  return words().the + low(longDay(iso)) + (year && (l === 'en' ? `, ${year}` : l === 'es' ? ` de ${year}` : ` ${year}`));
}
export function longDay(iso: string, year = false): string { const s = dateText(fromIso(iso), { weekday: 'long', day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) }).replace(lang() === 'fr' ? / 1 / : /$^/, ' 1er '); return s[0]!.toUpperCase() + s.slice(1); }
