/**
 * La « Corbeille » (0.5.1.1) : ce que la personne supprime reste ici trente jours, puis s'en va tout seul (2027-01-01).
 * Chaque ligne garde de quoi tout remettre : la tâche avec ses étapes, ses fichiers et son pense-bête, la liste avec ses tâches.
 * La table est propre à cet appareil, et chiffrée avec le reste. Ni les sauvegardes ni la synchronisation ne la prennent.
 */
import { deleteList, deleteNote, deletePin, deleteTask, listName, pinContent } from './actions';
import { applyOps, checkOps, DEFAULT_LIST, inverseOps, newId, type FileRow, type Op, type Row, type State } from './schema';

export type BinRow = Row<'bin'>;
/** task, list, note, pin, step ou file. */
export type BinKind = 'task' | 'list' | 'note' | 'pin' | 'step' | 'file';
export const BIN_DAYS = 30;
const DAY = 864e5;

const dropOne: Record<BinKind, (s: State, id: string) => Op[]> = {
  task: deleteTask, list: deleteList, note: deleteNote, pin: (_s, id) => deletePin(id),
  step: (_s, id) => [{ table: 'steps', id, set: null }], file: (_s, id) => [{ table: 'files', id, set: null }],
};
function nameOf(s: State, kind: BinKind, id: string): [name: string, from: string] {
  if (kind === 'task') return [s.tasks[id]!.title, listName(s, s.tasks[id]!.list_id)];
  if (kind === 'list') return [(s.lists[id]!.emoji ? s.lists[id]!.emoji + ' ' : '') + s.lists[id]!.name, ''];
  if (kind === 'note') return [s.notes[id]!.title, ''];
  if (kind === 'step') return [s.steps[id]!.text, s.tasks[s.steps[id]!.task_id]?.title ?? ''];
  if (kind === 'file') { const f = s.files[id]!, o = f.task_id ?? ''; return [f.name, (f.kind === 'note' ? s.notes[o]?.title : s.tasks[o]?.title) ?? '']; }
  const c = pinContent(s, s.pins[id]!), first = (c.text ?? '').split('\n').find((l) => l.trim())?.trim() ?? c.items[0]?.text ?? ''; return [c.head.trim() || first, ''];
}
const TABLE = { task: 'tasks', list: 'lists', note: 'notes', pin: 'pins', step: 'steps', file: 'files' } as const;

/** Supprime ces éléments en gardant de quoi les rendre. Chacun a sa ligne dans la Corbeille. */
export function discard(s: State, kind: BinKind, ids: string[], now = new Date()): Op[] {
  const out: Op[] = [];
  for (const id of ids) {
    if (!s[TABLE[kind]][id]) continue;
    if (kind === 'pin') { const p = s.pins[id]!; if (p.kind === 'text' && !p.title.trim() && !p.text.trim()) { out.push(...deletePin(id)); continue; } } // rien à garder
    const ops = dropOne[kind](s, id), [name, source] = nameOf(s, kind, id), back = inverseOps(s, ops).filter((o) => o.set !== null);
    const all: Op[] = [...ops, { table: 'bin', id: newId(), set: { kind, name: name.slice(0, 2000), source: source.slice(0, 2000), at: now.toISOString(), ops: JSON.stringify(back) } }];
    out.push(...all); s = applyOps(s, all);
  }
  return out;
}

/** Ce que garde une ligne. Vide si elle est illisible. */
export function insideOf(r: BinRow): Op[] { try { const ops: unknown = JSON.parse(r.ops); checkOps(ops); return ops; } catch { return []; } }
/** Les fichiers que la Corbeille garde encore sur le disque. */
export function binFiles(s: State): FileRow[] { return Object.values(s.bin).flatMap((r) => insideOf(r).flatMap((o) => (o.table === 'files' && o.set ? [{ ...o.set, id: o.id } as FileRow] : []))); }
/** Les images de fond des listes supprimées. */
export function binImages(s: State): string[] { return Object.values(s.bin).flatMap((r) => (r.kind === 'list' ? insideOf(r).flatMap((o) => (o.table === 'lists' && o.set?.background?.startsWith('image:') ? [o.set.background.slice(6)] : [])) : [])); }

