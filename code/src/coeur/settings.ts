import type { Op, State } from './schema';

export interface Settings {
  theme: 'clair' | 'sombre' | 'windows';
  accent: string;
  name: string;
  /** Fonctions affichées. Les éteindre cache tout ce qui s'y rapporte, sans rien effacer. */
  useCalendar: boolean;
  useNotes: boolean;
  usePins: boolean;
  /** Pense-bêtes */
  pinsOnTop: boolean;
  startWithWindows: boolean;
  /** Ce qu'affiche le haut de chaque pense-bête : sur Android seulement. Windows n'y montre plus rien (2026-12-30). */
  pinHead: 'rien' | 'type' | 'titre';
  /** Tâches */
  starFirst: boolean;
  newFirst: boolean;
  doneCount: boolean;
  notify: boolean;
  /** Son des rappels : voir « sons.ts ». */
  sound: string;
  /** Demander avant de supprimer ; « askText » : la phrase de la personne, à retaper à l'identique. */
  askTask: boolean;
  askPin: boolean;
  askNote: boolean;
  ownMsg: boolean;
  askText: string;
  /** Retaper aussi cette phrase avant de vider la « Corbeille » (2027-01-01). */
  phraseBin: boolean;
  /** Windows : l'icône près de l'horloge, et ce qui se passe quand on ferme la fenêtre. Les deux sont indépendants. */
  tray: boolean;
  keepOpen: boolean;
  /** Verrouillage, quand un code est choisi : après des minutes sans activité, à la fermeture de la fenêtre, et le cadenas sur les initiales. */
  lockIdle: boolean;
  lockMinutes: number;
  lockOnClose: boolean;
  lockButton: boolean;
  updates: 'auto' | 'manuel';
  /** En mode automatique : heures entre deux recherches, et recherche à chaque ouverture. Une fois par jour ou par semaine : à l'heure et au jour choisis (1 : lundi), voir « nextLook ». */
  updateEvery: number;
  updateTime: string;
  updateDay: number;
  updateOnOpen: boolean;
  /** Fonds des vues par défaut : { day: 'aube', plan: 'image:…' } */
  backgrounds: Record<string, string>;
  shut: Record<string, boolean>;
  lastBackup: string;
  trayTip: boolean;
  /** Première ouverture : « tutoriel », puis « questions » (proposer les exemples), puis plus rien. Une personne qui avait déjà Todo Mana ne les voit pas. */
  welcome: '' | 'tutoriel' | 'questions';
  /** Page Paramètres : « simple » montre l'essentiel. Une option cachée garde son réglage. */
  optionsView: 'simple' | 'expert';
  /** La dernière sauvegarde complète était protégée par un mot de passe. Le mot de passe, lui, n'est gardé nulle part. */
  backupLock: boolean;
  /** Raccourci de Windows qui crée une tâche (voir raccourcis.ts), et la dernière liste choisie dans sa petite fenêtre. */
  quickOn: boolean;
  quickKeys: string;
  quickList: string;
  /** Sauvegarde automatique : sa fréquence, son dossier sur ce PC, le nombre de copies gardées, et ce qu'a donné la dernière (voir copies.ts). */
  autoBackup: 'non' | 'jour' | 'semaine';
  autoFolder: string;
  autoKeep: number;
  /** Les copies ont leur propre mot de passe, gardé sur ce PC (voir autoWord dans main.ts). */
  autoLock: boolean;
  autoLast: string;
  /** Retrait de la double authentification dont l'avis a été lu : sa date. */
  twoStepOffSeen: string;
  /** « Garder mes données sur cet appareil après la déconnexion », pour cet appareil seulement. */
  keepData: boolean;
  /** Le jour où « Plus tard » a été choisi sur le rappel de la fin de l'essai : il revient le lendemain. */
  trialLater: string;
  /** La minute du dernier effacement de cet appareil : les copies automatiques d'avant ne sont plus retirées. */
  wipedAt: string;
  /** Dernière version dont les notes ont été lues. */
  seenVersion: string;
  /** Dernière recherche réussie, version déjà annoncée, version reportée (« 0.3.0 2027-01-15 ») et version dont l'installation a commencé. */
  updateChecked: string;
  updateTold: string;
  updateLater: string;
  updateTried: string;
  /** Modules du tableau de bord, dans l'ordre : le nom de leur page. Null tant que la personne n'a rien choisi, voir « boardOf ». */
  board: string[] | null;
  /** Options en bas à gauche : leur ordre, leur présentation, et le nombre de rangées toujours visibles dans chacune. Les autres sont derrière la flèche. */
  optOrder: string[];
  optLayout: 'tuiles' | 'lignes';
  optTiles: number;
  optLines: number;
  /** Pense-bêtes cachés depuis l'icône près de l'horloge, à remettre au prochain « Afficher ». */
  hiddenPins: string[];
  /** Largeurs du menu de gauche et du détail d'une tâche, choisies en glissant leur bord : voir « widths ». */
  sideWidth: number;
  detWidth: number;
  bounds: { x?: number; y?: number; width: number; height: number; max: boolean } | null;
}

