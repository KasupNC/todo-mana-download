/** Base SQLite locale. Une table par type de donnée, d'après le schéma commun avec Android. */
import { openBase, type Base } from './base';
import type { Key } from './chiffre';
import { repair } from './conversion';
import { emptyState, readRow, SCHEMA, TABLES, type Kind, type Op, type State, type TableName } from '../coeur/schema';

const sqlType = (k: Kind) => (k === 'num' || k === 'num?' ? 'REAL' : k === 'bool' ? 'INTEGER' : 'TEXT');
const cols = (t: TableName) => Object.entries(SCHEMA[t].columns) as [string, Kind][];

export class Db {
  private db: Base;
  /** « key » : la base est chiffrée. */
  constructor(file: string, key: Key | null = null) {
    repair(file);
    this.db = openBase(file, key);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 3000;');
    const check = this.db.prepare('PRAGMA quick_check').get() as { quick_check?: string };
    if (check?.quick_check !== 'ok') throw new Error('La base de données est abîmée.');
    for (const t of TABLES) {
      this.db.exec(`CREATE TABLE IF NOT EXISTS ${t} (id TEXT PRIMARY KEY, ${cols(t).map(([c, k]) => `"${c}" ${sqlType(k)}`).join(', ')})`);
      const have = new Set((this.db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((x) => x.name));
      for (const [c, k] of cols(t)) if (!have.has(c)) this.db.exec(`ALTER TABLE ${t} ADD COLUMN "${c}" ${sqlType(k)}`);
    }
    // Liaison avec le cloud : petits repères, et file des modifications qui attendent d'être envoyées.
    this.db.exec('CREATE TABLE IF NOT EXISTS cloud (key TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS outbox (seq INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL)');
    this.linked = !!this.get('user');
  }
  /** Vrai quand cet appareil est lié à un compte abonné : les modifications entrent alors dans la file d'envoi. */
  linked = false;

  load(): State {
    const s = emptyState() as Record<string, Record<string, unknown>>;
    for (const t of TABLES) {
      for (const raw of this.db.prepare(`SELECT * FROM ${t}`).all() as Record<string, unknown>[]) s[t]![raw.id as string] = readRow(t, raw);
    }
    return s as unknown as State;
  }

  /** Enregistre toutes les modifications, ou aucune. « queue » : elles doivent aussi partir dans le cloud. */
  write(ops: Op[], queue = true): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const op of ops) {
        if (op.set === null) { this.db.prepare(`DELETE FROM ${op.table} WHERE id = ?`).run(op.id); continue; }
        const set = Object.entries(op.set), names = set.map(([c]) => `"${c}"`), values = set.map(([, v]) => (typeof v === 'boolean' ? Number(v) : v));
        const update = names.length ? `DO UPDATE SET ${names.map((n) => `${n} = excluded.${n}`).join(', ')}` : 'DO NOTHING';
        this.db.prepare(`INSERT INTO ${op.table} (id${names.map((n) => ', ' + n).join('')}) VALUES (?${', ?'.repeat(names.length)}) ON CONFLICT(id) ${update}`).run(op.id, ...values);
      }
      if (queue && this.linked) this.enqueue(ops);
      this.db.exec('COMMIT');
    } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }

  /** Après « Effacer mes données » : SQLite garde des restes de ce qui est supprimé, dans ses pages libres et son journal. On refait la base sans eux. */
  purge(): void { try { this.db.exec('VACUUM'); this.db.pragma('wal_checkpoint(TRUNCATE)'); } catch (e) { console.error(e); } }
  private enqueue(ops: Op[]): void { const add = this.db.prepare('INSERT INTO outbox (op) VALUES (?)'); for (const op of ops) if (!SCHEMA[op.table].local) add.run(JSON.stringify(op)); }
  outbox(): { upTo: number; ops: Op[] } {
    const rows = this.db.prepare('SELECT seq, op FROM outbox ORDER BY seq').all() as { seq: number; op: string }[];
    return { upTo: rows.at(-1)?.seq ?? 0, ops: rows.map((r) => JSON.parse(r.op) as Op) };
  }
  pending(): boolean { return !!this.db.prepare('SELECT 1 FROM outbox LIMIT 1').get(); }
  outboxDone(upTo: number): void { this.db.prepare('DELETE FROM outbox WHERE seq <= ?').run(upTo); }
  get(key: string): string { return (this.db.prepare('SELECT value FROM cloud WHERE key = ?').get(key) as { value: string } | undefined)?.value ?? ''; }
  put(key: string, value: string): void { if (value) this.db.prepare('INSERT INTO cloud (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value); else this.db.prepare('DELETE FROM cloud WHERE key = ?').run(key); }
  keys(prefix: string): string[] { return (this.db.prepare('SELECT key FROM cloud WHERE substr(key, 1, ?) = ?').all(prefix.length, prefix) as { key: string }[]).map((r) => r.key.slice(prefix.length)); }
  /** Lie l'appareil à un compte. Rien n'est réuni tant que « merged » n'est pas noté. */
  link(user: string): void { this.unlink(); this.put('user', user); this.linked = true; }
  unlink(): void { this.db.exec("DELETE FROM outbox; DELETE FROM cloud WHERE key IN ('user', 'merged', 'refused', 'last') OR key LIKE 'file:%'"); this.linked = false; }
  /** Première réunion faite : la file repart avec ce que le cloud n'a pas encore. */
  merged(up: Op[]): void {
    this.db.exec('BEGIN IMMEDIATE');
    try { this.db.exec('DELETE FROM outbox'); this.enqueue(up); this.put('merged', '1'); this.db.exec('COMMIT'); } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  close(): void { this.db.close(); }
}
