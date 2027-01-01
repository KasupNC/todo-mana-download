/**
 * Modèle de données de Todo Mana.
 *
 * Ce dossier (« cœur ») ne dépend ni de Windows ni d'Electron : l'application Android le reprendra tel quel.
 *
 * Règles prévues pour la synchronisation à venir (Supabase + PowerSync) :
 *  - chaque ligne a un identifiant texte créé sur l'appareil ;
 *  - les tables marquées « local » restent propres à l'appareil et ne seront jamais synchronisées.
 */
export type Kind = 'text' | 'text?' | 'bool' | 'num' | 'num?';
type Js<K extends Kind> = K extends 'text' ? string : K extends 'text?' ? string | null : K extends 'bool' ? boolean : K extends 'num' ? number : number | null;

export const SCHEMA = {
  list_groups: { local: false, columns: { name: 'text', open: 'bool', position: 'num', created_at: 'text', updated_at: 'text' } },
  lists: { local: false, columns: { name: 'text', color: 'text?', emoji: 'text', group_id: 'text?', background: 'text?', position: 'num', created_at: 'text', updated_at: 'text' } },
  tasks: {
    local: false,
    columns: {
      list_id: 'text', title: 'text', done: 'bool', done_at: 'text?', star: 'bool', my_day: 'text?', due: 'text?', /** Début et fin facultatifs, avec ou sans heure ; la fin suit l'échéance, voir horaire.ts. */ start_at: 'text?', end_at: 'text?', reminder: 'text?',
      repeat: 'text?', repeat_day: 'num?', note: 'text', /** haute, moyenne ou basse. */ level: 'text?', /** Identifiants séparés par des virgules. */ categories: 'text', position: 'num', created_at: 'text', updated_at: 'text',
    },
  },
  steps: { local: false, columns: { task_id: 'text', text: 'text', done: 'bool', categories: 'text', position: 'num', created_at: 'text', updated_at: 'text' } },
  categories: { local: false, columns: { name: 'text', color: 'text', position: 'num', created_at: 'text', updated_at: 'text' } },
  /** « rich » : la mise en forme, voir notes.ts. */
  notes: { local: false, columns: { title: 'text', body: 'text', rich: 'text', position: 'num', created_at: 'text', updated_at: 'text' } },
  pins: { local: false, columns: { kind: 'text', ref: 'text?', title: 'text', text: 'text', color: 'text', position: 'num', created_at: 'text', updated_at: 'text' } },
  /** « kind » : image d'un fond, « attachment » pour une tâche, « note » pour une note (task_id est alors la note). Les versions d'avant la 0.4.5.4 effacent un « attachment » sans tâche : d'où ce genre à part. « place » : vide pour un fichier en ligne ; sinon l'appareil qui le garde. La ligne est synchronisée, le contenu reste là-bas. */
  files: { local: false, columns: { kind: 'text', task_id: 'text?', name: 'text', mime: 'text', size: 'num', tone: 'text?', place: 'text', position: 'num', created_at: 'text', updated_at: 'text' } },
  pin_windows: { local: true, columns: { x: 'num?', y: 'num?', w: 'num', h: 'num', shown: 'bool', top: 'bool' } },
  settings: { local: true, columns: { value: 'text' } },
  reminded: { local: true, columns: { at: 'text' } },
  /** Répétition d'une notification, par tâche : toutes les « every » minutes (0 : jamais) ; « next » : sa prochaine venue, tant qu'elle n'est pas arrêtée. */
  alarms: { local: true, columns: { every: 'num', next: 'text?' } },
  /**
   * Messages au support technique, voir support.ts. « key » : clé secrète de ce message, sans laquelle le serveur ne rend rien ; vide pour un message écrit
   * sur un autre appareil du compte. « server » : le projet qui l'a reçu. « sent_at » : vide tant qu'il n'est pas parti. « removed » : supprimé par
   * l'administrateur, avec un avis, vu ou non (« seen ») ; cet appareil garde sa copie jusqu'à ce que la personne la supprime (« cleared », jusqu'à ce que le serveur le sache).
   */
  feedback: { local: true, columns: { kind: 'text', part: 'text', device: 'text', importance: 'text', message: 'text', email: 'text', file_id: 'text?', key: 'text', server: 'text', sent_at: 'text', removed: 'text', seen: 'bool', cleared: 'bool', created_at: 'text' } },
  /** Suite d'un échange. « author » : equipe ou moi. « sent » : le serveur l'a. « read » : la personne l'a vue. */
  feedback_replies: { local: true, columns: { message_id: 'text', author: 'text', text: 'text', at: 'text', sent: 'bool', read: 'bool' } },
  /** La « Corbeille », voir corbeille.ts. « ops » : les lignes à remettre, en JSON. « source » : la liste, la tâche ou la note d'où vient l'élément. */
  bin: { local: true, columns: { kind: 'text', name: 'text', source: 'text', at: 'text', ops: 'text' } },
} as const satisfies Record<string, { local: boolean; columns: Record<string, Kind> }>;

export type TableName = keyof typeof SCHEMA;
export type Row<T extends TableName> = { id: string } & { -readonly [C in keyof (typeof SCHEMA)[T]['columns']]: Js<(typeof SCHEMA)[T]['columns'][C] & Kind> };
export type State = { [T in TableName]: Record<string, Row<T>> };

export type ListRow = Row<'lists'>;
export type GroupRow = Row<'list_groups'>;
export type TaskRow = Row<'tasks'>;
export type StepRow = Row<'steps'>;
export type NoteRow = Row<'notes'>;
export type CategoryRow = Row<'categories'>;
export type PinRow = Row<'pins'>;
export type PinWindowRow = Row<'pin_windows'>;
export type FileRow = Row<'files'>;