export const DEFAULTS: Settings = {
  theme: 'windows', accent: 'jaune', name: '', useCalendar: true, useNotes: true, usePins: true, pinsOnTop: true, startWithWindows: true, pinHead: 'titre', starFirst: true, newFirst: false, doneCount: false, notify: true, sound: 'defaut', askTask: true, askPin: true, askNote: true, ownMsg: false, askText: '', phraseBin: false, tray: true, keepOpen: true, lockIdle: false, lockMinutes: 10, lockOnClose: true, lockButton: true, updates: 'auto', updateEvery: 6, updateTime: '12:00', updateDay: 1, updateOnOpen: true,
  backgrounds: {}, shut: {}, lastBackup: '', trayTip: false, welcome: '', optionsView: 'simple', backupLock: false, quickOn: true, quickKeys: 'Control+Alt+T', quickList: 'tasks', autoBackup: 'non', autoFolder: '', autoKeep: 10, autoLock: false, autoLast: '', keepData: true, trialLater: '', wipedAt: '', twoStepOffSeen: '', seenVersion: '', updateChecked: '', updateTold: '', updateLater: '', updateTried: '', board: null, optOrder: [], optLayout: 'tuiles', optTiles: 1, optLines: 2, hiddenPins: [], sideWidth: 256, detWidth: 296, bounds: null,
};

/** Minutes sans activité avant de verrouiller, entre une minute et un jour. */
export const lockMinutes = (n: number): number => (Number.isFinite(n) ? Math.max(1, Math.min(1440, Math.round(n))) : DEFAULTS.lockMinutes);

/** Le menu et le détail s'élargissent, sans jamais passer sous leur largeur d'origine, et la page du milieu garde toujours sa place (2026-12-26). */
export const SIDEBAR = { min: 256, max: 420 }, DETAIL = { min: 296, max: 560 }, MIDDLE = 380;
export function widths(total: number, side: number, det: number): { side: number; sideMost: number; det: number; detMost: number } {
  const fit = (n: number, least: number, most: number) => Math.round(Math.max(least, Math.min(most, n)));
  // La place du détail est gardée même quand il est fermé : l'ouvrir ne change pas le menu.
  const sideMost = fit(total - MIDDLE - DETAIL.min, SIDEBAR.min, SIDEBAR.max), s = fit(side, SIDEBAR.min, sideMost), detMost = fit(total - MIDDLE - s, DETAIL.min, DETAIL.max);
  return { side: s, sideMost, det: fit(det, DETAIL.min, detMost), detMost };
}

/** Réglages recopiés par une sauvegarde complète ; les autres décrivent ce PC (fenêtre, messages déjà vus), ou vont avec son code, qui n'est jamais sauvegardé (verrouillage). */
export const PORTABLE: (keyof Settings)[] = ['theme', 'accent', 'name', 'useCalendar', 'useNotes', 'usePins', 'pinsOnTop', 'startWithWindows', 'pinHead', 'starFirst', 'newFirst', 'doneCount', 'notify', 'sound', 'askTask', 'askPin', 'askNote', 'ownMsg', 'askText', 'phraseBin', 'tray', 'keepOpen', 'updates', 'updateEvery', 'updateTime', 'updateDay', 'updateOnOpen', 'optionsView', 'backupLock', 'backgrounds', 'board', 'optOrder', 'optLayout', 'optTiles', 'optLines'];

export function readSettings(state: State): Settings {
  const out = { ...DEFAULTS } as Record<string, unknown>;
  for (const [k, row] of Object.entries(state.settings)) {
    if (!Object.hasOwn(DEFAULTS, k)) continue;
    try { const v = JSON.parse(row.value); if (sameShape(v, DEFAULTS[k as keyof Settings])) out[k] = v; } catch { /* réglage illisible : valeur par défaut */ }
  }
  return out as unknown as Settings;
}
export function sameShape(v: unknown, model: unknown): boolean {
  if (model === null) return v === null || typeof v === 'object';
  return typeof v === typeof model && v !== null && Array.isArray(v) === Array.isArray(model);
}
/** La phrase à retaper, telle qu'elle est affichée. Seuls les espaces en trop et la forme de l'apostrophe ne comptent pas : ils ne se voient pas, ou dépendent du clavier. */
export function phrase(text: string): string { return text.normalize('NFC').replace(/[’ʼ]/g, "'").replace(/\s+/g, ' ').trim(); }
/** Vrai si seuls des majuscules, des accents ou la ponctuation diffèrent. */
export function almost(typed: string, wanted: string): boolean {
  const bare = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return !!bare(typed) && bare(typed) === bare(wanted);
}
export function setting<K extends keyof Settings>(key: K, value: Settings[K]): Op { return { table: 'settings', id: key, set: { value: JSON.stringify(value) } }; }
