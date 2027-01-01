/** Programme principal de Todo Mana pour Windows : fenêtres, pense-bêtes, icône près de l'horloge, rappels et fichiers. */
import { keepLang, LOCALE } from './langue'; // d'abord : les autres fichiers préparent leurs textes en se chargeant
import { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeTheme, Notification, powerMonitor, protocol, safeStorage, screen, session, shell, Tray, type IpcMainEvent, type IpcMainInvokeEvent, type MenuItemConstructorOptions } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { addPin, AGAIN, bells, comeBack, dated, dueReminders, isJoined, ownerOf, pinOn, rang, ringAgain, ringStop, WAITS } from '../coeur/actions';
import { EDITS, NO_UPDATE, type EditDo, type EditMenu, type Go, type Picked, type Start, type TooBig, type TrayItem, type UpdateStatus } from '../coeur/bridge';
import { isHex, nextPaper } from '../coeur/colors';
import { autoDue, autoLast, autoName, autoOld, autoOwn, worthCopying } from '../coeur/copies';
import { binFiles, binImages, expired } from '../coeur/corbeille';
import { dayLabel, isoDay, isoMinute, rhythm, span } from '../coeur/dates';
import { isLocked, lockBackup, openBackup, VAULT_MAX, vaultProblem } from '../coeur/coffre';
import { BadFile, filesNeeded, formatOf, FORMATS, readBackup, restoreOps, summary, writeBackup, writeFull, type Backup, type Format } from '../coeur/formats';
import { datedTodo, writeIcs } from '../coeur/ics';
import { IMPORT_MAX } from '../coeur/importer';
import { atStart, canFiles, CLOUD, FILE_MAX, left, NET_MAX, PASSWORD_MIN, type CloudConfig } from '../coeur/cloud';
import { compareVersions, nextLook, planned, shownVersion, timeToLook } from '../coeur/versions';
import { cleanRescue, NO_LOCK, type LockKind, type LockReply, type LockStatus } from '../coeur/securite';
import { isShortcut } from '../coeur/raccourcis';
import { applyOps, checkOps, emptyState, lastPosition, newId, sorted, stamp, type Op, type State, type TaskRow } from '../coeur/schema';
import { lockMinutes, readSettings, setting, type Settings } from '../coeur/settings';
import { listName } from '../coeur/actions';
import { linkOf } from '../coeur/notes';
import { NO_SOUND, OWN, ownSound, SOUNDS, soundOf, soundType } from '../coeur/sons';
import { ME } from '../coeur/identite';
import { clock, langOf, low } from '../langues/langue';
import { weight } from '../interface/poids';
import type { Cloud } from '../coeur/nuage';
import { Early, type Paper } from './avant';
import type { Key } from './chiffre';
import { convertBase } from './conversion';
import { Db } from './db';
import { Files, MAX_PICK, safeName, sweep, ZONE } from './files';
import { doNotDisturb, playFile, windowsSound } from './sons';
import { plainXml, reminderXml, tagOf } from './toast';
import { Vault } from './session';
import { Updates } from './updates';
import { verify } from './verification';
import { Lock, type Guard } from './verrou';

/** Une minute, plus courte dans certains essais. */
const MINUTE = (!app.isPackaged && Number(process.env.TODOMANA_MINUTE)) || 60_000;
const ORIGIN = 'app://todomana', NEW_PIN = '--nouveau-pense-bete', NEW_TASK = '--nouvelle-tache', AT_LOGON = '--demarrage', QUIT = '--quitter';
const win32 = process.platform === 'win32';
const asset = (name: string) => path.join(__dirname, 'images', name);

app.setAppUserModelId(ME.id);
// Windows passe par ce numéro pour rendre les clics sur les notifications. Fixe : sinon, Electron en inscrirait un nouveau dans le Registre à chaque lancement.
if (win32) app.setToastActivatorCLSID(ME.toast);
// Tous les pense-bêtes partagent les mêmes processus : sans cela, chacun prendrait une centaine de Mo.
app.commandLine.appendSwitch('renderer-process-limit', '2');
// Les fenêtres n'ont aucune connexion à Internet, le cloud passe par src/coeur/nuage.ts : ni composants de Chromium, ni dictionnaires à télécharger.
// La page du captcha essaie WebRTC : Chromium écoute alors le réseau local (mDNS, port 5353), et le pare-feu de Windows demande un administrateur. Rien ici n'en a besoin.
app.commandLine.appendSwitch('disable-features', 'WebRtcHideLocalIpsWithMdns');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-background-networking');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

/** Clé des données de ce PC, ou rien quand elles ne sont pas chiffrées. */
let key: Key | null = null, early: Early;
/** Quand les données sont chiffrées, « db » et « files » n'existent qu'une fois le code donné : voir « enter ». */
let db: Db, files: Files, state: State, opts: Settings, updates: Updates | undefined, cloud: Cloud | undefined, lock: Lock;
/** noInstall : un installateur ou l'arrêt de Windows ferme l'application, aucune mise à jour ne doit partir. */
let ready = false, noInstall = false, justUpdated = process.argv.includes('--updated');
let mainWin: BrowserWindow | null = null, picker: BrowserWindow | null = null, codeWin: BrowserWindow | null = null, trayWin: BrowserWindow | null = null, quickWin: BrowserWindow | null = null, tray: Tray | null = null, quitting = false;
const pinWins = new Map<string, BrowserWindow>();
/** Notes ouvertes dans leur propre fenêtre. */
const noteWins = new Map<string, BrowserWindow>();
/** Sinon, fermer la fenêtre principale quitte Todo Mana. Une note encore ouverte dans sa fenêtre le retient jusqu'à ce qu'on la ferme. */
const stays = () => opts.keepOpen || noteWins.size > 0;

// « --quitter » : l'installateur s'en sert pour fermer proprement l'application avant une mise à jour ou une désinstallation.
if (!app.requestSingleInstanceLock() || process.argv.includes(QUIT)) app.quit();
else {
  app.on('second-instance', (_e, argv) => { if (argv.includes(QUIT)) { noInstall = true; app.quit(); return; } if (!ready) return; if (argv.includes(NEW_PIN)) newPin(); else if (argv.includes(NEW_TASK)) openQuick(); else if (!argv.includes(AT_LOGON)) showMain(); });
  app.on('before-quit', () => { quitting = true; updates?.beforeQuit(!noInstall); });
  app.on('browser-window-focus', () => setTimeout(watched)); app.on('browser-window-blur', () => setTimeout(watched));
  app.on('window-all-closed', () => { /* l'application décide elle-même quand se fermer, voir settle() */ });
  app.on('will-quit', (e) => {
    if (app.isReady()) globalShortcut.unregisterAll();
    // La copie du cloud se ferme d'abord, dans son propre processus ; trois secondes au plus, tout est déjà enregistré.
    if (cloud) { const c = cloud; cloud = undefined; if (c.running) { e.preventDefault(); void Promise.race([c.stop(), new Promise((ok) => setTimeout(ok, 3000))]).finally(() => app.quit()); return; } void c.stop(); }
    if (remembering) { clearTimeout(remembering); try { remember(); } catch { /* seulement des heures */ } }
    try { files?.hide(); } catch { /* reprises au prochain lancement */ }
    try { db?.close(); } catch { /* déjà fermée */ }
  });
  // Dès la création de chaque session : sinon, Chromium va chercher un dictionnaire français chez Google.
  app.on('session-created', (s) => { s.setSpellCheckerDictionaryDownloadURL('https://127.0.0.1:9/'); s.setSpellCheckerLanguages([]); s.setSpellCheckerEnabled(false); });
  app.on('web-contents-created', (_e, wc) => {
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-navigate', (e) => e.preventDefault());
    // Passer la souris au-dessus sans s'en servir ne compte pas comme un travail.
    wc.on('input-event', (_ev, i) => { if (/^(rawKeyDown|keyDown|char|mouseDown|mouseWheel|gestureScrollBegin|gestureTap|touchStart|pointerDown)$/.test(i.type) || wc.isFocused() && i.type === 'mouseMove') busy(); });
    wc.on('context-menu', (_ev, p) => {
      // Le menu s'affiche dans la page, au style de l'application (src/interface/EditMenu.tsx).
      const f = p.editFlags, can = p.isEditable ? { undo: f.canUndo, cut: f.canCut, copy: f.canCopy, paste: f.canPaste, selectAll: f.canSelectAll } : p.selectionText ? { copy: true } : null;
      if (can) wc.send('edit-menu', { x: p.x, y: p.y, can } satisfies EditMenu);
    });
  });
  const data = app.getPath('userData');
  void app.whenReady().then(() => start(data)).catch((e: unknown) => cannotOpen(data, e));
}

/** Windows s'éteint, redémarre ou ferme la session : « will-quit » ne viendra pas, et il reste quelques secondes. Un programme qui tient encore une copie la laisse à « sweep ». */
/** Une fenêtre de Todo Mana est devant, la principale est seulement affichée, ou personne ne regarde : la synchronisation règle sa connexion là-dessus. */
function watched(): void { cloud?.attend(BrowserWindow.getFocusedWindow() ? 'near' : mainWin && !mainWin.isDestroyed() && mainWin.isVisible() && !mainWin.isMinimized() ? 'seen' : 'none'); }
function windowsEnds(): void { quitting = noInstall = true; try { files?.hide(); } catch { /* au prochain lancement */ } }

async function start(data: string): Promise<void> {
  Menu.setApplicationMenu(null);
  try {
    fs.mkdirSync(data, { recursive: true });
    guard = await windowsGuard(); const lockFile = path.join(data, 'cle-des-donnees.json');
    early = await new Early(path.join(data, 'avant-le-code.json'), guard).read();
    lock = new Lock(lockFile, guard);
    // Avant la 0.4.8.1, sans l'icône, c'étaient les pense-bêtes du bureau qui gardaient Todo Mana ouvert.
    if (lock.sealed) { state = emptyState(); opts = { ...readSettings(state), keepOpen: early.face.tray !== false || early.pins, ...early.face }; sweep(path.join(data, 'fichiers'), path.join(data, 'ouverts')); }
    else { openData(data); opts = readSettings(state); lock = new Lock(lockFile, guard, db.get('verrou')); lock.onCount = (old) => { if (old) db.put('verrou', old); }; }
  } catch (e) { cannotOpen(data, e); return; }
  session.defaultSession.setPermissionRequestHandler((_wc, _p, done) => done(false));
  session.defaultSession.webRequest.onBeforeRequest((d, done) => done({ cancel: !/^(app|data|blob|devtools):/.test(d.url) }));
  protocol.handle('app', serve);
  nativeTheme.themeSource = themeOf(opts.theme);
  nativeTheme.on('updated', paintTitleBar);
  screen.on('display-removed', () => { for (const [id, w] of pinWins) if (!onScreen(w.getBounds())) { const p = papers().find((v) => v.id === id); if (p) w.setBounds(place(p)); } });
  listen();
  if (db) { began = true; enter(); }
  else {
    // Données chiffrées : avant le code, seulement l'icône près de l'horloge, l'écran verrouillé, des pense-bêtes sans leur contenu, et des rappels sans leur texte.
    settle();
    const knock = () => { if (db) return; const due = early.rang(isoMinute()); if (due.length && opts.notify) alarm(due.length > 1 ? `${due.length} rappels` : 'Rappel', due.length > 1 ? 'Ouvrez Todo Mana et donnez votre code pour les lire.' : 'Ouvrez Todo Mana et donnez votre code pour le lire.', () => showMain()); };
    knock(); const t = setInterval(() => { if (db) clearInterval(t); else knock(); }, 10_000); powerMonitor.on('resume', knock);
  }
  ready = true;
  if (process.argv.includes(NEW_PIN)) newPin();
  else if (process.argv.includes(NEW_TASK)) openQuick();
  // Au démarrage de Windows, aucune fenêtre ne s'ouvre. Seule exception, juste après la mise à jour vers la 0.4.8.2 : des pense-bêtes attendent, et on ne sait pas encore où.
  else if (!process.argv.includes(AT_LOGON) || veiled() && !db && early.pins && !early.papers.length) showMain();
}
function cannotOpen(data: string, e: unknown): void {
  dialog.showErrorBox('Todo Mana ne peut pas ouvrir vos données', `Rien n’a été effacé. Vos données sont dans ce dossier :\n${data}\n\nDétail : ${(e as Error).message}`);
  quitting = true; app.exit(1);
}
let guard: Guard;
/** Ce que Windows chiffre pour la personne connectée. Un poste d'essai sans chiffrement garde le texte tel quel ; jamais l'application installée. */
async function windowsGuard(): Promise<Guard> {
  if (!app.isPackaged && (process.env.TODOMANA_COFFRE === 'perdu' || !(await safeStorage.isAsyncEncryptionAvailable().catch(() => false)))) {
    const mark = `essai:${process.env.TODOMANA_COFFRE ?? ''}:`;
    return { close: async (t) => Buffer.from(mark + t), open: async (b) => { const t = b.toString(); if (!t.startsWith(mark)) throw new Error('coffre'); return t.slice(mark.length); } };
  }
  return { close: (t) => safeStorage.encryptStringAsync(t), open: async (b) => (await safeStorage.decryptStringAsync(b)).result };
}

