import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { openBase, opens } from '../../src/windows/base';
import { newKey, seal, unseal, type Key } from '../../src/windows/chiffre';
import { convertBase, repair } from '../../src/windows/conversion';
import { Db } from '../../src/windows/db';
import { Files, safeName, SEALED, sweep, ZONE } from '../../src/windows/files';
import { emptyState, type FileRow, type Op } from '../../src/coeur/schema';

let dir: string; const at = (...n: string[]) => path.join(dir, ...n);
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chiffre-')); });
afterEach(() => { vi.restoreAllMocks(); fs.rmSync(dir, { recursive: true, force: true }); });

const task = (n: number): Op => ({ table: 'tasks', id: `t${n}`, set: { title: `Vide-grenier ${n}`, note: 'é'.repeat(300), star: n % 2 === 0, position: n / 3 } });
const fill = (key: Key | null, n = 300) => { const db = new Db(at('todomana.db'), key); db.link('camille'); db.write(Array.from({ length: n }, (_, i) => task(i))); db.put('device', 'pc'); return db; };
const all = (key: Key | null) => { const db = new Db(at('todomana.db'), key); try { return JSON.stringify([db.load(), db.outbox(), db.get('device')]); } finally { db.close(); } };
const seen = (text: string) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && fs.readFileSync(path.join(f.parentPath, f.name)).includes(text)).map((f) => f.name);

test('un contenu chiffré ne s’ouvre qu’avec sa clé, à sa place, et sans changement', () => {
  const k = newKey(), b = Buffer.from('Vide-grenier'), s = seal(k, b, 'f1');
  expect(unseal(k, s, 'f1')).toEqual(b); expect(s.includes('Vide')).toBe(false); expect(unseal(newKey(), s, 'f1')).toBeNull(); expect(unseal(k, s, 'f2')).toBeNull();
  for (const i of [0, 10, s.length - 1]) { const c = Buffer.from(s); c[i]! ^= 1; expect(unseal(k, c, 'f1')).toBeNull(); }
  expect(unseal(k, s.subarray(0, 20), 'f1')).toBeNull(); expect(unseal(k, seal(k, new Uint8Array(), 'vide'), 'vide')!.length).toBe(0);
});

test('base : chiffrée, nouvelle clé, puis de nouveau en clair, sans rien changer ni rien laisser lisible', () => {
  fill(null).close(); const before = all(null), a = newKey(), b = newKey(), file = at('todomana.db');
  expect(seen('Vide-grenier')).toEqual(['todomana.db']);
  convertBase(file, null, a); expect(seen('Vide-grenier')).toEqual([]); expect(fs.readdirSync(dir)).toEqual(['todomana.db']); expect(opens(file, null)).toBe(false); expect(opens(file, b)).toBe(false); expect(all(a)).toBe(before);
  // Ce qui est écrit ensuite est chiffré aussi, y compris dans le journal de SQLite.
  const db = new Db(file, a); db.write([{ table: 'tasks', id: 'neuve', set: { title: 'Passeport' } }]); expect(fs.existsSync(file + '-wal')).toBe(true); expect(seen('Passeport')).toEqual([]); db.close(); const later = all(a);
  convertBase(file, null, a); expect(all(a)).toBe(later); // déjà fait : rien ne change
  convertBase(file, a, b); expect(opens(file, a)).toBe(false); expect(all(b)).toBe(later);
  convertBase(file, b, null); expect(all(null)).toBe(later); expect(fs.readdirSync(dir)).toEqual(['todomana.db']);
  convertBase(at('absente.db'), null, a); expect(fs.existsSync(at('absente.db'))).toBe(false);
});

test('base ouverte ailleurs, ou mauvaise clé : refusé, et rien n’a bougé', () => {
  const open = fill(null), a = newKey(), file = at('todomana.db'); open.write([task(999)]);
  expect(() => convertBase(file, null, a)).toThrow(); open.write([task(1000)]); open.close(); expect(opens(file, null)).toBe(true); expect(all(null)).toContain('Vide-grenier 1000');
  convertBase(file, null, a); expect(() => convertBase(file, newKey(), null)).toThrow(); expect(opens(file, a)).toBe(true); expect(fs.readdirSync(dir)).toEqual(['todomana.db']);
});

