/** Sauvegarde et restauration : .todomana (complet), .json, .csv (tâches) et .md (notes). */
import { locale, many as severals } from '../langues/langue';
import { everyLang, words } from '../langues/mots';
import { NET_MAX } from './cloud';
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { deleteList, deleteNote, deletePin, deleteTask, EVERY_MAX, isJoined, listName, ownerOf, stepsOf } from './actions';
import { categoriesOf, CATEGORY_COLORS, CATEGORY_MAX, LEVELS, levelName } from './categories';
import { isHex, PAPER } from './colors';
import { linesOf, save } from './notes';
import { isDay, isMinute, isRepeat, repeatFrom, repeatLabel } from './dates';
import { fromParts, saved, spanOf, type Dated } from './horaire';
import { applyOps, DEFAULT_LIST, lastPosition, newId, sorted, type FileRow, type Op, type State } from './schema';
import { DEFAULTS, PORTABLE, readSettings, sameShape, setting, type Settings } from './settings';
import { SUPPORT_KINDS, SUPPORT_MAX } from './support';

export type Format = 'todomana' | 'json' | 'csv' | 'md';
export const FORMATS: { id: Format; name: string; what: string; back: string; seen: string }[] = [
  { id: 'todomana', name: 'Sauvegarde complète', what: 'Tâches, notes, pense-bêtes, images, fichiers joints et réglages. Conseillé.', back: 'Tout revient comme avant : tâches, notes, pense-bêtes, images et réglages.', seen: 'Sauvegarde complète reconnue' },
  { id: 'json', name: 'Données JSON', what: 'Tâches, notes et pense-bêtes, lisibles par d’autres logiciels. Sans images.', back: 'Tâches, notes et pense-bêtes. Les images et les réglages ne changent pas.', seen: 'Données JSON reconnues' },
  { id: 'csv', name: 'Tableau CSV', what: 'Tâches seulement, à ouvrir dans Excel.', back: 'Tâches et listes seulement.', seen: 'Tableau CSV reconnu' },
  { id: 'md', name: 'Texte Markdown', what: 'Notes seulement, lisibles dans un éditeur de texte. Sans mise en forme.', back: 'Notes seulement.', seen: 'Texte Markdown reconnu' },
];
export function formatOf(file: string): Format | null { const e = file.toLowerCase().split('.').pop(); return FORMATS.find((f) => f.id === e)?.id ?? null; }

/** Contenu lu dans un fichier, vérifié et prêt à être ajouté. */
export interface Backup { format: Format; /** Vient d'une autre application (importer.ts) : ni identifiants ni couleurs, tout se compare par le nom. */ foreign?: boolean; state: State; settings: Partial<Settings>; files: Record<string, Uint8Array> }
export class BadFile extends Error {}
const VERSION = 1;

// ---------------------------------------------------------------- écriture