const BASES = ['cloud.db', 'todomana.db'];
/** Ouvre les données. Un chiffrement, ou un retour en clair, arrêté par une coupure se termine d'abord ici. */
function openData(data: string): void {
  key = lock.key; const shut = !!key && !lock.leaving;
  if (key) { for (const f of BASES) convertBase(path.join(data, f), shut ? null : key, shut ? key : null); new Vault(data, app.isPackaged, key).turn(shut ? key : null); }
  db = new Db(path.join(data, 'todomana.db'), shut ? key : null);
  state = db.load();
  files = new Files(path.join(data, 'fichiers'), path.join(data, 'ouverts'), key, shut);
}
/** Les données sont ouvertes : l'application commence vraiment. Une seule fois. */
function enter(): void {
  opts = readSettings(state);
  const newcomer = ![state.settings, state.tasks, state.notes, state.lists].some((t) => Object.keys(t).length);
  // Une nouvelle personne voit le tutoriel et l'essentiel des réglages. Une personne qui avait déjà Todo Mana garde tous les siens sous les yeux.
  if (newcomer) save('welcome', 'tutoriel');
  if (!state.settings.optionsView) save('optionsView', newcomer ? 'simple' : 'expert');
  // Arrivée de la 0.4.8.1 : l'icône ne décide plus si Todo Mana reste ouvert. Une personne déjà installée garde ce qui se passait chez elle.
  if (!state.settings.keepOpen) save('keepOpen', newcomer || opts.tray || wanted().length > 0);
  files.leftovers(state); housekeeping(); places();
  if (key) void finish();
  settle();
  startUpdates(newcomer);
  startCloud();
  answerOld();
  remind();
  setInterval(() => { remind(); files.gather(); autoTick(); }, 10_000);
  powerMonitor.on('resume', remind); powerMonitor.on('lock-screen', () => cloud?.attend('none')); powerMonitor.on('unlock-screen', watched);
  setInterval(idle, 2000); powerMonitor.on('resume', idle); powerMonitor.on('unlock-screen', idle);
}
/** Les fichiers joints suivent la base, un par un. Vrai quand tous ont suivi. */
async function finish(): Promise<boolean> {
  const done = !(await files.turn([...Object.values(state.files), ...binFiles(state)])).length;
  if (done && lock.leaving) { lock.drop(); early.clear(); key = null; files = new Files(path.join(app.getPath('userData'), 'fichiers'), path.join(app.getPath('userData'), 'ouverts')); }
  return done;
}
/** Chiffre les données avec « next », ou les remet en clair, pendant que l'application est ouverte. En cas d'échec, tout reste comme avant. */
async function reseal(next: Key | null): Promise<boolean> {
  const data = app.getPath('userData'), was = key, all = BASES.map((f) => path.join(data, f)), c = cloud;
  cloud = undefined; await c?.stop();
  files.hide(); db.close();
  try { for (const f of all) convertBase(f, was, next); new Vault(data, app.isPackaged, was).turn(next); }
  catch (e) {
    // Retour en arrière impossible : la clé reste, et le prochain lancement termine le travail.
    try { for (const f of all) convertBase(f, next, was); db = new Db(all[1]!, was); } catch (e2) { cannotOpen(data, e2); throw e2; }
    startCloud(); throw e;
  }
  key = next ?? was;
  db = new Db(all[1]!, next);
  files = new Files(path.join(data, 'fichiers'), path.join(data, 'ouverts'), key, !!next);
  const done = await finish(); startCloud(); return done;
}
/** Ce qu'il faudra savoir au prochain lancement, avant le code. */
let remembering: NodeJS.Timeout | undefined;
function remember(): void { remembering = undefined; if (db && lock.sealed && !lock.leaving) early.write(opts, opts.notify ? bells(state, isoDay()) : [], papers()); }

/** Identité de cet appareil, tirée au sort une fois. Le cloud lit la même. */
function thisDevice(): string { if (!db.get('device')) db.put('device', newId()); return db.get('device'); }
/** Une seule fois, à l'arrivée de la version gratuite : sans compte relié, tout fichier est « sur ce PC », images de fond comprises. Avec un compte, ils étaient déjà en ligne. */
function places(): void {
  if (db.get('places') === '2') return;
  const ops = db.linked ? [] : Object.values(state.files).filter((f) => !f.place).map((f): Op => ({ table: 'files', id: f.id, set: { place: thisDevice() } }));
  if (ops.length) { db.write(ops); state = applyOps(state, ops); }
  db.put('places', '2');
}
/** Une ligne quitte la Corbeille pour de bon : ses fichiers quittent aussi le disque, tout de suite. */
function shred(before: State, ops: Op[]): void {
  const gone = ops.filter((o) => o.table === 'bin' && !o.set).map((o) => before.bin[o.id]).filter((r) => !!r); if (!gone.length) return;
  const kept = new Set(binFiles(state).map((f) => f.id)); files.drop(binFiles({ ...emptyState(), bin: Object.fromEntries(gone.map((r) => [r.id, r])) }).filter((f) => !state.files[f.id] && !kept.has(f.id)));
}
/** Retire les images de fond remplacées et les fichiers dont la tâche ou la note a été supprimée, hors Corbeille. */
function housekeeping(): void {
  const used = new Set([...Object.values(state.lists).map((l) => l.background), ...Object.values(opts.backgrounds)].filter((b): b is string => !!b?.startsWith('image:')).map((b) => b.slice(6)));
  for (const f of Object.values(state.feedback)) if (f.file_id) used.add(f.file_id);
  for (const id of binImages(state)) used.add(id);
  const old = Object.values(state.files).filter((f) => (isJoined(f) ? !ownerOf(state, f) : f.kind !== 'sound' && !used.has(f.id) && !db.linked));
  if (old.length) { const ops = old.map((f): Op => ({ table: 'files', id: f.id, set: null })); db.write(ops); state = applyOps(state, ops); }
  try { files.clean(state, binFiles(state).map((f) => f.id)); } catch { /* un fichier ouvert ailleurs sera retiré la prochaine fois */ }
}

// ---------------------------------------------------------------- code à l'ouverture

/** La fenêtre principale attend le code : au lancement, quand on verrouille, et quand on la rouvre après l'avoir fermée, si la personne l'a choisi. */
let barred = false, after: Go | undefined, pinAfter = false, quickAfter = false, saying = '', began = false;
/** Rien ne doit se lire à l'écran, et les pense-bêtes cachent leur contenu : le code n'a pas encore été donné depuis le lancement, ou depuis « lockNow ». */
const veiled = () => !lock.opened;
/** Une fenêtre qui attend le code ne reçoit aucune donnée, et ses demandes sont refusées. */
const shutFor = (wc: Electron.WebContents) => !!lock.kind && (wc === mainWin?.webContents ? barred : veiled());
const lockStatus = (wc: Electron.WebContents): LockStatus => (lock.kind ? { kind: lock.kind, shut: shutFor(wc), sealed: lock.sealed && !lock.leaving, offer: lock.offer && wc === mainWin?.webContents && !barred, wait: lock.wait } : NO_LOCK);
/** Envoie à toutes les fenêtres ouvertes, sauf celles qui attendent le code. */
function tell(channel: string, value: unknown): void { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed() && !shutFor(w.webContents)) w.webContents.send(channel, value); }
const mainUrl = (to?: Go) => `${ORIGIN}/index.html?${new URLSearchParams({ role: 'main', lang: LOCALE, ...(to?.view ? { view: to.view } : {}), ...(to?.task ? { task: to.task } : {}) })}`;
/** La fenêtre vient d'être fermée : elle oublie les données, et le code sera demandé à la prochaine ouverture. On laisse d'abord partir ce qui s'écrivait. */
function bar(w: BrowserWindow): void { if (lock.kind && (opts.lockOnClose || barred)) setTimeout(() => { if (quitting || w.isDestroyed() || w.isVisible()) return; barred = true; lock.forget(); files.lock(); void w.loadURL(mainUrl()); }, 400); }
/** Verrouille tout de suite, par le cadenas ou faute d'activité : les notes ouvertes se ferment, les pense-bêtes restent à leur place sans leur contenu (2026-12-31). La clé des données reste en mémoire, pour les rappels et la synchronisation. */
function lockNow(): void {
  if (!lock.kind || veiled()) return;
  lock.opened = false; lock.forget(); barred = true; after = undefined;
  picker?.destroy(); trayWin?.destroy(); quickWin?.destroy(); for (const w of [...noteWins.values()]) w.destroy();
  if (mainWin && !mainWin.isDestroyed()) void mainWin.loadURL(mainUrl());
  settle(); files.lock();
}
/** Dernier geste dans une fenêtre de Todo Mana, pense-bêtes compris. L'heure du PC continue pendant la veille : au réveil, les minutes sont passées. */
let lastUse = Date.now();
const busy = () => { lastUse = Date.now(); };
function idle(): void {
  const now = Date.now(); if (lastUse > now) lastUse = now; // horloge reculée
  if (opts.lockIdle && now - lastUse >= lockMinutes(opts.lockMinutes) * MINUTE) lockNow();
}
/** Le code est bon, donné dans la fenêtre principale ou depuis un pense-bête : tout se déverrouille. Les fenêtres se rechargent avec les données. */
function unbar(to: Go | undefined = after): void {
  if (!db) { const data = app.getPath('userData'); try { openData(data); } catch (e) { cannotOpen(data, e); return; } }
  barred = false; lock.opened = true; after = undefined; busy();
  if (!began) { began = true; enter(); }
  if (mainWin && !mainWin.isDestroyed()) void mainWin.loadURL(mainUrl(to));
  settle(); if (pinAfter) { pinAfter = false; newPin(); } if (quickAfter) { quickAfter = false; openQuick(); }
  // La réponse part d'abord vers la petite fenêtre du code.
  const c = codeWin; if (c) setTimeout(() => { if (!c.isDestroyed()) c.destroy(); }, 50);
}

// ---------------------------------------------------------------- données

/** « remote » : changements reçus d'un autre appareil, déjà datés, à ne pas renvoyer. */
function commit(ops: Op[], from?: Electron.WebContents, remote = false, late = false): void {
  if (!ops.length || !db) return; // rien ne s'enregistre avant le code
  // Un rappel réglé dans le passé ne sonne pas : cela évite aussi une alerte pendant qu'on tape une date. « late » : celui d'une tâche qui revient sonne quand même.
  const now = isoMinute(), count = ops.length;
  const all: Op[] = [...ops, ...ops.flatMap((o): Op[] => (!late && o.table === 'tasks' && o.set?.reminder && o.set.reminder <= now ? [{ table: 'reminded', id: o.id, set: { at: o.set.reminder } }] : [])),
    // Tâche terminée ou rappel changé : la notification ne revient plus.
    ...ops.flatMap((o): Op[] => (o.table === 'tasks' && (o.set?.done || o.set?.reminder !== undefined) ? ringStop(state, o.id) : []))];
  ops = remote ? all : stamp(state, all);
  db.write(ops, !remote);
  const before = state; state = applyOps(state, ops); shred(before, ops);
  // La fenêtre d'où vient la modification la connaît déjà, mais pas ce qui a été ajouté ici.
  const added = ops.slice(count);
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed() && !shutFor(w.webContents)) { const news = w.webContents === from ? added : ops; if (news.length) w.webContents.send('change', news); }
  hush(ops);
  if (ops.some((o) => o.table === 'settings')) opts = readSettings(state);
  if (lock.sealed && !remembering && ops.some((o) => /^(settings|tasks|alarms|reminded|pins|pin_windows)$/.test(o.table))) remembering = setTimeout(remember, 1500);
  if (ops.some((o) => o.table === 'settings' || o.table === 'pins' || o.table === 'pin_windows')) settle();
  if (ops.some((o) => o.table === 'notes' && !o.set || o.table === 'settings')) for (const [id, w] of noteWins) if (!state.notes[id] || !opts.useNotes) w.close();
  if (opts.updates === 'auto' && ops.some((o) => o.table === 'settings' && o.id === 'updates')) void updates?.download();
  if (!remote) cloud?.changed(ops);
}
const save = <K extends keyof Settings>(k: K, v: Settings[K]) => commit([setting(k, v)]);

