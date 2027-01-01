/**
 * Le pont entre l'interface et le téléphone. Il tient le rôle de src/windows/main.ts : enregistrer, compléter les modifications
 * (rappels déjà passés, notifications à arrêter), garder les fichiers, sauvegarder et restaurer. À charger avant src/interface/store.ts.
 */
import { comeBack, dated, isJoined, ownerOf, ringStop } from '../coeur/actions';
import { NO_UPDATE, type Bridge, type Picked, type TooBig, type UpdateStatus } from '../coeur/bridge';
import { atStart, canFiles, CLOUD, FILE_MAX, left, type CloudReply, type CloudStatus } from '../coeur/cloud';
import { isLocked, lockBackup, openBackup } from '../coeur/coffre';
import { worthCopying } from '../coeur/copies';
import { binFiles, binImages, expired } from '../coeur/corbeille';
import { datedTodo, writeIcs } from '../coeur/ics';
import { IMPORT_MAX } from '../coeur/importer';
import { androidKeyPage, newestAndroid, newestTrial, tagOf, type AndroidRelease } from '../coeur/majandroid';
import { linkOf } from '../coeur/notes';
import type { Cloud } from '../coeur/nuage';
import { isoDay, isoMinute } from '../coeur/dates';
import { BadFile, filesNeeded, formatOf, FORMATS, readBackup, restoreOps, summary, writeBackup, writeFull, type Backup, type Format } from '../coeur/formats';
import { applyOps, checkOps, emptyState, lastPosition, newId, readRow, stamp, TABLES, type FileRow, type Op, type State } from '../coeur/schema';
import { cleanRescue, NO_LOCK } from '../coeur/securite';
import { readSettings, setting } from '../coeur/settings';
import { compareVersions, timeToLook } from '../coeur/versions';
import { autoCopies } from './copies';
import { fileUrl, natif, readFile, stage, type Opened, type PhoneState, type Target, type Why } from './natif';
import { weight } from '../interface/poids';

/** Une image ou un fichier plus lourd que la limite peut être choisi, puis réduit ; au-delà de cette taille, on ne le copie même pas. */
const MAX_PICK = 100 * 1024 * 1024;
const PICTURE = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif'];

let state: State = emptyState(), tell: (ops: Op[]) => void = () => {}, info: Opened;
/** Compte et synchronisation : src/mobile/nuage.ts, chargé après l'ouverture. */
let cloud: Cloud | undefined, cloudTell: (c: CloudStatus) => void = () => {};
const status = (): CloudStatus => cloud?.status ?? { ...atStart(CLOUD), device: info?.marks.device ?? '' };

// ---------------------------------------------------------------- ce que l'écran demande en plus du pont commun

export const phone = {
  /** Première ouverture : rien n'a encore été enregistré. */
  newcomer: false,
  get info(): Opened { return info; },
  state: { rev: 0, notifications: true, night: false, canPin: true } as PhoneState,
  /** Un message court au bas de l'écran : rempli par main.tsx, chargé après ce fichier. */
  say: (_: string) => {},
  onState: (_: PhoneState) => {}, onTarget: (_: Target) => {}, onBack: () => {}, onPause: () => {},
  filePath: (f: Pick<FileRow, 'id' | 'name'>): string => `${info.files}/${f.id}/${safeName(f.name)}`,
  imageUrl: (f: FileRow): string => fileUrl(phone.filePath(f)),
  async askNotifications(): Promise<boolean> { took(await natif.askNotifications()); return phone.state.notifications; },
  /** Pose un widget : celui d'un pense-bête, ou « Ma journée ». Android demande son accord à la personne. Faux : ce téléphone ne le permet pas depuis une application. */
  async place(pin?: string): Promise<boolean> { await last; return (await natif.placeWidget(pin ? { pin } : {})).ok; },
  /** Enlève le widget d'un pense-bête, qui reste dans Todo Mana. Il quitte vraiment l'écran d'accueil quand on y revient : d'ici là, « place » le remet sans rien demander. */
  async unplace(pin: string): Promise<void> { await last; await natif.removeWidget({ pin }); },
  /** Le contenu d'un widget qu'on vient de poser depuis l'écran d'accueil. */
  async choose(pin: string): Promise<void> { await last; await natif.chooseWidget({ pin }); },
  /** Envoie une sauvegarde vers une autre application : e-mail, messagerie, espace en ligne. */
  async shareBackup(format: Format, name: string, word?: string): Promise<void> { await natif.shareFile({ token: await stage(fileName(name, format), await backupBytes(format, word)) }); },
  async shareAgenda(): Promise<void> { await natif.shareFile({ token: await agendaFile() }); },
};
function took(s: PhoneState): void { phone.state = { rev: s.rev, notifications: s.notifications, night: s.night, canPin: s.canPin }; phone.onState(phone.state); }

