/**
 * Importer les données d'autres applications, à partir des fichiers qu'elles exportent (2026-12-28).
 * L'application d'origine est reconnue au contenu du fichier. Rien n'est effacé : les tâches et les notes s'ajoutent.
 * Ce qui n'existe pas dans Todo Mana est écrit dans la note de la tâche plutôt que perdu en silence.
 */
import { clock } from '../langues/langue';
import { unzipSync } from 'fflate';
import { CATEGORY_COLORS, CATEGORY_MAX } from './categories';
import { isDay, isoDay, isoMinute, isRepeat, newRule, nextDate, onDays, readRule, writeRule } from './dates';
import { BadFile, dayFrom, empty, flat, parseCsv, restoreOps, summary, type Backup } from './formats';
import { iso, lastDay, num, saved, shift } from './horaire';
import { delayed, readIcs, type Agenda } from './ics';
import { DEFAULT_LIST, newId, type Op, type State } from './schema';

export interface Source { name: string; bytes: Uint8Array }
/** Les colonnes d'un tableau inconnu, et ce qu'on y a reconnu : la personne peut corriger. */
export const FIELDS = [['title', 'Nom de la tâche'], ['list', 'Liste'], ['due', 'Échéance'], ['done', 'Terminée'], ['star', 'Importante'], ['level', 'Criticité'], ['categories', 'Catégories'], ['note', 'Note'], ['steps', 'Étapes']] as const;
export type Field = (typeof FIELDS)[number][0];
export type Columns = Record<Field, number>;
export interface Found { /** « Todoist », « Tableau »… */ from: string; info: string; backup: Backup; /** Ce qui n'est pas repris, une phrase par ligne. */ missed: string[]; table?: { names: string[]; columns: Columns }; /** Un agenda : ses événements déjà passés, qu'on peut reprendre aussi, en tâches effectuées. */ past?: number; /** Une tâche écrite par Todo Mana dans un agenda, et son identité d'origine. */ own?: Map<string, string> }

/** Au-delà, un fichier piégé bloquerait le PC. */
export const IMPORT_MAX = 200 * 1024 * 1024;
const TITLE = 2000, NOTE = 200000;
type Any = Record<string, unknown>;
const obj = (v: unknown): v is Any => !!v && typeof v === 'object' && !Array.isArray(v), arr = (v: unknown): Any[] => (Array.isArray(v) ? v.filter(obj) : []), str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** Une tâche telle qu'on l'a comprise, avant de la ranger. */
interface Item { title: string; note?: string; /** Phrases ajoutées sous la note. */ extra?: (string | false | null | undefined)[]; done?: boolean; doneAt?: string | null; star?: boolean; level?: string | null; /** Étiquettes, qui deviennent des catégories. */ labels?: string[]; due?: string | null; reminder?: string | null; repeat?: string | null; created?: string; start?: string | null; end?: string | null; /** Le jour du mois d'une répétition, quand l'échéance ne le dit pas. */ day?: number; steps?: { text: string; done: boolean; labels?: string[] }[] }

class Pile {
  s: State = empty(); missed = new Set<string>(); from = new Set<string>(); past = 0; calendar = false; own = new Map<string, string>();
  private n = 0; private known = new Map<string, string>();
  constructor(readonly now: Date) {}
  private at() { return { position: ++this.n, created_at: this.now.toISOString(), updated_at: this.now.toISOString() }; }
  /** La boîte de réception des autres applications devient « Tâches ». */
  list(name: string, group = ''): string {
    const n = clean(name).slice(0, 200), g = clean(group).slice(0, 200);
    if (!n || (!g && INBOX.has(flat(n)))) return DEFAULT_LIST;
    const key = flat(g) + '\u0000' + flat(n), old = this.known.get(key); if (old) return old;
    const id = newId(); this.known.set(key, id); this.s.lists[id] = { id, name: n, color: null, emoji: '', group_id: g ? this.group(g) : null, background: null, ...this.at() };
    return id;
  }
  private group(name: string): string {
    const key = 'g\u0000' + flat(name), old = this.known.get(key); if (old) return old;
    const id = newId(); this.known.set(key, id); this.s.list_groups[id] = { id, name, open: true, ...this.at() };
    return id;
  }
  /** Une étiquette devient une catégorie, avec la couleur d'origine quand elle est connue. */
  category(name: string, color?: string): string {
    const n = clean(name).slice(0, CATEGORY_MAX); if (!n) return '';
    const key = 'c\u0000' + flat(n), old = this.known.get(key); if (old) return old;
    const id = newId(), i = Object.keys(this.s.categories).length; this.known.set(key, id); this.s.categories[id] = { id, name: n, color: color ?? CATEGORY_COLORS[i % CATEGORY_COLORS.length]!, ...this.at() };
    return id;
  }
  private labels(l?: string[]): string { return [...new Set((l ?? []).map((x) => this.category(x)).filter(Boolean))].join(','); }
  task(list: string, t: Item): string {
    const full = clean(t.title), id = newId(), base = this.at(), title = full.slice(0, TITLE) || 'Sans titre', due = t.due && isDay(t.due) ? t.due : null, done = !!t.done;
    const note = [full.length > TITLE && full, t.note?.replace(/\r\n?/g, '\n').trim(), t.extra?.filter(Boolean).join('\n')].filter(Boolean).join('\n\n').slice(0, NOTE);
    this.s.tasks[id] = { id, list_id: list, title, done, done_at: done ? moment(t.doneAt) ?? base.updated_at : null, star: !!t.star, my_day: null, due, start_at: (due && t.start) || null, end_at: (due && t.end) || null, reminder: !done && t.reminder && t.reminder > isoMinute(this.now) ? t.reminder : null, repeat: done ? null : t.repeat ?? null, repeat_day: due ? t.day ?? Number(due.slice(8)) : null, note, level: t.level ?? null, categories: this.labels(t.labels), ...base, created_at: moment(t.created) ?? base.created_at };
    for (const e of t.steps ?? []) { const text = clean(e.text).slice(0, TITLE), k = newId(); if (text) this.s.steps[k] = { id: k, task_id: id, text, done: e.done, categories: this.labels(e.labels), ...this.at() }; }
    return id;
  }
  note(title: string, body: string, created?: string): void { const id = newId(), base = this.at(); this.s.notes[id] = { id, title: clean(title).slice(0, TITLE) || 'Sans titre', body: body.replace(/\r\n?/g, '\n').trim().slice(0, 1000000), rich: '', ...base, created_at: moment(created) ?? base.created_at }; }
}
const clean = (v: string) => v.replace(/\s+/g, ' ').trim();
const INBOX = new Set(['inbox', 'boite de reception', 'my tasks', 'mes taches', 'taches', 'tasks', 'tareas', 'mis tareas', 'bandeja de entrada']);
const moment = (v: string | null | undefined): string | null => { const d = v ? new Date(v) : null; return d && !Number.isNaN(d.getTime()) ? d.toISOString() : null; };
const tags = (t: string[]) => t.length > 0 && `Étiquettes : ${t.join(', ')}`;

