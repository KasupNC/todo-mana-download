/**
 * Le format commun aux agendas (« .ics », RFC 5545), pour échanger avec Outlook et Google Agenda (2027-01-01).
 * Écrire : les tâches planifiées qui restent à faire, une par événement. Lire : un agenda, sans savoir ce qu'en fera importer.ts.
 */
import { stepsOf } from './actions';
import { categoriesOf } from './categories';
import { fromIso, nextDate, readRule, type Rule } from './dates';
import { abs, at, iso, num, spanOf, type Point, type Span } from './horaire';
import type { State, TaskRow } from './schema';

const two = (n: number) => String(n).padStart(2, '0');
/** Une tâche avec une heure mais sans durée : la plupart des agendas ne montrent pas un événement vide. */
const SHORT = 30;

// ---------------------------------------------------------------- les fuseaux

const formats = new Map<string, Intl.DateTimeFormat | null>();
/** Le jour et l'heure de cet instant dans ce fuseau, ou « null » si Windows ne le connaît pas. */
export function inZone(ms: number, zone: string): string | null {
  if (!formats.has(zone)) { let f: Intl.DateTimeFormat | null = null; try { f = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, dateStyle: 'short', timeStyle: 'short' }); } catch { /* pas un nom de fuseau */ } formats.set(zone, f); }
  return formats.get(zone)?.format(ms).replace(' ', 'T') ?? null;
}
const wall = (v: string) => Date.UTC(Number(v.slice(0, 4)), Number(v.slice(5, 7)) - 1, Number(v.slice(8, 10)), Number(v.slice(11, 13)), Number(v.slice(14, 16)));
/** Écart avec l'heure universelle, en minutes. */
const gap = (ms: number, zone: string) => { const v = inZone(ms, zone); return v ? Math.round((wall(v) - Math.floor(ms / 60000) * 60000) / 60000) : 0; };
/** L'instant où il est cette heure dans ce fuseau. */
export function instant(v: string, zone: string): number | null { if (!inZone(0, zone)) return null; const w = wall(v), a = w - gap(w, zone) * 60000; return w - gap(a, zone) * 60000; }

/** Le fuseau décrit pour les agendas qui ne connaissent pas son nom : ses passages à l'heure d'été et d'hiver. */
function zoneLines(zone: string, year: number): string[] {
  const H = 3600000, sign = (m: number) => `${m < 0 ? '-' : '+'}${two(Math.floor(Math.abs(m) / 60))}${two(Math.abs(m) % 60)}`;
  const changes = (y: number) => {
    const out: { at: string; from: number; to: number }[] = []; let was = gap(Date.UTC(y, 0, 1), zone);
    for (let d = 0; d < 366; d++) {
      const a = Date.UTC(y, 0, 1 + d), n = gap(a + 24 * H, zone); if (n === was) continue;
      let lo = a, hi = a + 24 * H; while (hi - lo > 60000) { const mid = lo + Math.floor((hi - lo) / 120000) * 60000; if (gap(mid, zone) === was) lo = mid; else hi = mid; }
      out.push({ at: new Date(hi + was * 60000).toISOString().slice(0, 16), from: was, to: n }); was = n;
    }
    return out;
  };
  const stamp = (v: string) => v.replace(/[-:]/g, '') + '00', now = changes(year), after = changes(year + 1), base = gap(Date.UTC(year, 0, 1), zone);
  const part = (kind: string, start: string, from: number, to: number, rule = '') => [`BEGIN:${kind}`, `DTSTART:${start}`, `TZOFFSETFROM:${sign(from)}`, `TZOFFSETTO:${sign(to)}`, ...(rule ? [rule] : []), `END:${kind}`], out = ['BEGIN:VTIMEZONE', `TZID:${zone}`];
  // « Le dernier dimanche de mars » : le même passage chaque année, ou des dates écrites une par une.
  const rule = (v: string) => { const d = Number(v.slice(8, 10)), m = Number(v.slice(5, 7)), left = new Date(Date.UTC(Number(v.slice(0, 4)), m, 0)).getUTCDate() - d, day = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][new Date(v + 'Z').getUTCDay()]!; return `RRULE:FREQ=YEARLY;BYMONTH=${m};BYDAY=${left < 7 ? -1 : Math.ceil(d / 7)}${day}`; };
  if (!now.length) out.push(...part('STANDARD', '19700101T000000', base, base));
  else {
    const low = Math.min(...now.map((c) => c.to)), steady = now.length === 2 && after.length === 2 && now.every((c, i) => rule(c.at) === rule(after[i]!.at) && c.at.slice(11) === after[i]!.at.slice(11));
    if (!steady) out.push(...part('STANDARD', '19700101T000000', base, base));
    for (const c of steady ? now : [...now, ...after]) out.push(...part(c.to > low ? 'DAYLIGHT' : 'STANDARD', stamp(steady ? `${year - 1}${firstOf(rule(c.at), year - 1)}${c.at.slice(10)}` : c.at), c.from, c.to, steady ? rule(c.at) : ''));
  }
  return [...out, 'END:VTIMEZONE'];
}
/** « -03-29 » : le jour de cette règle, cette année-là. */
function firstOf(rule: string, year: number): string {
  const [, m, k, d] = /BYMONTH=(\d+);BYDAY=(-?\d)(\w\w)/.exec(rule)!, day = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'].indexOf(d!), last = new Date(Date.UTC(year, Number(m), 0)).getUTCDate(), n = Number(k);
  let x = n < 0 ? last : (n - 1) * 7 + 1; while (new Date(Date.UTC(year, Number(m) - 1, x)).getUTCDay() !== day) x += n < 0 ? -1 : 1;
  return `-${two(Number(m))}-${two(x)}`;
}