/** Arrête tout à la n-ième opération sur le disque, comme une coupure : plus rien n'est écrit ensuite. Rend faux quand la conversion est allée au bout. */
function cut(n: number, work: () => void): boolean {
  let left = n; const names = ['renameSync', 'rmSync', 'copyFileSync', 'openSync', 'writeSync', 'fsyncSync'] as const;
  for (const name of names) { const real = fs[name] as (...a: unknown[]) => unknown; vi.spyOn(fs, name).mockImplementation(((...a: unknown[]) => { if (left-- <= 0) throw new Error('coupure'); return real(...a); }) as never); }
  try { work(); return false; } catch (e) { if ((e as Error).message !== 'coupure') throw e; return true; } finally { vi.restoreAllMocks(); }
}
test.each([['chiffrer', false], ['remettre en clair', true]] as const)('coupure à chaque étape de la base : %s', (_n, back) => {
  const k = newKey(), from = back ? k : null, to = back ? null : k, file = at('todomana.db');
  fill(from, 40).close(); const before = all(from); fs.copyFileSync(file, at('modele'));
  let stops = 0;
  for (let n = 0; ; n++) {
    for (const f of fs.readdirSync(dir)) if (f !== 'modele') fs.rmSync(at(f)); fs.copyFileSync(at('modele'), file);
    const stopped = cut(n, () => convertBase(file, from, to));
    if (!stopped) break;
    stops++; repair(file); const now = opens(file, from) ? from : to; expect(all(now), `arrêt ${n}`).toBe(before);
    convertBase(file, from, to); expect(all(to), `reprise après l’arrêt ${n}`).toBe(before); expect(fs.readdirSync(dir).sort()).toEqual(['modele', 'todomana.db']);
  }
  expect(stops).toBeGreaterThan(8);
});

test('un identifiant piégé ne sort jamais du dossier, et un nom ne se lit pas à l’envers', () => {
  const files = new Files(at('fichiers'), at('ouverts')); fs.writeFileSync(at('precieux'), 'à garder');
  for (const id of ['..', 'a:..', '../..', 'a/b', '', 'x'.repeat(65)]) { const row = { id, name: 'precieux' }; expect(files.has(row)).toBe(false); expect(() => files.put(row, Buffer.from('vol'))).toThrow(); expect(() => files.show(row)).toThrow(); files.drop([row]); }
  expect(fs.readFileSync(at('precieux'), 'utf8')).toBe('à garder'); expect(fs.readdirSync(at('fichiers'))).toEqual([]); expect(safeName('photo\u202egpj.exe')).toBe('photogpj.exe');
});

test('la marque « vient d’Internet » suit le fichier : copie, chiffrement, ouverture, remplacement', async () => {
  const was = { ...ZONE }; ZONE.on = true; ZONE.name = (f) => f + '.marque'; // ce disque n'a pas les marques de Windows
  try {
    const row = { id: 'a', name: 'devis.docx' }, mine = { id: 'b', name: 'note.txt' }, mark = (f: string) => { try { return fs.readFileSync(ZONE.name(f), 'utf8'); } catch { return ''; } }, k = newKey();
    fs.writeFileSync(at('devis.docx'), 'devis'); fs.writeFileSync(ZONE.name(at('devis.docx')), ZONE.FROM_NET); fs.writeFileSync(at('note.txt'), 'à moi');
    const open = new Files(at('fichiers'), at('ouverts')); open.copy(row, at('devis.docx')); open.copy(mine, at('note.txt')); expect(mark(open.show(row))).toBe(ZONE.FROM_NET); expect(mark(open.show(mine))).toBe('');
    const shut = new Files(at('fichiers'), at('ouverts'), k); expect(await shut.turn([row, mine])).toEqual([]); expect(mark(shut.show(row))).toBe(ZONE.FROM_NET); expect(mark(shut.show(mine))).toBe('');
    shut.put(row, Buffer.from('devis 2')); shut.put(mine, Buffer.from('venu d’ailleurs'), ZONE.FROM_NET); const again = new Files(at('fichiers'), at('ouverts-2'), k); expect(mark(again.show(row))).toBe(ZONE.FROM_NET); expect(mark(again.show(mine))).toBe(ZONE.FROM_NET);
  } finally { Object.assign(ZONE, was); }
});