let jump: boolean | null = null;
/** Pense-bêtes à montrer sur le bureau. « shown » ne change pas quand la fonction est éteinte : chacun reprend sa place quand on la rallume. */
const wanted = () => Object.values(state.pins).filter((p) => state.pin_windows[p.id]?.shown && pinOn(opts, p));
/** Les mêmes, sans leur contenu : tout ce qu'il faut pour les poser, même avant le code. */
const papers = (): Paper[] => (db ? wanted().map(({ id, color }): Paper => { const { x, y, w, h, top } = state.pin_windows[id]!; return { id, x, y, w, h, top, color }; }) : early.papers);
const paint = (p: Paper) => (isHex(p.color) ? p.color : '#FFD94A');
/** Pense-bêtes dont la fenêtre est verrouillée. Elle ne reçoit que la couleur du papier, et se recharge quand le code est donné. */
const masked = new Set<string>();
/** Déplacés avant le code : leur place s'enregistre dès que les données sont ouvertes. */
const shifted = new Set<string>();
function loadPin(w: BrowserWindow, p: Paper): void {
  const hid = !!lock.kind && veiled(); if (hid) masked.add(p.id); else masked.delete(p.id);
  void w.loadURL(`${ORIGIN}/index.html?${new URLSearchParams({ role: 'pin', lang: LOCALE, id: p.id, ...(hid ? { paper: paint(p) } : {}) })}`);
}
/** Met le bureau, l'icône et Windows en accord avec les données. */
function settle(): void {
  const want = new Map(papers().map((p) => [p.id, p])), hid = !!lock.kind && veiled();
  for (const [id, w] of pinWins) if (!want.has(id)) { pinWins.delete(id); masked.delete(id); shifted.delete(id); w.destroy(); }
  for (const [id, p] of want) {
    const w = pinWins.get(id);
    if (!w) openPin(p);
    else { if (w.isAlwaysOnTop() !== p.top) w.setAlwaysOnTop(p.top); w.setBackgroundColor(paint(p)); if (masked.has(id) !== hid) loadPin(w, p); }
  }
  if (db && shifted.size) { const l = [...shifted]; shifted.clear(); for (const id of l) keepBox(id); }
  const src = themeOf(opts.theme);
  if (nativeTheme.themeSource !== src) nativeTheme.themeSource = src;
  if (opts.tray && !tray) { tray = new Tray(asset(win32 ? 'logo.ico' : 'logo-32.png')); tray.setToolTip(ME.name); tray.on('click', () => showMain()); if (win32) tray.on('right-click', openTray); }
  if (!opts.tray && tray) { tray.destroy(); tray = null; }
  if (!win32) tray?.setContextMenu(Menu.buildFromTemplate(trayItems()));
  // Clic droit sur l'icône de la barre des tâches.
  if (win32 && jump !== opts.usePins) {
    jump = opts.usePins; const item = (args: string, title: string, description: string) => ({ program: process.execPath, arguments: args, iconPath: process.execPath, iconIndex: 0, title, description });
    app.setUserTasks([item(NEW_TASK, 'Nouvelle tâche', 'Écrire une tâche dans une petite fenêtre'), ...(jump ? [item(NEW_PIN, 'Nouveau pense-bête', 'Poser un pense-bête sur le bureau')] : [])]);
  }
  bindQuick();
  if (win32 && app.isPackaged) {
    // Cherché par son nom : « openAtLogin » d'Electron regarde sous un autre nom et répond toujours non.
    const item = app.getLoginItemSettings().launchItems.find((i) => i.name === ME.name && i.scope === 'user'), here = item?.path.toLowerCase() === process.execPath.toLowerCase();
    // On n'écrit que s'il y a un changement, et sans rallumer ce que la personne a coupé dans le Gestionnaire des tâches.
    if (opts.startWithWindows ? !here : !!item) app.setLoginItemSettings({ openAtLogin: opts.startWithWindows, enabled: item?.enabled ?? true, args: [AT_LOGON], name: ME.name });
  }
  if (!stays() && mainWin && !mainWin.isVisible() && !mainWin.isMinimized()) app.quit();
}
function themeOf(t: Settings['theme']): 'light' | 'dark' | 'system' { return t === 'clair' ? 'light' : t === 'sombre' ? 'dark' : 'system'; }

if (!app.isPackaged) Object.assign(globalThis, { trayMenuForTests: () => Menu.buildFromTemplate(trayItems()), openTrayForTests: () => openTray(), quickForTests: { open: () => openQuick(), bound: () => bound } });
/** Menu de l'icône près de l'horloge. « id » : son dessin. Windows l'affiche dans une fenêtre au style de l'application ; ailleurs, c'est un menu du système. */
function trayItems(): MenuItemConstructorOptions[] {
  const shown = [...pinWins.keys()], pins = Object.values(state.pins).filter((p) => pinOn(opts, p)).map((p) => p.id);
  const u = updates?.status, news: MenuItemConstructorOptions[] = u?.phase === 'ready' || u?.phase === 'available' ? [{ id: 'news', label: `Mettre à jour vers la version ${u.version}`, click: () => showMain({ view: 'versions' }) }, { type: 'separator' }] : [];
  return [
    ...news,
    { id: 'done', label: `Ouvrir ${ME.name}`, click: () => showMain() },
    ...(veiled() ? [] : [{ id: 'plus', label: 'Nouvelle tâche', click: openQuick }]),
    ...(!opts.usePins || veiled() ? [] : [{ id: 'pin', label: 'Nouveau pense-bête', click: newPin }, shown.length
      ? { id: 'deskOff', label: 'Masquer les pense-bêtes', click: () => commit([setting('hiddenPins', shown), ...shown.map((id): Op => ({ table: 'pin_windows', id, set: { shown: false } }))]) }
      : { id: 'deskOn', label: 'Afficher les pense-bêtes', enabled: pins.length > 0, click: () => { const back = opts.hiddenPins.filter((id) => pins.includes(id)); commit((back.length ? back : pins).map((id): Op => ({ table: 'pin_windows', id, set: { shown: true } }))); } }]),
    ...(veiled() ? [] : [{ id: 'set', label: 'Paramètres', click: () => showMain({ view: 'settings' }) }]),
    { type: 'separator' },
    { id: 'off', label: 'Quitter', click: () => app.quit() },
  ];
}

// ---------------------------------------------------------------- fenêtres

const web = { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, devTools: !app.isPackaged };
const barColors = () => (nativeTheme.shouldUseDarkColors ? { color: '#1C1A28', symbolColor: '#F4F2FB', height: 41 } : { color: '#FBFAFD', symbolColor: '#1E1A36', height: 41 });
function paintTitleBar(): void { for (const w of [mainWin, ...noteWins.values()]) if (w && !w.isDestroyed()) { try { w.setTitleBarOverlay(barColors()); } catch { /* seulement sous Windows */ } w.setBackgroundColor(barColors().color); } }

function showMain(to?: Go): void {
  if (!mainWin?.isVisible()) look(true);
  if (mainWin && !mainWin.isDestroyed()) {
    if (mainWin.isMinimized()) mainWin.restore();
    mainWin.show(); mainWin.focus();
    if (to) { if (barred) after = to; else mainWin.webContents.send('go', to); }
    return;
  }
  const b = opts.bounds, ok = b && b.x !== undefined && onScreen({ x: b.x, y: b.y!, width: b.width, height: b.height });
  const area = screen.getPrimaryDisplay().workAreaSize;
  mainWin = new BrowserWindow({
    width: Math.min(b?.width ?? 1180, area.width), height: Math.min(b?.height ?? 820, area.height), ...(ok ? { x: b.x, y: b.y } : {}), minWidth: 420, minHeight: 480, show: false, title: ME.name,
    icon: asset(win32 ? 'logo.ico' : 'logo-256.png'), backgroundColor: barColors().color, titleBarStyle: 'hidden', titleBarOverlay: barColors(), webPreferences: web,
  });
  mainWin.on('focus', () => cloud?.focused()); mainWin.on('show', watched); mainWin.on('minimize', watched);
  const w = mainWin; barred = !!lock.kind && veiled(); after = barred ? to : undefined;
  if (b?.max) w.maximize();
  w.once('ready-to-show', () => { w.show(); w.focus(); });
  w.on('close', (e) => {
    const { x, y, width, height } = w.getNormalBounds();
    if (JSON.stringify(opts.bounds) !== JSON.stringify({ x, y, width, height, max: w.isMaximized() })) save('bounds', { x, y, width, height, max: w.isMaximized() });
    if (quitting) return;
    if (!stays()) { quitting = true; setImmediate(() => app.quit()); return; }
    e.preventDefault(); w.hide(); bar(w); watched();
    if (opts.keepOpen && !opts.trayTip) { save('trayTip', true); notify('Todo Mana reste ouvert', tray ? 'Retrouvez-le près de l’horloge. Un clic droit sur son logo permet de le quitter.' : 'Pour revoir sa fenêtre, utilisez son raccourci.', () => showMain()); }
  });
  w.on('closed', () => { mainWin = null; });
  w.on('session-end', windowsEnds);
  void w.loadURL(mainUrl(barred ? undefined : to));
}

