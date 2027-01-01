/**
 * La session du compte, dans « compte.bin », chiffré par Windows pour cette seule personne.
 * Quand les données sont chiffrées, elle l'est aussi avec leur clé : sinon, sans le code, elle suffirait pour tout relire en ligne.
 */
import { safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { CloudVault } from '../coeur/nuage';
import { seal, unseal, type Key } from './chiffre';
import { writeSure } from './conversion';

type Kept = Record<string, string>;
export class Vault implements CloudVault {
  private file: string; private plain: boolean;
  constructor(folder: string, packaged: boolean, private key: Key | null) { this.file = path.join(folder, 'compte.bin'); this.plain = !packaged && !safeStorage.isEncryptionAvailable(); }
  private text(): string { const b = fs.readFileSync(this.file); return this.plain ? b.toString('utf8') : safeStorage.decryptString(b); }
  private read(): Kept {
    try { const t = this.text(); return JSON.parse(t.startsWith('{') ? t : unseal(this.key!, Buffer.from(t, 'base64'), 'compte')!.toString()) as Kept; } catch { return {}; }
  }
  private write(all: Kept): void {
    const t = this.key ? seal(this.key, Buffer.from(JSON.stringify(all)), 'compte').toString('base64') : JSON.stringify(all);
    writeSure(this.file, this.plain ? Buffer.from(t) : safeStorage.encryptString(t));
  }
  filled(): boolean { return fs.existsSync(this.file); }
  getItem(k: string): string | null { return this.read()[k] ?? null; }
  setItem(k: string, v: string): void { this.write({ ...this.read(), [k]: v }); }
  removeItem(k: string): void { const { [k]: _gone, ...rest } = this.read(); if (Object.keys(rest).length) this.write(rest); else this.clear(); }
  clear(): void { fs.rmSync(this.file, { force: true }); }
  /** Passe d'une clé à l'autre. Un fichier illisible reste tel quel : il faudra seulement se reconnecter. */
  turn(next: Key | null): void {
    let clear: boolean; try { clear = this.text().startsWith('{'); } catch { return; }
    if (clear === !next) return;
    const all = this.read(); this.key = next; if (Object.keys(all).length) this.write(all);
  }
}