test('coupure à chaque étape des fichiers joints : aucun n’est perdu', async () => {
  const k = newKey(), rows = [{ id: 'a', name: 'billet.pdf' }, { id: 'b', name: 'photo.jpg' }], body = (id: string) => Buffer.from(`contenu ${id}`.repeat(50)), open = (shut: boolean) => new Files(at('fichiers'), at('ouverts'), k, shut);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  for (const shut of [true, false]) for (let n = 0; ; n++) {
    fs.rmSync(at('fichiers'), { recursive: true, force: true }); const first = open(!shut); for (const r of rows) first.put(r, body(r.id));
    const names = ['renameSync', 'rmSync', 'openSync', 'writeSync'] as const, real = Object.fromEntries(names.map((x) => [x, fs[x]])) as Record<string, (...a: unknown[]) => unknown>; let left = n, stopped = false;
    for (const x of names) (fs as unknown as Record<string, unknown>)[x] = (...a: unknown[]) => { if (left-- <= 0) { stopped = true; throw new Error('coupure'); } return real[x]!(...a); };
    try { await open(shut).turn(rows); } finally { Object.assign(fs, real); }
    const after = open(shut); for (const r of rows) expect(after.read(r), `${shut} ${n}`).toEqual(body(r.id)); // lisibles même à mi-chemin
    expect(await after.turn(rows)).toEqual([]); for (const r of rows) { expect(after.read(r)).toEqual(body(r.id)); expect(fs.readdirSync(at('fichiers', r.id)).filter((f) => !f.endsWith('.partiel'))).toEqual([shut ? SEALED : r.name]); }
    if (!stopped) { expect(n).toBeGreaterThan(5); break; }
  }
});

test('fichier chiffré ouvert dans un autre programme : les changements sont repris, la copie en clair disparaît', () => {
  const k = newKey(), row = { id: 'a', name: 'liste:1.txt', kind: 'attachment' } as FileRow, s = { ...emptyState(), files: { a: row } }, later = (f: string, n: number) => fs.utimesSync(f, new Date(), new Date(Date.now() + n * 5000));
  let files = new Files(at('fichiers'), at('ouverts'), k); fs.writeFileSync(at('source'), 'un'); files.copy(row, at('source')); fs.rmSync(at('source'));
  expect(files.read(row).toString()).toBe('un'); expect(seen('un')).toEqual([]);
  const f = files.show(row); expect(path.basename(f)).toBe('liste_1.txt'); expect(files.show(row)).toBe(f); files.gather(); expect(files.read(row).toString()).toBe('un');
  fs.writeFileSync(f, 'deux'); later(f, 1); files.gather(); expect(files.read(row).toString()).toBe('deux');
  fs.writeFileSync(f, ''); later(f, 2); files.gather(); expect(files.read(row).toString()).toBe('deux'); // en cours d'écriture
  fs.writeFileSync(f, 'trois'); later(f, 3); expect(Buffer.from(files.readAll(s).a!).toString()).toBe('trois');
  fs.writeFileSync(f, 'quatre'); later(f, 4); files.hide(); expect(fs.existsSync(f)).toBe(false); expect(files.read(row).toString()).toBe('quatre');
  // Arrêt brutal : le lancement suivant reprend le changement, puis efface.
  fs.writeFileSync(files.show(row), 'cinq'); later(at('ouverts/a/liste_1.txt'), 5); files = new Files(at('fichiers'), at('ouverts'), k); files.leftovers(s); expect(files.read(row).toString()).toBe('cinq'); expect(fs.existsSync(at('ouverts'))).toBe(false);
});

test('fichier ouvert ailleurs quand Todo Mana se verrouille : effacé dès que possible, et rien de ce qui est enregistré ensuite ne se perd', () => {
  const k = newKey(), row = { id: 'a', name: 'billet.txt' }, old = (f: string, n: number) => fs.utimesSync(f, new Date(), new Date(Date.now() - n * 60_000)), text = () => files.read(row).toString(), real = Date.now; let ahead = 0; vi.spyOn(Date, 'now').mockImplementation(() => real() + ahead); const pass = (sec: number) => { ahead += sec * 1000; };
  const files = new Files(at('fichiers'), at('ouverts'), k); files.put(row, Buffer.from('un'));
  let f = files.show(row); fs.writeFileSync(path.join(path.dirname(f), 'billet.bak'), 'un');
  // L'autre programme démarre peut-être encore : une demi-minute de patience.
  files.lock(); pass(20); files.gather(); expect(fs.existsSync(f)).toBe(true); pass(11); files.gather(); expect(fs.readdirSync(at('ouverts/a'))).toEqual([]);
  // L'autre programme enregistre encore, au même endroit : repris, puis effacé quand il a fini d'écrire.
  fs.writeFileSync(f, 'deux'); fs.utimesSync(f, new Date(), new Date(Date.now())); files.gather(); expect(text()).toBe('deux'); expect(fs.existsSync(f)).toBe(true); pass(6); files.gather(); expect(fs.existsSync(f)).toBe(false);
  // Changé juste avant de verrouiller : repris d'abord.
  f = files.show(row); fs.writeFileSync(f, 'trois'); old(f, 2); pass(31); files.lock(); expect(text()).toBe('trois'); expect(fs.existsSync(f)).toBe(false);
  // Tenu par l'autre programme : gardé, puis effacé plus tard ; rouvert depuis Todo Mana entre-temps, il reste.
  f = files.show(row); const rm = fs.rmSync; const held = vi.spyOn(fs, 'rmSync').mockImplementation((p, o) => { if (p === f) throw new Error('EBUSY'); rm(p, o); }); pass(31); files.lock(); expect(fs.existsSync(f)).toBe(true); held.mockRestore();
  expect(files.show(row)).toBe(f); pass(31); files.gather(); expect(fs.existsSync(f)).toBe(true); files.lock(); expect(fs.existsSync(f)).toBe(false);
  // Illisible au moment de fermer : la copie n'est pas effacée avec un changement que personne n'a repris.
  f = files.show(row); fs.writeFileSync(f, 'quatre'); old(f, 3); const read = fs.readFileSync; const busy = vi.spyOn(fs, 'readFileSync').mockImplementation(((p: string, o: never) => { if (p === f) throw new Error('EBUSY'); return read(p, o); }) as typeof fs.readFileSync); files.hide(); busy.mockRestore();
  expect(fs.existsSync(f)).toBe(true); files.hide(); expect(text()).toBe('quatre'); expect(fs.existsSync(at('ouverts/a'))).toBe(false); vi.restoreAllMocks();
});