/** Nom accepté partout : la même règle que src/windows/files.ts et Fichiers.kt, pour que les fichiers voyagent entre appareils. */
export function safeName(name: string): string {
  let n = name.split(/[\\/]/).pop()!.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '').slice(-120);
  if (!n || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n)) n = '_' + n;
  return n;
}

// ---------------------------------------------------------------- données

/** Modifications déjà comptées par le téléphone : celles qu'on lui a envoyées, et celles qu'il nous a annoncées. */
let seen = 0, last: Promise<unknown> = Promise.resolve();
/** Une modification attend-elle depuis la dernière lecture de la file d'envoi ? */
let waiting = true;
function write(ops: Op[], queue: boolean): void {
  if (!ops.length) return;
  if (queue) waiting = true;
  last = natif.commit({ ops, queue }).then(() => { seen++; }, (e: Error) => { alert(`Todo Mana n’a pas pu enregistrer votre dernière modification.\n\nDétail : ${e.message}`); location.reload(); });
}
/** « screen » : la modification vient de l'écran, qui l'affiche déjà. « remote » : reçue d'un autre appareil, déjà datée, à ne pas renvoyer. « late » : une tâche qui revient, son rappel sonne même en retard. */
export function commit(ops: Op[], screen = false, remote = false, late = false): void {
  if (!ops.length) return;
  // Un rappel réglé dans le passé ne sonne pas : cela évite aussi une alerte pendant qu'on tape une date.
  const now = isoMinute(), count = ops.length;
  const all: Op[] = [...ops, ...ops.flatMap((o): Op[] => (!late && o.table === 'tasks' && o.set?.reminder && o.set.reminder <= now ? [{ table: 'reminded', id: o.id, set: { at: o.set.reminder } }] : [])),
    // Tâche terminée ou rappel changé : la notification ne revient plus.
    ...ops.flatMap((o): Op[] => (o.table === 'tasks' && (o.set?.done || o.set?.reminder !== undefined) ? ringStop(state, o.id) : []))];
  ops = remote ? all : stamp(state, all);
  checkOps(ops);
  const before = state; state = applyOps(state, ops); write(ops, !remote); shred(before, ops);
  // Un pense-bête rendu par la « Corbeille » se dit posé, comme avant : Android sait si son widget est encore là.
  if (ops.some((o) => o.table === 'pin_windows' && o.set?.shown)) void last.then(() => natif.settle()).catch(console.warn);
  const news = screen ? ops.slice(count) : ops;
  if (news.length) tell(news);
  if (ops.some((o) => o.table === 'settings' && o.id === 'theme')) void natif.theme({ theme: readSettings(state).theme });
  if (!remote) cloud?.changed(ops);
}
/** Une ligne quitte la Corbeille pour de bon : ses fichiers quittent aussi le téléphone, tout de suite. */
function shred(before: State, ops: Op[]): void {
  const gone = ops.filter((o) => o.table === 'bin' && !o.set).map((o) => before.bin[o.id]).filter((r) => !!r); if (!gone.length) return;
  const kept = new Set(binFiles(state).map((f) => f.id)), ids = binFiles({ ...emptyState(), bin: Object.fromEntries(gone.map((r) => [r.id, r])) }).map((f) => f.id).filter((id) => !state.files[id] && !kept.has(id));
  if (ids.length) void last.then(() => natif.drop({ ids })).catch(() => { /* la prochaine ouverture les retirera */ });
}
/** Ce qui change entre deux lectures de la base. */
function between(old: State, next: State): Op[] {
  return TABLES.flatMap((table) => {
    const a = old[table] as Record<string, object>, b = next[table] as Record<string, object>, ops: Op[] = [];
    for (const id of Object.keys(a)) if (!b[id]) ops.push({ table, id, set: null } as Op);
    for (const [id, row] of Object.entries(b)) if (JSON.stringify(a[id]) !== JSON.stringify(row)) { const { id: _, ...set } = row as { id: string }; ops.push({ table, id, set } as Op); }
    return ops;
  });
}
function rows(o: Opened): State { const s = emptyState(); for (const t of TABLES) for (const [id, raw] of Object.entries(o.state[t] ?? {})) (s[t] as Record<string, unknown>)[id] = readRow(t, raw); return s; }
/** Relit la base : Android a pu arrêter la page, et un widget changer des données pendant ce temps. */
async function reread(): Promise<void> { const o = await natif.open(), next = rows(o), ops = between(state, next); state = next; seen = o.rev; if (ops.length) { waiting = true; tell(ops); cloud?.changed(ops); } }
/** Tâches répétées sans échéance, d'une ancienne version : celles dont le jour est revenu, puis une vraie date pour toutes. Application fermée, Android fait de même (Rappels.kt). */
const returns = () => { commit(comeBack(state, isoDay()), false, false, true); commit(dated(state, isoDay()), false, false, true); commit(expired(state)); };
/** De retour à l'écran. */
let leftAt = Date.now();
async function resumed(s: PhoneState): Promise<void> { took(s); await last; if ((await natif.rev()).rev !== seen) await reread(); returns(); lookSometimes(); cloud?.resumed(Date.now() - leftAt); }
/** La file d'envoi, avec un écran qui connaît déjà tout ce qu'elle contient : une tâche créée par un widget ne doit pas passer pour supprimée. */
async function outbox(): Promise<{ upTo: number; ops: Op[] }> {
  waiting = false;
  try { await last; const r = await natif.outbox(); if (r.rev !== seen) await reread(); return { upTo: r.last, ops: r.ops }; } catch (e) { waiting = true; throw e; }
}

