/** Sauvegarde automatique (0.5.1.1) : quand la faire, le nom du fichier, et les anciennes copies à retirer. L'écriture est dans src/windows/main.ts et src/mobile/copies.ts. */
import { dayDiff } from './jours';
import type { State } from './schema';
import type { Settings } from './settings';

/** « at » : la dernière copie réussie. « problem » : pourquoi la dernière tentative a échoué, vide si elle a réussi. */
export interface AutoLast { at: string; file: string; problem: string }
export const NO_AUTO: AutoLast = { at: '', file: '', problem: '' };
export const AUTO_KEEP = [5, 10, 30];
export function autoLast(o: Settings): AutoLast { try { return { ...NO_AUTO, ...(JSON.parse(o.autoLast) as AutoLast) }; } catch { return NO_AUTO; } }

/** Un nouveau jour, ou une semaine, depuis la dernière copie. Une copie manquée, PC éteint, se fait donc dès que Todo Mana est rouvert. Une horloge reculée ne bloque rien. */
export function autoDue(o: Settings, today: string): boolean {
  if (o.autoBackup === 'non' || !o.autoFolder) return false;
  const at = autoLast(o).at; if (!at) return true;
  const n = dayDiff(at.slice(0, 10), today); return n < 0 || n >= (o.autoBackup === 'jour' ? 1 : 7);
}
/** Il y a quelque chose à garder. Après « Effacer mes données », des copies vides chasseraient les bonnes. */
export const worthCopying = (s: State): boolean => [s.tasks, s.notes, s.pins, s.lists, s.files].some((t) => Object.keys(t).length > 0);
const EXT = '.todomana', MINUTE = / \d{4}-\d{2}-\d{2} \d{2}h\d{2}\.todomana$/;
/** Le nom du PC sépare les copies de deux ordinateurs qui partagent un dossier. */
export const autoName = (head: string, minute: string): string => `${head} ${minute.replace('T', ' ').replace(':', 'h')}${EXT}`;
/** Les copies faites par ce PC, les plus anciennes d'abord. Aucun autre fichier du dossier n'est jamais touché. */
export const autoOwn = (names: string[], head: string): string[] => names.filter((n) => MINUTE.test(n) && n.replace(MINUTE, '') === head).sort();
/** Celles au-delà du nombre choisi. « wiped » : la minute du dernier effacement de cet appareil ; les copies d'avant sont peut-être les seules à garder ces données, les suivantes ne les chassent pas. */
export function autoOld(names: string[], head: string, keep: number, wiped = ''): string[] {
  const own = autoOwn(names, head).filter((n) => !wiped || n > autoName(head, wiped)); return own.slice(0, Math.max(0, own.length - Math.max(1, keep)));
}
