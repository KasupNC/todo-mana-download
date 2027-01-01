/** Actions de l'application : chacune rend la liste des modifications à appliquer, sans rien changer elle-même. */
import { addDays, dayDiff, firstDate, fits, follow, fromIso, inMinutes, isoDay, nextDate, nextDue, readRule, returnDay, writeRule, type Rule } from './dates';
import { followed, saved, spanOf, type Dated, type Span } from './horaire';
import { DEFAULT_LIST, firstPosition, lastPosition, newId, sorted, type Op, type PinRow, type State, type TaskRow } from './schema';
import type { Settings } from './settings';

export const stepsOf = (s: State, taskId: string) => sorted(s.steps).filter((x) => x.task_id === taskId);
/** Vrai pour un fichier joint à une tâche ou à une note, faux pour l'image d'un fond. */
export const isJoined = (f: { kind: string }) => f.kind === 'attachment' || f.kind === 'note';
/** Les fichiers joints à une tâche ou à une note. */
export const filesOf = (s: State, owner: string) => sorted(s.files).filter((x) => isJoined(x) && x.task_id === owner);
/** La tâche ou la note de ce fichier existe encore. */
export const ownerOf = (s: State, f: { kind: string; task_id: string | null }) => (f.kind === 'note' ? s.notes : s.tasks)[f.task_id ?? ''];

export function addTask(s: State, x: { list: string; title: string } & Partial<Pick<TaskRow, 'my_day' | 'star' | 'due' | 'start_at' | 'end_at'>>, first: boolean): { id: string; ops: Op[] } {
  const id = newId(), all = Object.values(s.tasks), { list, title, ...rest } = x;
  return { id, ops: [{ table: 'tasks', id, set: { list_id: list, title, position: first ? firstPosition(all) : lastPosition(all), ...rest } }] };
}

/** La date qui suit celle d'une tâche répétée. « null » : c'est la dernière, ou elle ne se répète pas. */
export function nextOf(t: TaskRow, today: string): string | null {
  const x = readRule(t.repeat); return !t.due || !t.repeat ? null : x ? nextDate(x, t.due, today, t.repeat_day) : nextDue(t.due, t.repeat, today, t.repeat_day);
}
/** Coche ou rouvre une tâche. Cocher une tâche répétée prépare la suivante, sauf la dernière. Sans échéance (Android, versions d'avant la 0.4.6.1), elle revient seule : voir comeBack. */
export function toggleTask(s: State, id: string, today: string, now = new Date()): Op[] {
  const t = s.tasks[id];
  if (!t) return [];
  if (t.done) return [{ table: 'tasks', id, set: { done: false, done_at: null } }];
  if (t.repeat && !t.due) return [{ table: 'tasks', id, set: { done: true, done_at: now.toISOString() } }];
  const ops: Op[] = [{ table: 'tasks', id, set: { done: true, done_at: now.toISOString(), repeat: null, repeat_day: null } }];
  const rule = readRule(t.repeat), base = t.due!, due = nextOf(t, today);
  if (!due) return ops;
  const day = t.repeat_day ?? fromIso(rule?.planned ?? base).getDate(), next = newId(), repeat = rule ? writeRule({ ...rule, planned: null, left: rule.left && rule.left - 1 }) : t.repeat;
  const { id: _id, created_at: _c, updated_at: _u, ...copy } = t;
  const reminder = t.reminder ? addDays(t.reminder, dayDiff(base, due)) + t.reminder.slice(10) : null;
  ops.push({ table: 'tasks', id: next, set: { ...copy, done: false, done_at: null, my_day: null, due, reminder, repeat, repeat_day: day, ...followed(t, due) } });
  for (const e of stepsOf(s, id)) ops.push({ table: 'steps', id: newId(), set: { task_id: next, text: e.text, done: false, categories: e.categories, position: e.position } });
  // Le pense-bête et les fichiers joints suivent la tâche à refaire.
  for (const p of Object.values(s.pins)) if (p.kind === 'task' && p.ref === id) ops.push({ table: 'pins', id: p.id, set: { ref: next } });
  for (const f of filesOf(s, id)) ops.push({ table: 'files', id: f.id, set: { task_id: next } });
  const every = s.alarms[id]?.every;
  if (every) ops.push({ table: 'alarms', id: next, set: { every, next: null } });
  return ops;
}