test('PC éteint d’un coup : la copie part au lancement, sans attendre le code, sauf si elle a changé', () => {
  const k = newKey(), row = { id: 'a', name: 'billet.txt', kind: 'attachment' } as FileRow, files = new Files(at('fichiers'), at('ouverts'), k); files.put(row, Buffer.from('un')); fs.utimesSync(at('fichiers/a', SEALED), new Date(), new Date(Date.now() - 86_400_000.4));
  let f = files.show(row); sweep(at('fichiers'), at('ouverts')); expect(fs.existsSync(at('ouverts/a'))).toBe(false);
  fs.writeFileSync(f = new Files(at('fichiers'), at('ouverts'), k).show(row), 'deux'); sweep(at('fichiers'), at('ouverts')); expect(fs.existsSync(f)).toBe(true);
  const next = new Files(at('fichiers'), at('ouverts'), k); next.leftovers({ ...emptyState(), files: { a: row } }); expect(next.read(row).toString()).toBe('deux'); expect(fs.existsSync(at('ouverts'))).toBe(false);
  // Repris pendant que Todo Mana était ouvert : plus rien à garder.
  f = next.show(row); fs.writeFileSync(f, 'trois'); next.gather(); sweep(at('fichiers'), at('ouverts')); expect(fs.existsSync(f)).toBe(false); expect(next.read(row).toString()).toBe('trois');
});

test('copie du cloud : la base de PowerSync se convertit aussi, avec ses vues et ses clés sans rowid', () => {
  const file = at('cloud.db'), k = newKey(); let db = openBase(file, null);
  db.exec("PRAGMA journal_mode = WAL; CREATE TABLE ps_data (id TEXT PRIMARY KEY, data TEXT) STRICT, WITHOUT ROWID; CREATE VIEW v AS SELECT fonction_absente(data) FROM ps_data; CREATE TABLE gros (n INTEGER, b BLOB); INSERT INTO ps_data VALUES ('1', 'Vide-grenier'); INSERT INTO gros VALUES (9007199254740993, x'00ff')"); db.close();
  convertBase(file, null, k); expect(seen('Vide-grenier')).toEqual([]); db = openBase(file, k); expect(db.prepare('SELECT n FROM gros').safeIntegers().pluck().get()).toBe(9007199254740993n); db.close();
});

test('réparation en attente après une coupure : essayer une mauvaise clé n’abîme rien', () => {
  const k = newKey(), file = at('vive.db'), left = at('coupee.db'), db = openBase(file, k);
  db.exec('PRAGMA journal_mode = DELETE; CREATE TABLE t (n INTEGER, x TEXT)'); const add = db.prepare('INSERT INTO t VALUES (?, ?)'); db.transaction(() => { for (let i = 0; i < 3000; i++) add.run(i, 'avant'.repeat(20)); })();
  db.exec("PRAGMA cache_size = 5; BEGIN; UPDATE t SET x = 'pendant'"); for (const s of ['', '-journal']) fs.copyFileSync(file + s, left + s); db.exec('ROLLBACK'); db.close();
  expect(fs.statSync(left + '-journal').size).toBeGreaterThan(10_000);
  expect(opens(left, newKey())).toBe(false); expect(opens(left, null)).toBe(false); expect(opens(left, k)).toBe(true); expect(fs.existsSync(left + '-journal')).toBe(true);
  convertBase(left, k, null); const now = openBase(left, null); expect(now.prepare("SELECT count(*) FROM t WHERE x LIKE 'avant%'").pluck().get()).toBe(3000); now.close();
});
