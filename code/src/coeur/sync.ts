/** Règles de synchronisation, sans réseau : comparer, réunir, regrouper. Voir engine.ts pour les échanges. */
import { TEXT_MAX } from './cloud';
import { readRow, SCHEMA, TABLES, type Kind, type Op, type State, type TableName } from './schema';

export const SYNCED = TABLES.filter((t) => !SCHEMA[t].local);
export type Rows = Record<string, Record<string, Record<string, unknown>>>;
/** Identifiant d'un fichier : il nomme un dossier sur l'appareil. Une ligne qui en porte un autre est ignorée partout. */
export const FILE_ID = /^[\w-]{1,64}$/;
export const keyOf = (table: string, id: string) => `${table}/${id}`;
const columns = (t: TableName) => Object.entries(SCHEMA[t].columns) as [string, Kind][];

/** Valeur telle que SQLite la garde : les oui/non deviennent 1 ou 0. */
export const raw = (v: unknown): string | number | null => (typeof v === 'boolean' ? Number(v) : ((v ?? null) as string | number | null));
/** Valeur telle que la base en ligne l'attend. */
export function toServer(table: string, data: Record<string, unknown>): Record<string, unknown> {
  const c = SCHEMA[table as TableName].columns as Record<string, Kind>;
  return Object.fromEntries(Object.entries(data).filter(([k]) => k in c).map(([k, v]) => [k, c[k] === 'bool' ? !!v : v ?? null]));
}

/** Regroupe les modifications d'une même ligne : taper une phrase n'envoie qu'un changement. */
export function collapse(ops: Op[]): Op[] {
  const out = new Map<string, Op>();
  for (const op of ops) {
    const k = keyOf(op.table, op.id), old = out.get(k);
    out.delete(k); // l'ordre suit la dernière modification
    out.set(k, op.set && old?.set ? ({ ...op, set: { ...old.set, ...op.set } } as Op) : op);
  }
  return [...out.values()];
}

/** Modifications à faire ici pour que l'appareil soit identique au cloud, sauf les lignes de « keep ». */
export function diff(state: State, cloud: Rows, keep: Set<string>): Op[] {
  const ops: Op[] = [];
  for (const t of SYNCED) {
    const here = state[t] as Record<string, Record<string, unknown>>, there = cloud[t] ?? {};
    for (const [id, r] of Object.entries(there)) {
      if (keep.has(keyOf(t, id)) || t === 'files' && !FILE_ID.test(id)) continue;
      const row = readRow(t, r), old = here[id], set: Record<string, unknown> = {};
      for (const [c] of columns(t)) if (!old || old[c] !== row[c]) set[c] = row[c];
      if (!old || Object.keys(set).length) ops.push({ table: t, id, set } as Op);
    }
    for (const id of Object.keys(here)) if (!there[id] && !keep.has(keyOf(t, id))) ops.push({ table: t, id, set: null } as Op);
  }
  return ops;
}

/** Première réunion d'un appareil et d'un compte : rien n'est perdu, et la version la plus récente d'une ligne gagne. */
export function merge(state: State, cloud: Rows): { up: Op[]; down: Op[] } {
  const up: Op[] = [], newer = new Set<string>();
  for (const t of SYNCED) {
    for (const [id, row] of Object.entries(state[t] as Record<string, Record<string, unknown>>)) {
      const there = cloud[t]?.[id];
      if (there && String(there.updated_at ?? '') >= String(row.updated_at ?? '')) continue;
      const { id: _id, ...set } = row;
      up.push({ table: t, id, set } as Op); newer.add(keyOf(t, id));
    }
  }
  return { up, down: diff(state, cloud, newer).filter((o) => o.set !== null) };
}

export function tooLong(row: Record<string, unknown>): boolean { return Object.values(row).some((v) => typeof v === 'string' && v.length > TEXT_MAX); }

/** Beaucoup de suppressions d'un coup : normal après un grand ménage, mais à vérifier avant de les suivre. */
export function massive(state: State, ops: Op[]): boolean {
  const gone = ops.filter((o) => o.set === null).length, all = SYNCED.reduce((n, t) => n + Object.keys(state[t]).length, 0);
  return gone >= 10 && gone * 2 >= all;
}
/** Vrai s'il ne resterait plus rien sur l'appareil, même s'il y avait peu de lignes. */
export function wiped(state: State, ops: Op[]): boolean { return ops.length > 0 && ops.every((o) => o.set === null) && ops.length === SYNCED.reduce((n, t) => n + Object.keys(state[t]).length, 0); }
