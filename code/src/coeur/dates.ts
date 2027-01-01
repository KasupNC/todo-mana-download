/** Tout ce qui touche au temps : les jours (jours.ts), la répétition des tâches (repetition.ts), les rappels et leur rythme. */
import { clock, lang } from '../langues/langue.ts';
import { words } from '../langues/mots.ts';
import { dayLabel, isoMinute, low } from './jours.ts';
export * from './jours.ts';
export * from './repetition.ts';

/** Heure de l'appareil dans « n » minutes. */
export function inMinutes(n: number, now = new Date()): string { return isoMinute(new Date(now.getTime() + n * 60000)); }
/** Durée en toutes lettres : « 2 minutes », « 1 heure », « 1 heure 30 ». */
export function span(n: number): string {
  const { minute, hour, half } = words(), h = Math.floor(n / 60), m = n % 60;
  return n < 60 ? `${n} ${minute[n > 1 ? 1 : 0]}` : `${h} ${hour[h > 1 ? 1 : 0]}` + (m ? half(String(m).padStart(2, '0')) : '');
}
/** Rythme : « toutes les 2 minutes », « toutes les heures ». */
export function rhythm(n: number): string { const { minute, hour, pace } = words(), k = lang() === 'fr' ? 1 : 0; return pace(n === 1 ? minute[k] : n === 60 ? hour[k] : span(n)); }
export function reminderLabel(r: string, today: string): string {
  const time = clock(r.slice(11, 16)), d = r.slice(0, 10);
  return d === today ? `Rappel ${time}` : `Rappel ${low(dayLabel(d, today))} à ${time}`;
}
