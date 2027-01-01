/**
 * Mises à jour : cherche la dernière version publiée, la télécharge, vérifie son empreinte SHA-512, puis lance l'installateur.
 * L'adresse vient de « publish » dans electron-builder.yml, qu'electron-builder recopie dans resources/app-update.yml.
 * Sans cette adresse, tout reste éteint. Aucune donnée de la personne n'est envoyée.
 * Une version d'essai lit un dépôt privé à la place : voir essai.ts.
 */
import { app, safeStorage } from 'electron';
import { NsisUpdater } from 'electron-updater/out/NsisUpdater';
import fs from 'node:fs';
import path from 'node:path';
import { NO_UPDATE, type UpdateStatus } from '../coeur/bridge';
import { newerThan, readVersions, shownVersion } from '../coeur/versions';
import { KEY, KeyFile, keyPage, PrivateRepo } from './essai';

interface Hooks { auto(): boolean; changed(u: UpdateStatus): void; checked(): void; installing(version: string): void }

export class Updates {
  status: UpdateStatus = NO_UPDATE;
  /** Page où télécharger l'installateur soi-même. */
  page = '';
  /** Version d'essai : page où créer la clé. Vide dans la version publique. */
  keyPage = '';
  private keys: KeyFile | null = null;
  private up: NsisUpdater | null = null;
  private failed = '';

  constructor(private hooks: Hooks) {
    // En développement et pendant les tests, l'adresse est donnée par une variable ; jamais dans l'application installée.
    const file = app.isPackaged ? path.join(process.resourcesPath, 'app-update.yml') : process.env.TODOMANA_MISES_A_JOUR;
    if (!file || !fs.existsSync(file)) return;
    const text = fs.readFileSync(file, 'utf8'), val = (k: string) => new RegExp(`^${k}: *['"]?([\\w.-]+)['"]? *$`, 'm').exec(text)?.[1];
    const owner = val('owner') ?? '', repo = val('repo') ?? '', github = val('provider') === 'github' && !!owner && !!repo, trial = github && val('private') === 'true';
    if (github) this.page = `https://github.com/${owner}/${repo}${trial ? '' : '/releases/latest'}`;
    const up = (this.up = new NsisUpdater());
    up.updateConfigPath = file; up.forceDevUpdateConfig = !app.isPackaged;
    up.autoDownload = false; up.autoInstallOnAppQuit = true; up.disableWebInstaller = true; up.allowPrerelease = false; up.allowDowngrade = false;
    up.logger = journal(path.join(app.getPath('userData'), 'mises-a-jour.log'));
    // electron-updater joint un identifiant propre à chaque PC pour des sorties progressives : on ne s'en sert pas, on n'envoie rien.
    (up as unknown as { stagingUserIdPromise: { value: Promise<string> } }).stagingUserIdPromise = { value: Promise.resolve('00000000-0000-0000-0000-000000000000') };
    up.on('error', () => { /* déjà traité par check et download */ });
    up.on('download-progress', (p) => { const percent = Math.min(99, Math.floor(p.percent)); if (this.status.phase === 'downloading' && percent !== this.status.percent) this.set({ percent }); });
    if (trial) {
      this.keyPage = keyPage({ owner, repo });
      const keys = (this.keys = new KeyFile(path.join(app.getPath('userData'), 'cle-mises-a-jour.bin'), !app.isPackaged && !safeStorage.isEncryptionAvailable()));
      up.setFeedURL({ provider: 'custom', updateProvider: PrivateRepo, owner, repo, key: () => keys.read() });
      up.disableDifferentialDownload = true; // les fichiers du dépôt n'ont pas d'adresse fixe : on télécharge l'installateur entier
    }
    // Fichier posé par l'installateur (installateur/installateur.nsh) à côté de l'adresse des mises à jour.
    this.status = { ...NO_UPDATE, phase: 'idle', forAll: fs.existsSync(path.join(path.dirname(file), 'pour-tous')), trial: trial ? { repo, key: !!this.keys?.read() } : null };
  }

  private set(x: Partial<UpdateStatus>): void { this.status = { ...this.status, ...x }; this.hooks.changed(this.status); }
  /** Signale que l'installation demandée la dernière fois n'a pas eu lieu. Le message reste affiché. */
  installFailed(version: string): void { if (!this.up) return; this.failed = `La version ${version} n’a pas pu s’installer la dernière fois. ${this.status.forAll ? 'L’accord d’un administrateur est nécessaire.' : 'Si cela se répète, téléchargez-la à la main.'}`; this.set({ problem: this.failed }); }

  /** Version d'essai : enregistre la clé puis l'essaie aussitôt. Une clé vide retire celle du PC. Rend ce qui ne va pas, en clair. */
  saveKey(text: string): string {
    const { trial } = this.status, key = text.trim();
    if (!this.keys || !trial) return '';
    if (key && /^gh[a-z]_/.test(key)) return 'Cette clé ouvre tous vos dépôts. Créez-en une limitée à un seul dépôt, avec le bouton « Créer la clé sur GitHub ».';
    if (key && !KEY.test(key)) return 'Ce texte n’est pas une clé GitHub. Elle commence par « github_pat_ ». Copiez-la en entier.';
    try { if (key) this.keys.write(key); else this.keys.clear(); } catch { return 'Windows n’a pas pu chiffrer la clé. Elle n’a pas été enregistrée.'; }
    this.set({ trial: { ...trial, key: !!key }, problem: '' });
    if (key) void this.check(true);
    return '';
  }