// ---------------------------------------------------------------- écrire

const text = (v: string) => v.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n?|\n/g, '\\n').replace(/[\u0000-\u001f\u007f]/g, ' ');
/** Une ligne ne dépasse pas 75 octets, sans couper une lettre accentuée ni un émoji. */
function fold(line: string): string {
  let out = '', n = 0; for (const c of line) { const p = c.codePointAt(0)!, k = p < 0x80 ? 1 : p < 0x800 ? 2 : p < 0x10000 ? 3 : 4; if (n + k > 75) { out += '\r\n '; n = 1; } out += c; n += k; } return out;
}
const DAY = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'], FREQ = { jour: 'DAILY', semaine: 'WEEKLY', mois: 'MONTHLY', an: 'YEARLY' } as const;
/** « k » : le jour de l'échéance compté depuis celui du début. Le rythme est celui de l'échéance ici, celui du début dans un agenda. « null » : un agenda ne sait pas l'écrire. */
function rrule(x: Rule, day: number, k: number, until: (d: string) => string): string | null {
  if (x.after || (x.nth && k)) return null;
  const p = [`FREQ=${FREQ[x.unit]}`]; if (x.n > 1) p.push(`INTERVAL=${x.n}`);
  if (x.days.length) p.push('BYDAY=' + x.days.map((d) => (((d - 1 - k) % 7) + 7) % 7).sort().map((d) => DAY[d]).join()); if (x.nth) p.push(`BYDAY=${x.nth[0]}${DAY[x.nth[1] - 1]}`);
  // Le 31 devient « le dernier jour du mois » : sinon, les mois plus courts seraient sautés.
  if (x.unit === 'mois' && !x.nth && day - k > 0) p.push(`BYMONTHDAY=${day === 31 && !k ? -1 : day - k}`);
  if (x.until) p.push('UNTIL=' + until(x.until)); else if (x.left) p.push(`COUNT=${x.left}`);
  if (x.unit === 'semaine') p.push('WKST=MO'); return p.join(';');
}
export const datedTodo = (t: TaskRow): boolean => !t.done && !!t.due;
/** Les tâches planifiées qui restent à faire. Un nouvel export du même fichier met à jour les mêmes événements : leur identité ne change pas. */
export function writeIcs(s: State, name: string, now = new Date(), zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Kasup.nc//Todo Mana//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${text(name)}`, `X-WR-TIMEZONE:${zone}`], bare = (v: string) => v.replace(/[-:]/g, ''), utc = (ms: number) => bare(new Date(ms).toISOString().slice(0, 19)) + 'Z';
  const tasks = Object.values(s.tasks).filter(datedTodo).sort((a, b) => (a.due! < b.due! ? -1 : a.due! > b.due! ? 1 : a.position - b.position)), timed = tasks.some((t) => spanOf(t)?.s.h); if (timed && zone !== 'UTC') lines.push(...zoneLines(zone, now.getFullYear()));
  const moment = (key: string, p: Point) => (!p.h ? `${key};VALUE=DATE:${bare(p.d)}` : zone === 'UTC' ? `${key}:${bare(p.d)}T${bare(p.h)}00Z` : `${key};TZID=${zone}:${bare(p.d)}T${bare(p.h)}00`);
  for (const t of tasks) {
    const list = s.lists[t.list_id]?.name ?? '', labels = categoriesOf(s, t).map((c) => c.name), steps = stepsOf(s, t.id).map((e) => `${e.done ? '☑' : '☐'} ${e.text}`), body = [t.note.trim(), steps.join('\n')].filter(Boolean).join('\n\n');
    const write = (uid: string, due: string, rule: Rule | null, bell: string | null) => {
      const x: Span = spanOf({ ...t, due }) ?? { s: { d: due, h: '' }, e: null }, { s: a } = x, e: Point = a.h ? x.e ?? at(abs(a) + SHORT) : { d: iso(num(x.e?.d ?? a.d) + 1), h: '' }, k = num(due) - num(a.d);
      const r = rule && rrule(rule, t.repeat_day ?? fromIso(rule.planned ?? due).getDate(), k, (d) => { const last = iso(num(d) - k); return a.h ? utc(zone === 'UTC' ? wall(`${last}T${a.h}`) : instant(`${last}T${a.h}`, zone) ?? wall(`${last}T${a.h}`)) : bare(last); });
      lines.push('BEGIN:VEVENT', `UID:${uid}@todo-mana`, `DTSTAMP:${utc(now.getTime())}`, moment('DTSTART', a), moment('DTEND', e), `SUMMARY:${text(t.title)}`);
      if (body) lines.push(`DESCRIPTION:${text(body)}`); if (r) lines.push(`RRULE:${r}`);
      const groups = [list, ...labels].filter(Boolean); if (groups.length) lines.push(`CATEGORIES:${groups.map(text).join()}`); if (list) lines.push(`X-TODOMANA-LISTE:${text(list)}`);
      if (t.level) lines.push(`PRIORITY:${({ haute: 1, moyenne: 5, basse: 9 } as Record<string, number>)[t.level] ?? 0}`);
      // Une tâche sans heure ne rend pas la personne « occupée » toute la journée.
      lines.push(`TRANSP:${a.h ? 'OPAQUE' : 'TRANSPARENT'}`, `X-MICROSOFT-CDO-BUSYSTATUS:${a.h ? 'BUSY' : 'FREE'}`);
      if (bell) { const m = Math.round((wall(bell) - wall(`${a.d}T${a.h || '00:00'}`)) / 60000), n = Math.abs(m); lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(t.title)}`, `TRIGGER:${m < 0 ? '-' : ''}P${Math.floor(n / 1440)}DT${Math.floor((n % 1440) / 60)}H${n % 60}M0S`, 'END:VALARM'); }
      lines.push('END:VEVENT');
    };
    const rule = readRule(t.repeat);
    if (rule?.planned) {
      // Cette fois-ci a été déplacée : un événement pour elle, un autre pour la suite.
      const next = nextDate(rule, t.due!, t.due!, t.repeat_day); write(t.id, t.due!, null, t.reminder); if (next) write(`${t.id}-suite`, next, { ...rule, planned: null, left: rule.left && rule.left - 1 }, null);
    } else write(t.id, t.due!, rule, t.reminder);
  }
  return [...lines, 'END:VCALENDAR', ''].map((l) => fold(l)).join('\r\n');
}

// ---------------------------------------------------------------- lire

interface Line { key: string; params: Record<string, string>; value: string }
interface Block { kind: string; lines: Line[]; inside: Block[] }
/** Un moment lu : dans l'heure du PC, et le jour écrit dans le fichier. « lost » : son fuseau est inconnu, l'heure est gardée telle quelle. */
interface When { p: Point; day: string; lost: boolean }
export interface Happening {
  uid: string; todo: boolean; title: string; note: string; place: string; url: string; labels: string[]; list: string; level: string | null; done: boolean; doneAt: string | null; created: string | null;
  span: Span | null; /** De combien le jour a changé en passant à l'heure du PC. */ moved: number; rule: string; until: string | null; /** Une seule fois d'une série, changée à la main. */ once: boolean; /** Des fois supprimées ou changées. */ holes: boolean; bell: string | null; extras: boolean; lost: boolean;
}
export interface Agenda { from: 'Google Agenda' | 'Outlook' | 'Todo Mana' | 'Calendrier'; name: string; events: Happening[] }

const back = (v: string) => v.replace(/\\([\\;,nN])/g, (_x, c: string) => (c === 'n' || c === 'N' ? '\n' : c));
/** Google Agenda écrit parfois ses descriptions en HTML. */
const plain = (v: string) => (/<\/?(?:br|p|div|span|a|b|i|u|ul|ol|li|html|strong|em)\b[^>]*>/i.test(v) ? v.replace(/<(?:br|\/p|\/div|\/li)\b[^>]*>/gi, '\n').replace(/<li\b[^>]*>/gi, '- ').replace(/<a\b[^>]*?href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_x, h: string, t: string) => (t.includes(h) || h.includes(t.trim()) ? h : `${t} (${h})`)).replace(/<[^>]*>/g, '').replace(/&nbsp;|\u00a0/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n') : v).trim();
function blocks(source: string): Block[] {
  const root: Block = { kind: '', lines: [], inside: [] }, path = [root];
  for (const l of source.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n')) {
    const m = /^([A-Za-z0-9-]+)((?:;[A-Za-z0-9-]+=(?:"[^"]*"|[^";:,]*)(?:,(?:"[^"]*"|[^";:,]*))*)*):(.*)$/.exec(l.trimEnd()); if (!m) continue;
    const key = m[1]!.toUpperCase(), here = path.at(-1)!;
    if (key === 'BEGIN') { const b = { kind: m[3]!.trim().toUpperCase(), lines: [], inside: [] }; here.inside.push(b); if (path.length < 20) path.push(b); continue; }
    if (key === 'END') { if (path.length > 1 && here.kind === m[3]!.trim().toUpperCase()) path.pop(); continue; }
    here.lines.push({ key, params: Object.fromEntries([...m[2]!.matchAll(/;([^=]+)=("[^"]*"|[^;]*)/g)].map((x) => [x[1]!.toUpperCase(), x[2]!.replace(/^"|"$/g, '')])), value: m[3]! });
  }
  return root.inside.filter((b) => b.kind === 'VCALENDAR');
}
const one = (b: Block, key: string) => b.lines.find((l) => l.key === key), val = (b: Block, key: string) => back(one(b, key)?.value ?? '').trim();
const minutes = (v: string) => { const m = /^([+-]?)(\d{2})(\d{2})/.exec(v.trim()); return m ? (Number(m[2]) * 60 + Number(m[3])) * (m[1] === '-' ? -1 : 1) : 0; };
/** L'écart d'un fuseau décrit dans le fichier (Outlook : « Romance Standard Time »), à cette heure-là. */
function described(zone: Block, v: string): number {
  let best = '', off: number | null = null;
  for (const b of zone.inside) {
    const s = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})/.exec(one(b, 'DTSTART')?.value ?? ''); if (!s) continue;
    const r = one(b, 'RRULE')?.value ?? '', to = minutes(one(b, 'TZOFFSETTO')?.value ?? ''), hour = `T${s[4]}:${s[5]}`, y = Number(v.slice(0, 4)), rule = /BYDAY=-?\d\w\w/.test(r) ? `BYMONTH=${/BYMONTH=(\d+)/.exec(r)?.[1] ?? Number(s[2])};BYDAY=${/BYDAY=(-?\d\w\w)/.exec(r)![1]}` : '';
    const end = Number(/UNTIL=(\d{4})/.exec(r)?.[1] ?? 9999), all = rule ? [y - 1, y].filter((n) => n >= Number(s[1]) && n <= end).map((n) => `${n}${firstOf(rule, n)}${hour}`) : [`${s[1]}-${s[2]}-${s[3]}${hour}`, ...b.lines.filter((l) => l.key === 'RDATE').flatMap((l) => l.value.split(',')).map((d) => d.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2}).*$/, '$1-$2-$3T$4:$5'))];
    for (const o of all) if (o <= v && o >= best) { best = o; off = to; }
  }
  return off ?? minutes(one(zone.inside[0] ?? zone, 'TZOFFSETTO')?.value ?? '');
}
/** Le jour et l'heure de cet instant sur ce PC. */
const here = (ms: number): string => { const d = new Date(ms); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`; };
export function readIcs(source: string): Agenda[] {
  return blocks(source).map((cal) => {
    const zones = new Map(cal.inside.filter((b) => b.kind === 'VTIMEZONE').map((b) => [val(b, 'TZID'), b])), id = val(cal, 'PRODID'), owner = val(cal, 'X-WR-CALNAME');
    const when = (l: Line | undefined): When | null => {
      const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(?:\d{2})?(Z)?)?$/.exec(l?.value.trim() ?? ''); if (!m) return null;
      const day = `${m[1]}-${m[2]}-${m[3]}`, probe = new Date(wall(day + 'T00:00')); if (Number.isNaN(probe.getTime()) || probe.toISOString().slice(0, 10) !== day || Number(m[4] ?? 0) > 23 || Number(m[5] ?? 0) > 59) return null;
      if (!m[4]) return { p: { d: day, h: '' }, day, lost: false };
      const v = `${day}T${m[4]}:${m[5]}`, zone = l!.params.TZID?.replace(/^\//, '') ?? ''; let ms: number | null = null;
      if (m[6]) ms = wall(v); else if (zone) { ms = instant(v, zone); const own = zones.get(l!.params.TZID!); if (ms === null && own) ms = wall(v) - described(own, v) * 60000; }
      const x = ms === null ? v : here(ms); return { p: { d: x.slice(0, 10), h: x.slice(11) }, day, lost: ms === null && !!zone };
    };
    const lasts = (v: string) => { const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:\d+S)?)?$/i.exec(v.trim()); return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2] ?? 0) * 10080 + Number(m[3] ?? 0) * 1440 + Number(m[4] ?? 0) * 60 + Number(m[5] ?? 0)) : null; };
    const events: Happening[] = [];
    for (const b of cal.inside) {
      const todo = b.kind === 'VTODO', status = val(b, 'STATUS').toUpperCase(); if ((b.kind !== 'VEVENT' && !todo) || status === 'CANCELLED') continue;
      const from = when(one(b, 'DTSTART')), to = when(one(b, todo ? 'DUE' : 'DTEND')), long = lasts(val(b, 'DURATION')), first = from ?? to; if (!todo && !from) continue;
      let span: Span | null = null;
      if (first) {
        const s = first.p; let e: Point | null = null;
        if (from && s.h) { const end = to?.p.h ? to.p : long ? at(abs(s) + long) : null; e = end && abs(end) > abs(s) ? end : null; }
        // Sans heure, la fin écrite est le lendemain du dernier jour ; pour une tâche (« VTODO »), c'est ce jour-là.
        else if (from) { const end = to ? num(to.p.d) - (todo ? 0 : 1) : num(s.d) + Math.round((long ?? 1440) / 1440) - 1; e = end > num(s.d) ? { d: iso(end), h: '' } : null; }
        span = { s, e };
      }
      const rule = one(b, 'RRULE')?.value.trim() ?? '', u = /(?:^|;)UNTIL=([^;]+)/i.exec(rule)?.[1], last = u ? when({ key: '', params: {}, value: u }) : null, list = val(b, 'X-TODOMANA-LISTE');
      const alarm = b.inside.find((x) => x.kind === 'VALARM' && !/^NONE$/i.test(val(x, 'ACTION')) && one(x, 'TRIGGER')), trigger = alarm && one(alarm, 'TRIGGER')!, ring = trigger ? lasts(trigger.value) : null, base = span && (trigger?.params.RELATED?.toUpperCase() === 'END' && span.e?.h ? span.e : span.s), bell = trigger && (ring !== null && base ? at(abs(base) + ring) : when(trigger)?.p), stamp = when(one(b, 'CREATED')), over = when(one(b, 'COMPLETED')), rank = Number(val(b, 'PRIORITY')) || 0;
      events.push({
        uid: val(b, 'UID'), todo, title: val(b, 'SUMMARY'), note: plain(val(b, 'DESCRIPTION')), place: val(b, 'LOCATION'), url: val(b, 'URL'), list, level: rank > 0 && rank < 5 ? 'haute' : rank === 5 && todo ? 'moyenne' : rank === 5 && list ? 'moyenne' : rank > 5 ? 'basse' : null,
        labels: b.lines.filter((l) => l.key === 'CATEGORIES').flatMap((l) => l.value.split(/(?<!\\),/)).map((x) => back(x).trim()).filter((x) => x && x !== list), done: todo && (status === 'COMPLETED' || !!over), doneAt: over && `${over.p.d}T${over.p.h || '12:00'}`, created: stamp && `${stamp.p.d}T${stamp.p.h || '12:00'}`,
        span, moved: first ? num(first.p.d) - num(first.day) : 0, rule, until: last && last.p.d, once: !!one(b, 'RECURRENCE-ID'), holes: !!one(b, 'EXDATE') || !!one(b, 'RDATE'), bell: bell && bell.h ? `${bell.d}T${bell.h}` : null, extras: !!one(b, 'ATTENDEE') || !!one(b, 'ATTACH'), lost: !!from?.lost || !!to?.lost,
      });
    }
    return { from: /Todo Mana/.test(id) ? 'Todo Mana' : /Google/i.test(id) ? 'Google Agenda' : /Outlook|Microsoft|Exchange/i.test(id) ? 'Outlook' : 'Calendrier', name: owner.includes('@') ? '' : owner, events };
  });
}
/** Un rythme dont le début, dans le fuseau du PC, tombe « k » jours plus tard que dans le fichier. « null » : il ne se décale pas. */
export function delayed(x: Rule, k: number): Rule | null { return !k ? x : x.nth ? null : { ...x, days: x.days.map((d) => (((d - 1 + k) % 7) + 7) % 7 + 1).sort() }; }