/**
 * Tâches répétées sans échéance, terminées, dont le jour est revenu : elles sont de nouveau à faire, avec leurs étapes.
 * Le même calcul sur deux appareils donne le même résultat : rien n'est créé, la tâche se rouvre.
 */
export function comeBack(s: State, today: string): Op[] {
  return Object.values(s.tasks).filter((t) => t.done && t.repeat && !t.due && t.done_at).flatMap((t): Op[] => {
    const done = isoDay(new Date(t.done_at!));
    let day = returnDay(done, t.repeat!);
    if (day <= done || day > today) return [];
    // Todo Mana est resté fermé plusieurs passages : le rappel suit le dernier.
    for (let next = returnDay(day, t.repeat!); next <= today; next = returnDay(day, t.repeat!)) day = next;
    return [{ table: 'tasks', id: t.id, set: { done: false, done_at: null, my_day: null, ...(t.reminder ? { reminder: day + t.reminder.slice(10) } : {}) } },
      ...stepsOf(s, t.id).filter((e) => e.done).map((e): Op => ({ table: 'steps', id: e.id, set: { done: false } }))];
  });
}

/** Donne un rythme à la tâche, et sa première date à partir de « from ». */
export function setRule(t: TaskRow, x: Rule | null, from: string, day: number | null = null): Op[] {
  if (!x) return [{ table: 'tasks', id: t.id, set: { repeat: null, repeat_day: null } }];
  const due = firstDate(x, from, day), dated = x.unit === 'mois' || x.unit === 'an';
  return [{ table: 'tasks', id: t.id, set: { repeat: writeRule({ ...x, planned: null }), repeat_day: dated ? day ?? fromIso(due).getDate() : null, due, ...followed(t, due) } }];
}
/** Change la date d'une tâche. Si elle se répète, c'est pour cette fois seulement, sauf avec « all » : le rythme suit la nouvelle date. Sans date, plus de répétition. */
export function setDay(t: TaskRow, due: string | null, all = false): Op[] {
  const x = readRule(t.repeat), set = (v: Partial<TaskRow>): Op[] => [{ table: 'tasks', id: t.id, set: { due, ...followed(t, due), ...v } }];
  if (!due || !x || !t.due) return set(due ? {} : { repeat: null, repeat_day: null });
  if (all) { const f = follow(x, due); return set({ repeat: writeRule(f.rule), repeat_day: f.day }); }
  const planned = x.planned ?? t.due, same = planned === due || fits(x, due, t.repeat_day);
  return set({ repeat: writeRule({ ...x, planned: same ? null : planned }), repeat_day: t.repeat_day ?? fromIso(planned).getDate() });
}
/** Donne un début, et une fin s'il y en a une. Le jour de la fin devient l'échéance : pour une tâche répétée, c'est pour cette fois seulement, sauf avec « all ». */
export function setSpan(t: TaskRow, x: Span, all = false): Op[] {
  const { due, ...v } = saved(x), set = (o: Op): Op => ({ ...o, set: { ...o.set, ...v } } as Op); return due === t.due ? [{ table: 'tasks', id: t.id, set: v }] : setDay(t, due, all).map(set);
}
/** Déplace une tâche dans le calendrier : là où « to » la met, avec ou sans heure. */
export function putAt(t: TaskRow, to: Dated): Op[] {
  const x = spanOf(to), none = { start_at: null, end_at: null }; return x ? setSpan(t, x) : setDay({ ...t, ...none }, to.due).map((o) => (t.start_at ? { ...o, set: { ...o.set, ...none } } as Op : o));
}
/** Retire le début et la fin. L'échéance reste. */
export function dropSpan(t: TaskRow): Op[] { return [{ table: 'tasks', id: t.id, set: { start_at: null, end_at: null } }]; }
/** « Passer cette fois » : la date suivante, sans terminer la tâche. Une fois passée ne compte pas dans un nombre de fois. Vide s'il n'y a plus de date. */
export function skipOnce(s: State, id: string, today: string): Op[] {
  const t = s.tasks[id], x = readRule(t?.repeat); if (!t?.due || !x || t.done) return [];
  const due = nextDate({ ...x, left: null }, t.due, t.due < today ? today : t.due, t.repeat_day); if (!due) return [];
  return [{ table: 'tasks', id, set: { due, my_day: null, repeat: writeRule({ ...x, planned: null }), repeat_day: t.repeat_day ?? fromIso(x.planned ?? t.due).getDate(), ...(t.reminder ? { reminder: addDays(t.reminder, dayDiff(t.due, due)) + t.reminder.slice(10) } : {}), ...followed(t, due) } },
    ...stepsOf(s, id).filter((e) => e.done).map((e): Op => ({ table: 'steps', id: e.id, set: { done: false } }))];
}
/** Une tâche répétée a toujours une date : celles d'avant la 0.4.6.1 qui n'en avaient pas reçoivent la prochaine de leur rythme. */
export function dated(s: State, today: string): Op[] {
  return Object.values(s.tasks).filter((t) => !t.done && !t.due && t.repeat).flatMap((t): Op[] => {
    const x = readRule(t.repeat); if (!x) return [];
    // Sans date, « chaque mois » revenait le 1er, et « chaque année » le 1er janvier.
    const from = x.unit === 'an' && !x.after ? (today.slice(5) === '01-01' ? today : `${Number(today.slice(0, 4)) + 1}-01-01`) : today, day = x.unit === 'mois' && !x.nth ? t.repeat_day ?? 1 : null;
    return setRule(t, x, from, day);
  });
}