// ---------------------------------------------------------------- dates et répétitions

const MONTHS = ['jan|ene', 'fev|feb', 'mar', 'avr|apr|abr', 'mai|may', 'juin|jun', 'juil|jul', 'aou|aug|ago', 'sep', 'oct', 'nov', 'dec|dic'].map((m) => new RegExp(`^(?:${m})`));
const DAYS = ['lun|mon', 'mar|tue', 'mer|wed|mie', 'jeu|thu|jue', 'ven|fri|vie', 'sam|sat|sab', 'dim|sun|dom'].map((d) => new RegExp(`^(?:${d})[a-z]*\\.?$`));
const two = (n: number) => String(n).padStart(2, '0');
/** Une date écrite en toutes lettres, en français ou en anglais. « null » : on ne l'a pas comprise, il faut la garder telle quelle. */
export function spoken(v: string, now: Date): { due: string | null; hour: string | null; repeat: string | null } | null {
  let t = flat(v).replace(/[,!]/g, ' ').replace(/\s+/g, ' ').trim(), hour: string | null = null;
  if (!t) return null;
  const iso = /^(\d{4}-\d{2}-\d{2})(?:[t ](\d{2}:\d{2})(?::\d{2})?)?(?:\.\d+)?z?$/.exec(t); if (iso) return isDay(iso[1]) ? { due: iso[1], hour: iso[2] ?? null, repeat: null } : null;
  const h = /(?:^| )(?:at |a |@ ?)?(\d{1,2})(?:(?::|h)(\d{2})? ?(am|pm)?| ?(am|pm))$/.exec(t);
  if (h) { const half = h[3] ?? h[4], n = Number(h[1]) % (half ? 12 : 24) + (half === 'pm' ? 12 : 0); if (Number(h[1]) > 24 || Number(h[2] ?? 0) > 59) return null; hour = `${two(n)}:${h[2] ?? '00'}`; t = t.slice(0, h.index).trim(); }
  const known: [RegExp, string][] = [[/^(every ?day|daily|chaque jour|tous les jours|quotidien(nement)?)$/, 'jour'], [/^(every (weekday|workday)|(chaque|tous les) jours? (ouvres?|ouvrables?|de semaine)|du lundi au vendredi)$/, 'ouvres'], [/^(every week|weekly|chaque semaine|toutes les semaines)$/, 'semaine'], [/^(every month|monthly|chaque mois|tous les mois)$/, 'mois'], [/^(every year|yearly|annually|chaque annee|chaque an|tous les ans|toutes les annees)$/, 'an']];
  const same = known.find(([r]) => r.test(t)); if (same) return { due: null, hour, repeat: same[1] };
  const pace = /^(?:every|tou(?:te)?s les) (other|\d{1,2}) (days?|jours|weeks?|semaines|months?|mois|years?|ans)$/.exec(t);
  if (pace) { const n = pace[1] === 'other' ? 2 : Number(pace[1]), r = writeRule(newRule(/^[dj]/.test(pace[2]!) ? 'jour' : /^[ws]/.test(pace[2]!) ? 'semaine' : /^m/.test(pace[2]!) ? 'mois' : 'an', { n })); return isRepeat(r) ? { due: null, hour, repeat: r } : null; }
  const every = /^(?:every|chaque|tous les) (.+)$/.exec(t);
  if (every) { const days = every[1]!.split(/ (?:and|et) | /).filter(Boolean).map((d) => DAYS.findIndex((r) => r.test(d)) + 1); return days.length && days.every(Boolean) ? { due: null, hour, repeat: onDays(days) } : null; }
  const words = t.replace(/^(?:le|on) /, '').replace(/ (?:de|of) /g, ' ').split(' ').filter((w, i) => i > 0 || !DAYS.some((r) => r.test(w)) || /^mar(s|ch)?$/.test(w)), k = words.findIndex((w) => /^[a-z.]+$/.test(w)), m = k < 0 ? -1 : MONTHS.findIndex((r) => r.test(words[k]!)), rest = words.filter((_, i) => i !== k), day = Number(/^(\d{1,2})(?:er|st|nd|rd|th)?$/.exec(rest[0] ?? '')?.[1]);
  if (m < 0 || !day || rest.length > 2 || (rest[1] && !/^\d{4}$/.test(rest[1]))) return null;
  let due = `${rest[1] ?? now.getFullYear()}-${two(m + 1)}-${two(day)}`; if (!isDay(due)) return null;
  // Sans année, c'est la prochaine fois que ce jour arrive.
  if (!rest[1] && due < isoDay(now)) due = `${now.getFullYear() + 1}${due.slice(4)}`;
  return isDay(due) ? { due, hour, repeat: null } : null;
}
/** Une règle « RRULE », la façon commune aux agendas d'écrire une répétition. Le deuxième texte : ce qui est à écrire dans la note quand elle n'existe pas ici. */
export function ruled(rule: string): [repeat: string | null, text: string] {
  const p = Object.fromEntries(rule.replace(/^RRULE:/i, '').split(/\r?\n/)[0]!.split(';').map((x) => x.split('=') as [string, string])), n = Number(p.INTERVAL ?? 1) || 1, freq = p.FREQ ?? '';
  if (!freq) return [null, rule.trim() && `Répétition : ${rule.trim()}`];
  const by = (p.BYDAY ?? '').split(',').filter(Boolean).map((d) => { const m = /^([+-]?\d)?(MO|TU|WE|TH|FR|SA|SU)$/.exec(d); return m ? [Number(m[1] ?? 0), ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'].indexOf(m[2]!) + 1] as const : null; }), days = by.map((d) => (d && !d[0] ? d[1] : 0)), plain = days.every(Boolean), u = /^(\d{4})(\d{2})(\d{2})/.exec(p.UNTIL ?? ''), left = p.COUNT ? Number(p.COUNT) : null;
  const unit = ({ DAILY: 'jour', WEEKLY: 'semaine', MONTHLY: 'mois', YEARLY: 'an' } as const)[freq], x = newRule(unit ?? 'jour', { n, until: u ? u.slice(1).join('-') : null, left });
  let ok = !!unit && (!p.BYMONTH || (freq === 'YEARLY' && /^\d+$/.test(p.BYMONTH))) && !p.BYYEARDAY && !p.BYWEEKNO && !p.BYHOUR && (!p.BYSETPOS || freq === 'MONTHLY') && (!p.BYMONTHDAY || (/^\d+$/.test(p.BYMONTHDAY) && !by.length && (freq === 'MONTHLY' || freq === 'YEARLY')));
  if (freq === 'WEEKLY' && plain) x.days = [...days].sort();
  else if (freq === 'DAILY' && by.length) { ok &&= plain && n === 1; x.unit = 'semaine'; x.days = [...days].sort(); }
  else if (freq === 'MONTHLY' && by.length) { const k = by[0]?.[0] || Number(p.BYSETPOS ?? 0); ok &&= by.length === 1 && !!by[0]; x.nth = [k, by[0]?.[1] ?? 0]; }
  else if (by.length) ok = false;
  const r = writeRule(x); return ok && isRepeat(r) ? [r, ''] : [null, `Répétition : ${rule.trim()}`];
}
/** Le jour et l'heure de cet instant, dans le fuseau du PC ou dans celui de la tâche. */
function local(v: string, zone?: string): string | null {
  const t = v.trim().replace(' ', 'T'), d = new Date(/T\d{2}:\d{2}(:\d{2})?(\.\d+)?$/.test(t) ? t + 'Z' : t); if (!v.trim() || Number.isNaN(d.getTime())) return null;
  if (!zone) return isoMinute(d);
  try { return new Intl.DateTimeFormat('sv-SE', { timeZone: zone, dateStyle: 'short', timeStyle: 'short' }).format(d).replace(' ', 'T'); } catch { return isoMinute(d); }
}

// ---------------------------------------------------------------- chaque application

type Table = { head: string[]; rows: string[][] };
/** L'en-tête n'est pas toujours la première ligne, et le séparateur change selon le pays. */
function table(text: string, ...need: string[]): Table | null {
  for (const sep of [',', ';', '\t']) { const rows = parseCsv(text, sep), i = rows.slice(0, 30).findIndex((r) => { const h = r.map(flat); return need.every((n) => h.includes(n)); }); if (i >= 0) return { head: rows[i]!.map(flat), rows: rows.slice(i + 1) }; }
  return null;
}
const reader = (t: Table) => { const at = new Map(t.head.map((h, i) => [h, i])); return (r: string[], n: string) => r[at.get(n) ?? -1] ?? ''; };

function todoist(p: Pile, t: Table, file: string): void {
  const get = reader(t), list = p.list(file.replace(/\.csv$/i, '').replace(/\s*\[[^\]]*\]\s*$/, '')); let section = '', last: Item | null = null, items: Item[] = [];
  for (const r of t.rows) {
    const type = flat(get(r, 'type')), text = get(r, 'content').trim(), indent = Number(get(r, 'indent')) || 1;
    if (type === 'section') { section = text; last = null; continue; }
    if (type === 'note') { if (last && text) last.extra!.push(text); continue; }
    if (type !== 'task' || !text) continue;
    const labels: string[] = [], title = text.replace(/(^|\s)@([^\s@]+)/g, (_x, a: string, l: string) => { labels.push(l); return a; }).trim() || text, said = get(r, 'date').trim(), when = said ? spoken(said, p.now) : null, deadline = spoken(get(r, 'deadline'), p.now);
    if (indent > 1 && last) { last.steps!.push({ text: title, done: false, labels }); const more = [get(r, 'description').trim(), said && `Date : ${said}`].filter(Boolean); if (more.length) last.extra!.push(`Étape « ${clean(title)} » : ${more.join(', ')}`); continue; }
    last = { title, note: get(r, 'description'), level: ({ 1: 'haute', 2: 'moyenne', 3: 'basse' } as Record<string, string>)[get(r, 'priority').trim()], labels, due: when?.due ?? (when?.repeat ? null : deadline?.due), reminder: when?.due && when.hour ? `${when.due}T${when.hour}` : null, repeat: when?.repeat, steps: [], extra: [section && `Section : ${section}`, said && !when && `Date : ${said}`, when?.repeat && when.hour && `Heure : ${when.hour}`, deadline?.due && when?.due && deadline.due !== when.due && `Date limite : ${deadline.due.split('-').reverse().join('/')}`] };
    items.push(last);
  }
  for (const i of items) p.task(list, i);
  p.missed.add('Todoist n’exporte pas les tâches terminées, ni les pièces jointes.');
}

function ticktick(p: Pile, t: Table): void {
  const get = reader(t), rows = t.rows.filter((r) => get(r, 'title').trim() || get(r, 'content').trim()), byId = new Map(rows.map((r) => [get(r, 'taskid').trim(), r])); byId.delete('');
  const top = (r: string[]): string[] => { let x = r; for (let i = 0; i < 20; i++) { const up = byId.get(get(x, 'parentid').trim()); if (!up || up === r) break; x = up; } return x; };
  const state = (r: string[]) => ['1', '2'].includes(get(r, 'status').trim()), order = (r: string[]) => Number(get(r, 'order')) || 0, under = new Map<string[], string[][]>();
  const sortedRows = rows.map((r, i) => [r, i] as const).sort((a, b) => order(a[0]) - order(b[0]) || a[1] - b[1]).map(([r]) => r);
  for (const r of sortedRows) { const up = top(r); if (up !== r) under.set(up, [...(under.get(up) ?? []), r]); }
  for (const r of sortedRows) {
    if (top(r) !== r) continue;
    const kind = get(r, 'kind').trim().toUpperCase(), text = get(r, 'content').replace(/\r\n?/g, '\n'), labels = get(r, 'tags').split(',').map((x) => x.trim()).filter(Boolean), steps: Item['steps'] = [], lines: string[] = [];
    if (kind === 'NOTE') { p.note(get(r, 'title'), [text.trim(), tags(labels)].filter(Boolean).join('\n\n'), local(get(r, 'created time')) ?? undefined); continue; }
    // Une liste à cocher est écrite dans le texte : ▫ à faire, ▪ fait.
    if (kind === 'CHECKLIST' || get(r, 'is check list').trim().toUpperCase() === 'Y') for (const l of text.split(/\n|(?=[▫▪])/)) { const m = /^\s*([▫▪])\s*(.*)$/.exec(l); if (m) steps.push({ text: m[2]!, done: m[1] === '▪' }); else if (l.trim()) lines.push(l); }
    else lines.push(text);
    const extra: Item['extra'] = [];
    for (const u of under.get(r) ?? []) { const name = clean(get(u, 'title')) || 'Sans titre'; steps.push({ text: name, done: state(u), labels: get(u, 'tags').split(',') }); const day = local(get(u, 'due date'), get(u, 'timezone').trim()); const more = [get(u, 'content').trim(), day && `échéance le ${day.slice(0, 10).split('-').reverse().join('/')}`].filter(Boolean); if (more.length) extra.push(`Étape « ${name} » : ${more.join(', ')}`); }
    // Une journée entière est un minuit dans le fuseau de la tâche ; une heure se lit dans celui du PC.
    const whole = flat(get(r, 'is all day')) !== 'false', zone = whole ? get(r, 'timezone').trim() : '', raw = get(r, 'due date').trim() || get(r, 'start date').trim(), due = local(raw, zone), [repeat, odd] = get(r, 'repeat').trim() ? ruled(get(r, 'repeat')) : [null, ''];
    const bell = /^(?:TRIGGER:)?(-?)P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:\d+S)?)?$/i.exec(get(r, 'reminder').split(/[\n,]/)[0]!.trim()), base = local(get(r, 'start date').trim() || raw, zone);
    let reminder: string | null = null;
    if (bell && base) { const gap = (Number(bell[2] ?? 0) * 1440 + Number(bell[3] ?? 0) * 60 + Number(bell[4] ?? 0)) * (bell[1] ? -1 : 1); reminder = isoMinute(new Date(new Date(base).getTime() + gap * 60000)); }
    p.task(p.list(get(r, 'list name'), get(r, 'folder name')), { title: get(r, 'title') || text.split('\n')[0]!, note: lines.join('\n'), level: ({ 5: 'haute', 3: 'moyenne', 1: 'basse' } as Record<string, string>)[get(r, 'priority').trim().replace(/^p/i, '')], labels, done: state(r), doneAt: local(get(r, 'completed time')), created: local(get(r, 'created time')) ?? undefined, due: due?.slice(0, 10) ?? null, reminder, repeat, steps, extra: [get(r, 'column name').trim() && `Section : ${get(r, 'column name').trim()}`, odd, ...extra] });
  }
  p.missed.add('Les pièces jointes et les habitudes de TickTick ne sont pas dans son fichier.');
}

