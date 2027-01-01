/** Ce que l'interface demande au système. Windows l'offre par Electron ; Android l'offrira par Capacitor. */
import type { Lang } from '../langues/langue';
import type { CloudReply, CloudStatus, SignOutReply } from './cloud';
import type { Format } from './formats';
import type { LockKind, LockReply, LockStatus, RescueReply, SignReply, TwoStepStart } from './securite';
import type { Op, State } from './schema';
import type { Version } from './versions';

export interface Start { state: State; userName: string; version: string; today: string; update: UpdateStatus; cloud: CloudStatus; /** Vrai juste après une mise à jour réussie. */ updated: boolean; lock: LockStatus; /** Petit message à montrer à l'ouverture. */ say?: string }
export interface UpdateStatus {
  /** off : pas d'adresse de mise à jour dans cette version ; latest : rien de plus récent ; ready : téléchargée et vérifiée. */
  phase: 'off' | 'idle' | 'checking' | 'latest' | 'available' | 'downloading' | 'ready';
  version: string;
  percent: number;
  /** Notes des versions plus récentes que celle installée. */
  notes: Version[];
  /** Poids du téléchargement, en octets. Sur le téléphone seulement. */
  size?: number;
  /** Ce qui a empêché la dernière tentative, en clair. */
  problem: string;
  /** Installée pour tous les utilisateurs du PC : chaque installation demande l'accord d'un administrateur. */
  forAll: boolean;
  /** Version d'essai seulement : le dépôt privé où elle cherche ses mises à jour, et si la clé qui permet de le lire est enregistrée. */
  trial: { repo: string; key: boolean } | null;
}
export const NO_UPDATE: UpdateStatus = { phase: 'off', version: '', percent: 0, notes: [], problem: '', forAll: false, trial: null };
export interface Picked { token: string; name: string; known: boolean; format: Format | null; info: string; /** Protégée par un mot de passe : « unlockBackup » d'abord. */ locked?: boolean }
/** Fichier choisi mais pas joint. « max » : il dépasse la limite par fichier ; « net » : celle, plus basse, des fichiers en ligne ; « room » : la place manque en ligne. */
export interface TooBig { token: string; name: string; size: number; image: boolean; online: boolean; why: 'max' | 'net' | 'room' }
/** Actions sur un texte, par le clic droit. */
export const EDITS = ['undo', 'cut', 'copy', 'paste', 'selectAll'] as const;
export type EditDo = (typeof EDITS)[number];
/** Où ouvrir le menu, et ce qu'il propose : une action absente n'est pas montrée, une action à faux est grisée. */
export interface EditMenu { x: number; y: number; can: Partial<Record<EditDo, boolean>> }
/** Ligne du menu de l'icône près de l'horloge. Null : un trait. */
export type TrayItem = { label: string; icon: string; enabled: boolean } | null;
/** « task » : la tâche à ouvrir, ou l'échange dans la page du support. */
export type Go = { view?: string; task?: string };
export interface Bridge {
  load(): Promise<Start>;
  apply(ops: Op[]): void;
  onChange(f: (ops: Op[]) => void): void;
  onGo(f: (to: Go) => void): void;
  onFlash(f: () => void): void;
  /** Clic droit dans un texte */
  onEditMenu(f: (m: EditMenu) => void): void;
  edit(what: EditDo): void;
  /** Menu de l'icône près de l'horloge, dans sa petite fenêtre */
  trayMenu(): Promise<TrayItem[]>;
  trayPick(index: number): void;
  /** Mises à jour */
  onUpdate(f: (u: UpdateStatus) => void): void;
  checkUpdate(): void;
  downloadUpdate(): void;
  installUpdate(): void;
  openDownloads(): void;
  /** Version d'essai : ouvre la page GitHub où créer la clé, déjà remplie. */
  createUpdateKey(): void;
  /** Version d'essai : enregistre la clé, ou la retire si elle est vide. Rend ce qui ne va pas, en clair. */
  saveUpdateKey(key: string): Promise<string>;
  /** Garde la langue choisie, puis ferme et rouvre Todo Mana. Sur le téléphone, seule la page se relance. */
  setLanguage?(l: Lang): void;
  /** Code demandé à l'ouverture. « openLock » : la fenêtre se recharge avec les données si le code est bon ; avec le code de secours, il faut d'abord choisir un nouveau code. */
  onLock(f: (l: LockStatus) => void): void;
  openLock(code: string, rescue: boolean): Promise<LockReply>;
  /** Prépare un code et rend son code de secours. Rien ne change avant « confirmLock », où la personne retape ce code de secours ; les données sont alors chiffrées. */
  setLock(old: string, kind: LockKind, code: string): Promise<LockReply>;
  /** Le même code, avec un nouveau code de secours. */
  renewRescue(code: string): Promise<LockReply>;
  /** Pour un code choisi avant le chiffrement : son nouveau code de secours. */
  offerRescue(): Promise<LockReply>;
  confirmLock(rescue: string): Promise<LockReply>;
  /** Ne plus proposer de chiffrer les données avant le prochain lancement. */
  sealLater(): void;
  removeLock(old: string): Promise<LockReply>;
  /** Verrouille tout de suite, s'il y a un code. Windows seulement, comme la suivante. */
  lockNow?(): void;
  /** Un clic sur un pense-bête verrouillé : une petite fenêtre demande le code. « codeLost » : la suite se passe dans la fenêtre principale. */
  askCode?(pin: string): void;
  codeLost?(): void;
  /** Demande un fichier son pour les rappels, l'ajoute et le choisit. Rend ce qu'il faut dire à la personne, ou rien si elle a renoncé. */
  pickSound?(): Promise<string>;
  /** Compte et sauvegarde en ligne */
  onCloud(f: (c: CloudStatus) => void): void;
  signIn(email: string, password: string, create: boolean): Promise<SignReply>;
  /** Le code du téléphone, demandé après le mot de passe par un compte protégé. */
  signCode(code: string): Promise<CloudReply>;
  changePassword(old: string, next: string): Promise<CloudReply>;
  /** Double authentification : préparer, activer avec un premier code, retirer avec un code. */
  twoStepStart(): Promise<TwoStepStart>;
  twoStepConfirm(factor: string, code: string): Promise<CloudReply>;
  /** Nouveau code de secours, montré une seule fois. « code » : celui du téléphone, ou null juste après l'activation. */
  twoStepRescue(code: string | null): Promise<RescueReply>;
  /** Après le mot de passe, quand le téléphone est perdu. */
  signRescue(code: string): Promise<CloudReply>;
  twoStepOff(code: string): Promise<CloudReply>;
  /** « erase » : efface aussi les données de cet appareil. Une réponse avec « alone » : rien n'est fait, montrer « problem », puis rappeler avec « sure ». */
  signOut(erase?: boolean, sure?: boolean): Promise<SignOutReply>;
  /** Mot de passe oublié : un code de huit chiffres par e-mail, après un captcha. */
  forgot(email: string): Promise<CloudReply>;
  /** Connecte aussitôt. Réponse « code » : demander celui du téléphone, puis rappeler avec « phone ». */
  resetPassword(email: string, code: string, next: string, phone?: string): Promise<SignReply>;
  /** Supprime le compte en ligne, tout de suite. Les données de l'appareil restent. */
  deleteAccount(password: string, phone?: string): Promise<CloudReply>;
  /** Active ou éteint « Sauvegarde en ligne » (« data ») ou « Fonds d'écran et pièces jointes en ligne » (« files »), pour tout le compte. */
  setOnline(what: 'data' | 'files', on: boolean): Promise<CloudReply>;
  /** Active une clé de licence sur le compte connecté. */
  redeem(key: string): Promise<CloudReply>;
  refreshCloud(): void;
  /** Appareils reliés au compte : la liste arrive par onCloud. */
  loadDevices(): void;
  renameDevice(id: string, name: string): Promise<CloudReply>;
  removeDevice(id: string): Promise<CloudReply>;
  /** Déconnecte tous les appareils du compte, sauf celui-ci. */
  removeOthers(): Promise<CloudReply>;
  /** Demande les réponses du support : elles arrivent par onChange. « send » : envoie d'abord ce qui attend, avec le captcha s'il le faut. */
  lookSupport(send?: boolean): void;
  /** Pense-bêtes */
  flashPin(id: string): void;
  nudgePin(id: string, dx: number, dy: number): void;
  openPicker(id: string): void;
  closePicker(): void;
  /** Ouvre une note dans sa propre fenêtre, ou montre celle qui est déjà ouverte. */
  openNote(id: string): void;
  /** Ouvre l'adresse d'un lien dans le navigateur ou la messagerie. */
  openLink(url: string): void;
  /** Montre les licences des bibliothèques utilisées. */
  licences?(): void;
  /** Depuis la fenêtre d'une note : montre la fenêtre principale à cette page. */
  openMain(view: string): void;
  /** Fichiers */
  /** « word » : le mot de passe qui protège une sauvegarde complète. Il n'est gardé nulle part. */
  saveBackup(format: Format, name: string, word?: string): Promise<string | null>;
  pickBackup(): Promise<Picked | null>;
  /** Imprime la feuille affichée par Print.tsx, ou l'enregistre en PDF. « file » : le nom du PDF. Les deux vides : la personne a renoncé. Absente sur Android. */
  print?(mode: 'print' | 'pdf', name: string, landscape: boolean): Promise<{ file: string; problem: string }>;
  /** Enregistre les tâches planifiées dans un fichier de calendrier (.ics). « null » : la personne a renoncé. Absente sur Android. */
  saveAgenda?(): Promise<{ file: string; count: number } | null>;
  /** Petite fenêtre « Nouvelle tâche » du raccourci de Windows : la fermer ; faire taire ce raccourci pendant qu'on en choisit un autre ; savoir si Windows l'a accepté. Absentes sur Android. */
  closeQuick?(): void;
  holdQuick?(on: boolean): void;
  quickReady?(): Promise<boolean>;
  /** Sauvegarde automatique : l'allumer ou l'éteindre, choisir son dossier, l'ouvrir, et faire une copie tout de suite. « pickAutoFolder » et « openAutoFolder » rendent ce qu'il faut dire, ou rien. */
  setAuto?(every: 'non' | 'jour' | 'semaine'): Promise<void>;
  pickAutoFolder?(): Promise<string>;
  openAutoFolder?(): Promise<string>;
  runAuto?(): Promise<void>;
  /** Mot de passe des copies automatiques, vide pour le retirer. Les copies déjà faites suivent ; rend le nombre de celles qui gardent l'ancien. */
  setAutoWord?(word: string): Promise<number>;
  /** Null : ce n'est pas le bon mot de passe. */
  unlockBackup(token: string, word: string): Promise<Picked | null>;
  restore(token: string, mode: 'add' | 'swap'): Promise<{ changes: number; kept: string | null }>;
  /** Fichiers exportés par d'autres applications, lus par importer.ts. « gros » : trop lourds pour être ouverts. */
  pickImport(): Promise<{ name: string; bytes: Uint8Array }[] | 'gros' | null>;
  /** Demande des fichiers à joindre, gardés sur cet appareil ou en ligne. Ceux qui sont trop lourds ne sont pas joints : ils sont rendus, pour l'expliquer. */
  /** « owner » : la tâche ou la note. */
  attach(owner: string, online: boolean): Promise<TooBig[]>;
  /** Contenu d'une image refusée, pour la réduire, puis l'image réduite à joindre à sa place. */
  readBig(token: string): Promise<Uint8Array>;
  attachSmall(token: string, bytes: Uint8Array): Promise<void>;
  /** Fichier refusé en ligne, trop lourd ou faute de place : le garder sur cet appareil. */
  keepHere(token: string): Promise<void>;
  /** Met en ligne un fichier gardé ici, ou l'inverse. Rend ce qui ne va pas, en clair. */
  moveFile(id: string, online: boolean): Promise<string>;
  openFile(id: string): Promise<string>;
  saveImage(bytes: Uint8Array, mime: string, name: string, tone: 'l' | 'd'): Promise<string>;
  pickImage(): Promise<{ bytes: Uint8Array; name: string } | null>;
}
