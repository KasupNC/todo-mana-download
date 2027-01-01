/**
 * La langue de l'application, connue avant tout le reste : beaucoup de textes sont prêts dès le chargement. En changer demande donc de relancer Todo Mana.
 * Le programme principal la donne dans « globalThis.langue » (src/windows/langue.ts), les fenêtres la lisent dans leur adresse (« lang=en-GB »). Sur Android, Langue.kt choisit, et la page la lit aussi dans son adresse. Dans les essais, c'est le français.
 * On écrit « en-GB » ou « es-MX » plutôt que « en » : les dates et les nombres suivent les habitudes du pays.
 */
export type Lang = 'fr' | 'en' | 'es';
export const LANGS: readonly (readonly [Lang, string])[] = [['fr', 'Français'], ['en', 'English'], ['es', 'Español']];
const isLang = (v: string): v is Lang => v === 'fr' || v === 'en' || v === 'es';
export const langOf = (tag: string): Lang | null => { const l = tag.slice(0, 2).toLowerCase(); return isLang(l) && !/^[a-z]/i.test(tag[2] ?? '') ? l : null; };

const REGION: Record<Lang, string> = { fr: 'fr-FR', en: 'en-US', es: 'es-ES' };
/** Le nom complet : celui de Windows quand il est dans cette langue, sinon celui du pays le plus courant. */
export function localeFor(l: Lang, preferred: readonly string[] = []): string { return (l !== 'fr' && preferred.find((p) => langOf(p) === l && /^[a-z]{2}-[A-Z]{2}$/.test(p))) || REGION[l]; }

let told: string | undefined;
function tag(): string {
  if (told) return told;
  const g = globalThis as { langue?: string; location?: { search?: string } }, asked = g.langue ?? /[?&]lang=([\w-]+)/.exec(g.location?.search ?? '')?.[1] ?? '';
  return (told = langOf(asked) ? (asked.length > 2 ? asked : REGION[langOf(asked)!]) : 'fr-FR');
}
/** Seulement pour les essais. */
export function setLocale(v: string | undefined): void { told = v; }
export const locale = (): string => tag();
export const lang = (): Lang => langOf(tag())!;

/** Un texte qui reste en français : une donnée enregistrée, un format de fichier, ce que lit l'équipe. scripts/langues.mjs ne le traduit pas. */
export const fr = (v: string): string => v;

/** « 1er janvier 2027 », « January 1, 2027 », « 1 de enero de 2027 ». */
export function dateText(d: Date, how: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }): string {
  const s = d.toLocaleDateString(locale(), how); return lang() === 'fr' ? s.replace(/^1 /, '1er ') : s;
}
export const numberText = (n: number, how?: Intl.NumberFormatOptions): string => n.toLocaleString(locale(), how);
/** Faut-il le pluriel ? « 0 tâche » en français, mais « 0 tasks » et « 0 tareas ». */
export const many = (n: number): boolean => n > 1 || (n === 0 && lang() !== 'fr');
/** « 14:30 » : sur douze heures pour qui a l'anglais des États-Unis, comme dans les champs de saisie de Chromium. */
export const clock = (hm: string): string => { if (locale() !== 'en-US') return hm; const h = Number(hm.slice(0, 2)); return `${h % 12 || 12}:${hm.slice(3, 5)} ${h < 12 ? 'AM' : 'PM'}`; };
/** Une date dans une phrase : « demain », « lun. 4 janvier ». L'anglais garde la majuscule des jours et des mois. */
export const low = (v: string): string => (lang() === 'en' ? v.replace(/^(Today|Tomorrow|Yesterday)/, (w) => w.toLowerCase()) : v.toLowerCase());