function googleTasks(p: Pile, d: Any): void {
  for (const l of arr(d.items)) {
    const all = arr(l.items).filter((t) => t.deleted !== true && (str(t.title).trim() || str(t.notes).trim())), byId = new Map(all.map((t) => [str(t.id), t])), list = p.list(str(l.title));
    const root = (t: Any): Any => { let x = t; for (let i = 0; i < 20; i++) { const up = byId.get(str(x.parent)); if (!up || up === t) break; x = up; } return x; }, done = (t: Any) => t.status === 'completed';
    for (const t of all) {
      if (root(t) !== t) continue;
      const kids = all.filter((k) => k !== t && root(k) === t), day = (x: Any) => { const v = str(x.due) || str(arr(x.scheduled_time)[0]?.start); return isDay(v.slice(0, 10)) ? v.slice(0, 10) : null; };
      p.task(list, { title: str(t.title) || str(t.notes).split('\n')[0]!, note: str(t.notes), done: done(t), doneAt: str(t.completed), created: str(t.created), star: t.starred === true, due: day(t), steps: kids.map((k) => ({ text: str(k.title), done: done(k) })), extra: kids.map((k) => { const more = [str(k.notes).trim(), day(k) && `échéance le ${day(k)!.split('-').reverse().join('/')}`].filter(Boolean); return more.length > 0 && `Étape « ${clean(str(k.title))} » : ${more.join(', ')}`; }) });
    }
  }
  p.missed.add('Google Tasks n’indique pas toujours l’heure et la répétition : vérifiez vos tâches répétées.');
}