/** Une modification : « set » crée ou complète la ligne, « null » la supprime. */
export type Op = { [T in TableName]: { table: T; id: string; set: Partial<Omit<Row<T>, 'id'>> | null } }[TableName];

export const TABLES = Object.keys(SCHEMA) as TableName[];
/** Liste « Tâches » : toujours présente, elle n'a pas de ligne dans la table des listes. */
export const DEFAULT_LIST = 'tasks';

export function emptyState(): State {
  return Object.fromEntries(TABLES.map((t) => [t, {}])) as unknown as State;
}

export function newId(): string {
  return globalThis.crypto.randomUUID();
}

function defaultOf(kind: Kind): unknown {
  return kind === 'text' ? '' : kind === 'bool' ? false : kind === 'num' ? 0 : null;
}

export function blankRow(table: TableName, id: string): Record<string, unknown> {
  const row: Record<string, unknown> = { id };
  for (const [c, k] of Object.entries(SCHEMA[table].columns)) row[c] = defaultOf(k as Kind);
  if (table === 'pin_windows') Object.assign(row, { w: 262, h: 240 });
  if (table === 'list_groups') row.open = true;
  return row;
}

/** Remet dans leur type les valeurs lues dans SQLite, qui ne connaît ni les oui/non ni les colonnes manquantes. */
export function readRow(table: TableName, raw: Record<string, unknown>): Record<string, unknown> {
  const row: Record<string, unknown> = { id: raw.id };
  for (const [c, k] of Object.entries(SCHEMA[table].columns) as [string, Kind][]) { const v = raw[c]; row[c] = k === 'bool' ? !!v : v ?? (k === 'text' ? '' : k === 'num' ? 0 : null); }
  return row;
}

function valid(kind: Kind, v: unknown): boolean {
  if (v === null) return kind === 'text?' || kind === 'num?';
  if (kind === 'bool') return typeof v === 'boolean';
  if (kind === 'num' || kind === 'num?') return typeof v === 'number' && Number.isFinite(v);
  return typeof v === 'string';
}

/** Vérifie des modifications venues d'une fenêtre ou d'un fichier avant de les enregistrer. */
export function checkOps(ops: unknown): asserts ops is Op[] {
  if (!Array.isArray(ops)) throw new Error('Modifications illisibles');
  for (const op of ops as { table?: unknown; id?: unknown; set?: unknown }[]) {
    if (!op || typeof op.table !== 'string' || !Object.hasOwn(SCHEMA, op.table)) throw new Error('Table inconnue');
    if (typeof op.id !== 'string' || !op.id || op.id.length > 200) throw new Error('Identifiant invalide');
    if (op.set === null) continue;
    if (typeof op.set !== 'object') throw new Error('Modification invalide');
    const cols = SCHEMA[op.table as TableName].columns as Record<string, Kind>;
    for (const [c, v] of Object.entries(op.set as object)) {
      if (!Object.hasOwn(cols, c) || !valid(cols[c]!, v)) throw new Error(`Valeur invalide : ${op.table}.${c}`);
    }
  }
}

/** Ajoute les dates de création et de modification. */
export function stamp(state: State, ops: Op[], now = new Date().toISOString()): Op[] {
  return ops.map((op) => {
    const cols = SCHEMA[op.table].columns as Record<string, Kind>;
    if (op.set === null) return op;
    const set: Record<string, unknown> = { ...op.set };
    if ('updated_at' in cols && !('updated_at' in set)) set.updated_at = now;
    if ('created_at' in cols && !('created_at' in set) && !state[op.table][op.id]) set.created_at = now;
    return { ...op, set } as Op;
  });
}

/** Applique des modifications et rend un nouvel état ; l'ancien n'est pas touché. */
export function applyOps(state: State, ops: Op[]): State {
  if (!ops.length) return state;
  const next: Record<string, Record<string, unknown>> = { ...state } as never;
  const copied = new Set<string>();
  for (const op of ops) {
    if (!copied.has(op.table)) { next[op.table] = { ...next[op.table] }; copied.add(op.table); }
    const rows = next[op.table]!;
    if (op.set === null) delete rows[op.id];
    else rows[op.id] = { ...((rows[op.id] as object) ?? blankRow(op.table, op.id)), ...op.set };
  }
  return next as unknown as State;
}

/** Calcule les modifications qui annulent « ops », pour le bouton Annuler. */
export function inverseOps(state: State, ops: Op[]): Op[] {
  const back: Op[] = [];
  let s = state;
  for (const op of ops) {
    const old = s[op.table][op.id] as Record<string, unknown> | undefined;
    if (!old) { if (op.set !== null) back.unshift({ table: op.table, id: op.id, set: null } as Op); }
    else if (op.set === null) { const { id: _id, ...set } = old; back.unshift({ table: op.table, id: op.id, set } as Op); }
    else back.unshift({ table: op.table, id: op.id, set: Object.fromEntries(Object.keys(op.set).map((k) => [k, old[k]])) } as Op);
    s = applyOps(s, [op]);
  }
  return back;
}

export function sorted<R extends { position: number; created_at: string }>(rows: Record<string, R>): R[] {
  return Object.values(rows).sort((a, b) => a.position - b.position || (a.created_at < b.created_at ? -1 : 1));
}
export function lastPosition(rows: { position: number }[]): number { return rows.reduce((m, r) => Math.max(m, r.position), 0) + 1; }
export function firstPosition(rows: { position: number }[]): number { return rows.reduce((m, r) => Math.min(m, r.position), 1) - 1; }
