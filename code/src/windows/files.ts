/** Images et fichiers joints, dans le dossier de données : fichiers/<identifiant>/<nom>, ou un contenu chiffré quand les données le sont. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { FileRow, State } from '../coeur/schema';
import { FILE_ID } from '../coeur/sync';
import { seal, unseal, type Key } from './chiffre';
import { writeSure } from './conversion';

/** Une image plus lourde que la limite peut être choisie, puis réduite ; au-delà de cette taille, on ne l'ouvre même pas. */
export const MAX_PICK = 100 * 1024 * 1024;
/** Contenu chiffré : le vrai nom du fichier reste dans la base, chiffrée elle aussi. */
export const SEALED = 'contenu.scelle';
/** Nom accepté par Windows : ni caractère interdit, ni nom réservé, ni chemin, ni signe invisible qui écrit la fin à l'envers. */
export function safeName(name: string): string {
  let n = path.win32.basename(path.posix.basename(name)).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '').slice(-120);
  if (!n || n === SEALED || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n)) n = '_' + n;
  return n;
}
/** La marque « vient d'Internet » de Windows : Office ouvre alors le document en lecture seule. Elle est à côté du contenu, donc une simple copie la perd. */
export const ZONE = { on: process.platform === 'win32', FROM_NET: '[ZoneTransfer]\r\nZoneId=3\r\n', name: (f: string) => f + ':Zone.Identifier' };
function zoneOf(file: string): string { if (ZONE.on) try { return fs.readFileSync(ZONE.name(file), 'utf8').slice(0, 4096); } catch { /* pas de marque */ } return ''; }
function setZone(file: string, zone: string): void { if (ZONE.on && zone) try { fs.writeFileSync(ZONE.name(file), zone); } catch { /* disque sans marques, comme une clé USB */ } }
type Row = Pick<FileRow, 'id' | 'name'>;
type Shown = { file: string; row: Row; print: string; at: number; /** Donnée à l'autre programme à cette heure. */ since: number; /** Dernier changement qu'il a fait. */ changed?: number; drop?: boolean };
/** Une copie changée il y a moins longtemps est peut-être encore en train de s'écrire. Donnée il y a moins longtemps, l'autre programme est peut-être encore en train de démarrer. */
const CALM = 5000, SLOW = 30_000;
const recent = (t: number, span: number): boolean => { const n = Date.now() - t; return n >= 0 && n < span; };
const print = (b: Uint8Array): string => crypto.createHash('sha256').update(b).digest('hex');