function keep(p: Pile, d: Any): void {
  if (d.isTrashed === true) { p.missed.add('Les notes de la corbeille de Google Keep ne sont pas reprises.'); return; }
  const items = arr(d.listContent), labels = arr(d.labels).map((l) => str(l.name)).filter(Boolean), usec = Number(d.createdTimestampUsec ?? d.userEditedTimestampUsec), created = Number.isFinite(usec) && usec > 0 ? new Date(usec / 1000).toISOString() : undefined, text = str(d.textContent);
  const links = arr(d.annotations).map((a) => str(a.url)).filter((u) => u && !text.includes(u));
  if (arr(d.attachments).length) p.missed.add('Les images, les dessins et les enregistrements de Google Keep ne sont pas repris.');
  if (items.length) { p.task(p.list('Google Keep'), { title: str(d.title) || str(items[0]!.text), note: text, star: d.isPinned === true, created, steps: items.map((i) => ({ text: str(i.text), done: i.isChecked === true })), labels, extra: links }); return; }
  if (!str(d.title).trim() && !text.trim() && !links.length) return;
  p.note(str(d.title) || clean(text.trim().split('\n')[0] ?? '').slice(0, 60), [text.trimEnd(), links.join('\n'), tags(labels)].filter(Boolean).join('\n\n'), created);
}

