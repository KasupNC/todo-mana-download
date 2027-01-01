/**
 * Chiffre les données déjà présentes, change leur clé, ou les remet en clair. « null » : en clair.
 * Rien n'est jamais modifié sur place : une copie est convertie, relue et comparée, puis prend la place de l'original.
 * Une coupure à n'importe quel moment laisse l'original ou la copie vérifiée ; au lancement suivant, « repair » puis la même conversion finissent le travail.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { openBase, opens, type Base } from './base';
import { baseKey, type Key } from './chiffre';

const COPY = '.copie', OLD = '.avant';
const gone = (f: string): void => fs.rmSync(f, { force: true, maxRetries: 5, retryDelay: 100 });
const sides = (f: string): void => { for (const s of ['-wal', '-shm', '-journal']) gone(f + s); };
/** Écrit, puis attend que le disque ait vraiment tout reçu. */
export function writeSure(file: string, bytes: Uint8Array): void {
  const tmp = file + '.partiel', f = fs.openSync(tmp, 'w', 0o600);
  try { fs.writeSync(f, bytes, 0, bytes.length); fs.fsyncSync(f); } finally { fs.closeSync(f); }
  move(tmp, file);
}
/** Renomme. Un antivirus tient parfois un fichier neuf un court instant : on insiste un peu. */
function move(from: string, to: string): void {
  for (let n = 0; ; n++) try { fs.renameSync(from, to); return; } catch (e) { if (n >= 20 || !/^(EBUSY|EPERM|EACCES)$/.test((e as NodeJS.ErrnoException).code ?? '')) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50); }
}

/** À appeler avant d'ouvrir une base : une conversion arrêtée entre deux renommages laisse la base sous son nom de réserve. */
export function repair(file: string): void {
  if (!fs.existsSync(file) && fs.existsSync(file + OLD)) move(file + OLD, file);
  gone(file + COPY); sides(file + COPY);
}
/** Empreinte de toutes les lignes de toutes les tables, pour comparer deux bases. */
function print(db: Base): string {
  const h = crypto.createHash('sha256'), tables = db.prepare("SELECT name, sql FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_stat%' ORDER BY name").all() as { name: string; sql: string }[];
  h.update(JSON.stringify(db.prepare('SELECT type, name, sql FROM sqlite_schema ORDER BY type, name').all()));
  for (const { name } of tables) {
    h.update(`\n${name}\n`);
    for (const row of db.prepare(`SELECT * FROM "${name.replaceAll('"', '""')}"`).raw().safeIntegers().iterate()) h.update(JSON.stringify(row, (_k, v: unknown) => (typeof v === 'bigint' ? `${v}n` : v)));
  }
  return h.digest('hex');
}

/** La base doit être fermée partout. */
export function convertBase(file: string, from: Key | null, to: Key | null): void {
  repair(file);
  if (!fs.existsSync(file)) return;
  if (opens(file, to)) { gone(file + OLD); return; }
  const copy = file + COPY, old = file + OLD;
  gone(old);
  try {
    // Le journal de SQLite rentre d'abord dans le fichier principal. S'il reste là une fois la base fermée, quelqu'un d'autre l'utilise.
    let db = openBase(file, from, { fileMustExist: true }), before: string;
    try {
      if (db.pragma('quick_check', { simple: true }) !== 'ok') throw new Error('La base de données est abîmée.');
      db.pragma('wal_checkpoint(TRUNCATE)');
      before = print(db);
    } finally { db.close(); }
    if (fs.existsSync(file + '-wal')) throw new Error('La base de données est utilisée ailleurs.');
    fs.copyFileSync(file, copy);
    db = openBase(copy, from, { fileMustExist: true });
    try { db.pragma('journal_mode=DELETE'); db.pragma(`rekey=${to ? baseKey(to) : '""'}`); } finally { db.close(); }
    db = openBase(copy, to, { fileMustExist: true, readonly: true });
    try { if (db.pragma('integrity_check', { simple: true }) !== 'ok' || print(db) !== before) throw new Error('La copie convertie n’est pas identique.'); } finally { db.close(); }
    const f = fs.openSync(copy, 'r+'); try { fs.fsyncSync(f); } finally { fs.closeSync(f); }
    move(file, old); move(copy, file);
    if (!opens(file, to)) { move(file, copy); move(old, file); throw new Error('La base convertie ne s’ouvre pas.'); }
    gone(old);
  } catch (e) { repair(file); throw e; }
}