/** Règle un rappel : l'heure seule suffit, le jour est alors déduit de l'échéance ou de l'heure qu'il est. */
export function reminderFrom(day: string, time: string, due: string | null, nowMinute: string): string | null {
  if (!day && !time) return null;
  const today = nowMinute.slice(0, 10), hour = time || '09:00';
  if (day) return `${day}T${hour}`;
  const base = due && due >= today ? due : today, r = `${base}T${hour}`;
  return r <= nowMinute ? `${addDays(today, 1)}T${hour}` : r;
}

/** Durée proposée quand la personne demande « Rappeler » sans en choisir une. */
export const AGAIN = 2;
/** Durées proposées, en minutes, et la plus longue qu'on peut écrire soi-même. */
export const WAITS = [2, 5, 10, 15, 30, 60];
export const EVERY_MAX = 720;
/** Notifications à montrer maintenant : les rappels arrivés, et ceux qui reviennent parce que personne ne les a arrêtés. */
export function dueReminders(s: State, now: string): TaskRow[] {
  return Object.values(s.tasks).filter((t) => !t.done && t.reminder && t.reminder <= now && (s.reminded[t.id]?.at !== t.reminder || (s.alarms[t.id]?.next ?? '9') <= now));
}
/** Minutes où un rappel sonnera d'ici « days » jours, sans dire lesquels : au démarrage du PC, les données chiffrées ne s'ouvrent qu'avec le code. */
export function bells(s: State, today: string, days = 62): string[] {
  const at = new Set<string>(), back = new Set<string>();
  for (const t of Object.values(s.tasks)) if (!t.done && t.reminder) { const next = s.alarms[t.id]?.next; if (s.reminded[t.id]?.at !== t.reminder) at.add(t.reminder); if (next) at.add(next); }
  // Une tâche répétée sans échéance revient seule, avec son rappel.
  for (let i = 0; i <= days; i++) for (const o of comeBack(s, addDays(today, i))) if (o.table === 'tasks' && o.set?.reminder && !back.has(o.id)) { back.add(o.id); at.add(o.set.reminder); }
  return [...at].sort();
}
/** Note qu'un rappel vient d'être montré, et prévoit son retour s'il se répète. */
export function rang(s: State, t: TaskRow, now = new Date()): Op[] {
  const a = s.alarms[t.id];
  return [{ table: 'reminded', id: t.id, set: { at: t.reminder! } }, ...(a ? [{ table: 'alarms', id: t.id, set: { next: a.every ? inMinutes(a.every, now) : null } } as Op] : [])];
}
/** « Rappeler » dans n minutes. */
export function ringAgain(id: string, n: number, now = new Date()): Op[] { return [{ table: 'alarms', id, set: { next: inMinutes(n, now) } }]; }
/** « Arrêter » : la notification ne revient plus, jusqu'au prochain rappel de la tâche. */
export function ringStop(s: State, id: string): Op[] { return s.alarms[id]?.next ? [{ table: 'alarms', id, set: { next: null } }] : []; }
/** Change le rythme ; si la notification est déjà en train de revenir, elle suit le nouveau rythme. */
export function setEvery(s: State, id: string, every: number, now = new Date()): Op[] { return [{ table: 'alarms', id, set: { every, ...(s.alarms[id]?.next ? { next: every ? inMinutes(every, now) : null } : {}) } }]; }