type Box = Electron.Rectangle;
/** Vrai si la barre du haut de la fenêtre reste attrapable sur un écran. */
function onScreen(r: Box): boolean { return screen.getAllDisplays().some(({ workArea: a }) => r.x + r.width > a.x + 60 && r.x < a.x + a.width - 60 && r.y >= a.y - 10 && r.y < a.y + a.height - 40); }
function place(p: Paper): Box {
  const size = { width: Math.round(p.w), height: Math.round(p.h) };
  if (p.x !== null && p.y !== null) { const r = { x: Math.round(p.x), y: Math.round(p.y), ...size }; if (onScreen(r)) return r; }
  const a = screen.getPrimaryDisplay().workArea, taken = [...pinWins.values()].map((w) => w.getBounds());
  for (let n = 0; n < 40; n++) {
    const r = { x: a.x + a.width - size.width - 28 - (n % 8) * 26 - Math.floor(n / 8) * 60, y: a.y + 28 + (n % 8) * 44, ...size };
    if (!taken.some((t) => Math.abs(t.x - r.x) < 20 && Math.abs(t.y - r.y) < 30)) return r;
  }
  return { x: a.x + 60, y: a.y + 60, ...size };
}
/** Garde la place et la taille d'un pense-bête, comme la personne vient de les laisser. */
function keepBox(id: string): void {
  const w = pinWins.get(id); if (!w || w.isDestroyed()) return;
  if (!db) { shifted.add(id); return; }
  const b = w.getBounds(), o = state.pin_windows[id]; if (o && (o.x !== b.x || o.y !== b.y || o.w !== b.width || o.h !== b.height)) commit([{ table: 'pin_windows', id, set: { x: b.x, y: b.y, w: b.width, h: b.height } }]);
}
function openPin(p: Paper): void {
  const { id } = p, w = new BrowserWindow({
    ...place(p), minWidth: 200, minHeight: 130, frame: false, show: false, skipTaskbar: true, alwaysOnTop: p.top, maximizable: false, minimizable: false, fullscreenable: false,
    title: 'Pense-bête', icon: asset(win32 ? 'logo.ico' : 'logo-256.png'), backgroundColor: paint(p), webPreferences: web,
  });
  pinWins.set(id, w);
  let t: NodeJS.Timeout | undefined;
  const moved = () => { busy(); clearTimeout(t); t = setTimeout(() => keepBox(id), 400); };
  w.once('ready-to-show', () => { if (!w.isDestroyed()) { if (fresh === id) { fresh = null; w.show(); w.focus(); } else w.showInactive(); w.on('move', moved); w.on('resize', moved); } });
  // Alt+F4 sur un pense-bête le retire du bureau, comme son bouton. Verrouillé, il reste. On attend un peu avant de l'enregistrer :
  // si c'est Windows qui ferme tout le programme, le pense-bête doit revenir au prochain démarrage.
  w.on('close', (e) => { if (quitting || pinWins.get(id) !== w) return; e.preventDefault(); if (veiled()) return; w.hide(); setTimeout(() => { if (!quitting && pinWins.get(id) === w) commit([{ table: 'pin_windows', id, set: { shown: false } }]); }, 1500); });
  w.on('session-end', windowsEnds);
  loadPin(w, p);
}
/** Une note dans sa propre fenêtre, avec le même éditeur. Son titre vient de la page. Comme un pense-bête, elle reste ouverte quand on ferme la fenêtre principale. */
function openNote(id: string): void {
  const old = noteWins.get(id); if (old) { if (old.isMinimized()) old.restore(); old.show(); old.focus(); return; }
  if (!state.notes[id] || !opts.useNotes) return;
  const a = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea, width = Math.min(680, a.width), height = Math.min(720, a.height), n = noteWins.size % 8;
  const w = new BrowserWindow({
    x: Math.round(a.x + Math.min((a.width - width) / 2 + n * 28, a.width - width)), y: Math.round(a.y + Math.min((a.height - height) / 2 + n * 28, a.height - height)), width, height, minWidth: 360, minHeight: 340, show: false, title: 'Note',
    icon: asset(win32 ? 'logo.ico' : 'logo-256.png'), backgroundColor: barColors().color, titleBarStyle: 'hidden', titleBarOverlay: barColors(), webPreferences: web,
  });
  noteWins.set(id, w);
  w.once('ready-to-show', () => { if (!w.isDestroyed()) { w.show(); w.focus(); } });
  w.on('closed', () => { noteWins.delete(id); if (!quitting) settle(); });
  w.on('session-end', windowsEnds);
  void w.loadURL(`${ORIGIN}/index.html?role=note&lang=${LOCALE}&id=${encodeURIComponent(id)}`);
}
let fresh: string | null = null;
function newPin(): void {
  if (!opts.usePins) { showMain(); return; } // un ancien raccourci, la fonction est éteinte
  if (veiled()) { pinAfter = true; showMain(); return; }
  const { id, ops } = addPin(state, { color: nextPaper(sorted(state.pins).at(-1)?.color) }, opts.pinsOnTop);
  fresh = id; commit(ops);
}
function openPicker(id: string): void {
  const owner = pinWins.get(id);
  if (!owner) return;
  picker?.destroy();
  const b = owner.getBounds(), a = screen.getDisplayMatching(b).workArea, W = 268, H = 376;
  const x = b.x - W - 10 >= a.x ? b.x - W - 10 : Math.min(b.x + b.width + 10, a.x + a.width - W);
  const w = (picker = new BrowserWindow({ x, y: Math.max(a.y, Math.min(b.y, a.y + a.height - H)), width: W, height: H, parent: owner, frame: false, resizable: false, show: false, skipTaskbar: true, alwaysOnTop: true, minimizable: false, maximizable: false, title: 'Couleur du pense-bête', backgroundColor: barColors().color, webPreferences: web }));
  w.once('ready-to-show', () => { w.show(); w.on('blur', () => { if (!w.isDestroyed()) w.close(); }); });
  w.on('closed', () => { if (picker === w) picker = null; });
  void w.loadURL(`${ORIGIN}/index.html?role=picker&lang=${LOCALE}&id=${encodeURIComponent(id)}`);
}

/** Le code, demandé par-dessus le pense-bête verrouillé où la personne vient de cliquer. Elle se ferme dès qu'on clique ailleurs. */
function openCode(id: string): void { const owner = pinWins.get(id); if (owner && masked.has(id)) askCode(owner.getBounds(), owner); }
const fit = (v: number, min: number, room: number) => Math.round(Math.max(min, Math.min(v, min + room)));
function askCode(b: Electron.Rectangle, owner?: BrowserWindow): void {
  codeWin?.destroy();
  const a = screen.getDisplayMatching(b).workArea, W = 316, H = 288;
  const w = (codeWin = new BrowserWindow({ x: fit(b.x + (b.width - W) / 2, a.x, a.width - W), y: fit(b.y + (b.height - H) / 2, a.y, a.height - H), width: W, height: H, ...(owner ? { parent: owner } : {}), frame: false, resizable: false, show: false, skipTaskbar: true, alwaysOnTop: true, minimizable: false, maximizable: false, fullscreenable: false, title: 'Todo Mana est verrouillé', backgroundColor: barColors().color, webPreferences: web }));
  w.once('ready-to-show', () => { if (w.isDestroyed()) return; w.show(); w.focus(); w.on('blur', () => { if (!w.isDestroyed()) w.close(); }); });
  // Fermée sans le code : ce qui l'attendait n'aura pas lieu. Avec le bon code, « unbar » est déjà passé.
  w.on('closed', () => { if (codeWin === w) { codeWin = null; quickAfter = false; } });
  void w.loadURL(`${ORIGIN}/index.html?role=code&lang=${LOCALE}`);
}

/** Raccourci de Windows accepté en ce moment ; vide si un autre programme l'a déjà pris, ou si la personne l'a éteint. */
let bound = '', held = false;
function bindQuick(): void {
  const want = opts.quickOn && !held && !quitting && isShortcut(opts.quickKeys) ? opts.quickKeys : ''; if (want === bound) return;
  if (bound) globalShortcut.unregister(bound); bound = '';
  if (want) try { if (globalShortcut.register(want, openQuick)) bound = want; } catch { /* refusé : « Raccourcis » le dit */ }
}
/** La petite fenêtre « Nouvelle tâche », en haut de l'écran où se trouve la souris. Verrouillé, Todo Mana demande d'abord le code. */
function openQuick(): void {
  if (quickWin && !quickWin.isDestroyed()) { quickWin.show(); quickWin.focus(); return; }
  const a = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea, W = Math.min(600, a.width), H = 164, at = { x: Math.round(a.x + (a.width - W) / 2), y: fit(a.y + a.height * 0.24, a.y, a.height - H), width: W, height: H };
  if (veiled()) { quickAfter = true; askCode(at); quickAfter = true; return; }
  const w = (quickWin = new BrowserWindow({ ...at, frame: false, resizable: false, show: false, skipTaskbar: true, alwaysOnTop: true, minimizable: false, maximizable: false, fullscreenable: false, title: 'Nouvelle tâche', icon: asset(win32 ? 'logo.ico' : 'logo-256.png'), backgroundColor: barColors().color, webPreferences: web }));
  w.once('ready-to-show', () => { if (!w.isDestroyed()) { w.show(); w.focus(); } });
  w.on('closed', () => { if (quickWin === w) quickWin = null; });
  void w.loadURL(`${ORIGIN}/index.html?role=quick&lang=${LOCALE}`);
}
/** Code oublié : le code de secours et le choix d'un nouveau code se passent dans la fenêtre principale. */
function codeLost(): void {
  codeWin?.destroy(); const old = mainWin; showMain();
  if (old) old.webContents.send('go', { view: 'lost' }); else void mainWin!.loadURL(mainUrl({ view: 'lost' }));
}

/** Au-dessus de la barre des tâches, près de la souris. La fenêtre se ferme dès qu'on clique ailleurs. */
let shownItems: MenuItemConstructorOptions[] = [];
function openTray(): void {
  trayWin?.destroy(); shownItems = trayItems();
  const at = screen.getCursorScreenPoint(), a = screen.getDisplayNearestPoint(at).workArea, W = 272, H = shownItems.reduce((n, i) => n + (i.type === 'separator' ? 11 : 38), 14);
  const w = (trayWin = new BrowserWindow({ x: Math.max(a.x, Math.min(at.x - 20, a.x + a.width - W - 6)), y: Math.max(a.y, Math.min(at.y - H, a.y + a.height - H - 6)), width: W, height: H, frame: false, resizable: false, show: false, skipTaskbar: true, alwaysOnTop: true, minimizable: false, maximizable: false, fullscreenable: false, title: 'Menu de Todo Mana', backgroundColor: barColors().color, webPreferences: web }));
  w.once('ready-to-show', () => { w.show(); w.focus(); w.on('blur', () => { if (!w.isDestroyed()) w.close(); }); });
  w.on('closed', () => { if (trayWin === w) trayWin = null; });
  void w.loadURL(`${ORIGIN}/index.html?role=tray&lang=${LOCALE}`);
}

// ---------------------------------------------------------------- rappels

