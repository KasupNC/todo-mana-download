/** Ce que le téléphone sait faire pour l'interface. Les mêmes fonctions sont écrites dans android/…/NatifPlugin.kt. */
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { Op, TableName } from '../coeur/schema';
import { fr } from '../langues/langue';

/** « pin » : le pense-bête à ouvrir ; « add » : ouvrir aussi l'ajout rapide ; « y » : la hauteur où l'on s'était arrêté. */
export interface Target { view?: string; task?: string; pin?: string; add?: boolean; y?: number }
/** Ce qui peut changer pendant que Todo Mana est à l'arrière-plan. « rev » compte les modifications, d'où qu'elles viennent. */
export interface PhoneState { rev: number; notifications: boolean; night: boolean; canPin: boolean }
export interface Opened extends PhoneState {
  state: Record<TableName, Record<string, Record<string, unknown>>>;
  /** Repères gardés à côté des données : identité de l'appareil, compte relié… */
  marks: Record<string, string>;
  /** « choix » : la page qui choisit le contenu d'un nouveau widget. */
  role: 'main' | 'choix';
  go?: Target; version: string; trial: boolean; /** Version d'essai : le dépôt privé de ses mises à jour, « propriétaire/nom ». Vide dans la version publique. */ depot: string; /** Le numéro qu'Android compare, plus grand à chaque fichier. */ code: number; /** Combientième fichier de cette version, et son jour : android/fabrication.txt. */ made: number; madeOn: string; device: string; android: number;
  /** Dossier des images et des fichiers joints. */
  files: string;
}
/** Un fichier choisi, copié en attente. Sans jeton : trop lourd, rien n'a été copié. */
export interface PickedFile { name: string; size: number; mime: string; token: string; path: string }