// ---------------------------------------------------------------- mises à jour

let update: UpdateStatus = NO_UPDATE, updateTell: (u: UpdateStatus) => void = () => {}, found: AndroidRelease | null = null;
const showUpdate = (x: Partial<UpdateStatus>) => { update = { ...update, ...x }; updateTell(update); };
const BAD_KEY = 'GitHub refuse votre clé : elle est expirée, supprimée ou incomplète. Dans Paramètres, retirez-la, puis créez-en une autre.';
const WHY: Record<Exclude<Why, ''>, string> = { place: 'La place manque sur ce téléphone. Libérez un peu d’espace, puis réessayez.', reseau: 'Le téléchargement s’est arrêté. Vérifiez votre connexion à Internet, puis réessayez.', fichier: 'Le fichier reçu n’est pas celui attendu. Il a été effacé. Réessayez.', cle: BAD_KEY, annulee: 'L’installation a été annulée.', refusee: 'Android a refusé l’installation.' };
/** Ce que GitHub répond : une version plus récente, ou rien. Un texte : ce qui l'a empêché. */
async function newest(): Promise<AndroidRelease | null | string> {
  const r = await natif.updates();
  if (r.status === 200) return info.trial ? newestTrial(JSON.parse(r.body), info.version, info.code) : newestAndroid(JSON.parse(r.body), info.version);
  if (info.trial && r.status === 401) return BAD_KEY;
  if (info.trial && (r.status === 403 || r.status === 404)) return 'Votre clé ne permet pas de lire ce dépôt, ou aucune version n’y est déposée. Vérifiez sur GitHub que la clé donne accès au bon dépôt.';
  return r.status === 403 || r.status === 429 ? 'GitHub reçoit trop de demandes depuis votre connexion. Réessayez dans une heure.' : 'Impossible de joindre GitHub. Vérifiez votre connexion à Internet.';
}
/** Cherche la dernière version. « quiet » : à l'ouverture, une panne de réseau ne se dit pas ; une clé refusée, si. */
async function look(quiet = false): Promise<void> {
  if (update.trial?.key === false || update.phase === 'off' || update.phase === 'checking' || update.phase === 'downloading' || update.phase === 'ready') return;
  const before = update.phase; showUpdate({ phase: 'checking', problem: '' });
  const r = await newest().catch((e: unknown) => { console.warn(e); return 'Impossible de joindre GitHub. Vérifiez votre connexion à Internet.'; });
  if (typeof r === 'string') { showUpdate({ phase: before, problem: quiet && r !== BAD_KEY ? '' : r }); return; }
  found = r; commit([setting('updateChecked', isoMinute())]);
  showUpdate(found ? { phase: 'available', version: found.version, size: found.size, notes: found.notes } : { phase: 'latest' });
}
/** Heures entre deux recherches : un jour tant que la personne n'a rien choisi, quand Windows cherche toutes les 6 heures. */
export const updateHours = (s: State): number => (s.settings.updateEvery ? readSettings(s).updateEvery : 24);
/** À l'ouverture ou au retour à l'écran, au rythme choisi. */
function lookSometimes(): void {
  const o = readSettings(state), known = update.phase === 'idle' && compareVersions(o.updateTold, info.version) > 0; // déjà annoncée, puis oubliée quand Android a fermé l'application
  if (o.updates === 'auto' && !(phone.newcomer && !o.seenVersion) && (known || timeToLook(o.updateChecked, updateHours(state)))) void look(true);
}
async function download(): Promise<void> {
  if (update.phase !== 'available' || !found) return;
  showUpdate({ phase: 'downloading', percent: 0, problem: '' });
  // Un essai plus récent a pu remplacer le fichier depuis la recherche : les deux portent le même nom.
  if (info.trial) { const r = await newest().catch(() => null); if (r && typeof r === 'object') { found = r; showUpdate({ version: r.version, size: r.size, notes: r.notes }); } }
  const { why } = await natif.downloadUpdate({ url: found.url, ...(found.ref === undefined ? {} : { ref: found.ref }), size: found.size, sha256: found.sha256 }).catch(() => ({ why: 'reseau' as const }));
  if (why) showUpdate({ phase: 'available', problem: WHY[why] }); else { showUpdate({ phase: 'ready' }); await install(); }
}
let installing = false;
async function install(): Promise<void> {
  if (update.phase !== 'ready' || installing) return;
  installing = true; showUpdate({ problem: '' }); phone.onPause(); await last;
  const { why } = await natif.installUpdate().catch(() => ({ why: 'refusee' as const })); installing = false; if (why) stopped(why);
}
/** Le fichier contrôlé reste prêt si la personne a seulement refusé ; sinon, il faut le reprendre. */
function stopped(why: Exclude<Why, ''>): void { showUpdate({ phase: why === 'annulee' ? 'ready' : 'available', problem: WHY[why] }); }