const shownNotes = new Set<Notification>();
function notify(title: string, body: string, click: () => void, stay = false): void {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: win32 ? undefined : asset('logo-256.png'), ...(stay ? { timeoutType: 'never' as const } : {}) });
  shownNotes.add(n); // sans cette référence, le clic peut être perdu
  n.on('click', () => { shownNotes.delete(n); click(); });
  n.on('close', () => shownNotes.delete(n));
  n.show();
}
/** Le son choisi, tel que Windows le joue. Vide : aucun, ou le fichier de la personne, que Todo Mana joue lui-même avec « ownRing ». */
function chime(): string {
  const s = soundOf(state, opts.sound), own = ownSound(state, s);
  if (s === NO_SOUND || own && files.has(own)) return '';
  return (SOUNDS.find((x) => x.id === s) ?? SOUNDS[0]!).event;
}
/** Windows ne joue pas le fichier d'une personne dans une notification : Todo Mana le joue, sauf en mode « Ne pas déranger ». */
async function ownRing(): Promise<void> { const own = ownSound(state, opts.sound); if (own && files.has(own) && !(await doNotDisturb())) playFile(`${ORIGIN}/son/${encodeURIComponent(OWN + own.id)}`); }
/** Un rappel sans bouton : plusieurs à la fois, ou un texte caché. Un Windows qui refuserait ce format montre la notification ordinaire. */
function alarm(title: string, body: string, click: () => void): void {
  if (!Notification.isSupported()) return;
  if (!win32) notify(title, body, click, true);
  else {
    const n = new Notification({ title, body, toastXml: plainXml(title, body, chime()) }); shownNotes.add(n);
    n.on('click', () => { shownNotes.delete(n); click(); }); n.on('close', () => shownNotes.delete(n)); n.on('failed', () => { shownNotes.delete(n); notify(title, body, click, true); });
    n.show();
  }
  void ownRing();
}
/** Notification affichée pour chaque tâche. */
const ringing = new Map<string, Notification>();
/** Délais proposés par « Rappeler ». Windows en accepte cinq au plus : celui de la tâche d'abord, puis les plus courants. */
function waitsOf(id: string): number[] { return [...new Set([state.alarms[id]?.every || AGAIN, 2, 5, 10, 30, 60, ...WAITS])].slice(0, 5).sort((a, b) => a - b); }
function openTask(id: string): void { const t = state.tasks[id]; if (t) showMain({ view: 'l:' + t.list_id, task: id }); }
/** Réponse à une notification : l'action 0 est « Rappeler », dans le délai choisi ou au rythme de la tâche ; l'action 1 est « Arrêter ». */
function answer(id: string, action: number, choice: number): void {
  if (!state.tasks[id]) return;
  commit(action === 0 ? ringAgain(id, waitsOf(id)[choice] ?? (state.alarms[id]?.every || AGAIN)) : ringStop(state, id));
  ringing.get(id)?.close(); ringing.delete(id);
}
/** Rappel avec « Rappeler » et « Arrêter ». Un clic ailleurs ouvre la tâche. */
function ring(t: TaskRow): void {
  if (!Notification.isSupported()) return;
  const every = state.alarms[t.id]?.every ?? 0, waits = waitsOf(t.id), labels = waits.map((w) => 'Dans ' + span(w)), tag = t.id.slice(0, 64);
  const hid = veiled(), title = hid ? 'Rappel' : t.title, body = hid ? 'Ouvrez Todo Mana et donnez votre code pour le lire.' : `${t.reminder!.startsWith(isoDay()) ? `Rappel de ${clock(t.reminder!.slice(11))}` : `Rappel prévu ${low(dayLabel(t.reminder!, isoDay()))} à ${clock(t.reminder!.slice(11))}`}  ·  ${listName(state, t.list_id)}${every ? `\nSans réponse, il revient ${rhythm(every)}.` : ''}`;
  ringing.get(t.id)?.close(); // une seule par tâche, au lieu de les empiler
  const n = new Notification({ id: tag, title, body, timeoutType: 'never', actions: [{ type: 'selection', text: 'Rappeler', items: labels }, { type: 'button', text: 'Arrêter' }], ...(win32 ? { toastXml: reminderXml(tag, title, body, labels, waits.indexOf(every || AGAIN), chime()) } : { icon: asset('logo-256.png') }) });
  ringing.set(t.id, n);
  n.on('click', () => openTask(t.id));
  n.on('action', (e) => answer(t.id, e.actionIndex, e.selectionIndex));
  // Un Windows qui refuserait les boutons montre quand même le rappel ; il s'arrête alors depuis la tâche.
  n.on('failed', () => { if (ringing.get(t.id) === n) { ringing.delete(t.id); notify(title, body, () => openTask(t.id), true); } });
  n.show();
}
/** Réponse à un rappel resté à l'écran depuis un lancement précédent. Les autres passent par « ring ». */
function answerOld(): void {
  if (win32) Notification.handleActivation((d) => {
    const id = tagOf(d.arguments);
    if (ringing.has(id)) return;
    if (d.type === 'click') openTask(id); else if (d.type === 'action') answer(id, d.actionIndex ?? 1, Number(d.userInputs?.selection0 ?? -1));
  });
}
/** Retire de l'écran la notification d'une tâche supprimée, terminée, changée ou arrêtée. */
function hush(ops: Op[]): void {
  if (!ringing.size) return;
  for (const o of ops) if (o.table === 'tasks' ? !o.set || o.set.done || o.set.reminder !== undefined : o.table === 'alarms' && o.set?.next === null) { ringing.get(o.id)?.close(); ringing.delete(o.id); }
}
function remind(): void {
  commit(comeBack(state, isoDay()), undefined, false, true);
  commit(dated(state, isoDay()), undefined, false, true);
  commit(expired(state));
  const due = dueReminders(state, isoMinute());
  if (!due.length) return;
  commit(due.flatMap((t) => rang(state, t)));
  if (!opts.notify) return;
  if (due.length > 4) { alarm(`${due.length} rappels`, veiled() ? 'Ouvrez Todo Mana et donnez votre code pour les lire.' : due.slice(0, 3).map((t) => t.title).join(', ') + '…', () => showMain({ view: 'all' })); return; }
  for (const t of due) ring(t);
  void ownRing();
}

// ---------------------------------------------------------------- mises à jour

function startUpdates(newcomer: boolean): void {
  const version = shownVersion(app.getVersion());
  // Une nouvelle personne n'a pas besoin qu'on lui signale « du nouveau ».
  if (newcomer) save('seenVersion', version);
  let phase = '';
  updates = new Updates({
    auto: () => opts.updates === 'auto',
    checked: () => save('updateChecked', isoMinute()),
    installing: (v) => save('updateTried', v),
    changed: (u) => {
      tell('update', u);
      if (phase !== u.phase) { phase = u.phase; if (!win32) tray?.setContextMenu(Menu.buildFromTemplate(trayItems())); announce(u); }
    },
  });
  if (opts.updateTried) { if (compareVersions(version, opts.updateTried) < 0) { justUpdated = false; updates.installFailed(opts.updateTried); } save('updateTried', ''); }
  setTimeout(() => look(true), app.isPackaged ? 20_000 : 300);
  setInterval(() => look(false), 60_000);
}
/**
 * Recherche toute seule, au rythme choisi dans Paramètres et, si la personne le veut, à chaque ouverture. En mode manuel : toutes les 6 heures et à l'ouverture.
 * Une recherche qui échoue, par exemple hors ligne, est refaite au bout d'une demi-heure.
 * Une fois par jour ou par semaine : seulement à l'heure choisie. PC éteint ou en veille à cette heure-là : on attend la suivante, sans rattraper (2026-12-30).
 */
let looked = 0, next = { plan: '', at: 0 };
function look(opening: boolean): void {
  const auto = opts.updates === 'auto', now = Date.now(), ago = now - looked;
  if (auto && planned(opts.updateEvery)) {
    const plan = `${opts.updateEvery} ${opts.updateTime} ${opts.updateDay}`, due = plan === next.plan && now >= next.at && now < next.at + 5 * 60_000;
    if (due || plan !== next.plan || now >= next.at) next = { plan, at: nextLook(opts.updateEvery, opts.updateTime, opts.updateDay, new Date(now)).getTime() };
    if (due && updates) { looked = now; void updates.check(false); }
    return;
  }
  next.plan = '';
  if (!updates || (looked && ago >= 0 && ago < (opening ? 10 : 30) * 60_000)) return;
  if (!(opening && (!auto || opts.updateOnOpen)) && !timeToLook(opts.updateChecked, auto ? opts.updateEvery : 6)) return;
  looked = now; void updates.check(false);
}
/** Une seule notification par version, et seulement si la fenêtre, où un bandeau s'affiche, n'est pas visible. */
function announce(u: UpdateStatus): void {
  if (u.phase !== (opts.updates === 'auto' ? 'ready' : 'available') || opts.updateTold === u.version) return;
  save('updateTold', u.version);
  if (opts.notify && !(mainWin?.isVisible() && !mainWin.isMinimized())) notify(`Todo Mana ${u.version} est ${u.phase === 'ready' ? 'prête' : 'disponible'}`, u.phase === 'ready' ? 'Le téléchargement est terminé. Cliquez pour l’installer.' : 'Cliquez pour voir les nouveautés et faire la mise à jour.', () => showMain({ view: 'versions' }));
}

/** Une réponse du support, corrections exclues. Dans la fenêtre où travaille la personne, la marque près de « Options » suffit. */
function announceReplies(ops: Op[], before: State): void {
  const fresh = ops.filter((o) => o.table === 'feedback_replies' && o.set?.author === 'equipe' && o.set.read === false && !before.feedback_replies[o.id]).map((o) => state.feedback_replies[o.id]!).filter(Boolean), last = fresh.at(-1);
  if (last && opts.notify && !mainWin?.isFocused()) notify('Le support vous a répondu', veiled() ? 'Ouvrez Todo Mana et donnez votre code pour lire la réponse.' : last.text.length > 180 ? last.text.slice(0, 180) + '…' : last.text, () => showMain({ view: 'feedback', task: last.message_id }), true);
}

// ---------------------------------------------------------------- compte et synchronisation

/** Hors installation, les essais donnent leur propre adresse. */
const cloudConfig = (): CloudConfig => (!app.isPackaged && process.env.TODO_MANA_CLOUD ? (JSON.parse(process.env.TODO_MANA_CLOUD) as CloudConfig) : CLOUD);
function startCloud(): void {
  // Chargé après l'ouverture des fenêtres : une personne sans compte ne l'attend pas.
  void import('./compte').then(({ WindowsCloud: C }) => {
    if (cloud || quitting) return;
    const mine: Cloud = new C({
      config: cloudConfig(), folder: app.getPath('userData'), version: shownVersion(app.getVersion()), packaged: app.isPackaged, key: lock.leaving ? null : key,
      // Un chiffrement remplace la base et les fichiers en cours de route.
      get db() { return db; }, get files() { return files; },
      state: () => state,
      applyRemote: (ops) => { const seen = state; commit(ops, undefined, true); announceReplies(ops, seen); },
      commit: (ops) => commit(ops),
      safety: async () => { await keepCopy('Avant synchronisation'); },
      changed: (c) => { if (cloud === mine) tell('cloud', c); },
      verify: (page, site, asked) => verify(page, site, { ...(mainWin ? { parent: mainWin } : {}), icon: asset(win32 ? 'logo.ico' : 'logo-256.png'), dark: nativeTheme.shouldUseDarkColors, asked: asked && !!mainWin?.isVisible() && !mainWin.isMinimized() }),
    });
    cloud = mine; watched();
    tell('cloud', cloud.status);
    cloud.start();
  }).catch((e: unknown) => console.error(e));
}

/** Codes de secours de ce PC, le dernier d'abord. Ils ne se lisent que dans la base chiffrée. */
const rescues = (): string[] => { try { return JSON.parse(db.get('secours')) as string[]; } catch { return []; } };
/** « Documents » peut manquer ou refuser l'écriture alors que Windows l'annonce toujours : « Accès contrôlé aux dossiers » de Windows, qui répond « introuvable » et affiche une alerte à chaque essai (vu sur un vrai PC, 2027-01-01). Seul un vrai essai d'écriture le dit. Le dossier de la personne sert alors à sa place. */
const readable = (dir: string): boolean => { try { fs.readdirSync(dir); return !!dir; } catch { return false; } };
function writable(dir: string): boolean { const t = path.join(dir, `.${newId()}.partiel`); try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(t, ''); fs.rmSync(t); return true; } catch { return false; } }
const documents = (): string => { try { return app.getPath('documents'); } catch { return ''; } };
/** Dossiers refusés depuis l'ouverture : un seul essai, donc une seule alerte de Windows. */
const refused = new Set<string>();
const usable = (root: string): boolean => { if (refused.has(root)) return false; if (readable(root) && writable(root)) return true; refused.add(root); return false; };
/** Où proposer d'enregistrer un fichier. */
const near = (name: string): string => path.join(usable(documents()) ? documents() : app.getPath('home'), name);
/** Le dossier de Todo Mana, là où l'écriture marche. */
const ownFolder = (): string => near(ME.name);
/** Celui des copies automatiques : jamais dans « Documents », que Windows protège sur certains PC. */
const autoFolder = (): string => path.join(app.getPath('home'), ME.name, 'Sauvegardes automatiques');
/** Copie de sécurité dans Documents, avant un grand changement. Quand les données sont chiffrées, elle l'est aussi, avec le code de secours. */
async function keepCopy(why: string): Promise<string> {
  const dir = ownFolder(), file = path.join(dir, `${why} ${isoMinute().replace('T', ' ').replace(':', 'h')}.todomana`), bytes = writeFull(state, files.readAll(state)), word = lock.sealed ? rescues()[0] : '';
  fs.mkdirSync(dir, { recursive: true }); writeSafely(file, word ? await lockBackup(bytes, word) : bytes);
  return file;
}