  private async look(): Promise<Partial<UpdateStatus>> {
    const r = await this.up!.checkForUpdates(), info = r?.updateInfo;
    if (!r?.isUpdateAvailable || !info) return { phase: 'latest', version: '', notes: [] };
    return { phase: 'available', version: shownVersion(info.version), notes: typeof info.releaseNotes === 'string' ? newerThan(readVersions(info.releaseNotes), shownVersion(app.getVersion())) : [] };
  }

  /** Une recherche faite toute seule reste muette si elle échoue : le PC est peut-être hors ligne. Une clé refusée est toujours signalée. */
  async check(byHand: boolean): Promise<void> {
    if (!this.up || ['checking', 'downloading', 'ready'].includes(this.status.phase) || this.status.trial?.key === false) return;
    const before = this.status;
    this.set({ phase: 'checking', ...(byHand ? { problem: this.failed } : {}) });
    try {
      const found = await this.look();
      this.hooks.checked();
      this.set(found);
      if (found.phase === 'latest') return;
    } catch (e) {
      const trial = !!this.keys;
      this.set({ phase: before.version ? 'available' : 'idle', problem: byHand || (trial && refused(e)) ? explain(e, trial) : before.problem });
      return;
    }
    if (this.hooks.auto()) await this.download();
  }

  async download(): Promise<void> {
    if (!this.up || this.status.phase !== 'available') return;
    this.set({ phase: 'downloading', percent: 0, problem: this.failed });
    try {
      // Le lien donné par un dépôt privé ne dure que quelques minutes : on en demande un neuf.
      if (this.keys) { const found = await this.look(); if (found.phase === 'latest') { this.set(found); return; } this.set({ ...found, phase: 'downloading' }); }
      await this.up.downloadUpdate(); this.set({ phase: 'ready', percent: 100 });
    } catch (e) { this.set({ phase: 'available', problem: explain(e, !!this.keys) }); }
  }

  /** Ferme l'application, installe sans rien demander, puis la rouvre. */
  install(): void {
    if (!this.up || this.status.phase !== 'ready') return;
    this.hooks.installing(this.status.version);
    this.up.quitAndInstall(true, true);
  }

  /**
   * À la fermeture : en mode automatique, la version déjà prête s'installe. « allowed » est faux si un installateur ou Windows ferme l'application.
   * Installée pour tous, l'application attend qu'on le lui demande : sinon, Windows réclamerait un administrateur au moment de quitter.
   */
  beforeQuit(allowed: boolean): void {
    if (!this.up) return;
    const go = allowed && !this.status.forAll && this.hooks.auto() && this.status.phase === 'ready';
    this.up.autoInstallOnAppQuit = go;
    if (go) this.hooks.installing(this.status.version);
  }
}

const refused = (e: unknown) => (e as { statusCode?: number })?.statusCode === 401;
function explain(e: unknown, trial: boolean): string {
  const t = `${(e as { code?: string })?.code ?? ''} ${(e as Error)?.message ?? e}`, status = (e as { statusCode?: number })?.statusCode;
  if (trial && status === 401) return 'GitHub refuse votre clé : elle est expirée, supprimée ou incomplète. Dans Paramètres, retirez-la, puis créez-en une autre.';
  if (trial && (status === 403 || status === 404)) return 'Votre clé ne permet pas de lire ce dépôt, ou aucune version n’y est déposée. Vérifiez sur GitHub que la clé donne accès au bon dépôt.';
  if (/ERR_CHECKSUM_MISMATCH|checksum mismatch/i.test(t)) return 'Le fichier téléchargé est abîmé. Il a été effacé, rien n’a été installé.';
  if (/ENOSPC/.test(t)) return 'Il n’y a plus assez de place sur ce PC pour télécharger la mise à jour.';
  if (/net::ERR_|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|socket hang up|timed out/i.test(t)) return 'Le site des mises à jour ne répond pas. Vérifiez votre connexion à Internet.';
  if (/NO_PUBLISHED_VERSIONS|LATEST_VERSION_NOT_FOUND|CHANNEL_FILE_NOT_FOUND|No published versions|\b404\b/i.test(t)) return 'Aucune mise à jour n’est publiée pour le moment.';
  return 'La mise à jour n’a pas abouti. Réessayez plus tard.';
}

/** Petit journal, utile pour comprendre une mise à jour qui échoue. Il repart à zéro au-delà de 200 Ko. */
function journal(file: string) {
  try { if (fs.statSync(file).size > 200_000) fs.rmSync(file); } catch { /* pas encore de journal */ }
  // Ni la clé d'une version d'essai, ni les liens provisoires de GitHub n'ont leur place dans un journal.
  const write = (m?: unknown) => { try { fs.appendFileSync(file, `${new Date().toISOString()} ${String(m).replace(/github_pat_\w+/g, '(clé)').replace(/token=[^&\s"']+/g, 'token=(caché)').slice(0, 2000)}\n`); } catch { /* le journal n'est pas indispensable */ } };
  return { info: write, warn: write, error: write };
}
