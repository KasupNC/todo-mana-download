/** Tableau de bord : les modules possibles, et ceux que la personne affiche, dans son ordre. */
import { pinOn } from './actions';
import { DEFAULT_LIST, sorted, type NoteRow, type PinRow, type State, type TaskRow } from './schema';
import type { Settings } from './settings';
import { buildView, counts } from './views';

/** Un module montre une page en petit : « id » est aussi le nom de cette page. */
export interface Module { id: string; name: string; group: 'Menu' | 'Vos listes' | 'Autres'; emoji: string; /** Couleur de la liste, seulement pour « Vos listes ». */ color?: string | null }
/** Lignes montrées dans un module ; les autres sont sur sa page. */
export const ROWS = 4;
const SMART: [string, string, string][] = [['day', 'Ma journée', 'Rien de prévu aujourd’hui.'], ['star', 'Important', 'Aucune tâche importante.'], ['plan', 'Planifié', 'Aucune échéance.'], ['all', 'Toutes', 'Tout est fait.'], ['done', 'Effectuées', 'Aucune tâche terminée.'], ['l:' + DEFAULT_LIST, 'Tâches', 'Rien à faire dans cette liste.']];

/** Tout ce qui peut être affiché, dans l'ordre du panneau « Modules ». Une fonction éteinte n'y est pas. */
export function modules(s: State, o: Settings): Module[] {
  return [
    ...SMART.map(([id, name]): Module => ({ id, name, group: 'Menu', emoji: '' })),
    ...sorted(s.lists).map((l): Module => ({ id: 'l:' + l.id, name: l.name, group: 'Vos listes', emoji: l.emoji, color: l.color })),
    ...(o.useNotes ? [{ id: 'notes', name: 'Notes', group: 'Autres', emoji: '' } as Module] : []), ...(o.usePins ? [{ id: 'pins', name: 'Pense-bêtes', group: 'Autres', emoji: '' } as Module] : []),
  ];
}
/** L'ordre choisi. Tant que rien n'a été changé : la journée, les échéances, « Tâches », toutes les listes de la personne, puis les notes et les pense-bêtes. */
export function boardOf(s: State, o: Settings): string[] { return Array.isArray(o.board) ? o.board : ['day', 'plan', 'l:' + DEFAULT_LIST, ...sorted(s.lists).map((l) => 'l:' + l.id), 'notes', 'pins']; }
/** Les modules affichés, dans l'ordre choisi. Une liste supprimée ou une fonction éteinte ne s'affiche pas, mais garde sa place. */
export function shownModules(s: State, o: Settings, board: string[] = boardOf(s, o)): Module[] {
  const all = new Map(modules(s, o).map((m) => [m.id, m]));
  return [...new Set(board)].map((id) => all.get(id)).filter((m) => m !== undefined);
}
export interface ModuleContent { tasks: TaskRow[]; notes: NoteRow[]; pins: PinRow[]; /** Nombre écrit à côté du nom ; zéro : rien. */ count: number; total: number; empty: string }
/** Le contenu d'un module : les mêmes tâches que sur sa page, dans le même ordre, sans celles qui sont terminées. */
export function moduleContent(s: State, id: string, o: Settings, today: string): ModuleContent {
  const out = (x: Partial<ModuleContent>, empty: string): ModuleContent => { const r = { tasks: [], notes: [], pins: [], count: counts(s, o, today)[id] ?? 0, ...x }; return { ...r, total: r.tasks.length + r.notes.length + r.pins.length, empty }; };
  if (id === 'notes') return out({ notes: sorted(s.notes) }, 'Aucune note.');
  if (id === 'pins') return out({ pins: sorted(s.pins).filter((p) => pinOn(o, p)) }, 'Aucun pense-bête.');
  const all = buildView(s, id, '', o, today).groups.flatMap((g) => g.tasks), done = id === 'done';
  const tasks = done ? all.sort((a, b) => ((a.done_at ?? '') < (b.done_at ?? '') ? 1 : -1)) : all.filter((t) => !t.done);
  return out({ tasks }, SMART.find(([k]) => k === id)?.[2] ?? 'Rien à faire dans cette liste.');
}

/** Affiche un module à la fin du tableau de bord, ou le retire. Les listes supprimées depuis longtemps sont oubliées au passage. */
export function swapModule(s: State, board: string[], id: string): string[] {
  const known = board.filter((x) => x !== id && (!x.startsWith('l:') || x === 'l:' + DEFAULT_LIST || !!s.lists[x.slice(2)]));
  return board.includes(id) ? known : [...known, id];
}
/** Met un module à la place d'un autre. */
export function moveModule(board: string[], id: string, to: string): string[] {
  const at = board.indexOf(to);
  if (id === to || at < 0 || !board.includes(id)) return board;
  const rest = board.filter((x) => x !== id); rest.splice(at, 0, id);
  return rest;
}