/** La sauvegarde automatique. Une seule à la fois ; après un échec, on réessaie toutes les demi-heures et on ne prévient qu'une fois. */
const CALM = app.isPackaged ? MINUTE : Number(process.env.TODOMANA_CALME ?? MINUTE); // les essais n'attendent pas une minute
let copying: Promise<unknown> | null = null, dueSince = 0, retryAt = 0;
const autoHead = () => safeName(`${ME.name} ${os.hostname().split('.')[0]!.trim() || 'PC'}`);
/** Mots de passe choisis pour les copies, le dernier d'abord, chiffrés par Windows pour cette seule personne. Les précédents servent aux copies qui n'ont pas pu suivre, sur un disque débranché. */
async function autoWords(): Promise<string[]> { try { return JSON.parse(await guard.open(Buffer.from(db.get('motsCopies'), 'base64'))) as string[]; } catch { return []; } }
/** Ce qui protège les copies aujourd'hui : leur mot de passe, sinon le code de secours, sinon rien. Un mot de passe perdu par Windows arrête les copies : elles ne se font jamais en clair à l'insu de la personne. */
async function autoWord(): Promise<string> {
  if (!opts.autoLock) return lock.sealed ? rescues()[0] ?? '' : '';
  const word = (await autoWords())[0]; if (!word) throw Object.assign(new Error('MOT'), { code: 'MOT' }); return word;
}
/** Passe les copies déjà faites au mot de passe du moment. */
async function autoTurn(known: string[]): Promise<{ done: number; left: number }> {
  const dir = opts.autoFolder, next = await autoWord(), r = { done: 0, left: 0 }; let names: string[] = [];
  try { names = autoOwn(fs.readdirSync(dir), autoHead()); } catch { /* dossier absent : la prochaine copie le dira */ }
  for (const name of names) try {
    const file = path.join(dir, name), at = fs.statSync(file), bytes = await fs.promises.readFile(file); let plain: Uint8Array | string = isLocked(bytes) ? 'mot' : bytes;
    for (const w of known) { if (typeof plain !== 'string') break; plain = await openBackup(bytes, w); }
    if (typeof plain === 'string') { r.left++; continue; }
    writeSafely(file, next ? await lockBackup(plain, next) : plain); fs.utimesSync(file, at.atime, at.mtime); r.done++;
  } catch (e) { console.error(e); r.left++; }
  return r;
}
function autoCopy(): Promise<unknown> {
  return (copying ??= (async () => {
    await null; // un échec immédiat ne doit pas finir avant que « copying » soit posé
    const was = autoLast(opts), at = isoMinute(), name = autoName(autoHead(), at); let dir = opts.autoFolder;
    // « Documents » s'est fermé, ou l'était déjà avec la 0.5.1.1 : la copie se fait ailleurs plutôt que pas du tout.
    if (documents() && (dir + path.sep).startsWith(documents() + path.sep) && !(readable(documents()) && writable(dir))) save('autoFolder', (dir = autoFolder()));
    try {
      fs.mkdirSync(dir, { recursive: true });
      const word = await autoWord(), bytes = writeFull(state, files.readAll(state));
      writeSafely(path.join(dir, name), word ? await lockBackup(bytes, word) : bytes);
      save('autoLast', JSON.stringify({ at, file: name, problem: '' })); dueSince = 0;
      for (const old of autoOld(fs.readdirSync(dir), autoHead(), opts.autoKeep, opts.wipedAt)) try { fs.rmSync(path.join(dir, old)); } catch { /* ouverte ailleurs : la prochaine fois */ }
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code, problem = code === 'MOT' ? 'Windows ne peut plus lire le mot de passe de vos copies sur ce PC. Choisissez-le à nouveau.' : code === 'ENOSPC' ? 'Il n’y a plus assez de place sur ce disque.' : (code === 'ENOENT' ? !readable(path.parse(dir).root) : /^(ENODEV|ENXIO|EIO|ENOTDIR)$/.test(code ?? '')) ? 'Le dossier est introuvable. Le disque ou la clé USB est peut-être débranché.' : /^(ENOENT|EACCES|EPERM|EROFS)$/.test(code ?? '') ? 'Windows empêche Todo Mana d’écrire dans ce dossier, peut-être avec l’« Accès contrôlé aux dossiers ». Choisissez-en un autre.' : 'La copie n’a pas pu être écrite.';
      try { fs.rmSync(path.join(dir, name + '.partiel'), { force: true }); } catch { /* rien n'a été commencé */ }
      console.error(e); retryAt = Date.now() + 30 * MINUTE; save('autoLast', JSON.stringify({ ...was, problem }));
      if (!was.problem && opts.notify) notify('Sauvegarde automatique impossible', problem, () => showMain({ view: 'backup' }), true);
    } finally { copying = null; }
  })());
}
/** Quand la personne ne touche plus Todo Mana depuis une minute, ou au bout de dix minutes. */
function autoTick(): void {
  const now = Date.now(); if (quitting || !autoDue(opts, isoDay()) || !worthCopying(state)) { dueSince = 0; return; }
  dueSince ||= now; if (now >= retryAt && (now - lastUse >= CALM || now - dueSince >= 10 * MINUTE)) void autoCopy();
}