const TRELLO: Record<string, [string, string]> = { green: ['Vert', '#3DAA6D'], yellow: ['Jaune', '#FFD94A'], orange: ['Orange', '#FF9F43'], red: ['Rouge', '#FF8A73'], purple: ['Violet', '#7A5CF0'], blue: ['Bleu', '#2F6FDE'], sky: ['Bleu ciel', '#7CC4F7'], lime: ['Vert clair', '#8BC34A'], pink: ['Rose', '#F78FB8'], black: ['Noir', '#66728C'] };
function trello(p: Pile, d: Any): void {
  const pos = (a: Any, b: Any) => (Number(a.pos) || 0) - (Number(b.pos) || 0), lists = arr(d.lists).filter((l) => l.closed !== true).sort(pos), open = new Set(lists.map((l) => str(l.id))), cards = arr(d.cards), checks = arr(d.checklists).sort(pos);
  const kept = cards.filter((c) => c.closed !== true && open.has(str(c.idList))), left = cards.length - kept.length;
  for (const l of lists) {
    const list = p.list(str(l.name), str(d.name) || 'Trello');
    for (const c of kept.filter((x) => x.idList === l.id).sort(pos)) {
      const mine = checks.filter((k) => k.idCard === c.id), due = local(str(c.due)), before = Number(c.dueReminder), links = arr(c.attachments).map((a) => str(a.url)).filter(Boolean);
      const steps = mine.flatMap((k) => arr(k.checkItems).sort(pos).map((i) => ({ text: (mine.length > 1 && str(k.name) ? str(k.name) + ' : ' : '') + str(i.name), done: i.state === 'complete' })));
      p.task(list, { title: str(c.name), note: str(c.desc), done: c.dueComplete === true, due: due?.slice(0, 10) ?? null, reminder: due && c.dueReminder !== null && before >= 0 ? isoMinute(new Date(new Date(due).getTime() - before * 60000)) : null, steps, labels: arr(c.labels).map((x) => { const color = TRELLO[str(x.color).replace(/_(dark|light)$/, '')], name = str(x.name) || color?.[0] || ''; p.category(name, color?.[1]); return name; }), extra: [due && `Heure : ${clock(due.slice(11))}`, links.length > 0 && 'Pièces jointes :\n' + links.join('\n')] });
    }
  }
  if (left) p.missed.add(left > 1 ? `Les ${left} cartes archivées de Trello ne sont pas reprises.` : 'La carte archivée de Trello n’est pas reprise.');
  p.missed.add('Les commentaires et les membres de Trello ne sont pas repris. Ses pièces jointes restent des liens.');
}