/** Le début et la fin, tels que l'échéance les donne. */
const span = (t: Dated) => { const x = spanOf(t); return x ? saved(x) : null; };
function toJson(s: State, full: boolean): object {
  const o = readSettings(s), image = (b: string | null) => (full || !b?.startsWith('image:') ? b : null);
  return {
    application: 'Todo Mana', version: VERSION, date: new Date().toISOString(),
    groupes: sorted(s.list_groups).map((g) => ({ id: g.id, nom: g.name, ouvert: g.open })),
    listes: sorted(s.lists).map((l) => ({ id: l.id, nom: l.name, couleur: l.color, emoji: l.emoji, groupe: l.group_id, fond: image(l.background) })),
    categories: sorted(s.categories).map((c) => ({ id: c.id, nom: c.name, couleur: c.color })),
    taches: sorted(s.tasks).map((t) => ({
      id: t.id, liste: t.list_id, titre: t.title, terminee: t.done, terminee_le: t.done_at, importante: t.star, criticite: t.level, categories: categoriesOf(s, t).map((c) => c.id), ma_journee: t.my_day, echeance: t.due, debut: span(t)?.start_at ?? null, fin: span(t)?.end_at ?? null, rappel: t.reminder, rappel_repete: s.alarms[t.id]?.every ?? 0, repetition: t.repeat, jour_repetition: t.repeat_day,
      note: t.note, creee_le: t.created_at, etapes: stepsOf(s, t.id).map((e) => ({ id: e.id, texte: e.text, terminee: e.done, categories: categoriesOf(s, e).map((c) => c.id) })),
    })),
    notes: sorted(s.notes).map((n) => ({ id: n.id, titre: n.title, texte: n.body, ...(n.rich ? { mise_en_forme: JSON.parse(n.rich) as unknown } : {}), creee_le: n.created_at, modifiee_le: n.updated_at })),
    pense_betes: sorted(s.pins).map((p) => { const w = s.pin_windows[p.id]; return { id: p.id, genre: p.kind, cible: p.ref, titre: p.title, texte: p.text, couleur: p.color, sur_le_bureau: w?.shown ?? false, premier_plan: w?.top ?? false, x: w?.x ?? null, y: w?.y ?? null, largeur: w?.w ?? 262, hauteur: w?.h ?? 240 }; }),
    ...(full ? {
      fichiers: sorted(s.files).map((f) => ({ id: f.id, genre: f.kind, tache: f.task_id, nom: f.name, type: f.mime, taille: f.size, ton: f.tone, lieu: f.place })),
      reglages: Object.fromEntries(PORTABLE.map((k) => [k, o[k]])),
      // Avec leur clé, sans laquelle les réponses à venir n'arriveraient plus sur le PC où la sauvegarde est rendue.
      support: Object.values(s.feedback).filter((m) => !m.cleared).map((m) => ({
        id: m.id, cle: m.key, serveur: m.server, genre: m.kind, partie: m.part, appareil: m.device, importance: m.importance, message: m.message, email: m.email, cree_le: m.created_at, envoye_le: m.sent_at, supprime_le: m.removed, avis_vu: m.seen,
        reponses: Object.values(s.feedback_replies).filter((r) => r.message_id === m.id).map((r) => ({ id: r.id, auteur: r.author, texte: r.text, le: r.at, envoyee: r.sent, lue: r.read })),
      })),
    } : {}),
  };
}
/** Déjà serrés : les serrer encore ne gagne rien, et un téléphone y passerait des secondes. */
const PACKED = /\.(jpe?g|png|webp|gif|avif|heic|mp[34]|m4a|mov|webm|ogg|zip|7z|rar|docx|xlsx|pptx|odt|ods|odp|apk|todomana)$/i;
export function writeFull(s: State, files: Record<string, Uint8Array>): Uint8Array {
  const zip: Zippable = { 'donnees.json': strToU8(JSON.stringify(toJson(s, true), null, 1)) };
  for (const f of Object.values(s.files)) if (files[f.id]) zip['fichiers/' + f.id] = [files[f.id]!, { level: PACKED.test(f.name) ? 0 : 6 }];
  return zipSync(zip, { level: 6 });
}