/** Une clé limitée à des dépôts choisis commence toujours ainsi, comme sur Windows (src/windows/essai.ts). */
const KEY = /^github_pat_\w{20,240}$/;
/** Garde la clé d'une version d'essai, puis l'essaie aussitôt. Vide : la retire. Rend ce qui ne va pas, en clair. */
async function saveKey(given: string): Promise<string> {
  const { trial } = update, value = given.trim(); if (!trial) return '';
  if (value && /^gh[a-z]_/.test(value)) return 'Cette clé ouvre tous vos dépôts. Créez-en une limitée à un seul dépôt, avec le bouton « Créer la clé sur GitHub ».';
  if (value && !KEY.test(value)) return 'Ce texte n’est pas une clé GitHub. Elle commence par « github_pat_ ». Copiez-la en entier.';
  let has = false; try { has = (await natif.updateKey({ value })).has; } catch (e) { console.warn(e); }
  if (value && !has) return 'Ce téléphone n’a pas pu chiffrer la clé. Elle n’a pas été enregistrée.';
  showUpdate({ trial: { ...trial, key: has }, problem: '', ...(has ? {} : { phase: 'idle' }) }); if (has) void look();
  return '';
}

const appName = (): string => (info.trial ? 'Todo Mana Essai' : 'Todo Mana');
const thisDevice = (): string => info.marks.device!;
/** Retire les images de fond remplacées et les fichiers dont la tâche ou la note a été supprimée, hors Corbeille. À l'ouverture seulement, pour qu'« Annuler » fonctionne. */
function housekeeping(): void {
  const linked = !!info.marks.user, used = new Set([...Object.values(state.lists).map((l) => l.background), ...Object.values(readSettings(state).backgrounds)].filter((b): b is string => !!b?.startsWith('image:')).map((b) => b.slice(6)));
  for (const f of Object.values(state.feedback)) if (f.file_id) used.add(f.file_id);
  for (const id of binImages(state)) used.add(id);
  const old = Object.values(state.files).filter((f) => (isJoined(f) ? !ownerOf(state, f) : !used.has(f.id) && !linked)).map((f): Op => ({ table: 'files', id: f.id, set: null }));
  if (old.length) { state = applyOps(state, old); write(old, true); }
  void tidy();
}
const tidy = () => natif.clean({ keep: [...Object.keys(state.files), ...binFiles(state).map((f) => f.id)] }).catch(() => { /* la prochaine fois */ });

// ---------------------------------------------------------------- fichiers

