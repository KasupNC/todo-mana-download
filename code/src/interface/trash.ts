/** Ce qui part à la « Corbeille », et ce qui en revient (0.5.1.1). Commun aux deux applications ; les pages sont dans Bin.tsx et src/mobile/Bin.tsx. */
import { BIN_DAYS, discard, insideOf, orphan, putBack, type BinKind, type BinRow } from '../coeur/corbeille';
import type { Op } from '../coeur/schema';
import type { IconName } from './icons';
import { ask, askDelete, current, options, ownPhrase, run, runWithUndo, say } from './store';

export const SIGN: Record<BinKind, IconName> = { task: 'done', list: 'all', note: 'note', pin: 'pin', step: 'check', file: 'clip' };
/** « Tâche de « Courses », avec 3 étapes ». */
export function about(r: BinRow): string {
  const inside = insideOf(r), n = (t: string) => inside.filter((o) => o.table === t).length, steps = n('steps'), files = n('files'), tasks = n('tasks');
  const from = r.source, what = r.kind === 'task' ? (from ? `Tâche de « ${from} »` : 'Tâche') : r.kind === 'step' ? (from ? `Étape de « ${from} »` : 'Étape') : r.kind === 'file' ? (from ? `Fichier joint à « ${from} »` : 'Fichier joint') : r.kind === 'list' ? 'Liste' : r.kind === 'note' ? 'Note' : 'Pense-bête';
  const more = r.kind === 'list' ? (tasks > 1 ? `avec ${tasks} tâches` : tasks ? 'avec 1 tâche' : '') : r.kind === 'task' && steps ? (steps > 1 ? `avec ${steps} étapes` : 'avec 1 étape') : (r.kind === 'task' || r.kind === 'note') && files ? (files > 1 ? `avec ${files} fichiers` : 'avec 1 fichier') : '';
  return more ? what + ', ' + more : what;
}

/** À la Corbeille, avec un message et un bouton Annuler. */
export function toss(kind: BinKind, ids: string[], text: string): void { runWithUndo(discard(current(), kind, ids), text); }
/** La même chose, après la question que la personne a choisie dans Paramètres. */
export function askToss(kind: 'task' | 'list' | 'note' | 'pin', ids: string[], name: string, text: string, o: { more?: string; before?: () => void } = {}): void {
  askDelete(kind === 'task' && ids.length > 1 ? 'tasks' : kind, name, () => { o.before?.(); toss(kind, ids, text); }, o.more, `Vous pourrez le retrouver pendant ${BIN_DAYS} jours dans la « Corbeille ».`);
}

const BACK: Record<BinKind, string> = { task: 'Tâche restaurée', list: 'Liste restaurée', note: 'Note restaurée', pin: 'Pense-bête restauré', step: 'Étape restaurée', file: 'Fichier restauré' };
/** Pourquoi une étape ou un fichier ne peut pas revenir maintenant. Vide : il peut. */
export function blocked(r: BinRow): string {
  const s = current(); if (!orphan(s, r)) return '';
  const o = insideOf(r)[0], set = (o?.set ?? {}) as { task_id?: string; kind?: string }, note = r.kind === 'file' && set.kind === 'note', id = set.task_id ?? '', here = Object.values(s.bin).some((x) => insideOf(x).some((y) => y.table === (note ? 'notes' : 'tasks') && y.id === id));
  return here ? (note ? 'Restaurez d’abord sa note.' : 'Restaurez d’abord sa tâche.') : note ? 'Sa note n’existe plus.' : 'Sa tâche n’existe plus.';
}
export function restore(rows: BinRow[]): void {
  const { ops, left, moved } = putBack(current(), rows.map((r) => r.id)), n = rows.length - left.length;
  if (!n) { say(left.length > 1 ? 'Ces éléments ne peuvent pas être restaurés.' : (left[0] && blocked(left[0])) || 'Cet élément ne peut pas être restauré.'); return; }
  const text = rows.length > 1 ? (n > 1 ? `${n} éléments restaurés` : '1 élément restauré') + (left.length > 1 ? `, ${left.length} n’ont plus leur tâche ou leur note` : left.length ? ', 1 n’a plus sa tâche ou sa note' : '') : moved && rows[0]!.kind === 'task' ? 'Sa liste n’existe plus : la tâche est dans « Tâches »' : BACK[rows[0]!.kind as BinKind] ?? 'Élément restauré';
  runWithUndo(ops, text);
}
/** Efface pour de bon, toujours après une question : ici, plus rien ne s'annule. « all » : vider toute la Corbeille, avec la phrase de la personne si elle l'a demandé. */
export function destroy(rows: BinRow[], all = false): void {
  if (!rows.length) return;
  const act = () => { run(rows.filter((r) => current().bin[r.id]).map((r): Op => ({ table: 'bin', id: r.id, set: null }))); say(all ? 'Corbeille vidée' : 'Supprimé définitivement'); };
  const phrase = all && options().phraseBin ? ownPhrase() : '';
  ask({ title: all ? 'Vider la « Corbeille » ?' : 'Supprimer définitivement ?', name: all ? (rows.length > 1 ? `${rows.length} éléments` : '1 élément') : rows[0]!.name || 'Sans titre', yes: all ? 'Vider' : 'Supprimer', act, ...(phrase ? { text: '', more: 'Vous ne pourrez plus revenir en arrière.', phrase } : { text: 'Vous ne pourrez plus revenir en arrière.' }) });
}