export class Files {
  /** Fichiers chiffrés montrés à un autre programme : il lui faut une copie en clair, reprise puis effacée. « drop » : Todo Mana s'est verrouillé, elle part dès que l'autre programme la lâche. */
  private shown = new Map<string, Shown>();
  /**
   * « out » : dossier des copies en clair. « key » : elle ouvre les contenus chiffrés. « shut » : ce qui s'écrit est chiffré.
   * Pendant un passage de l'un à l'autre, les deux sortes existent, et chaque fichier se lit comme il est : voir « turn ».
   */
  constructor(private dir: string, private out: string, private key: Key | null = null, private shut = !!key) { fs.mkdirSync(dir, { recursive: true }); }
  /** Le dossier d'un fichier. Un identifiant venu d'ailleurs ne sert jamais de chemin : « a:.. » en est un pour Windows. */
  private folder(row: Row, base = this.dir): string { if (!FILE_ID.test(row.id)) throw new Error('Identifiant refusé'); return path.join(base, row.id); }
  private box(row: Row): string { return path.join(this.folder(row), SEALED); }
  private clear(row: Row): string { return path.join(this.folder(row), safeName(row.name)); }
  private zone(row: Row): string { return zoneOf(this.box(row)) || zoneOf(this.clear(row)); }
  has(row: Row): boolean { return FILE_ID.test(row.id) && (fs.existsSync(this.box(row)) || fs.existsSync(this.clear(row))); }
  read(row: Row): Buffer {
    if (!fs.existsSync(this.box(row))) return fs.readFileSync(this.clear(row));
    const b = this.key && unseal(this.key, fs.readFileSync(this.box(row)), row.id); if (!b) throw new Error(`Le fichier « ${row.name} » ne s’ouvre pas.`); return b;
  }
  /** « zone » : la marque d'un fichier neuf. Sans elle, celle du contenu remplacé reste. */
  put(row: Row, bytes: Uint8Array, zone = this.zone(row)): void {
    const to = this.shut ? this.box(row) : this.clear(row), other = this.shut ? this.clear(row) : this.box(row);
    fs.mkdirSync(path.dirname(to), { recursive: true }); writeSure(to, this.shut ? seal(this.key!, bytes, row.id) : bytes); setZone(to, zone); fs.rmSync(other, { force: true });
  }
  copy(row: Row, from: string): void { this.put(row, fs.readFileSync(from), zoneOf(from)); }
  readAll(s: State): Record<string, Uint8Array> {
    const out: Record<string, Uint8Array> = {};
    this.gather();
    for (const r of Object.values(s.files)) { try { out[r.id] = this.read(r); } catch { /* fichier disparu : la sauvegarde continue sans lui */ } }
    return out;
  }
  /** Supprime du disque ce que plus rien n'utilise, sauf « kept », gardé par la Corbeille. Appelé au démarrage seulement, pour qu'« Annuler » fonctionne. */
  clean(s: State, kept: string[] = []): void { const bin = new Set(kept); for (const id of fs.readdirSync(this.dir)) if (!s.files[id] && !bin.has(id)) fs.rmSync(path.join(this.dir, id), { recursive: true, force: true }); }
  /** Efface ces fichiers du disque. Celui qu'un autre programme tient encore partira au prochain démarrage. */
  drop(rows: Row[]): void { for (const r of rows) try { fs.rmSync(this.folder(r), { recursive: true, force: true }); } catch { /* encore ouvert */ } }
  /** Chiffre les fichiers encore en clair, ou l'inverse. Une copie est écrite et relue avant que l'original parte ; après une coupure, on reprend ici. Rend le nom de ceux qui n'ont pas pu suivre. */
  async turn(rows: Row[]): Promise<string[]> {
    const left: string[] = [];
    for (const row of rows) {
      if (!FILE_ID.test(row.id)) continue;
      const from = this.shut ? this.clear(row) : this.box(row), to = this.shut ? this.box(row) : this.clear(row);
      if (!fs.existsSync(from)) continue;
      try {
        const bytes = this.shut ? fs.readFileSync(from) : this.read(row), zone = zoneOf(from);
        writeSure(to, this.shut ? seal(this.key!, bytes, row.id) : bytes);
        const back = this.shut ? unseal(this.key!, fs.readFileSync(to), row.id) : fs.readFileSync(to);
        if (!back?.equals(bytes)) throw new Error('relecture'); setZone(to, zone); fs.rmSync(from, { force: true, maxRetries: 3, retryDelay: 50 });
      } catch (e) { console.error(e); left.push(row.name); }
      await new Promise((ok) => setImmediate(ok)); // les fenêtres répondent entre deux fichiers
    }
    return left;
  }