// ---------------------------------------------------------------- demandes de l'interface

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png' };
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
async function serve(req: Request): Promise<Response> {
  const url = new URL(req.url), root = path.join(__dirname, 'interface'), none = new Response('', { status: 404 });
  if (url.host !== 'todomana') return none;
  try {
    const img = /^\/image\/([\w-]+)$/.exec(url.pathname);
    if (img) { const f = state.files[img[1]!]; if (f?.kind !== 'image' || !/^image\/(png|jpeg|webp)$/.test(f.mime)) return none; if (!files.has(f) && !(await cloud?.awaitFile(f))) return none; return new Response(new Uint8Array(files.read(f)), { headers: { 'content-type': f.mime, 'cache-control': 'max-age=31536000, immutable' } }); }
    const son = /^\/son\/([\w:%-]+)$/.exec(url.pathname);
    if (son) {
      const id = decodeURIComponent(son[1]!), own = ownSound(state, id), one = SOUNDS.find((x) => x.id === id), b = own ? files.read(own) : one ? await windowsSound(one) : null, type = b && (own ? soundType(b) : 'audio/wav');
      return b && type ? new Response(new Uint8Array(b), { headers: { 'content-type': type, 'content-length': String(b.length) } }) : none;
    }
    const file = path.join(root, path.normalize(decodeURIComponent(url.pathname)));
    if (!file.startsWith(root + path.sep)) return none;
    return new Response(new Uint8Array(await fs.promises.readFile(file)), { headers: { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream', 'content-security-policy': CSP, 'x-content-type-options': 'nosniff' } });
  } catch { return none; }
}

/** Fichiers joints ouverts d'un clic. Tous les autres se montrent dans leur dossier : la liste de ceux qui peuvent lancer quelque chose n'est jamais complète. */
const PLAIN = /\.(png|jpe?g|webp|gif|bmp|avif|heic|tiff?|pdf|txt|md|csv|docx|xlsx|pptx|odt|ods|odp|rtf|mp3|wav|m4a|ogg|opus|flac|wma|mp4|m4v|mov|avi|mkv|webm|wmv)$/i;

/** Images que l'application sait ouvrir, et donc réduire. */
const PICTURE = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif'];

function listen(): void {
  /** Tout ce qu'une fenêtre peut demander avant le code. */
  const FREE = ['load', 'lock:open', 'code:ask', 'code:lost', 'edit', 'tray:items', 'tray:pick', 'language'];
  const known = (ch: string, e: IpcMainEvent | IpcMainInvokeEvent) => (e.senderFrame?.url.startsWith(ORIGIN + '/') ?? false) && (FREE.includes(ch) || !shutFor(e.sender) || lock.rescued && e.sender === mainWin?.webContents && /^lock:(set|confirm)$/.test(ch));
  const on = (ch: string, f: (e: IpcMainEvent, ...a: never[]) => void) => ipcMain.on(ch, (e, ...a) => { if (known(ch, e)) f(e, ...(a as never[])); });
  const handle = (ch: string, f: (e: IpcMainInvokeEvent, ...a: never[]) => unknown) => ipcMain.handle(ch, (e, ...a) => { if (!known(ch, e)) throw new Error('Refusé'); return f(e, ...(a as never[])); });
  const owner = (e: IpcMainInvokeEvent) => BrowserWindow.fromWebContents(e.sender)!;

  handle('load', (e): Start => {
    const l = lockStatus(e.sender), version = shownVersion(app.getVersion()), today = isoDay();
    // Avant le code : seulement les couleurs choisies par la personne.
    if (l.shut) return { state: applyOps(emptyState(), [setting('theme', opts.theme), setting('accent', opts.accent)]), userName: '', version, today, update: NO_UPDATE, cloud: atStart(cloudConfig()), updated: false, lock: l };
    const fresh = justUpdated && e.sender === mainWin?.webContents, say = e.sender === mainWin?.webContents ? saying : '';
    if (fresh) justUpdated = false;
    if (say) saying = '';
    return { lock: l, say, state, userName: userName(), version, today, update: updates?.status ?? NO_UPDATE, cloud: cloud?.status ?? { ...atStart(cloudConfig()), device: thisDevice() }, updated: fresh };
  });
  const kindOf = (k: unknown): LockKind => (k === 'pin' ? 'pin' : 'mot'), told = <T extends LockReply>(r: T): T => { if (r.ok) for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('lock', lockStatus(w.webContents)); return r; };
  handle('lock:open', async (e, code: unknown, rescue: unknown): Promise<LockReply> => {
    const small = !!codeWin && e.sender === codeWin.webContents; if (typeof code !== 'string' || code.length > 200 || !small && e.sender !== mainWin?.webContents || small && rescue) throw new Error('Refusé');
    const r = await lock.check(code, rescue === true);
    if (r.ok && !r.renew) unbar();
    return r;
  });
  const text = (x: unknown): x is string => typeof x === 'string' && x.length <= 200;
  handle('lock:set', (_e, old: unknown, kind: unknown, code: unknown) => (text(old) && text(code) ? lock.set(old, kindOf(kind), code) : undefined));
  handle('lock:renew', (_e, code: unknown) => (text(code) ? lock.renew(code) : undefined));
  on('lock:now', () => lockNow());
  on('code:ask', (_e, id: unknown) => { if (typeof id === 'string') openCode(id); });
  on('code:lost', () => { if (veiled()) codeLost(); });
  handle('lock:offer', () => lock.accept());
  on('lock:later', () => { lock.asked = true; });
  /** Le code de secours est retapé : c'est seulement là que le code est enregistré, et les données chiffrées. */
  handle('lock:confirm', async (_e, typed: unknown): Promise<LockReply | undefined> => {
    if (!text(typed)) return undefined;
    const rescue = lock.waiting, { encrypt, ...r } = lock.confirm(typed); if (!r.ok) return r;
    if (!db) try { openData(app.getPath('userData')); } catch (err) { cannotOpen(app.getPath('userData'), err); return r; }
    if (encrypt) try { await reseal(lock.key); db.put('verrou', ''); lock.settled(); }
    catch (err) { console.error(err); if (quitting) return undefined; lock.undo(); return { ok: false, problem: 'Vos données n’ont pas pu être chiffrées. Elles n’ont pas changé. Fermez les fichiers joints ouverts, puis réessayez.', wait: 0 }; }
    // Les anciens restent aussi dans la base, chiffrée : les copies de sécurité déjà faites se rouvrent toutes seules sur ce PC.
    db.put('secours', JSON.stringify([rescue, ...rescues()].slice(0, 20)));
    if (barred) { saying = 'Votre nouveau code est enregistré.'; unbar(); } remember();
    return told(r);
  });
  handle('lock:remove', async (_e, old: unknown): Promise<LockReply | undefined> => {
    if (!text(old)) return undefined;
    const r = await lock.check(old); if (!r.ok) return r;
    if (!lock.sealed) { db.put('verrou', ''); lock.drop(); return told(r); }
    lock.leave();
    try { if (!(await reseal(null))) return { ok: false, problem: 'Un fichier joint est utilisé par un autre programme. Fermez-le, puis relancez Todo Mana : le code sera retiré à ce moment-là.', wait: 0 }; }
    catch (err) { console.error(err); if (quitting) return undefined; lock.stay(); return { ok: false, problem: 'Le code n’a pas pu être retiré. Vos données n’ont pas changé. Réessayez.', wait: 0 }; }
    db.put('secours', ''); return told(r);
  });
  on('update:check', () => void updates?.check(true));
  on('update:download', () => void updates?.download());
  on('update:install', () => updates?.install());
  on('update:page', () => { if (updates?.page) void shell.openExternal(updates.page); });
  on('update:key-page', () => { if (updates?.keyPage) void shell.openExternal(updates.keyPage); });
  handle('update:key', (_e, key: unknown) => (typeof key === 'string' && updates ? updates.saveKey(key) : ''));
  const isMail = (v: unknown): v is string => typeof v === 'string' && v.length <= 254 && /^\S+@\S+\.\S+$/.test(v.trim()), BAD_MAIL = { ok: false, problem: 'Indiquez une adresse e-mail complète, comme nom@exemple.fr.' };
  handle('cloud:in', (_e, email: unknown, password: unknown, create: unknown) => {
    if (!isMail(email) || typeof password !== 'string') return BAD_MAIL;
    if (create && password.length < PASSWORD_MIN) return { ok: false, problem: `Choisissez un mot de passe d’au moins ${PASSWORD_MIN} caractères.` };
    return cloud?.signIn(email.trim(), password, !!create);
  });
  handle('cloud:code', (_e, code: unknown) => (typeof code === 'string' ? cloud?.signCode(code) : undefined));
  handle('cloud:password', (_e, old: unknown, next: unknown) => (typeof old === 'string' && typeof next === 'string' ? cloud?.changePassword(old, next) : undefined));
  handle('cloud:2-start', () => cloud?.twoStepStart());
  handle('cloud:2-confirm', (_e, factor: unknown, code: unknown) => (typeof factor === 'string' && typeof code === 'string' ? cloud?.twoStepConfirm(factor, code) : undefined));
  handle('cloud:2-rescue', (_e, code: unknown) => (code === null || typeof code === 'string' ? cloud?.twoStepRescue(code) : undefined));
  handle('cloud:rescue', (_e, code: unknown) => (typeof code === 'string' ? cloud?.signRescue(code) : undefined));
  handle('cloud:2-off', (_e, code: unknown) => (typeof code === 'string' ? cloud?.twoStepOff(code) : undefined));
  handle('cloud:out', async (_e, erase: unknown, sure: unknown) => {
    const r = await cloud?.signOut(erase === true, sure === true);
    // Les fichiers effacés quittent le disque tout de suite, sans attendre le prochain lancement, et la base n'en garde aucun reste.
    if (r?.ok && erase === true) { save('wipedAt', isoMinute()); housekeeping(); db.purge(); }
    return r;
  });
  handle('cloud:forgot', (_e, email: unknown) => (isMail(email) ? cloud?.forgot(email) : BAD_MAIL));
  handle('cloud:reset', (_e, email: unknown, code: unknown, next: unknown, phone: unknown) => (!isMail(email) ? BAD_MAIL : typeof code === 'string' && typeof next === 'string' ? cloud?.resetPassword(email, code, next, typeof phone === 'string' ? phone : '') : undefined));
  handle('cloud:delete', (_e, password: unknown, phone: unknown) => (typeof password === 'string' ? cloud?.deleteAccount(password, typeof phone === 'string' ? phone : '') : undefined));
  handle('cloud:online', (_e, what: unknown, on: unknown) => ((what === 'data' || what === 'files') && typeof on === 'boolean' ? cloud?.setOnline(what, on) : undefined));
  handle('cloud:key', (_e, key: unknown) => (typeof key === 'string' && key.length <= 100 ? cloud?.redeem(key) : undefined));
  on('cloud:check', () => void cloud?.refresh());
  on('cloud:devices', () => void cloud?.loadDevices());
  on('support:look', (_e, send: unknown) => void (send === true ? cloud?.sendSupport(true) : cloud?.lookSupport()));
  handle('cloud:rename', (_e, id: unknown, name: unknown) => (typeof id === 'string' && typeof name === 'string' && name.trim() ? cloud?.renameDevice(id, name) : { ok: false, problem: 'Donnez un nom à cet appareil.' }));
  handle('cloud:remove', (_e, id: unknown) => (typeof id === 'string' ? cloud?.removeDevice(id) : undefined));
  handle('cloud:others', () => cloud?.removeOthers());
  on('apply', (e, ops: unknown) => {
    try { checkOps(ops); commit(ops, e.sender); }
    catch (err) {
      dialog.showErrorBox('Modification non enregistrée', `Todo Mana n’a pas pu enregistrer votre dernière modification.\n\nDétail : ${(err as Error).message}`);
      e.sender.reload(); // l'écran repart de ce qui est vraiment enregistré
    }
  });
  on('pin:flash', (_e, id: string) => { const w = pinWins.get(id); if (!w) return; const go = () => { w.moveTop(); w.webContents.send('flash'); }; if (w.webContents.isLoading()) w.webContents.once('did-finish-load', go); else go(); });
  on('pin:nudge', (_e, id: string, dx: number, dy: number) => { const w = pinWins.get(id); if (!w) return; const b = w.getBounds(), r = { ...b, x: b.x + Math.round(dx), y: b.y + Math.round(dy) }; if (onScreen(r)) w.setBounds(r); });
  on('note:open', (_e, id: unknown) => { if (typeof id === 'string') openNote(id); });
  on('licences', () => void shell.openPath(app.isPackaged ? path.join(path.dirname(app.getPath('exe')), 'LICENCES.txt') : path.join(__dirname, 'LICENCES.txt')));
  on('link:open', (_e, url: unknown) => { const u = typeof url === 'string' ? linkOf(url) : ''; if (u) void shell.openExternal(u).catch(() => { /* aucun programme pour l'ouvrir */ }); });
  on('language', (_e, l: unknown) => {
    const to = typeof l === 'string' && langOf(l); if (!to) return;
    try { keepLang(to); } catch { return; }
    // Pas de mise à jour à cette fermeture : l'installateur et la nouvelle ouverture se gêneraient.
    noInstall = true; app.relaunch({ args: process.argv.slice(1).filter((a) => ![AT_LOGON, NEW_PIN, NEW_TASK, '--updated'].includes(a)) }); app.quit();
  });
  on('main:open', (_e, view: unknown) => { if (typeof view === 'string') showMain({ view }); });
  on('quick:close', () => quickWin?.close());
  on('quick:hold', (e, on: unknown) => { held = on === true; if (held) e.sender.once('destroyed', () => { held = false; bindQuick(); }); bindQuick(); });
  handle('quick:ready', () => { bindQuick(); return !!bound; });
  on('picker:open', (_e, id: string) => openPicker(id));
  on('picker:close', () => picker?.close());
  on('edit', (e, what: EditDo) => { if (EDITS.includes(what)) e.sender[what](); });
  handle('tray:items', (): TrayItem[] => shownItems.map((i) => (i.type === 'separator' ? null : { label: i.label!, icon: i.id!, enabled: i.enabled !== false })));
  on('tray:pick', (_e, i: number) => { const item = shownItems[i]; trayWin?.close(); (item?.click as (() => void) | undefined)?.(); });

  handle('backup:save', async (e, format: Format, name: string, word?: unknown) => {
    const f = FORMATS.find((x) => x.id === format), shut = format === 'todomana' && typeof word === 'string' && word ? word : '';
    if (!f || (shut && vaultProblem(shut, shut))) throw new Error('Demande refusée');
    const r = await dialog.showSaveDialog(owner(e), { title: 'Sauvegarder', defaultPath: near(`${safeName(String(name).trim() || 'Todo Mana')}.${f.id}`), filters: [{ name: f.name, extensions: [f.id] }] });
    if (r.canceled || !r.filePath) return null;
    const out = r.filePath.toLowerCase().endsWith('.' + f.id) ? r.filePath : `${r.filePath}.${f.id}`;
    const bytes = writeBackup(state, f.id, f.id === 'todomana' ? files.readAll(state) : {});
    writeSafely(out, shut ? await lockBackup(bytes, shut) : bytes);
    save('lastBackup', JSON.stringify({ at: isoMinute(), file: path.basename(out) }));
    return out;
  });
  handle('agenda:save', async (e) => {
    const r = await dialog.showSaveDialog(owner(e), { title: 'Exporter vers Outlook ou Google Agenda', defaultPath: near(`${ME.name} ${isoDay()}.ics`), filters: [{ name: 'Calendrier', extensions: ['ics'] }] });
    if (r.canceled || !r.filePath) return null;
    const out = r.filePath.toLowerCase().endsWith('.ics') ? r.filePath : r.filePath + '.ics'; writeSafely(out, Buffer.from(writeIcs(state, ME.name), 'utf8'));
    return { file: path.basename(out), count: Object.values(state.tasks).filter(datedTodo).length };
  });
  // Allumer, ou changer de dossier, fait aussitôt une première copie : la personne voit que cela marche.
  handle('auto:set', async (_e, every: unknown) => {
    const to = every === 'jour' || every === 'semaine' ? every : 'non', first = opts.autoBackup === 'non' && to !== 'non';
    if (!opts.autoFolder && to !== 'non') save('autoFolder', autoFolder());
    save('autoBackup', to); if (first) await autoCopy();
  });
  handle('auto:folder', async (e) => {
    const r = await dialog.showOpenDialog(owner(e), { title: 'Dossier des sauvegardes automatiques', defaultPath: readable(opts.autoFolder) ? opts.autoFolder : near(''), properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return '';
    if (!writable(r.filePaths[0])) return 'Windows empêche Todo Mana d’écrire dans ce dossier, peut-être avec l’« Accès contrôlé aux dossiers ». L’ancien dossier est gardé.';
    save('autoFolder', r.filePaths[0]); if (opts.autoBackup !== 'non') await autoCopy(); return '';
  });
  handle('auto:open', async () => (opts.autoFolder ? (await shell.openPath(opts.autoFolder)) && 'Ce dossier ne peut pas être ouvert.' : ''));
  handle('auto:word', async (_e, given: unknown): Promise<number> => {
    const word = typeof given === 'string' ? given : ''; if (word && (vaultProblem(word, word) || word.length > VAULT_MAX)) throw new Error('Demande refusée');
    while (copying) await copying;
    const turn = (async () => {
      const old = await autoWords(), all = word ? [word, ...old.filter((w) => w !== word)].slice(0, 5) : old;
      db.put('motsCopies', all.length ? (await guard.close(JSON.stringify(all))).toString('base64') : ''); save('autoLock', !!word);
      const r = await autoTurn([...all, ...rescues()]); if (!word && !r.left) db.put('motsCopies', ''); return r;
    })();
    copying = turn.catch(() => 0).finally(() => { copying = null; });
    const r = await turn; await copying;
    // Aucune copie n'a pu suivre : en faire une tout de suite, pour que la personne voie que cela marche, ou pourquoi cela ne marche pas.
    if ((!r.done || autoLast(opts).problem) && opts.autoBackup !== 'non') await autoCopy(); return r.left;
  });
  handle('auto:run', () => (opts.autoFolder ? autoCopy() : undefined));
  handle('print', async (e, mode: unknown, name: unknown, landscape: unknown): Promise<{ file: string; problem: string }> => {
    const wide = landscape === true, wc = e.sender;
    if (mode === 'pdf') {
      const r = await dialog.showSaveDialog(owner(e), { title: 'Enregistrer en PDF', defaultPath: near(`${safeName(String(name).trim().slice(0, 100) || ME.name)}.pdf`), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
      if (r.canceled || !r.filePath) return { file: '', problem: '' };
      const out = r.filePath.toLowerCase().endsWith('.pdf') ? r.filePath : r.filePath + '.pdf', letter = /^(US|CA|MX|PH|CO|CL|VE|GT|CR|PA|PR|DO|SV|NI|HN)$/.test(app.getLocaleCountryCode());
      const bytes = await wc.printToPDF({ landscape: wide, printBackground: true, pageSize: letter ? 'Letter' : 'A4', generateTaggedPDF: true });
      try { writeSafely(out, bytes); } catch (err) { console.error(err); return { file: '', problem: 'Le PDF n’a pas pu être écrit. S’il est ouvert dans un autre programme, fermez-le, puis réessayez.' }; }
      return { file: path.basename(out), problem: '' };
    }
    return new Promise((done) => wc.print({ silent: false, printBackground: true, landscape: wide, usePrinterDefaultPageSize: true }, (ok, why) => { if (!ok) console.error('impression :', why); done({ file: '', problem: ok || /cancel/i.test(why) ? '' : /no printers|invalid printer/i.test(why) ? 'Aucune imprimante n’a été trouvée sur ce PC.' : 'L’impression n’a pas pu commencer.' }); }));
  });
  const picked = new Map<string, Backup>();
  /** Sauvegarde choisie, tant que son mot de passe n'est pas donné. */
  let sealed: { token: string; name: string; bytes: Uint8Array } | null = null;
  const inside = (name: string, format: Format, bytes: Uint8Array): Picked => {
    try {
      const b = readBackup(format, bytes), token = newId();
      picked.clear(); picked.set(token, b);
      return { token, name, known: true, format, info: `${FORMATS.find((x) => x.id === format)!.seen} : ${summary(b)}.` };
    } catch (err) { return { token: '', name, known: false, format, info: err instanceof BadFile ? err.message : 'Ce fichier ne peut pas être ouvert.' }; }
  };
  handle('backup:pick', async (e): Promise<Picked | null> => {
    const r = await dialog.showOpenDialog(owner(e), { title: 'Restaurer un fichier', properties: ['openFile'], filters: [{ name: 'Sauvegardes Todo Mana', extensions: FORMATS.map((f) => f.id) }, { name: 'Tous les fichiers', extensions: ['*'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    const file = r.filePaths[0], name = path.basename(file), format = formatOf(file);
    if (!format) return { token: '', name, known: false, format: null, info: `Ce format n’est pas pris en charge. Choisissez un fichier ${FORMATS.map((f) => '.' + f.id).join(', ')}.` };
    sealed = null;
    let bytes: Uint8Array;
    try { bytes = await fs.promises.readFile(file); } catch { return { token: '', name, known: false, format, info: 'Ce fichier ne peut pas être ouvert.' }; }
    if (format !== 'todomana' || !isLocked(bytes)) return inside(name, format, bytes);
    // Une copie de sécurité faite sur ce PC : son mot de passe est un code de secours, que Todo Mana connaît.
    for (const w of rescues()) { const plain = await openBackup(bytes, w); if (typeof plain !== 'string') return inside(name, format, plain); }
    sealed = { token: newId(), name, bytes };
    return { token: sealed.token, name, known: false, format, info: 'Cette sauvegarde est protégée par un mot de passe.', locked: true };
  });
  handle('backup:unlock', async (_e, token: string, word: string): Promise<Picked | null> => {
    const s = sealed;
    if (!s || s.token !== token) throw new Error('Choisissez à nouveau le fichier.');
    let plain = await openBackup(s.bytes, String(word));
    if (plain === 'mot' && cleanRescue(String(word)).length === 16) plain = await openBackup(s.bytes, cleanRescue(String(word)).match(/.{4}/g)!.join('-'));
    if (plain === 'mot') return null;
    sealed = null;
    return plain === 'version' ? { token: '', name: s.name, known: false, format: 'todomana', info: 'Cette sauvegarde vient d’une version plus récente de Todo Mana. Mettez l’application à jour, puis réessayez.' } : inside(s.name, 'todomana', plain);
  });
  handle('backup:restore', async (_e, token: string, mode: 'add' | 'swap') => {
    const b = picked.get(token);
    if (!b) throw new Error('Choisissez à nouveau le fichier.');
    let kept: string | null = null;
    if (mode === 'swap') {
      kept = await keepCopy('Avant restauration');
    }
    const ops = restoreOps(state, b, mode === 'swap' ? 'swap' : 'add', thisDevice(), !!cloud && canFiles(cloud.status));
    checkOps(ops);
    for (const id of filesNeeded(ops)) if (b.files[id] && b.state.files[id]) files.put(b.state.files[id]!, b.files[id]!, ZONE.FROM_NET);
    commit(ops); picked.delete(token);
    return { changes: ops.filter((o) => o.set !== null && ['tasks', 'notes', 'lists', 'pins'].includes(o.table)).length, kept };
  });

  handle('import:pick', async (e) => {
    const r = await dialog.showOpenDialog(owner(e), { title: 'Importer depuis une autre application', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Fichiers exportés', extensions: ['csv', 'json', 'ics', 'zip'] }, { name: 'Tous les fichiers', extensions: ['*'] }] });
    if (r.canceled || !r.filePaths.length) return null;
    let total = 0; for (const f of r.filePaths) total += (await fs.promises.stat(f)).size;
    if (total > IMPORT_MAX) return 'gros';
    return Promise.all(r.filePaths.map(async (f) => ({ name: path.basename(f), bytes: await fs.promises.readFile(f) })));
  });

  /** « owner » : une tâche ou une note. */
  const holds = (owner: string) => !!(state.tasks[owner] ?? state.notes[owner]);
  const addFile = (owner: string, id: string, name: string, size: number, place: string) => commit([{ table: 'files', id, set: { kind: state.tasks[owner] ? 'attachment' : 'note', task_id: owner, name, mime: '', size, place, position: lastPosition(Object.values(state.files)) } }]);
  const online = () => !!cloud && canFiles(cloud.status), most = () => cloud?.status.fileMax ?? NET_MAX, mega = () => weight(most()), room = () => (cloud?.status.space ? left(cloud.status, state.files) : FILE_MAX);
  /** Fichiers refusés à cause de leur poids, tant que l'écran propose de les réduire ou de les garder ici. */
  const heavy = new Map<string, { src: string; owner: string; net: boolean }>();
  handle('file:attach', async (e, holder: string, wanted: unknown): Promise<TooBig[]> => {
    if (typeof holder !== 'string' || !holds(holder)) return [];
    const net = wanted === true && online(), r = await dialog.showOpenDialog(owner(e), { title: net ? `Joindre un fichier en ligne, ${mega()} au plus` : 'Joindre un fichier, 25 Mo au plus', properties: ['openFile', 'multiSelections'] });
    for (const [k, h] of heavy) if (h.owner === holder) heavy.delete(k);
    if (r.canceled) return [];
    const big: TooBig[] = [];
    for (const src of r.filePaths) {
      const size = (await fs.promises.stat(src)).size, id = newId(), name = safeName(path.basename(src)), why = size > FILE_MAX ? 'max' : net && size > most() ? 'net' : net && size > room() ? 'room' : null;
      if (why) { heavy.set(id, { src, owner: holder, net }); big.push({ token: id, name: path.basename(src), size, image: PICTURE.includes(path.extname(src).slice(1).toLowerCase()) && size <= MAX_PICK, online: net, why }); continue; }
      files.copy({ id, name }, src); addFile(holder, id, name, size, net ? '' : thisDevice());
    }
    return big;
  });
  handle('file:here', async (_e, token: string) => {
    const h = heavy.get(token), size = h ? (await fs.promises.stat(h.src)).size : 0;
    if (!h || !holds(h.owner) || size > FILE_MAX) throw new Error('Fichier refusé');
    const id = newId(), name = safeName(path.basename(h.src));
    files.copy({ id, name }, h.src); addFile(h.owner, id, name, size, thisDevice()); heavy.delete(token);
  });
  /** Un fichier son pour les rappels : en ligne si les fichiers en ligne sont activés et s'il y a la place, comme une image de fond, sinon sur ce PC. */
  handle('sound:pick', async (e): Promise<string> => {
    const r = await dialog.showOpenDialog(owner(e), { title: 'Choisir un son, MP3 ou WAV, 1 Mo au plus', properties: ['openFile'], filters: [{ name: 'Sons', extensions: ['mp3', 'wav'] }] }), src = r.filePaths[0];
    if (r.canceled || !src) return '';
    const size = (await fs.promises.stat(src)).size; if (size > NET_MAX) return 'Ce fichier dépasse 1 Mo. Choisissez un son plus court.';
    const bytes = await fs.promises.readFile(src), mime = soundType(bytes); if (!mime) return 'Ce fichier n’est pas un son MP3 ou WAV.';
    const id = newId(), name = safeName(path.basename(src)), full = online() && size > room();
    files.put({ id, name }, bytes);
    commit([{ table: 'files', id, set: { kind: 'sound', name, mime, size, place: online() && !full ? '' : thisDevice(), position: lastPosition(Object.values(state.files)) } }, setting('sound', OWN + id)]);
    return full ? 'Son ajouté. La place manque dans votre espace en ligne : il reste sur ce PC.' : 'Son ajouté. Il sonnera pour tous vos rappels.';
  });
  handle('file:move', async (_e, id: string, net: unknown): Promise<string> => {
    const f = state.files[id], here = thisDevice(), row = (place: string): Op => ({ table: 'files', id, set: { place } });
    if (!f || !isJoined(f) && f.kind !== 'sound') return 'Fichier introuvable.';
    const there = files.has(f) || (!f.place && !!(await cloud?.fetchFile(f)));
    if (!there) return 'Ce fichier n’est pas sur ce PC. Réessayez quand il y sera arrivé.';
    if (net !== true) { if (!f.place) commit([row(here)]); return ''; }
    if (!f.place) return '';
    if (!online()) return 'Activez d’abord « Fonds d’écran et pièces jointes en ligne » dans « Gestion du compte ».';
    if (f.size > most()) return `En ligne, la limite est de ${mega()} par fichier. Celui-ci reste sur ce PC.`;
    if (f.size > room()) return 'La place manque dans votre espace en ligne. Le fichier reste sur ce PC.';
    commit([row('')]); return '';
  });
  handle('file:big', async (_e, token: string) => { const h = heavy.get(token); if (!h || (await fs.promises.stat(h.src)).size > MAX_PICK) throw new Error('Fichier introuvable'); return new Uint8Array(await fs.promises.readFile(h.src)); });
  handle('file:small', (_e, token: string, bytes: Uint8Array) => {
    const h = heavy.get(token), net = !!h?.net && online();
    if (!h || !holds(h.owner) || !(bytes instanceof Uint8Array) || bytes.length > (net ? Math.min(most(), room()) : FILE_MAX)) throw new Error('Image refusée');
    const id = newId(), name = safeName(path.basename(h.src, path.extname(h.src)) + '.jpg');
    files.put({ id, name }, bytes); addFile(h.owner, id, name, bytes.length, net ? '' : thisDevice()); heavy.delete(token);
  });
  handle('file:open', async (e, id: string) => {
    const f = state.files[id];
    if (!f) return 'Fichier introuvable.';
    if (f.place && f.place !== thisDevice() && !files.has(f)) return `Ce fichier est resté sur « ${cloud?.status.devices.find((d) => d.id === f.place)?.name ?? 'un autre appareil'} ». Ouvrez-le depuis cet appareil.`;
    if (!files.has(f) && !(!f.place && await cloud?.fetchFile(f))) return db.linked && !f.place ? 'Ce fichier n’est pas encore arrivé dans le cloud. Réessayez plus tard.' : 'Ce fichier n’est plus sur ce PC.';
    if (shutFor(e.sender)) return ''; // verrouillé pendant le téléchargement
    const p = files.show(f);
    if (!PLAIN.test(p)) { shell.showItemInFolder(p); return ''; }
    return (await shell.openPath(p)) ? 'Aucun programme ne peut ouvrir ce fichier.' : '';
  });
  handle('image:pick', async (e) => {
    const r = await dialog.showOpenDialog(owner(e), { title: 'Choisir une image', properties: ['openFile'], filters: [{ name: 'Images', extensions: PICTURE }] });
    if (r.canceled || !r.filePaths[0]) return null;
    if ((await fs.promises.stat(r.filePaths[0])).size > MAX_PICK) throw new Error('Cette image dépasse 100 Mo.');
    return { bytes: new Uint8Array(await fs.promises.readFile(r.filePaths[0])), name: path.basename(r.filePaths[0]) };
  });
  handle('image:save', (_e, bytes: Uint8Array, mime: string, name: string, tone: 'l' | 'd') => {
    if (!/^image\/(png|jpeg|webp)$/.test(mime) || !(bytes instanceof Uint8Array) || bytes.length > FILE_MAX) throw new Error('Image refusée');
    const id = newId(), row = { id, name: safeName(String(name)) };
    files.put(row, bytes);
    commit([{ table: 'files', id, set: { kind: 'image', name: row.name, mime, size: bytes.length, tone: tone === 'l' ? 'l' : 'd', place: online() && bytes.length <= Math.min(most(), room()) ? '' : thisDevice(), position: lastPosition(Object.values(state.files)) } }]);
    return id;
  });
}
/** Écrit à côté puis renomme : une coupure ne laisse jamais une sauvegarde à moitié écrite. */
function writeSafely(file: string, bytes: Uint8Array): void { const tmp = `${file}.partiel`; fs.writeFileSync(tmp, bytes); fs.renameSync(tmp, file); }
function userName(): string { try { const n = os.userInfo().username; return n ? n[0]!.toUpperCase() + n.slice(1) : ''; } catch { return ''; } }