const dropPins = (s: State, kind: string, ref: string): Op[] => Object.values(s.pins).filter((p) => p.kind === kind && p.ref === ref).flatMap((p) => deletePin(p.id));
export function deletePin(id: string): Op[] { return [{ table: 'pins', id, set: null }, { table: 'pin_windows', id, set: null }]; }
export function deleteTask(s: State, id: string): Op[] {
  return [
    ...Object.values(s.steps).filter((e) => e.task_id === id).map((e): Op => ({ table: 'steps', id: e.id, set: null })),
    ...filesOf(s, id).map((f): Op => ({ table: 'files', id: f.id, set: null })),
    ...dropPins(s, 'task', id), { table: 'reminded', id, set: null }, { table: 'alarms', id, set: null }, { table: 'tasks', id, set: null },
  ];
}
export function deleteNote(s: State, id: string): Op[] { return [...dropPins(s, 'note', id), ...filesOf(s, id).map((f): Op => ({ table: 'files', id: f.id, set: null })), { table: 'notes', id, set: null }]; }
export function deleteList(s: State, id: string): Op[] {
  return [...Object.values(s.tasks).filter((t) => t.list_id === id).flatMap((t) => deleteTask(s, t.id)), ...dropPins(s, 'list', id), { table: 'lists', id, set: null }];
}
export function dissolveGroup(s: State, id: string): Op[] {
  return [...Object.values(s.lists).filter((l) => l.group_id === id).map((l): Op => ({ table: 'lists', id: l.id, set: { group_id: null } })), { table: 'list_groups', id, set: null }];
}

/** Déplace une liste dans un groupe (ou hors groupe), devant « before » ou à la fin. */
export function moveList(s: State, id: string, group: string | null, before: string | null): Op[] {
  if (!s.lists[id] || id === before) return [];
  const mates = sorted(s.lists).filter((l) => (l.group_id ?? null) === group && l.id !== id);
  const at = before ? mates.findIndex((l) => l.id === before) : mates.length, i = at < 0 ? mates.length : at;
  const prev = mates[i - 1]?.position, next = mates[i]?.position;
  const position = prev === undefined ? (next === undefined ? 1 : next - 1) : next === undefined ? prev + 1 : (prev + next) / 2;
  const ops: Op[] = [{ table: 'lists', id, set: { group_id: group, position } }];
  if (group && s.list_groups[group] && !s.list_groups[group].open) ops.push({ table: 'list_groups', id: group, set: { open: true } });
  return ops;
}

