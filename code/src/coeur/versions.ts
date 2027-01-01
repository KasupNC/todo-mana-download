/** Notes de version. Le fichier NOTES-DE-VERSION.md est la seule source ; Windows et Android le lisent avec ces fonctions. */
import { fr, lang, type Lang } from '../langues/langue.ts';

export interface Version { version: string; date: string; parts: { title: string; items: string[] }[] }

const NUMBER = /^(\d{1,4})\.(\d{1,4})(?:\.(\d{1,4}))?(?:\.(\d{1,3}))?$/;
export const isVersion = (v: string) => NUMBER.test(v);
/**
 * Les numéros affichés ont deux à quatre chiffres : 0.5, 0.4.2, 0.4.1.11. L'outil de mise à jour n'en accepte que trois : le numéro
 * technique (package.json, latest.yml) range les deux derniers ensemble, 0.4.1.11 devient 0.4.1011 et 0.4.2 devient 0.4.2000.
 * Jusqu'à la 0.4.0, les deux numéros étaient identiques.
 */
export function shownVersion(technical: string): string {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(technical), last = Number(m?.[3]);
  if (!m) return technical;
  return [m[1], m[2], ...(last < 1000 ? [last] : last % 1000 ? [Math.floor(last / 1000), last % 1000] : [last / 1000])].join('.').replace(/^(\d+\.\d+)\.0$/, '$1');
}
/** L'inverse. Le quatrième chiffre demande un troisième : sinon, 0.5.0.1 et une ancienne 0.5.1 auraient le même numéro technique. */
export function technicalVersion(shown: string): string {
  const [a, b, c = 0, d = 0] = shown.split('.').map(Number);
  if (!isVersion(shown) || (d && !c)) throw new Error(`Numéro refusé : ${shown}. Écrivez par exemple 0.4.1.2, 0.4.2 ou 0.5. Après la 0.5, la première version d’essai est 0.5.1.1.`);
  return `${a}.${b}.${c * 1000 + d}`;
}
/** Négatif si a est plus ancienne que b. Une version illisible passe avant toutes les autres. */
export function compareVersions(a: string, b: string): number {
  const x = NUMBER.exec(a), y = NUMBER.exec(b);
  if (!x || !y) return Number(!!x) - Number(!!y);
  for (let i = 1; i < 5; i++) { const gap = Number(x[i] ?? 0) - Number(y[i] ?? 0); if (gap) return gap; }
  return 0;
}

/** Heures entre deux recherches de mise à jour, au choix. */
export const LOOKS: [number, string][] = [[1, 'Toutes les heures'], [3, 'Toutes les 3 heures'], [6, 'Toutes les 6 heures'], [12, 'Toutes les 12 heures'], [24, 'Tous les jours'], [168, 'Une fois par semaine']];
/** Vrai s'il est temps de chercher à nouveau. « last » : dernière recherche réussie, « 2026-12-24T06:12 ». Une horloge reculée ne bloque pas les recherches. */
export function timeToLook(last: string, hours: number, now = new Date()): boolean {
  const gone = now.getTime() - new Date(last || 0).getTime();
  return !(gone >= 0 && gone < hours * 3600_000);
}
/** Une fois par jour ou par semaine : l'heure est choisie, et la recherche ne se fait qu'à ce moment-là. Une heure ratée n'est pas rattrapée (2026-12-30). */
export const planned = (hours: number): boolean => hours >= 24;
/** La prochaine recherche prévue, après « now ». « day » : 1 pour lundi, 7 pour dimanche. */
export function nextLook(hours: number, time: string, day: number, now = new Date()): Date {
  const [, h, m] = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time) ?? ['', '12', '00'], d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Number(h), Number(m));
  if (hours >= 168) d.setDate(d.getDate() + ((day - 1 - ((d.getDay() + 6) % 7) + 7) % 7));
  if (d <= now) d.setDate(d.getDate() + (hours >= 168 ? 7 : 1));
  return d;
}

/** Les titres des parties : celui du fichier, toujours en français, puis celui à montrer. */
const TITLES: Record<string, string> = Object.fromEntries([[fr('Nouveautés'), 'Nouveautés'], [fr('Changements'), 'Changements'], [fr('Corrections'), 'Corrections'], [fr('Ce que fait Todo Mana'), 'Ce que fait Todo Mana'], [fr('Bon à savoir'), 'Bon à savoir']]);
/**
 * Lit « ## 0.4.1.2 (2026-12-24) », « ### Nouveautés » et « - une ligne ». Tout le reste est ignoré, comme les traductions, décalées sous leur ligne : « en: … », « es: … ».
 * Les versions d'avant la 0.4.7.1 ne les voient pas, et montrent donc le français. Dans une autre langue, une ligne sans traduction (anciennes versions d'essai) n'est pas montrée.
 */
export function readVersions(md: string, l: Lang = lang()): Version[] {
  const out: Version[] = [];
  for (const line of md.slice(0, 500_000).split(/\r?\n/)) {
    const head = /^## v?(\d+(?:\.\d+){1,3})(?: \((\d{4}-\d{2}-\d{2})\))?\s*$/.exec(line), last = out.at(-1);
    if (head) { if (isVersion(head[1]!)) out.push({ version: head[1]!, date: head[2] ?? '', parts: [] }); continue; }
    if (!last) continue;
    if (line.startsWith('### ')) last.parts.push({ title: line.slice(4).trim(), items: [] });
    else if (l !== 'fr') { if (line.startsWith(`  ${l}: `)) { if (!last.parts.length) last.parts.push({ title: '', items: [] }); last.parts.at(-1)!.items.push(line.slice(6).trim()); } }
    else if (/^[-*] \S/.test(line)) { if (!last.parts.length) last.parts.push({ title: '', items: [] }); last.parts.at(-1)!.items.push(line.slice(2).trim()); }
  }
  return out.map((v) => ({ ...v, parts: v.parts.filter((p) => p.items.length).map((p) => ({ ...p, title: TITLES[p.title] ?? p.title })) })).filter((v) => l === 'fr' || v.parts.length).sort((a, b) => compareVersions(b.version, a.version));
}
/** Première version donnée au public. Avant elle, et pour les numéros à quatre chiffres, ce ne sont que des versions d'essai. */
export const FIRST_PUBLIC = '0.4.3';
export const isPublic = (v: string) => isVersion(v) && v.split('.').length < 4 && compareVersions(v, FIRST_PUBLIC) >= 0;
/** NOTES-DE-VERSION.md sans les versions d'essai : c'est ce que la version publique contient. */
export const publicNotes = (md: string) => md.split(/^(?=## )/m).filter((part) => isPublic(/^## v?(\S+)/.exec(part)?.[1] ?? '')).join('');
/** Les versions que la personne n'a pas encore, pour lui montrer ce qu'elle gagnerait. */
export const newerThan = (all: Version[], version: string) => all.filter((v) => compareVersions(v.version, version) > 0);
