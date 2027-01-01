/** Catégories choisies par la personne, avec leur nom et leur couleur, et criticité d'une tâche (2026-12-28). Rien à voir avec les listes. */
import { isHex, PAPER } from './colors';
import { lastPosition, newId, sorted, type CategoryRow, type Op, type State } from './schema';

export const LEVELS: [id: string, name: string][] = [['haute', 'Haute'], ['moyenne', 'Moyenne'], ['basse', 'Basse']];
export const levelName = (v: string | null) => LEVELS.find(([k]) => k === v)?.[1] ?? '';
export const CATEGORY_MAX = 40;
/** Couleurs proposées ; la palette en permet d'autres. */
export const CATEGORY_COLORS = ['#FF8A73', '#FF9F43', PAPER.jaune!, '#3DAA6D', '#17A2A2', '#7CC4F7', '#2F6FDE', '#7A5CF0', '#F78FB8', '#66728C'];

const ids = (v: string) => v.split(',').filter(Boolean);
/** Les catégories d'une tâche ou d'une étape, dans l'ordre de la personne. Une catégorie supprimée ailleurs n'apparaît plus. */
export function categoriesOf(s: State, x: { categories: string }): CategoryRow[] { if (!x.categories) return []; const mine = new Set(ids(x.categories)); return sorted(s.categories).filter((c) => mine.has(c.id)); }
export function flipCategory(s: State, table: 'tasks' | 'steps', id: string, category: string): Op[] {
  const x = s[table][id]; if (!x) return [];
  const mine = categoriesOf(s, x).map((c) => c.id), next = mine.includes(category) ? mine.filter((c) => c !== category) : [...mine, category];
  return [{ table, id, set: { categories: next.join(',') } } as Op];
}
const flat = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export function categoryNamed(s: State, name: string): CategoryRow | undefined { return Object.values(s.categories).find((c) => flat(c.name) === flat(name)); }
export function nextColor(s: State): string { const used = Object.values(s.categories).map((c) => c.color); return CATEGORY_COLORS.find((c) => !used.includes(c)) ?? CATEGORY_COLORS[used.length % CATEGORY_COLORS.length]!; }
export function addCategory(s: State, name: string, color = nextColor(s)): { id: string; ops: Op[] } {
  const id = newId(); return { id, ops: [{ table: 'categories', id, set: { name: name.trim().slice(0, CATEGORY_MAX), color: isHex(color) ? color : nextColor(s), position: lastPosition(Object.values(s.categories)) } }] };
}
export function deleteCategory(s: State, id: string): Op[] {
  const off = (table: 'tasks' | 'steps') => Object.values(s[table]).filter((x) => ids(x.categories).includes(id)).map((x) => ({ table, id: x.id, set: { categories: ids(x.categories).filter((c) => c !== id).join(',') } }) as Op);
  return [...off('tasks'), ...off('steps'), { table: 'categories', id, set: null }];
}
export const usedBy = (s: State, id: string) => [...Object.values(s.tasks), ...Object.values(s.steps)].filter((x) => ids(x.categories).includes(id)).length;