/** Excel exécute une cellule qui commence par = + - @ : une apostrophe devant la garde en texte. */
const cell = (v: string) => { const x = /^[=+\-@\t\r]/.test(v) ? "'" + v : v; return /[";\n\r]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
export function writeCsv(s: State): string {
  const w = words(), yes = (b: unknown) => (b ? w.yes : w.no);
  const rows = sorted(s.tasks).map((t) => [listName(s, t.list_id), t.title, yes(t.done), yes(t.star), t.my_day ?? '', t.due ?? '', t.reminder?.replace('T', ' ') ?? '', repeatLabel(t.repeat), stepsOf(s, t.id).map((e) => (e.done ? '[x] ' : '[ ] ') + e.text).join('\n'), t.note, levelName(t.level), categoriesOf(s, t).map((c) => c.name).join('\n'), span(t)?.start_at?.replace('T', ' ') ?? '', span(t)?.end_at?.replace('T', ' ') ?? '']);
  return '\ufeff' + [w.head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
}
export function writeMd(s: State): string {
  return sorted(s.notes).map((n) => '# ' + (n.title.replace(/\s+/g, ' ').trim() || 'Sans titre') + '\n\n' + n.body.replace(/\r\n?/g, '\n').replace(/^(\\*#)/gm, '\\$1').trimEnd() + '\n').join('\n');
}
export function writeBackup(s: State, format: Format, files: Record<string, Uint8Array>): Uint8Array {
  return format === 'todomana' ? writeFull(s, files) : strToU8(format === 'json' ? JSON.stringify(toJson(s, false), null, 2) : format === 'csv' ? writeCsv(s) : writeMd(s));
}

// ---------------------------------------------------------------- lecture

type Any = Record<string, unknown>;
const arr = (v: unknown): Any[] => (Array.isArray(v) ? v.filter((x): x is Any => !!x && typeof x === 'object') : []);
const str = (v: unknown, max = 200000): string => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const idOf = (v: unknown): string => (typeof v === 'string' && /^[\w-]{1,64}$/.test(v) ? v : newId());
const date = (v: unknown): string => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : new Date().toISOString());
const levelOf = (v: unknown): string | null => LEVELS.find(([k, name]) => k === v || (typeof v === 'string' && [flat(name), ...everyLang().map((l) => words(l).levels[LEVELS.findIndex((x) => x[0] === k)])].includes(flat(v))))?.[0] ?? null;
const repeatOf = (v: unknown): string | null => (isRepeat(v) ? v : null);

export function empty(): State { return { list_groups: {}, lists: {}, tasks: {}, steps: {}, categories: {}, notes: {}, pins: {}, files: {}, pin_windows: {}, settings: {}, reminded: {}, alarms: {}, feedback: {}, feedback_replies: {}, bin: {} }; }

function fromJson(text: string, format: Format, files: Record<string, Uint8Array>): Backup {
  let d: Any;
  try { d = JSON.parse(text.replace(/^\ufeff/, '')); } catch { throw new BadFile('Ce fichier est abîmé ou incomplet.'); }
  if (!d || d.application !== 'Todo Mana') throw new BadFile('Ce fichier ne vient pas de Todo Mana.');
  if (typeof d.version !== 'number' || d.version > VERSION) throw new BadFile('Ce fichier vient d’une version plus récente de Todo Mana. Mettez l’application à jour.');
  const s = empty(), now = new Date().toISOString();
  arr(d.groupes).forEach((g, i) => { const id = idOf(g.id); s.list_groups[id] = { id, name: str(g.nom, 200) || 'Groupe', open: g.ouvert !== false, position: i + 1, created_at: now, updated_at: now }; });
  arr(d.fichiers).forEach((f, i) => { const id = idOf(f.id); if (files[id]) s.files[id] = { id, kind: f.genre === 'image' || f.genre === 'note' || f.genre === 'sound' ? f.genre : 'attachment', task_id: str(f.tache, 80) || null, name: str(f.nom, 255) || 'Fichier', mime: str(f.type, 100), size: files[id]!.length, tone: f.ton === 'l' || f.ton === 'd' ? f.ton : null, place: str(f.lieu, 80), position: i + 1, created_at: now, updated_at: now }; });
  const bg = (v: unknown) => { const b = str(v, 100); return b.startsWith('image:') ? (s.files[b.slice(6)] ? b : null) : b || null; };
  arr(d.listes).forEach((l, i) => { const id = idOf(l.id), g = str(l.groupe, 80), c = str(l.couleur, 20); s.lists[id] = { id, name: str(l.nom, 200) || 'Liste', color: PAPER[c] ? c : null, emoji: str(l.emoji, 40), group_id: s.list_groups[g] ? g : null, background: bg(l.fond), position: i + 1, created_at: now, updated_at: now }; });
  arr(d.categories).forEach((c, i) => { const id = idOf(c.id); s.categories[id] = { id, name: str(c.nom, CATEGORY_MAX) || 'Catégorie', color: isHex(c.couleur) ? c.couleur : CATEGORY_COLORS[i % CATEGORY_COLORS.length]!, position: i + 1, created_at: now, updated_at: now }; });
  const named = (v: unknown) => (Array.isArray(v) ? v.filter((c): c is string => typeof c === 'string' && !!s.categories[c]).join(',') : '');
  arr(d.taches).forEach((t, i) => {
    const id = idOf(t.id), l = str(t.liste, 80), at = date(t.creee_le);
    s.tasks[id] = {
      id, list_id: s.lists[l] ? l : DEFAULT_LIST, title: str(t.titre, 2000) || 'Tâche', done: t.terminee === true, done_at: t.terminee === true ? date(t.terminee_le) : null, star: t.importante === true, my_day: isDay(t.ma_journee) ? t.ma_journee : null,
      ...fromParts(t.echeance, t.debut, t.fin), reminder: isMinute(t.rappel) ? t.rappel : null, repeat: repeatOf(t.repetition), repeat_day: num(t.jour_repetition), note: str(t.note), level: levelOf(t.criticite), categories: named(t.categories), position: i + 1, created_at: at, updated_at: now,
    };
    const every = Math.round(num(t.rappel_repete) ?? 0);
    if (every >= 1 && every <= EVERY_MAX) s.alarms[id] = { id, every, next: null };
    arr(t.etapes).forEach((e, j) => { const k = idOf(e.id); s.steps[k] = { id: k, task_id: id, text: str(e.texte, 2000), done: e.terminee === true, categories: named(e.categories), position: j + 1, created_at: at, updated_at: now }; });
  });
  arr(d.notes).forEach((n, i) => { const id = idOf(n.id); s.notes[id] = { id, title: str(n.titre, 2000), ...(Array.isArray(n.mise_en_forme) ? save(linesOf({ body: str(n.texte, 2000000), rich: JSON.stringify(n.mise_en_forme) })) : { body: str(n.texte, 2000000), rich: '' }), position: i + 1, created_at: date(n.creee_le), updated_at: date(n.modifiee_le) }; });
  for (const f of Object.values(s.files)) if (isJoined(f) && !ownerOf(s, f)) delete s.files[f.id];
  arr(d.pense_betes).forEach((p, i) => {
    const id = idOf(p.id), kind = ['list', 'task', 'note'].includes(p.genre as string) ? (p.genre as string) : 'text', ref = str(p.cible, 80);
    if ((kind === 'list' && !s.lists[ref] && ref !== DEFAULT_LIST) || (kind === 'task' && !s.tasks[ref]) || (kind === 'note' && !s.notes[ref])) return;
    s.pins[id] = { id, kind, ref: kind === 'text' ? null : ref, title: str(p.titre, 200), text: str(p.texte), color: isHex(p.couleur) ? p.couleur : '#FFD94A', position: i + 1, created_at: now, updated_at: now };
    s.pin_windows[id] = { id, x: num(p.x), y: num(p.y), w: Math.min(1200, Math.max(200, num(p.largeur) ?? 262)), h: Math.min(1200, Math.max(120, num(p.hauteur) ?? 240)), shown: p.sur_le_bureau === true, top: p.premier_plan === true };
  });
  arr(d.support).forEach((m) => {
    const id = idOf(m.id), past = (v: unknown) => (v ? date(v) : '');
    s.feedback[id] = { id, key: str(m.cle, 200), server: str(m.serveur, 200), kind: Object.hasOwn(SUPPORT_KINDS, str(m.genre, 20)) ? str(m.genre, 20) : 'avis', part: str(m.partie, 100), device: str(m.appareil, 100), importance: str(m.importance, 100), message: str(m.message, SUPPORT_MAX), email: str(m.email, 320), file_id: null, created_at: date(m.cree_le), sent_at: past(m.envoye_le), removed: past(m.supprime_le), seen: m.avis_vu === true, cleared: false };
    arr(m.reponses).forEach((r) => { const k = idOf(r.id), team = r.auteur === 'equipe'; s.feedback_replies[k] = { id: k, message_id: id, author: team ? 'equipe' : 'moi', text: str(r.texte, SUPPORT_MAX), at: date(r.le), sent: team || r.envoyee === true, read: !team || r.lue === true }; });
  });
  const settings: Partial<Settings> = {}, r = d.reglages as Any | undefined;
  if (r && typeof r === 'object') for (const k of PORTABLE) if (Object.hasOwn(r, k) && sameShape(r[k], DEFAULTS[k])) (settings as Any)[k] = r[k];
  if (settings.backgrounds) settings.backgrounds = Object.fromEntries(Object.entries(settings.backgrounds).map(([k, v]) => [k, bg(v)]).filter((x): x is [string, string] => !!x[1]));
  return { format, state: s, settings, files };
}

export function parseCsv(text: string, by?: string): string[][] {
  const t = text.replace(/^\ufeff/, ''), first = t.slice(0, t.search(/\r?\n|$/)), sep = by ? by : first.includes(';') ? ';' : first.includes('\t') ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [], v = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (q) { if (c === '"') { if (t[i + 1] === '"') { v += '"'; i++; } else q = false; } else v += c; }
    else if (c === '"' && v === '') q = true;
    else if (c === sep) { row.push(v); v = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(v); rows.push(row); row = []; v = ''; }
    else v += c;
  }
  if (v || row.length) { row.push(v); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
export const flat = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
/** Accepte aussi les dates JJ/MM/AAAA, car Excel les réécrit ainsi, et MM/JJ/AAAA pour une personne qui a réglé Windows sur l'anglais des États-Unis. */
export function dayFrom(v: string): string | null { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(v.trim()), us = locale() === 'en-US' ? 1 : 0, d = m ? `${m[3]}-${m[2 - us]!.padStart(2, '0')}-${m[1 + us]!.padStart(2, '0')}` : v.trim().slice(0, 10); return isDay(d) ? d : null; }

function fromCsv(text: string): Backup {
  const rows = parseCsv(text), head = (rows.shift() ?? []).map(flat), col = (n: string) => head.indexOf(flat(n)), at = words().head.map((_, i) => Math.max(...everyLang().map((l) => col(words(l).head[i]!)))), s = empty(), now = new Date().toISOString();
  if (at[1]! < 0) throw new BadFile('Ce tableau n’a pas de colonne « Tâche ».');
  const groups: Record<string, string> = {}, byName: Record<string, string> = Object.fromEntries(everyLang().map((l) => [flat(words(l).tasks), DEFAULT_LIST]));
  rows.forEach((r, i) => {
    const get = (k: number) => { const v = at[k]! < 0 ? '' : r[at[k]!] ?? ''; return /^'[=+\-@\t\r]/.test(v) ? v.slice(1) : v; }, yes = (k: number) => ['oui', 'vrai', 'true', '1', 'x', 'yes', 'si', 'verdadero'].includes(flat(get(k)));
    const title = get(1).trim(), list = get(0).trim();
    if (!title) return;
    if (list && !byName[flat(list)]) { const id = newId(); byName[flat(list)] = id; s.lists[id] = { id, name: list, color: null, emoji: '', group_id: null, background: null, position: i + 1, created_at: now, updated_at: now }; }
    const labels = get(11).split(/\r?\n/).map((x) => x.trim().slice(0, CATEGORY_MAX)).filter(Boolean).map((name) => { const k = (groups[flat(name)] ??= newId()), n = Object.keys(s.categories).length; s.categories[k] ??= { id: k, name, color: CATEGORY_COLORS[n % CATEGORY_COLORS.length]!, position: n + 1, created_at: now, updated_at: now }; return k; });
    const id = newId(), hour = /(\d{1,2}):(\d{2})/.exec(get(6)), rd = dayFrom(get(6)), rem = rd && hour ? `${rd}T${hour[1]!.padStart(2, '0')}:${hour[2]}` : null, done = yes(2), when = (v: string) => { const d = dayFrom(v), h = /(\d{1,2}):(\d{2})/.exec(v); return d && h ? `${d}T${h[1]!.padStart(2, '0')}:${h[2]}` : d; };
    s.tasks[id] = { id, list_id: list ? byName[flat(list)]! : DEFAULT_LIST, title, done, done_at: done ? now : null, star: yes(3), my_day: dayFrom(get(4)), ...fromParts(dayFrom(get(5)), when(get(12)), when(get(13))), reminder: isMinute(rem) ? rem : null, repeat: repeatFrom(get(7)), repeat_day: null, note: get(9), level: levelOf(get(10)), categories: [...new Set(labels)].join(','), position: i + 1, created_at: now, updated_at: now };
    get(8).split(/\r?\n/).filter((x) => x.trim()).forEach((e, j) => { const k = newId(), m = /^\[( |x|X)\]\s*(.*)$/.exec(e.trim()); s.steps[k] = { id: k, task_id: id, text: m ? m[2]! : e.trim(), done: !!m && m[1] !== ' ', categories: '', position: j + 1, created_at: now, updated_at: now }; });
  });
  return { format: 'csv', state: s, settings: {}, files: {} };
}
function fromMd(text: string): Backup {
  const s = empty(), now = new Date().toISOString();
  let title: string | null = null, body: string[] = [], n = 0;
  const flush = () => { const b = body.join('\n').replace(/^\n+|\n+$/g, '').replace(/^\\(\\*#)/gm, '$1'); if (title === null && !b.trim()) return; const id = newId(); s.notes[id] = { id, title: title ?? 'Note', body: b, rich: '', position: ++n, created_at: now, updated_at: now }; };
  for (const line of text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split('\n')) { const m = /^# (.*)$/.exec(line); if (m) { flush(); title = m[1]!.trim(); body = []; } else body.push(line); }
  flush();
  return { format: 'md', state: s, settings: {}, files: {} };
}
/** Taille maximale acceptée une fois le fichier ouvert, pour ne pas bloquer le PC sur un fichier piégé. */
const MAX = 1024 * 1024 * 1024;
export function readBackup(format: Format, bytes: Uint8Array): Backup {
  if (format === 'csv') return fromCsv(strFromU8(bytes));
  if (format === 'md') return fromMd(strFromU8(bytes));
  if (format === 'json') return fromJson(strFromU8(bytes), 'json', {});
  let zip: Record<string, Uint8Array>, total = 0;
  try { zip = unzipSync(bytes, { filter: (f) => { total += f.originalSize; if (total > MAX) throw new BadFile('Cette sauvegarde est trop grosse.'); return f.name === 'donnees.json' || /^fichiers\/[\w-]{1,80}$/.test(f.name); } }); }
  catch (e) { throw e instanceof BadFile ? e : new BadFile('Ce fichier est abîmé ou incomplet.'); }
  if (!zip['donnees.json']) throw new BadFile('Ce fichier ne vient pas de Todo Mana.');
  return fromJson(strFromU8(zip['donnees.json']), 'todomana', Object.fromEntries(Object.entries(zip).filter(([k]) => k.startsWith('fichiers/')).map(([k, v]) => [k.slice(9), v])));
}

const plural = (n: number, one: string, many: string) => `${n} ${severals(n) ? many : one}`;
export function summary(b: Backup): string {
  const s = b.state, n = (x: object) => Object.keys(x).length;
  return [n(s.tasks) && plural(n(s.tasks), 'tâche', 'tâches'), n(s.lists) && plural(n(s.lists), 'liste', 'listes'), n(s.notes) && plural(n(s.notes), 'note', 'notes'), n(s.pins) && plural(n(s.pins), 'pense-bête', 'pense-bêtes'), n(s.files) && plural(n(s.files), 'image ou fichier', 'images et fichiers')].filter(Boolean).join(', ') || 'Aucune donnée dans ce fichier';
}

// ---------------------------------------------------------------- restauration

/**
 * « add » : rien n'est effacé ni modifié, on ajoute ce qui manque.
 * « swap » : les données du même genre que le fichier sont remplacées.
 */
/** « here » : cet appareil ; « online » : la personne peut garder des fichiers en ligne. Un fichier rendu par une sauvegarde est sur cet appareil. */
export function restoreOps(now: State, b: Backup, mode: 'add' | 'swap', here = '', online = false): Op[] {
  const ops: Op[] = [], src = b.state, both = b.format === 'todomana' || b.format === 'json';
  let s = now;
  const push = (list: Op[]) => { ops.push(...list); s = applyOps(s, list); };
  const put = (table: Op['table'], row: { id: string }, extra: object = {}) => { const { id, ...set } = row; push([{ table, id, set: { ...set, ...extra } } as Op]); };
  if (mode === 'swap') {
    if (b.format !== 'md') {
      // Un tableau CSV ne connaît que les noms : une liste du même nom garde sa couleur, son émoji et son pense-bête.
      const keep = b.format === 'csv' ? new Set(Object.values(src.lists).map((l) => flat(l.name))) : new Set<string>();
      for (const t of Object.values(s.tasks)) push(deleteTask(s, t.id));
      for (const l of Object.values(s.lists)) if (!keep.has(flat(l.name))) push(deleteList(s, l.id));
    }
    if (both) { for (const g of Object.values(s.list_groups)) push([{ table: 'list_groups', id: g.id, set: null }]); for (const p of Object.values(s.pins)) push(deletePin(p.id)); for (const c of Object.values(s.categories)) push([{ table: 'categories', id: c.id, set: null }]); }
    if (both || b.format === 'md') for (const n of Object.values(s.notes)) push(deleteNote(s, n.id));
    if (b.format === 'todomana') for (const f of Object.values(s.files)) push([{ table: 'files', id: f.id, set: null }]);
  }
  const groupIds: Record<string, string> = {}, listIds: Record<string, string> = { [DEFAULT_LIST]: DEFAULT_LIST }, shift = (rows: { position: number }[]) => (rows.length ? lastPosition(rows) : 0);
  const gp = shift(Object.values(s.list_groups)), lp = shift(Object.values(s.lists)), tp = shift(Object.values(s.tasks)), np = shift(Object.values(s.notes)), pp = shift(Object.values(s.pins));
  for (const g of Object.values(src.list_groups)) { const same = b.foreign ? Object.values(s.list_groups).find((x) => flat(x.name) === flat(g.name)) : undefined; if (same) groupIds[g.id] = same.id; else if (!s.list_groups[g.id]) put('list_groups', g, { position: gp + g.position }); }
  for (const f of Object.values(src.files)) if (!s.files[f.id] && (f.kind === 'image' || f.kind === 'sound')) put('files', f, { place: f.place || !online || f.size > NET_MAX ? here : '' });
  for (const l of Object.values(src.lists)) {
    const same = s.lists[l.id] ?? (b.format === 'csv' ? Object.values(s.lists).find((x) => flat(x.name) === flat(l.name) && (!b.foreign || !l.group_id || x.group_id === (groupIds[l.group_id] ?? l.group_id))) : undefined);
    listIds[l.id] = same?.id ?? l.id;
    if (!same) put('lists', l, { position: lp + l.position, ...(l.group_id && groupIds[l.group_id] ? { group_id: groupIds[l.group_id] } : {}) });
  }
  // Une catégorie du même nom n'est pas ajoutée deux fois, d'où qu'elle vienne.
  const categoryIds: Record<string, string> = {}, cp = shift(Object.values(s.categories)), labels = (v: string) => [...new Set(v.split(',').map((c) => categoryIds[c]).filter(Boolean))].join(',');
  for (const c of Object.values(src.categories)) { const same = s.categories[c.id] ?? Object.values(s.categories).find((x) => flat(x.name) === flat(c.name)); categoryIds[c.id] = same?.id ?? c.id; if (!same) put('categories', c, { position: cp + c.position }); }
  const mark = (t: { list_id: string; title: string; due: string | null; done: boolean }, list: string) => [list, t.title, t.due, t.done].join('\u0000');
  const seen = b.format === 'csv' ? new Set(Object.values(s.tasks).map((t) => mark(t, t.list_id))) : null, added = new Set<string>();
  for (const t of Object.values(src.tasks)) {
    const list = listIds[t.list_id] ?? DEFAULT_LIST;
    if (s.tasks[t.id] || seen?.has(mark(t, list))) continue;
    added.add(t.id); put('tasks', t, { list_id: list, categories: labels(t.categories), position: tp + t.position });
    if (src.alarms[t.id]) put('alarms', src.alarms[t.id]!);
  }
  for (const e of Object.values(src.steps)) if (added.has(e.task_id) && !s.steps[e.id]) put('steps', e, { categories: labels(e.categories) });
  const notesSeen = b.format === 'md' || b.foreign ? new Set(Object.values(s.notes).map((n) => n.title + '\u0000' + n.body.trim())) : null;
  for (const n of Object.values(src.notes)) if (!s.notes[n.id] && !notesSeen?.has(n.title + '\u0000' + n.body.trim())) { added.add(n.id); put('notes', n, { position: np + n.position }); }
  for (const f of Object.values(src.files)) if (isJoined(f) && added.has(f.task_id ?? '') && !s.files[f.id]) put('files', f, { place: f.place || !online || f.size > NET_MAX ? here : '' });
  // Un fichier resté sur un autre appareil n'est pas dans la sauvegarde : sa tâche ou sa note le retrouve, sinon l'autre appareil l'effacerait.
  for (const f of Object.values(now.files)) if (f.place && f.place !== here && !s.files[f.id] && added.has(f.task_id ?? '')) put('files', f);
  for (const p of Object.values(src.pins)) {
    const twin = p.ref && Object.values(s.pins).some((x) => x.kind === p.kind && x.ref === p.ref);
    if (s.pins[p.id] || twin) continue;
    put('pins', p, { position: pp + p.position }); if (src.pin_windows[p.id]) put('pin_windows', src.pin_windows[p.id]!);
  }
  // Les échanges avec le support s'ajoutent toujours : seul l'administrateur les supprime.
  for (const m of Object.values(src.feedback)) if (!s.feedback[m.id]) { put('feedback', m); for (const r of Object.values(src.feedback_replies)) if (r.message_id === m.id && !s.feedback_replies[r.id]) put('feedback_replies', r); }
  if (b.format === 'todomana' && mode === 'swap') for (const [k, v] of Object.entries(b.settings)) push([setting(k as keyof Settings, v as never)]);
  return ops;
}
/** Fichiers de la sauvegarde que ces modifications utilisent. */
export function filesNeeded(ops: Op[]): string[] { return ops.filter((o): o is Extract<Op, { table: 'files' }> => o.table === 'files' && o.set !== null).map((o) => o.id); }
export type { FileRow };