const fileName = (name: string, format: Format) => `${safeName(name.trim() || 'Todo Mana')}.${format}`;
export async function allFiles(): Promise<Record<string, Uint8Array>> {
  const out: Record<string, Uint8Array> = {};
  for (const f of Object.values(state.files)) { try { out[f.id] = await readFile(phone.filePath(f)); } catch { /* fichier absent : la sauvegarde continue sans lui */ } }
  return out;
}
/** « word » : le mot de passe d'une sauvegarde complète. Le fichier est chiffré avant d'être écrit, même en attente. */
async function backupBytes(format: Format, word = ''): Promise<Uint8Array> { const plain = writeBackup(state, format, format === 'todomana' ? await allFiles() : {}); return word && format === 'todomana' ? lockBackup(plain, word) : plain; }
const auto = autoCopies({ options: () => readSettings(state), commit: (ops) => commit(ops), empty: () => !worthCopying(state), wiped: () => info.marks.wiped ?? '', bytes: () => backupBytes('todomana'), head: () => safeName(`${appName()} ${info.device}`), app: appName, android: () => info.android, say: (text) => phone.say(text) });
const agendaFile = () => stage(`${appName()} ${isoDay()}.ics`, new TextEncoder().encode(writeIcs(state, appName())));
const picked = new Map<string, Backup>();
/** Sauvegarde choisie, tant que son mot de passe n'est pas donné. */
let sealed: { token: string; name: string; bytes: Uint8Array } | null = null;
function inside(name: string, format: Format, bytes: Uint8Array): Picked {
  try {
    const b = readBackup(format, bytes), token = newId();
    picked.clear(); picked.set(token, b);
    return { token, name, known: true, format, info: `${FORMATS.find((x) => x.id === format)!.seen} : ${summary(b)}.` };
  } catch (e) { return { token: '', name, known: false, format, info: e instanceof BadFile ? e.message : 'Ce fichier ne peut pas être ouvert.' }; }
}
/** Fichiers refusés à cause de leur poids, tant que l'écran propose de les réduire ou de les garder ici. */
const heavy = new Map<string, { name: string; path: string; size: number; owner: string; net: boolean; from: string }>();
const online = () => canFiles(status()), most = () => status().fileMax, mega = () => weight(most()), room = () => { const c = status(); return c.space ? left(c, state.files) : FILE_MAX; };
/** « owner » : une tâche ou une note. */
const holds = (owner: string) => !!(state.tasks[owner] ?? state.notes[owner]);
const addFile = (owner: string, id: string, name: string, size: number, place: string) => commit([{ table: 'files', id, set: { kind: state.tasks[owner] ? 'attachment' : 'note', task_id: owner, name, mime: '', size, place, position: lastPosition(Object.values(state.files)) } }]);
const extension = (name: string) => name.slice(name.lastIndexOf('.') + 1).toLowerCase();
const nothing = () => {}, shutOut = async () => ({ ok: false as const, problem: 'Les comptes ne sont pas encore ouverts dans cette version.' }), closed: () => Promise<CloudReply> = shutOut, noLock = async () => ({ ok: false as const, problem: 'Ce réglage n’existe pas sur téléphone.', wait: 0 });

