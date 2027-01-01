/** Ouvre une base SQLite, chiffrée ou non. « node:sqlite » ne sait pas chiffrer : ce composant est le même que celui de la synchronisation. */
import Database from 'better-sqlite3-multiple-ciphers';
import fs from 'node:fs';
import path from 'node:path';
import { baseKey, type Key } from './chiffre';

export type Base = InstanceType<typeof Database>;
/** Composants natifs et processus de synchronisation : à côté de l'archive de l'application, Windows ne sait pas les charger autrement. */
export const natif = (name: string): string => path.join(__dirname, 'natif', name).replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);

export function openBase(file: string, key: Key | null, options: { readonly?: boolean; fileMustExist?: boolean } = {}): Base {
  // Absent pendant les essais des règles, qui n'ont pas construit l'application : la bibliothèque trouve alors le sien.
  const binding = natif('better_sqlite3.node'), db = new Database(file, { ...options, ...(fs.existsSync(binding) ? { nativeBinding: binding } : {}) });
  if (key) db.pragma(`key=${baseKey(key)}`);
  return db;
}
/** Une base en clair commence toujours par ces mots ; une base neuve est vide. */
function clear(file: string): boolean {
  const f = fs.openSync(file, 'r'), b = Buffer.alloc(16);
  try { const n = fs.readSync(f, b, 0, 16, 0); return !n || b.toString('latin1', 0, n) === 'SQLite format 3\0'; } finally { fs.closeSync(f); }
}
/**
 * La base est-elle chiffrée avec cette clé, ou en clair ? Toujours en lecture seule : après une coupure, SQLite répare la base à l'ouverture,
 * et avec une mauvaise clé il l'abîmerait. Quand une réparation attend, l'essai se fait donc sur une copie.
 */
export function opens(file: string, key: Key | null): boolean {
  if (!fs.existsSync(file) || clear(file)) return !key && fs.existsSync(file);
  if (!key) return false;
  const waiting = fs.existsSync(file + '-journal'), look = waiting ? file + '.essai' : file; let db: Base | undefined;
  try {
    if (waiting) for (const s of ['', '-journal']) fs.copyFileSync(file + s, look + s);
    db = openBase(look, key, { readonly: !waiting, fileMustExist: true }); db.prepare('SELECT count(*) FROM sqlite_schema').get(); return true;
  } catch { return false; } finally { db?.close(); if (waiting) for (const s of ['', '-journal', '-wal', '-shm']) fs.rmSync(look + s, { force: true }); }
}