/** Du plus récent au plus ancien. */
export const binOf = (s: State): BinRow[] => Object.values(s.bin).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
/** Jours restants avant l'effacement, au moins un tant que la ligne est là. */
export function daysLeft(r: BinRow, now = Date.now()): number { return Math.max(1, Math.min(BIN_DAYS, Math.ceil((Date.parse(r.at) + BIN_DAYS * DAY - now) / DAY))); }
/** Ce qui a passé ses trente jours. */
export function expired(s: State, now = Date.now()): Op[] { return Object.values(s.bin).filter((r) => !(Date.parse(r.at) + BIN_DAYS * DAY > now)).map((r): Op => ({ table: 'bin', id: r.id, set: null })); }

/** Ce qui manque pour rendre cet élément : une étape sans sa tâche, ou un fichier sans sa tâche ou sa note. */
export function orphan(s: State, r: BinRow): boolean {
  if (r.kind !== 'step' && r.kind !== 'file') return false;
  const o = insideOf(r)[0]; return !o || (o.table === 'steps' ? !s.tasks[o.set?.task_id ?? ''] : o.table === 'files' ? !(o.set?.kind === 'note' ? s.notes : s.tasks)[o.set?.task_id ?? ''] : true);
}
/**
 * Remet ces éléments à leur place. Le plus récemment supprimé d'abord : une tâche revient ainsi avant l'étape qu'on lui avait retirée plus tôt.
 * Rien n'est écrasé : ce qui existe déjà reste tel quel. « left » : ce qui n'a pas pu revenir, et reste dans la Corbeille.
 */
export function putBack(s: State, ids: string[]): { ops: Op[]; left: BinRow[]; /** La liste d'origine n'existe plus : la tâche est dans « Tâches ». */ moved: number } {
  const out: Op[] = [], left: BinRow[] = []; let moved = 0;
  // Sans son ancienne date de modification : la ligne vient de changer, et part ainsi vers les autres appareils.
  const push = (o: Op) => { const { updated_at: _, ...set } = (o.set ?? {}) as Record<string, unknown>; if (o.set) o = { ...o, set } as Op; out.push(o); s = applyOps(s, [o]); };
  for (const r of binOf(s).filter((x) => ids.includes(x.id))) {
    const inside = insideOf(r); if (!inside.length || orphan(s, r)) { left.push(r); continue; }
    // La tâche, la note ou la liste vient en premier ; la fenêtre d'un pense-bête, après lui.
    for (const o of [...inside.filter((x) => x.table !== 'pin_windows'), ...inside.filter((x) => x.table === 'pin_windows')]) {
      if (!o.set || (s[o.table] as Record<string, unknown>)[o.id]) continue;
      if (o.table === 'tasks' && o.set.list_id !== DEFAULT_LIST && !s.lists[o.set.list_id ?? '']) { moved++; push({ ...o, set: { ...o.set, list_id: DEFAULT_LIST } }); }
      else if (o.table === 'lists' && o.set.group_id && !s.list_groups[o.set.group_id]) push({ ...o, set: { ...o.set, group_id: null } });
      // Un seul pense-bête par liste, tâche ou note ; et il ne revient pas sans ce qu'il montrait.
      else if (o.table === 'pins' && o.set.kind !== 'text') { const { kind, ref } = o.set, id = ref ?? ''; if ((kind === 'list' ? id === DEFAULT_LIST || s.lists[id] : kind === 'task' ? s.tasks[id] : s.notes[id]) && !Object.values(s.pins).some((p) => p.kind === kind && p.ref === ref)) push(o); }
      else if (o.table !== 'pin_windows' || s.pins[o.id]) push(o);
    }
    push({ table: 'bin', id: r.id, set: null });
  }
  return { ops: out, left, moved };
}
