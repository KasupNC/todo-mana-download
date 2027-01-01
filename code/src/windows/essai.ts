/**
 * Versions d'essai : leurs mises à jour sont dans un dépôt GitHub privé, déposées comme de simples fichiers (latest.yml et l'installateur, en Git LFS).
 * Pour le lire, la personne donne une clé GitHub en lecture seule, limitée à ce dépôt. Elle reste sur son PC, chiffrée par Windows.
 * La version publique ne passe jamais par ici : c'est « private: true », dans resources/app-update.yml, qui fait une version d'essai.
 */
import { safeStorage } from 'electron';
import type { UpdateInfo } from 'electron-updater';
import { parseUpdateInfo, Provider, type ProviderRuntimeOptions } from 'electron-updater/out/providers/Provider';
import fs from 'node:fs';
import path from 'node:path';

/** Une clé limitée à des dépôts choisis commence toujours ainsi. Les anciennes clés (ghp_) ouvrent tous les dépôts : on les refuse. */
export const KEY = /^github_pat_\w{20,240}$/;

export class KeyFile {
  /** « plain » : seulement pendant les essais sur un poste sans chiffrement, jamais dans l'application installée. */
  constructor(private file: string, private plain: boolean) {}
  read(): string { try { const b = fs.readFileSync(this.file), k = this.plain ? b.toString('utf8') : safeStorage.decryptString(b); return KEY.test(k) ? k : ''; } catch { return ''; } }
  write(key: string): void { fs.writeFileSync(this.file, this.plain ? key : safeStorage.encryptString(key), { mode: 0o600 }); }
  clear(): void { fs.rmSync(this.file, { force: true }); }
}

export interface Place { owner: string; repo: string }
/** Page de création de la clé, déjà remplie. GitHub ne permet pas de choisir le dépôt d'avance. */
export const keyPage = ({ owner, repo }: Place) => `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({ name: 'Todo Mana, mises à jour', description: `Lecture seule de ${repo}`, target_name: owner, expires_in: '366', contents: 'read' })}`;

type Found = UpdateInfo & { link: URL };
export class PrivateRepo extends Provider<Found> {
  private from: Place & { key: () => string };
  constructor(from: object, _updater: unknown, options: ProviderRuntimeOptions) { super(options); this.from = from as PrivateRepo['from']; }
  private read(file: string, accept: string): Promise<string | null> {
    // La clé ne part que vers cette adresse. Le téléchargement utilise ensuite un lien provisoire, sans la clé.
    return this.httpRequest(new URL(`https://api.github.com/repos/${this.from.owner}/${this.from.repo}/contents/${encodeURIComponent(file)}`), { accept, authorization: `Bearer ${this.from.key()}`, 'x-github-api-version': '2022-11-28' });
  }
  async getLatestVersion(): Promise<Found> {
    const info = parseUpdateInfo(await this.read('latest.yml', 'application/vnd.github.raw+json'), 'latest.yml', new URL('https://api.github.com/')), name = info.files[0]?.url ?? '';
    const link = new URL((JSON.parse((await this.read(path.posix.basename(name), 'application/vnd.github+json')) ?? '{}') as { download_url?: string }).download_url ?? '');
    if (link.protocol !== 'https:' || !link.hostname.endsWith('.githubusercontent.com')) throw new Error(`Adresse inattendue : ${link.hostname}`);
    return { ...info, link };
  }
  resolveFiles(found: Found) { return [{ url: found.link, info: found.files[0]! }]; }
}