/** Une mise à jour arrêtée : téléphone plein, coupure, fichier inattendu, clé d'une version d'essai refusée par GitHub, refus de la personne ou d'Android. */
export type Why = '' | 'place' | 'reseau' | 'fichier' | 'cle' | 'annulee' | 'refusee';
/** Une copie automatique qui n'a pas pu se faire : plus de place, dossier disparu ou interdit, autre chose. */
export type CopyWhy = '' | 'place' | 'dossier' | 'autre';
export interface Natif {
  open(): Promise<Opened>;
  ready(): Promise<void>;
  commit(x: { ops: Op[]; queue: boolean }): Promise<void>;
  rev(): Promise<{ rev: number }>;
  mark(x: { key: string; value: string }): Promise<void>;
  marks(): Promise<{ marks: Record<string, string> }>;
  link(x: { user: string }): Promise<void>;
  unlink(): Promise<void>;
  merged(x: { ops: Op[] }): Promise<void>;
  outbox(): Promise<{ rev: number; last: number; ops: Op[] }>;
  outboxDone(x: { last: number }): Promise<void>;
  secret(x: { name: string }): Promise<{ value: string }>;
  keepSecret(x: { name: string; value: string }): Promise<void>;
  leave(): Promise<void>;
  theme(x: { theme: string }): Promise<void>;
  askNotifications(): Promise<PhoneState>;
  /** « sound » : la page d'Android où se choisit le son des rappels. */
  openSettings(x?: { sound?: boolean }): Promise<void>;
  /** Garde la langue, puis relance la page. */
  setLanguage(x: { lang: string }): Promise<void>;
  supportReply(x: { talk: string; text: string }): Promise<void>;
  /** Sans pense-bête : le widget « Ma journée ». Faux : l'écran d'accueil de ce téléphone ne le permet pas. */
  placeWidget(x: { pin?: string }): Promise<{ ok: boolean }>;
  removeWidget(x: { pin: string }): Promise<void>;
  /** Remet « posé » en accord avec les widgets vraiment présents. Ce qui change arrive par « change ». */
  settle(): Promise<void>;
  chooseWidget(x: { pin: string }): Promise<void>;
  pickFiles(x: { many?: boolean; images?: boolean; max: number }): Promise<{ files: PickedFile[] }>;
  stage(x: { name: string }): Promise<{ token: string; path: string }>;
  append(x: { token: string; data: string }): Promise<void>;
  keep(x: { token: string; id: string; name: string }): Promise<void>;
  forget(): Promise<void>;
  clean(x: { keep: string[] }): Promise<void>;
  /** Efface ces fichiers tout de suite : ils viennent de quitter la Corbeille pour de bon. */
  drop(x: { ids: string[] }): Promise<void>;
  exists(x: { id: string; name: string }): Promise<{ ok: boolean }>;
  openFile(x: { id: string; name: string }): Promise<{ ok: boolean }>;
  /** Un fichier joint, ou un fichier en attente. */
  shareFile(x: { id: string; name: string } | { token: string }): Promise<void>;
  /** Nom du fichier écrit, vide si la personne a renoncé. */
  saveAs(x: { token: string; mime?: string }): Promise<{ name: string }>;
  safety(x: { token: string; name: string }): Promise<{ where: string }>;
  /** Copies automatiques. « folder » : « Download/… », ou l'adresse d'un dossier choisi par la personne. « names », « token » et « path » manquent quand « why » dit ce qui l'a empêché. */
  copies(x: { folder: string }): Promise<{ why: CopyWhy; names?: string[] }>;
  copyWrite(x: { folder: string; token: string; name: string }): Promise<{ why: CopyWhy }>;
  /** Copie ce fichier en attente, pour le lire. */
  copyRead(x: { folder: string; name: string }): Promise<{ why: CopyWhy; token?: string; path?: string }>;
  copyDrop(x: { folder: string; name: string }): Promise<{ why: CopyWhy }>;
  /** La personne choisit un dossier. Vide : elle a renoncé, ou Todo Mana ne peut pas y écrire (« why »). */
  pickFolder(): Promise<{ why: CopyWhy; folder?: string }>;
  openFolder(x: { folder: string }): Promise<{ ok: boolean }>;
  /** Imprime la page telle que « @media print » la montre. Répond quand la personne a fini. Faux : ce téléphone ne sait pas imprimer. « wide » : feuille couchée. */
  print(x: { name: string; wide: boolean }): Promise<{ ok: boolean }>;
  openUrl(x: { url: string }): Promise<{ ok: boolean }>;
  /** Demande faite par Android et non par la page : les fonctions en ligne de Todo Mana ne répondent pas aux pages. */
  request(x: { url: string; method: string; headers: Record<string, string>; body: string }): Promise<{ status: number; type: string; body: string }>;
  /** Captcha du support : un jeton, ou ce qui manque. « asked » : la personne attend l'envoi, une fenêtre peut s'ouvrir. */
  verify(x: { url: string; asked: boolean }): Promise<{ token?: string; wait?: 'personne' | 'reseau' }>;
  /** Les versions publiées sur GitHub, telles quelles, ou les versions d'essai déposées : voir majandroid.ts. */
  updates(): Promise<{ status: number; body: string }>;
  /** « why » : ce qui l'a empêché, ou vide. L'avancement arrive par « update ». */
  downloadUpdate(x: { url: string; ref?: number; size: number; sha256: string }): Promise<{ why: Why }>;
  installUpdate(): Promise<{ why: Why }>;
  /** Clé GitHub d'une version d'essai, chiffrée par le téléphone. Vide : la retirer. Sans valeur : dit seulement s'il y en a une. */
  updateKey(x: { value?: string }): Promise<{ has: boolean }>;
  addListener(event: 'change', f: (x: { ops: Op[] }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'go', f: (x: Target) => void): Promise<PluginListenerHandle>;
  addListener(event: 'resume', f: (x: PhoneState) => void): Promise<PluginListenerHandle>;
  addListener(event: 'night', f: (x: { on: boolean }) => void): Promise<PluginListenerHandle>;
  /** Téléchargement qui avance, ou installation qui ne s'est pas faite. */
  addListener(event: 'update', f: (x: { percent?: number; why?: Why }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'back' | 'pause', f: () => void): Promise<PluginListenerHandle>;
}
declare global { interface Window { /** Les essais mettent ici un faux téléphone. */ __natif?: Natif } }
export const natif: Natif = window.__natif ?? registerPlugin<Natif>(fr('Natif'));

/** Adresse d'un fichier du téléphone, lisible seulement par cette page. */
export function fileUrl(path: string): string { return `/_capacitor_file_${path.split('/').map(encodeURIComponent).join('/')}`; }
export async function readFile(path: string): Promise<Uint8Array> { const r = await fetch(fileUrl(path)); if (!r.ok) throw new Error('Fichier illisible'); return new Uint8Array(await r.arrayBuffer()); }

const PIECE = 768 * 1024;
/** Met des octets dans un fichier en attente, et rend son jeton. */
export async function stage(name: string, bytes: Uint8Array): Promise<string> {
  const { token } = await natif.stage({ name });
  for (let i = 0; i < bytes.length; i += PIECE) await natif.append({ token, data: base64(bytes.subarray(i, i + PIECE)) });
  return token;
}
function base64(b: Uint8Array): string { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); }