window.mana = {
  async load() {
    info = await natif.open(); state = rows(info); seen = info.rev; took(info);
    if (!info.marks.device) { info.marks.device = newId(); await natif.mark({ key: 'device', value: info.marks.device }); }
    phone.newcomer = info.role === 'main' && ![state.settings, state.tasks, state.notes, state.lists].some((t) => Object.keys(t).length);
    // Le téléphone n'enregistre rien avant la première réponse : quelqu'un qui ferme aussitôt l'application reverra les mêmes questions.
    if (info.role === 'main' && !phone.newcomer && !state.settings.optionsView) commit([setting('optionsView', 'expert')]);
    if (info.role === 'main') { if (info.depot || !info.trial) update = { ...NO_UPDATE, phase: 'idle', trial: info.trial ? { repo: info.depot.split('/')[1] ?? '', key: (await natif.updateKey({})).has } : null }; void natif.addListener('update', ({ percent, why }) => { if (why) stopped(why); else if (percent !== undefined && update.phase === 'downloading') showUpdate({ percent }); }); if (!phone.newcomer) setTimeout(lookSometimes, 3000); }
    // Une seule fois, à l'arrivée de la version gratuite : sans compte relié, tout fichier est « sur ce téléphone ».
    if (info.role === 'main' && info.marks.places !== '2') {
      if (!info.marks.user) commit(Object.values(state.files).filter((f) => !f.place).map((f): Op => ({ table: 'files', id: f.id, set: { place: info.marks.device! } })));
      info.marks.places = '2'; void last.then(() => natif.mark({ key: 'places', value: '2' }));
    }
    if (info.role === 'main') { void natif.forget(); housekeeping(); setInterval(returns, 20_000); setInterval(auto.tick, 1000); }
    void natif.addListener('change', ({ ops }) => { seen++; waiting = true; state = applyOps(state, ops); tell(ops); cloud?.changed(ops); });
    void natif.addListener('resume', (s) => { void resumed(s); });
    void natif.addListener('night', ({ on }) => took({ ...phone.state, night: on }));
    void natif.addListener('go', (to) => phone.onTarget(to));
    void natif.addListener('back', () => phone.onBack());
    void natif.addListener('pause', () => { leftAt = Date.now(); cloud?.attend('none'); phone.onPause(); });
    return { state, userName: '', version: info.version, today: isoDay(), update, cloud: status(), updated: false, lock: NO_LOCK };
  },
  apply: (ops) => commit(ops, true),
  onChange: (f) => { tell = f; },
  onCloud: (f) => { cloudTell = f; },
  // Rien de tout cela sur un téléphone : fenêtres, menu du clic droit, icône près de l'horloge.
  onGo: nothing, onFlash: nothing, onEditMenu: nothing, edit: nothing, trayMenu: async () => [], trayPick: nothing, flashPin: nothing, nudgePin: nothing, openPicker: nothing, closePicker: nothing,
  openNote: nothing, openMain: nothing,
  openLink: (url) => { const to = linkOf(url); if (to) void natif.openUrl({ url: to }).then((r) => { if (!r.ok) alert('Aucune application de ce téléphone n’ouvre ce lien.'); }, console.warn); },
  // Le code à l'ouverture n'existe que sur Windows : un téléphone a déjà son propre verrou, et Android y chiffre déjà les données.
  onLock: nothing, openLock: noLock, setLock: noLock, removeLock: noLock, renewRescue: noLock, offerRescue: noLock, confirmLock: noLock, sealLater: nothing,
  setLanguage: (lang) => { phone.onPause(); void last.then(() => natif.setLanguage({ lang })); },
  onUpdate: (f) => { updateTell = f; }, checkUpdate: () => void look(), downloadUpdate: () => void download(), installUpdate: () => void install(), openDownloads: () => void natif.openUrl({ url: info.trial ? `https://github.com/${info.depot}` : `https://github.com/KasupNC/todo-mana-download/releases/${found ? 'tag/' + tagOf(found.version) : ''}` }),
  createUpdateKey: () => void natif.openUrl({ url: androidKeyPage(info.depot) }), saveUpdateKey: saveKey,

  signIn: (email, password, create) => cloud?.signIn(email.trim(), password, create) ?? closed(),
  signCode: (code) => cloud?.signCode(code) ?? closed(), changePassword: (old, next) => cloud?.changePassword(old, next) ?? closed(),
  twoStepStart: () => cloud?.twoStepStart() ?? shutOut(), twoStepConfirm: (factor, code) => cloud?.twoStepConfirm(factor, code) ?? closed(), twoStepRescue: (code) => cloud?.twoStepRescue(code) ?? shutOut(), signRescue: (code) => cloud?.signRescue(code) ?? closed(), twoStepOff: (code) => cloud?.twoStepOff(code) ?? closed(),
  // Les fichiers effacés quittent le téléphone tout de suite, sans attendre la prochaine ouverture.
  signOut: async (erase, sure) => { const r = await (cloud?.signOut(erase, sure) ?? { ok: true as const }); if (r.ok && erase) { await last; await natif.mark({ key: 'wiped', value: (info.marks.wiped = isoMinute()) }); await tidy(); } return r; },
  forgot: (email) => cloud?.forgot(email) ?? closed(), resetPassword: (email, code, next, phone) => cloud?.resetPassword(email, code, next, phone) ?? closed(),
  deleteAccount: (password, phone) => cloud?.deleteAccount(password, phone) ?? shutOut(), setOnline: (what, on) => cloud?.setOnline(what, on) ?? closed(), redeem: (key) => cloud?.redeem(key) ?? closed(),
  refreshCloud: () => void cloud?.refresh(), loadDevices: () => void cloud?.loadDevices(),
  renameDevice: (id, name) => cloud?.renameDevice(id, name) ?? closed(), removeDevice: (id) => cloud?.removeDevice(id) ?? closed(), removeOthers: () => cloud?.removeOthers() ?? closed(),
  lookSupport: (send) => void (send ? cloud?.sendSupport(true) : cloud?.lookSupport()),

  async saveBackup(format, name, word) {
    const wanted = fileName(name, format), done = (await natif.saveAs({ token: await stage(wanted, await backupBytes(format, word)), ...(format === 'todomana' ? { mime: 'application/octet-stream' } : {}) })).name;
    if (!done) return null;
    commit([setting('lastBackup', JSON.stringify({ at: isoMinute(), file: done }))]);
    return done;
  },
  setAuto: auto.setAuto, pickAutoFolder: auto.pickAutoFolder, openAutoFolder: auto.openAutoFolder, runAuto: auto.runAuto, setAutoWord: auto.setAutoWord,
  /** La feuille de src/interface/Print.tsx. Android propose lui-même une imprimante ou un fichier PDF, et répond quand il n'a plus besoin de la page. */
  async print(_mode, name, landscape) { return { file: '', problem: (await natif.print({ name, wide: landscape })).ok ? '' : 'Ce téléphone ne sait pas imprimer.' }; },
  async saveAgenda() {
    const file = (await natif.saveAs({ token: await agendaFile(), mime: 'text/calendar' })).name;
    return file ? { file, count: Object.values(state.tasks).filter(datedTodo).length } : null;
  },
  async pickBackup() {
    const f = (await natif.pickFiles({ max: 2 * 1024 * 1024 * 1024 })).files[0];
    if (!f) return null;
    const format = formatOf(f.name);
    if (!format) return { token: '', name: f.name, known: false, format: null, info: `Ce format n’est pas pris en charge. Choisissez un fichier ${FORMATS.map((x) => '.' + x.id).join(', ')}.` };
    sealed = null;
    let bytes: Uint8Array;
    try { bytes = await readFile(f.path); } catch { return { token: '', name: f.name, known: false, format, info: 'Ce fichier ne peut pas être ouvert.' }; }
    if (format !== 'todomana' || !isLocked(bytes)) return inside(f.name, format, bytes);
    sealed = { token: newId(), name: f.name, bytes };
    return { token: sealed.token, name: f.name, known: false, format, info: 'Cette sauvegarde est protégée par un mot de passe.', locked: true };
  },
  async unlockBackup(token, word) {
    const s = sealed;
    if (!s || s.token !== token) throw new Error('Choisissez à nouveau le fichier.');
    let plain = await openBackup(s.bytes, word);
    // Une copie de sécurité faite par un PC chiffré s'ouvre avec le code de secours de ce PC.
    if (plain === 'mot' && cleanRescue(word).length === 16) plain = await openBackup(s.bytes, cleanRescue(word).match(/.{4}/g)!.join('-'));
    if (plain === 'mot') return null;
    sealed = null;
    return plain === 'version' ? { token: '', name: s.name, known: false, format: 'todomana', info: 'Cette sauvegarde vient d’une version plus récente de Todo Mana. Mettez l’application à jour, puis réessayez.' } : inside(s.name, 'todomana', plain);
  },
  async restore(token, mode) {
    const b = picked.get(token);
    if (!b) throw new Error('Choisissez à nouveau le fichier.');
    const kept = mode === 'swap' ? (await natif.safety({ name: `Avant restauration ${isoMinute().replace('T', ' ').replace(':', 'h')}.todomana`, token: await stage('avant.todomana', writeFull(state, await allFiles())) })).where : null;
    // Un pense-bête posé sur le bureau d'un PC ne l'est pas sur ce téléphone : seul Android sait quels widgets existent.
    const ops = restoreOps(state, b, mode, thisDevice(), online()).map((o): Op => (o.table === 'pin_windows' && o.set ? { ...o, set: { ...o.set, shown: state.pin_windows[o.id]?.shown ?? false } } : o));
    checkOps(ops);
    for (const id of filesNeeded(ops)) if (b.files[id] && b.state.files[id]) { const name = safeName(b.state.files[id]!.name); await natif.keep({ token: await stage(name, b.files[id]!), id, name }); }
    commit(ops); picked.delete(token);
    return { changes: ops.filter((o) => o.set !== null && ['tasks', 'notes', 'lists', 'pins'].includes(o.table)).length, kept };
  },

  async pickImport() {
    const { files } = await natif.pickFiles({ many: true, max: IMPORT_MAX });
    if (!files.length) return null;
    if (files.some((f) => !f.token) || files.reduce((n, f) => n + f.size, 0) > IMPORT_MAX) return 'gros';
    return Promise.all(files.map(async (f) => ({ name: f.name, bytes: await readFile(f.path) })));
  },

  async attach(owner, wanted) {
    if (!holds(owner)) return [];
    const net = wanted && online(), big: TooBig[] = [];
    heavy.clear();
    for (const f of (await natif.pickFiles({ many: true, max: MAX_PICK })).files) {
      const why = !f.token || f.size > FILE_MAX ? 'max' : net && f.size > most() ? 'net' : net && f.size > room() ? 'room' : null, id = newId(), name = safeName(f.name);
      if (why) { heavy.set(id, { name: f.name, path: f.path, size: f.size, owner, net, from: f.token }); big.push({ token: id, name: f.name, size: f.size, image: !!f.token && PICTURE.includes(extension(f.name)), online: net, why }); continue; }
      await natif.keep({ token: f.token, id, name }); addFile(owner, id, name, f.size, net ? '' : thisDevice());
    }
    return big;
  },
  async keepHere(token) {
    const h = heavy.get(token);
    if (!h || !holds(h.owner) || h.size > FILE_MAX) throw new Error('Fichier refusé');
    const id = newId(), name = safeName(h.name);
    await natif.keep({ token: h.from, id, name }); addFile(h.owner, id, name, h.size, thisDevice()); heavy.delete(token);
  },
  async readBig(token) { const h = heavy.get(token); if (!h?.path) throw new Error('Fichier introuvable'); return readFile(h.path); },
  async attachSmall(token, bytes) {
    const h = heavy.get(token), net = !!h?.net && online();
    if (!h || !holds(h.owner) || bytes.length > (net ? Math.min(most(), room()) : FILE_MAX)) throw new Error('Image refusée');
    const id = newId(), name = safeName(h.name.replace(/\.[^.]*$/, '') + '.jpg');
    await natif.keep({ token: await stage(name, bytes), id, name }); addFile(h.owner, id, name, bytes.length, net ? '' : thisDevice()); heavy.delete(token);
  },
  async moveFile(id, net) {
    const f = state.files[id], row = (place: string): Op => ({ table: 'files', id, set: { place } });
    if (!f || !isJoined(f)) return 'Fichier introuvable.';
    if (!(await natif.exists({ id, name: f.name })).ok && !(!f.place && (await cloud?.fetchFile(f)))) return 'Ce fichier n’est pas sur ce téléphone. Réessayez quand il y sera arrivé.';
    if (!net) { if (!f.place) commit([row(thisDevice())]); return ''; }
    if (!f.place) return '';
    if (!online()) return 'Activez d’abord « Fonds d’écran et pièces jointes en ligne » dans « Gestion du compte ».';
    if (f.size > most()) return `En ligne, la limite est de ${mega()} par fichier. Celui-ci reste sur ce téléphone.`;
    if (f.size > room()) return 'La place manque dans votre espace en ligne. Le fichier reste sur ce téléphone.';
    commit([row('')]); return '';
  },
  async openFile(id) {
    const f = state.files[id];
    if (!f) return 'Fichier introuvable.';
    const here = (await natif.exists({ id, name: f.name })).ok;
    if (f.place && f.place !== thisDevice() && !here) return `Ce fichier est resté sur « ${status().devices.find((d) => d.id === f.place)?.name ?? 'un autre appareil'} ». Ouvrez-le depuis cet appareil.`;
    if (!here && !(!f.place && (await cloud?.fetchFile(f)))) return info.marks.user && !f.place ? 'Ce fichier n’est pas encore arrivé dans le cloud. Réessayez plus tard.' : 'Ce fichier n’est plus sur ce téléphone.';
    // Une application jointe ne s'ouvre jamais d'ici : elle s'installerait avec l'autorisation donnée à Todo Mana pour ses mises à jour.
    if (/\.(apk|apks|apkm|xapk)$/i.test(f.name)) { const r = await natif.saveAs({ token: await stage(safeName(f.name), await readFile(phone.filePath(f))) }); return r.name && `« ${r.name} » est une application : Todo Mana l’a enregistrée, sans l’ouvrir. Ne l’installez que si vous connaissez son origine.`; }
    return (await natif.openFile({ id, name: f.name })).ok ? '' : 'Aucune application ne peut ouvrir ce fichier.';
  },
  async pickImage() {
    const f = (await natif.pickFiles({ images: true, max: MAX_PICK })).files[0];
    if (!f) return null;
    if (!f.token) throw new Error('Cette image dépasse 100 Mo.');
    return { bytes: await readFile(f.path), name: f.name };
  },
  async saveImage(bytes, mime, name, tone) {
    if (!/^image\/(png|jpeg|webp)$/.test(mime) || bytes.length > FILE_MAX) throw new Error('Image refusée');
    const id = newId(), clean = safeName(name);
    await natif.keep({ token: await stage(clean, bytes), id, name: clean });
    commit([{ table: 'files', id, set: { kind: 'image', name: clean, mime, size: bytes.length, tone, place: online() && bytes.length <= Math.min(most(), room()) ? '' : thisDevice(), position: lastPosition(Object.values(state.files)) } }]);
    return id;
  },
} satisfies Bridge;

/** Donne à nuage.ts ce dont il a besoin, puis lui passe la main. */
export const link = { state: () => state, commit, outbox, pending: () => waiting, start(n: Cloud): void { cloud = n; cloudTell(n.status); }, show(c: CloudStatus): void { cloudTell(c); } };