/** Range une tâche ou une étape juste avant ou juste après une autre. Rien d'autre ne change, ni sa liste ni sa tâche. */
export function reorder(s: State, table: 'tasks' | 'steps', id: string, target: string, after: boolean): Op[] {
  const all: { id: string; position: number }[] = table === 'tasks' ? sorted(s.tasks) : stepsOf(s, s.steps[id]?.task_id ?? ''), me = all.find((r) => r.id === id), rows = all.filter((r) => r.id !== id), t = rows.findIndex((r) => r.id === target);
  if (!me || t < 0) return [];
  const at = after ? t + 1 : t;
  if (all[at] === me) return [];
  rows.splice(at, 0, me);
  // Sans place entre les deux voisines (une même position venue d'une sauvegarde ou d'un autre appareil), on écarte aussi les plus proches.
  for (let from = at, to = at; ; from--, to++) {
    const lo = Math.max(0, from), hi = Math.min(rows.length - 1, to), n = hi - lo + 1, a = rows[lo - 1]?.position ?? (rows[hi + 1]?.position ?? n + 1) - n - 1, b = rows[hi + 1]?.position ?? a + n + 1, step = (b - a) / (n + 1);
    if (step > 1e-6) return rows.slice(lo, hi + 1).map((r, i): Op => ({ table, id: r.id, set: { position: a + step * (i + 1) } }));
  }
}

export function listName(s: State, id: string): string { return id === DEFAULT_LIST ? 'Tâches' : s.lists[id]?.name ?? 'Tâches'; }

export function addPin(s: State, x: Partial<Pick<PinRow, 'kind' | 'ref' | 'text'>> & { color: string }, top: boolean): { id: string; ops: Op[] } {
  const id = newId(), items = x.kind === 'list' || x.kind === 'task';
  return { id, ops: [
    { table: 'pins', id, set: { kind: 'text', ...x, position: lastPosition(Object.values(s.pins)) } },
    { table: 'pin_windows', id, set: { x: null, y: null, w: 262, h: items ? 300 : 240, shown: true, top } },
  ] };
}
/** Un seul pense-bête par liste, tâche ou note : on le crée la première fois, puis on le remet sur le bureau. */
export function pinFor(s: State, kind: 'list' | 'task' | 'note', ref: string, color: string, top: boolean): { id: string; ops: Op[]; what: 'new' | 'back' | 'there' } {
  const p = Object.values(s.pins).find((x) => x.kind === kind && x.ref === ref);
  if (!p) return { ...addPin(s, { kind, ref, color }, top), what: 'new' };
  if (s.pin_windows[p.id]?.shown) return { id: p.id, ops: [], what: 'there' };
  return { id: p.id, ops: [{ table: 'pin_windows', id: p.id, set: { shown: true } }], what: 'back' };
}

/** Le type écrit en haut d'un pense-bête : un texte libre est une note, comme celui d'une note épinglée. */
export const PIN_KIND: Record<string, string> = { list: 'Liste', task: 'Tâche', note: 'Notes', text: 'Notes' };
/** Faux si ce pense-bête dépend d'une fonction éteinte dans Paramètres : il reste enregistré, mais n'est montré nulle part. */
export function pinOn(o: Pick<Settings, 'useNotes' | 'usePins'>, p: Pick<PinRow, 'kind'>): boolean { return o.usePins && (p.kind !== 'note' || o.useNotes); }
export interface PinContent { head: string; text: string | null; items: { id: string; text: string; done: boolean; kind: 'task' | 'step' }[] }
export function pinContent(s: State, p: PinRow): PinContent {
  if (p.kind === 'list') {
    const l = s.lists[p.ref ?? ''], tasks = sorted(s.tasks).filter((t) => t.list_id === p.ref);
    return { head: (l?.emoji ? l.emoji + ' ' : '') + listName(s, p.ref ?? ''), text: null, items: [...tasks.filter((t) => !t.done), ...tasks.filter((t) => t.done)].map((t) => ({ id: t.id, text: t.title, done: t.done, kind: 'task' })) };
  }
  if (p.kind === 'task') {
    const t = s.tasks[p.ref ?? ''], steps = t ? stepsOf(s, t.id) : [];
    if (!t) return { head: 'Tâche supprimée', text: null, items: [] };
    return steps.length ? { head: t.title, text: null, items: steps.map((e) => ({ id: e.id, text: e.text, done: e.done, kind: 'step' })) } : { head: '', text: null, items: [{ id: t.id, text: t.title, done: t.done, kind: 'task' }] };
  }
  if (p.kind === 'note') { const n = s.notes[p.ref ?? '']; return { head: n?.title ?? '', text: n?.body ?? '', items: [] }; }
  return { head: p.title, text: p.text, items: [] };
}