// ---------------------------------------------------------------- tableau inconnu

const NAMES: Record<Field, RegExp> = {
  title: /^(taches?|tareas?|titulos?|nombre|titres?|title|tasks?|task name|nom de la tache|noms?|name|intitule|libelle|objet|sujet|subject|summary|contenu|content|a faire|todo|item)$/, list: /^(listes?|listas?|list( name)?|projets?|project( name)?|dossier|folder|groupe|tableau|board)$/,
  due: /^(echeance|fecha limite|fecha|vencimiento|date d'echeance|date limite|due( date)?|deadline|date|date de fin|end date|pour le)$/, done: /^(terminee?s?|completadas?|estado|faite?s?|fini|effectuee?s?|done|completed?|is ?completed|statut|status|etat)$/,
  star: /^(importante?s?|starred|star|favoris?)$/, level: /^(criticite|prioridad|priorite|priority|importance|urgence|urgency)$/, categories: /^(categories?|categorias?|etiquetas?|category|etiquettes?|labels?|tags?)$/, note: /^(notes?|notas?|descripcion|descriptions?|details?|commentaires?|comments?|body|remarques?)$/, steps: /^(etapes?|pasos?|subtareas?|sous-taches?|subtasks?|steps?|checklist)$/,
};
const LEVEL: [string, RegExp][] = [['haute', /^(haute?|alta|elevee?|tres importante?|high|urgente?|critique|p1|!!!)$/], ['moyenne', /^(moyenne?|media|medium|p2|!!)$/], ['basse', /^(basse?|baja|faible|low|p3|!)$/]];
const YES = new Set(['oui', 'si', 'completada', 'vrai', 'true', '1', 'x', 'yes', 'y', 'termine', 'terminee', 'fait', 'faite', 'done', 'completed', 'complete', 'closed', 'ferme', 'effectuee', 'effectue', '✓', '✔']), STAR = new Set(['oui', 'vrai', 'true', '1', 'x', 'yes', 'y', 'important', 'importante', '★', '⭐']);
function generic(p: Pile, rows: string[][], chosen?: Columns): Found['table'] {
  const head = rows[0]!.map(flat), columns = chosen ?? (Object.fromEntries(FIELDS.map(([f]) => [f, head.findIndex((h) => NAMES[f].test(h.replace(/’/g, '\'')))])) as Columns);
  if (!chosen && columns.title < 0) columns.title = head.findIndex((_h, i) => !Object.values(columns).includes(i));
  const get = (r: string[], f: Field) => { const v = r[columns[f]] ?? ''; return /^'[=+\-@]/.test(v) ? v.slice(1) : v; };
  let lost = 0;
  for (const r of rows.slice(1)) {
    const title = get(r, 'title').trim(); if (!title) continue;
    const said = get(r, 'due').trim(), when = said ? spoken(said, p.now) : null, due = dayFrom(said) ?? when?.due ?? null; if (said && !due) lost++;
    const rank = get(r, 'level').trim(), level = LEVEL.find(([, x]) => x.test(flat(rank)))?.[0];
    p.task(p.list(get(r, 'list')), { title, note: get(r, 'note'), done: YES.has(flat(get(r, 'done'))), star: STAR.has(flat(get(r, 'star'))), level, labels: get(r, 'categories').split(/[,;\n]/), due, repeat: when?.repeat, extra: [rank && !level && !/^(normale?|aucune?|none|0)$/.test(flat(rank)) && `Priorité : ${rank}`, said && !due && !when?.repeat && `Échéance : ${said}`], steps: get(r, 'steps').split(/\r?\n/).filter((x) => x.trim()).map((x) => { const m = /^\s*\[( |x|X)\]\s*(.*)$/.exec(x); return { text: m ? m[2]! : x, done: !!m && m[1] !== ' ' }; }) });
  }
  if (lost) p.missed.add(lost > 1 ? `${lost} échéances n’ont pas été comprises : elles sont écrites dans la note de leur tâche.` : 'Une échéance n’a pas été comprise : elle est écrite dans la note de sa tâche.');
  return { names: rows[0]!.map((n, i) => clean(n) || `Colonne ${i + 1}`), columns };
}

// ---------------------------------------------------------------- agendas (.ics)

/** Un agenda devient une liste : un événement, une tâche. Une série déjà commencée reprend à sa prochaine date. « past » : garder aussi ce qui est passé, en tâches effectuées. */
function agenda(p: Pile, a: Agenda, file: string, past: boolean): void {
  const today = isoDay(p.now), series = new Set(a.events.filter((e) => e.rule && !e.once).map((e) => e.uid)), name = a.name || (a.from === 'Calendrier' && !file.includes('@') && clean(file.replace(/\.[^.]*$/, ''))) || a.from; let gone = 0;
  for (const e of a.events) {
    if (e.once && series.has(e.uid)) { p.missed.add('Quand un événement répété a été changé ou supprimé pour une seule fois, ce changement n’est pas repris.'); continue; }
    if (e.holes) p.missed.add('Quand un événement répété a été changé ou supprimé pour une seule fois, ce changement n’est pas repris.');
    let span = e.span, bell = e.bell, repeat: string | null = null, odd = '', over = e.done, day: number | undefined;
    if (span && e.rule && !e.done) {
      const last = /FREQ=MONTHLY/i.test(e.rule) && /(^|;)BYMONTHDAY=-1(;|$)/i.test(e.rule), long = num(lastDay(span)) - num(span.s.d), [r] = ruled(last ? e.rule.replace(/;?BYMONTHDAY=-1/i, '') : e.rule), read = readRule(r); let x = read && delayed(read, e.moved + long);
      if (last && (e.moved || long)) x = null;
      if (!x) odd = ruled(e.rule + ';BYYEARDAY=0')[1].replace(';BYYEARDAY=0', '');
      else {
        if (last) day = 31; if (x.until) x = { ...x, until: iso(num(e.until ?? x.until) + long) };
        let due: string | null = lastDay(span); const from = due, anchor = day ?? Number(due.slice(8));
        for (let i = 0; due && due < today && i < 40000; i++) { due = nextDate(x, due, due, anchor); if (due) x = { ...x, left: x.left && x.left - 1 }; }
        if (due) { const n = num(due) - num(from); span = shift(span, n); bell = bell && iso(num(bell.slice(0, 10)) + n) + bell.slice(10); repeat = writeRule(x); if (!isRepeat(repeat)) repeat = null; if (!last) day = anchor; }
        else over = true;
      }
    }
    // Une tâche en retard reste à faire ; un événement passé est fini.
    if (!e.todo && span && !repeat && lastDay(span) < today) over = true;
    if (over && !e.todo) { gone++; if (!past) continue; }
    if (e.extras) p.missed.add('Les participants et les fichiers joints aux événements ne sont pas repris.');
    if (e.lost) p.missed.add('Un fuseau horaire n’a pas été reconnu : vérifiez l’heure des tâches concernées.');
    // Une seule journée entière est une simple échéance.
    const at = span && (span.s.h || span.e ? saved(span) : { due: span.s.d, start_at: null, end_at: null }), ours = a.from === 'Todo Mana', steps: Item['steps'] = [], lines = e.note.split('\n');
    if (ours) while (lines.length && /^[☐☑] /.test(lines.at(-1)!)) { const l = lines.pop()!; steps.unshift({ text: l.slice(2), done: l[0] === '☑' }); }
    const id = p.task(p.list(ours ? e.list || 'Tâches' : name), { title: e.title, note: lines.join('\n'), extra: [e.place && `Lieu : ${e.place}`, e.url && !e.note.includes(e.url) && e.url, odd], done: over, doneAt: e.doneAt ?? (span && `${lastDay(span)}T${span.e?.h || span.s.h || '12:00'}`), created: e.created ?? undefined, level: e.level, labels: e.labels, due: at?.due, start: at?.start_at, end: at?.end_at, reminder: bell, repeat, day, steps });
    const mine = ours && /^(.+?)(?:-suite)?@todo-mana$/.exec(e.uid); if (mine) p.own.set(id, mine[1]!);
  }
  p.past += gone; p.calendar = true;
}

// ---------------------------------------------------------------- lecture

/** Les vieux tableaux d'Excel ne sont pas en UTF-8. */
function decode(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
}
const OURS = 'Ce fichier vient de Todo Mana. Choisissez-le plutôt dans la partie « Restaurer un fichier », juste au-dessus.', UNKNOWN = 'Todo Mana ne reconnaît pas ce fichier. Vérifiez qu’il vient bien d’un export au format .csv, .json, .ics ou .zip.';
function unzip(s: Source): Source[] {
  let total = 0;
  try {
    const z = unzipSync(s.bytes, { filter: (f) => { if (f.name === 'donnees.json') throw new BadFile(OURS); if (!/\.(csv|json|ics)$/i.test(f.name) || f.name.startsWith('__MACOSX')) return false; total += f.originalSize; if (total > IMPORT_MAX) throw new BadFile('Ce fichier est trop gros pour être importé.'); return true; } });
    return Object.entries(z).map(([name, bytes]) => ({ name: name.split('/').pop()!, bytes }));
  } catch (e) { throw e instanceof BadFile ? e : new BadFile('Ce fichier est abîmé ou incomplet.'); }
}
/** Reconnaît et lit les fichiers choisis. « columns » : les colonnes corrigées par la personne, pour un tableau inconnu. */
export function readForeign(sources: Source[], now = new Date(), columns?: Columns, past = false): Found {
  const p = new Pile(now); let left = 0, table_: Found['table'], first = '';
  const files = sources.flatMap((s) => (s.bytes[0] === 0x50 && s.bytes[1] === 0x4b ? unzip(s) : [s]));
  for (const f of files) {
    const fail = (why: string) => { left++; first ||= why; }, text = decode(f.bytes), start = text.replace(/^\ufeff/, '').trimStart();
    if (!start) { fail('Ce fichier est vide.'); continue; }
    if (/^[{[]/.test(start)) {
      let d: unknown; try { d = JSON.parse(start); } catch { fail('Ce fichier est abîmé ou incomplet.'); continue; }
      if (!obj(d)) fail(UNKNOWN);
      else if (d.application === 'Todo Mana') fail(OURS);
      else if (str(d.kind).startsWith('tasks#')) { googleTasks(p, d.kind === 'tasks#tasks' || d.kind === 'tasks#taskList' ? { items: [d] } : d); p.from.add('Google Tasks'); }
      else if (Array.isArray(d.cards) && Array.isArray(d.lists)) { trello(p, d); p.from.add('Trello'); }
      else if ('isTrashed' in d || Array.isArray(d.listContent) || (typeof d.textContent === 'string' && 'title' in d)) { keep(p, d); p.from.add('Google Keep'); }
      else fail(UNKNOWN);
      continue;
    }
    if (/^BEGIN:VCALENDAR/i.test(start)) {
      const all = readIcs(start); if (!all.length) { fail('Ce fichier est abîmé ou incomplet.'); continue; }
      for (const a of all) { agenda(p, a, f.name, past); p.from.add(a.from); }
      continue;
    }
    const tt = table(text, 'list name', 'title', 'status'), td = tt ? null : table(text, 'type', 'content', 'priority');
    if (tt) { ticktick(p, tt); p.from.add('TickTick'); }
    else if (td) { todoist(p, td, f.name); p.from.add('Todoist'); }
    else if (table(text, 'tache', 'ma journee', 'etapes')) fail(OURS);
    else {
      const rows = parseCsv(text), wide = (rows[0]?.length ?? 0) > 1;
      if (!/\.(csv|tsv|txt)$/i.test(f.name) || rows.length < 2 || (!wide && !NAMES.title.test(flat(rows[0]![0]!)))) { fail(UNKNOWN); continue; }
      const t = generic(p, rows, columns); if (files.length === 1) table_ = t; p.from.add('Tableau');
    }
  }
  if (!p.from.size) throw new BadFile(first || UNKNOWN);
  if (p.past && !past) p.missed.add(p.past > 1 ? `${p.past} événements déjà passés ne sont pas repris.` : 'Un événement déjà passé n’est pas repris.');
  if (left) p.missed.add(left > 1 ? `${left} fichiers n’ont pas été reconnus.` : 'Un fichier n’a pas été reconnu.');
  const backup: Backup = { format: 'csv', foreign: true, state: p.s, settings: {}, files: {} };
  return { from: [...p.from].join(', '), info: summary(backup), backup, missed: [...p.missed], table: table_, ...(p.calendar ? { past: p.past, own: p.own } : {}) };
}
/** Ce qui s'ajoute aux données. Un deuxième import du même fichier n'ajoute rien. */
export function importOps(now: State, f: Found): Op[] {
  if (!f.own) return restoreOps(now, f.backup, 'add');
  // Un agenda s'importe plusieurs fois : une tâche déjà là, même faite ou avancée depuis par sa répétition, ne revient pas.
  const src = f.backup.state, key = (s: State, t: { list_id: string; title: string }) => flat(s.lists[t.list_id]?.name ?? '') + '\u0000' + t.title, known = new Set<string>();
  for (const t of Object.values(now.tasks)) known.add(key(now, t) + '\u0000' + (t.repeat ? 'repeat' : t.due));
  const tasks = Object.fromEntries(Object.entries(src.tasks).filter(([id, t]) => !now.tasks[f.own!.get(id) ?? ''] && !known.has(key(src, t) + '\u0000' + (t.repeat ? 'repeat' : t.due)))), used = new Set(Object.values(tasks).map((t) => t.list_id)), marks = new Set(Object.values(tasks).flatMap((t) => t.categories.split(',')));
  const only = <T,>(rows: Record<string, T>, keep: Set<string>) => Object.fromEntries(Object.entries(rows).filter(([id]) => keep.has(id)));
  return restoreOps(now, { ...f.backup, state: { ...src, tasks, lists: only(src.lists, used), categories: only(src.categories, marks) } }, 'add');
}