  /** Le fichier à donner à un autre programme. */
  show(row: Row): string {
    if (!fs.existsSync(this.box(row))) return this.clear(row);
    const old = this.shown.get(row.id); if (old && fs.existsSync(old.file)) { old.drop = false; old.since = Date.now(); return old.file; }
    const file = path.join(this.folder(row, this.out), safeName(row.name)), bytes = this.read(row);
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, bytes, { mode: 0o600 }); setZone(file, zoneOf(this.box(row))); alike(this.box(row), file);
    this.shown.set(row.id, { file, row, print: print(bytes), at: fs.statSync(file).mtimeMs, since: Date.now() });
    return file;
  }
  /** Reprend ce que la personne a changé dans un autre programme, comme quand le fichier n'est pas chiffré. Un fichier en cours d'écriture attend la fois suivante. */
  gather(): void {
    for (const s of this.shown.values()) {
      try {
        const at = fs.statSync(s.file).mtimeMs;
        if (at !== s.at) {
          const bytes = fs.readFileSync(s.file), now = print(bytes);
          if (now !== s.print && bytes.length) { this.put(s.row, bytes); s.print = now; alike(s.file, this.box(s.row)); }
          s.at = s.changed = at;
        }
      } catch { /* absent, ou tenu par l'autre programme */ }
      if (s.drop && !recent(s.since, SLOW) && !recent(s.changed ?? 0, CALM)) this.erase(s);
    }
  }
  /** Efface une copie dont tout est repris, avec ce que l'autre programme a pu laisser à côté. Son dossier reste : si la personne enregistre encore, le changement est repris, puis effacé à son tour. */
  private erase(s: Shown): void {
    try {
      if (fs.statSync(s.file).mtimeMs !== s.at) return;
      fs.rmSync(s.file); const dir = path.dirname(s.file);
      for (const f of fs.readdirSync(dir)) try { fs.rmSync(path.join(dir, f), { recursive: true }); } catch { /* encore ouvert */ }
    } catch { /* déjà effacée, ou encore ouverte : on réessaie avec « gather » */ }
  }
  /** Todo Mana se verrouille : les copies en clair s'effacent, dans la demi-minute ou dès que l'autre programme les lâche. */
  lock(): void { for (const s of this.shown.values()) s.drop = true; this.gather(); }
  /** Todo Mana se ferme. Reprend les changements, puis efface les copies en clair. Celles qu'un programme tient encore partent au lancement suivant, avec « sweep » ou « leftovers ». */
  hide(): void {
    this.gather();
    for (const [id, s] of this.shown) { this.erase(s); if (!fs.existsSync(s.file)) try { fs.rmSync(path.dirname(s.file), { recursive: true, force: true }); this.shown.delete(id); } catch { /* encore ouvert */ } }
  }
  /** Au lancement : une copie en clair restée là, et plus récente que le fichier chiffré, contient peut-être un changement à reprendre. */
  leftovers(s: State): void {
    if (!fs.existsSync(this.out)) return;
    for (const id of fs.readdirSync(this.out)) try {
      const row = s.files[id]; if (!row || !fs.existsSync(this.box(row))) continue;
      const file = path.join(this.out, id, safeName(row.name)), bytes = fs.readFileSync(file);
      if (bytes.length && fs.statSync(file).mtimeMs > fs.statSync(this.box(row)).mtimeMs && print(bytes) !== print(this.read(row))) this.put(row, bytes);
    } catch { /* rien à reprendre */ }
    try { fs.rmSync(this.out, { recursive: true, force: true }); } catch { /* encore ouvert */ }
  }
}
/** Donne à « to » la date de « from » : la copie en clair et son original chiffré ont la même date quand il n'y a rien à reprendre. */
function alike(from: string, to: string): void { try { const t = fs.statSync(from).mtime; fs.utimesSync(to, t, t); } catch { /* seulement une date */ } }
/** Au lancement, avant le code : efface les copies en clair restées là quand le PC s'est éteint d'un coup. Celles qui ont changé depuis attendent le code, pour être reprises par « leftovers ». */
export function sweep(dir: string, out: string): void {
  if (!fs.existsSync(out)) return;
  for (const id of fs.readdirSync(out)) try {
    const at = fs.statSync(path.join(dir, id, SEALED)).mtimeMs, box = path.join(out, id), names = fs.readdirSync(box);
    if (names.every((f) => Math.abs(fs.statSync(path.join(box, f)).mtimeMs - at) < 2)) fs.rmSync(box, { recursive: true });
  } catch { /* sans original, ou encore ouverte : « leftovers » s'en charge */ }
}
