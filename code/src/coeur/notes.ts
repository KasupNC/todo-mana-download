/**
 * Le texte d'une note et sa mise en forme (0.4.5.4).
 * « body » garde toujours le texte seul : recherche, pense-bêtes, sauvegardes et anciennes versions le lisent sans rien savoir de la mise en forme.
 * « rich » garde les mêmes lignes avec leur mise en forme, et reste vide pour une note simple. Si « body » a changé ailleurs, les lignes touchées suivent « body ».
 */
import { many, numberText } from '../langues/langue';
import type { NoteRow } from './schema';

/** Couleurs par leur nom : chacune se lit en clair comme en sombre (voir styles.css). */
export const INKS: [string, string][] = [['rouge', 'Rouge'], ['orange', 'Orange'], ['vert', 'Vert'], ['bleu', 'Bleu'], ['violet', 'Violet'], ['gris', 'Gris']];
export const GLOWS: [string, string][] = [['jaune', 'Jaune'], ['vert', 'Vert'], ['bleu', 'Bleu'], ['rose', 'Rose'], ['orange', 'Orange']];
/** b : gras, i : italique, u : souligné, s : barré, c : couleur du texte, h : surlignage, a : adresse d'un lien. */
export interface Marks { b?: 1; i?: 1; u?: 1; s?: 1; c?: string; h?: string; a?: string }
export type Run = [text: string, marks?: Marks];
export type LineKind = 'p' | 'h1' | 'h2' | 'ul' | 'ol';
export interface Line { k: LineKind; r: Run[] }
const KINDS: LineKind[] = ['p', 'h1', 'h2', 'ul', 'ol'];

/** Adresse d'un lien, complétée si besoin. Vide si elle n'ouvre ni une page ni un e-mail : rien d'autre n'est jamais ouvert. */
export function linkOf(v: string): string {
  const t = v.trim(); if (!t || t.length > 2000 || /[\s\u0000-\u001f]/.test(t)) return '';
  const full = /^(https?:\/\/|mailto:)/i.test(t) ? t : /^[^\s@/:]+@[^\s@/:]+\.[^\s@/:]+$/.test(t) ? 'mailto:' + t : /^[a-z][a-z\d+.-]*:(?!\d)/i.test(t) ? '' : 'https://' + t;
  try { const u = new URL(full); return ['http:', 'https:'].includes(u.protocol) ? (u.hostname.includes('.') || u.hostname === 'localhost' ? u.href : '') : u.protocol === 'mailto:' && u.pathname.includes('@') ? u.href : ''; } catch { return ''; }
}
const marksOf = (v: unknown): Marks | undefined => {
  if (!v || typeof v !== 'object') return undefined;
  const m = v as Record<string, unknown>, out: Marks = {};
  for (const k of ['b', 'i', 'u', 's'] as const) if (m[k]) out[k] = 1;
  if (INKS.some(([k]) => k === m.c)) out.c = m.c as string;
  if (GLOWS.some(([k]) => k === m.h)) out.h = m.h as string;
  const a = typeof m.a === 'string' ? linkOf(m.a) : ''; if (a) out.a = a;
  return Object.keys(out).length ? out : undefined;
};
const same = (a?: Marks, b?: Marks) => (['b', 'i', 'u', 's', 'c', 'h', 'a'] as const).every((k) => a?.[k] === b?.[k]);
/** Réunit les morceaux voisins de même forme, sans morceau vide ni retour à la ligne. */
export function runs(list: Run[]): Run[] {
  const out: Run[] = [];
  for (const [t, m] of list) { const text = t.replace(/[\r\n\u2028\u2029]+/g, ' '), last = out.at(-1); if (!text) continue; if (last && same(last[1], m)) last[0] += text; else out.push(m && Object.keys(m).length ? [text, { ...m }] : [text]); }
  return out;
}
export const plain = (l: Line) => l.r.map((x) => x[0]).join('');
/** Le texte de chaque ligne tel qu'il est dans « body » : une puce ou un numéro devant les listes. */
function written(lines: Line[]): string[] { let n = 0; return lines.map((l) => { n = l.k === 'ol' ? n + 1 : 0; return (l.k === 'ul' ? '• ' : l.k === 'ol' ? `${n}. ` : '') + plain(l); }); }
export const bodyOf = (lines: Line[]) => written(lines).join('\n');
/** Ce qui s'enregistre. Sans aucune mise en forme, la note reste un simple texte. */
export function save(lines: Line[]): Pick<NoteRow, 'body' | 'rich'> {
  const clean = lines.map((l): Line => ({ k: l.k, r: runs(l.r) }));
  return { body: bodyOf(clean), rich: clean.every((l) => l.k === 'p' && l.r.every((r) => !r[1])) ? '' : JSON.stringify(clean) };
}
const bare = (text: string): Line => ({ k: 'p', r: text ? [[text]] : [] });
function read(rich: string): Line[] | null {
  try {
    const d: unknown = JSON.parse(rich); if (!Array.isArray(d)) return null;
    return d.map((l: { k?: unknown; r?: unknown }): Line => ({ k: KINDS.includes(l?.k as LineKind) ? (l.k as LineKind) : 'p', r: runs((Array.isArray(l?.r) ? l.r : []).filter((x: unknown): x is Run => Array.isArray(x) && typeof x[0] === 'string').map(([t, m]) => [t, marksOf(m)])) }));
  } catch { return null; }
}
/** Une ligne réécrite ailleurs : ce qui n'a pas bougé au début et à la fin garde sa forme. */
function rewrite(l: Line, now: string): Line {
  const was = plain(l); let a = 0, z = 0;
  while (a < was.length && a < now.length && was[a] === now[a]) a++;
  while (z < was.length - a && z < now.length - a && was[was.length - 1 - z] === now[now.length - 1 - z]) z++;
  const cut = (from: number, to: number): Run[] => { let at = 0; return l.r.flatMap(([t, m]): Run[] => { const s = t.slice(Math.max(0, from - at), Math.max(0, to - at)); at += t.length; return s ? [[s, m]] : []; }); };
  const head = cut(0, a), near = head.at(-1)?.[1] ?? (a === 0 ? cut(0, 1)[0]?.[1] : undefined), { a: _link, ...ink } = near ?? {};
  return { k: l.k, r: runs([...head, [now.slice(a, now.length - z), ink], ...cut(was.length - z, was.length)]) };
}
const SIGN: Record<string, RegExp> = { ul: /^• ?/, ol: /^\d+\. ?/ };
/** La ligne n'a pas bougé. Le numéro d'une liste peut avoir changé : une ligne retirée plus haut décale les autres. */
const kept = (l: Line, was: string, now: string) => was === now || (l.k === 'ol' && /^\d+\. /.test(now) && now.replace(SIGN.ol!, '') === plain(l));
/** Les lignes à montrer. */
export function linesOf(n: Pick<NoteRow, 'body' | 'rich'>): Line[] {
  const body = n.body.replace(/\r\n?/g, '\n').split('\n'), old = n.rich ? read(n.rich) : null;
  if (!old) return body.map(bare);
  const was = written(old); let a = 0, z = 0;
  while (a < was.length && a < body.length && kept(old[a]!, was[a]!, body[a]!)) a++;
  if (a === was.length && a === body.length) return old;
  while (z < was.length - a && z < body.length - a && kept(old[was.length - 1 - z]!, was[was.length - 1 - z]!, body[body.length - 1 - z]!)) z++;
  const gone = old.slice(a, old.length - z), fresh = body.slice(a, body.length - z);
  return [...old.slice(0, a), ...fresh.map((t, i): Line => {
    const l = fresh.length === gone.length ? gone[i] : undefined;
    if (l) { const sign = SIGN[l.k]; return !sign ? rewrite(l, t) : sign.test(t) ? rewrite(l, t.replace(sign, '')) : { ...rewrite({ ...l, k: 'p' }, t) }; }
    return t.startsWith('• ') ? { k: 'ul', r: runs([[t.slice(2)]]) } : /^\d+\. /.test(t) && (old[a - 1]?.k === 'ol' || old[old.length - z]?.k === 'ol') ? { k: 'ol', r: runs([[t.replace(SIGN.ol!, '')]]) } : bare(t);
  }), ...old.slice(old.length - z)];
}

const safe = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&nbsp;');
const TAGS: [keyof Marks, (v: string) => [string, string]][] = [['a', (v) => [`<a href="${safe(v).replace(/"/g, '&quot;')}">`, '</a>']], ['b', () => ['<strong>', '</strong>']], ['i', () => ['<em>', '</em>']], ['u', () => ['<u>', '</u>']], ['s', () => ['<s>', '</s>']], ['c', (v) => [`<span data-ink="${v}">`, '</span>']], ['h', (v) => [`<mark data-glow="${v}">`, '</mark>']]];
/** La note en HTML, une ligne par paragraphe, pour qui veut la modifier ainsi. */
export function htmlOf(lines: Line[]): string {
  const inside = (l: Line) => l.r.map(([t, m]) => TAGS.reduceRight((x, [k, f]) => { const v = m?.[k]; if (!v) return x; const [a, z] = f(String(v)); return a + x + z; }, safe(t))).join('');
  return lines.map((l, i) => {
    const list = l.k === 'ul' || l.k === 'ol', tag = list ? 'li' : l.k;
    return (list && lines[i - 1]?.k !== l.k ? `<${l.k}>\n` : '') + (list ? '  ' : '') + `<${tag}>${inside(l)}</${tag}>` + (list && lines[i + 1]?.k !== l.k ? `\n</${l.k}>` : '');
  }).join('\n');
}
const ALONE = new Set(['br', 'hr', 'img', 'input', 'wbr', 'meta', 'link', 'source', 'col', 'area', 'base', 'embed', 'track']);
/** Ce qui manque pour que ce HTML soit entier : une balise coupée ou mal fermée. Vide si tout va bien. Il ne s'enregistre pas avant, pour ne rien perdre du texte. */
export function htmlProblem(html: string): string {
  const open: string[] = [], tag = /<!--[\s\S]*?(?:-->|$)|<(\/?)([a-z][a-z\d-]*)((?:[^<>"']|"[^"]*"|'[^']*')*)(>?)/gi;
  for (let m = tag.exec(html); m; m = tag.exec(html)) {
    if (m[0].startsWith('<!--')) { if (!m[0].endsWith('-->')) return 'Un commentaire n’est pas terminé.'; continue; }
    const name = m[2]!.toLowerCase(), said = `<${m[1]}${name}>`;
    if (!m[4]) return `La balise ${said} n’est pas terminée.`;
    if (ALONE.has(name) || m[3]!.endsWith('/')) continue;
    if (!m[1]) open.push(name); else if (open.at(-1) !== name) return open.length ? `La balise <${open.at(-1)}> doit être fermée avant ${said}.` : `La balise ${said} ne ferme rien.`; else open.pop();
  }
  return open.length ? `La balise <${open.at(-1)}> n’est pas fermée.` : /<\/?$/.test(html) ? 'Une balise n’est pas terminée.' : '';
}

/** Le texte seul vient d'être modifié, sur un pense-bête : la mise en forme suit, et le texte reste exactement ce qui est tapé. */
export function retyped(n: Pick<NoteRow, 'body' | 'rich'>, body: string): Pick<NoteRow, 'body' | 'rich'> { return { body, rich: n.rich && save(linesOf({ body, rich: save(linesOf(n)).rich })).rich }; }

/** Nombre de caractères écrits, espaces compris, sans les retours à la ligne. Un émoji ou une lettre accentuée en deux morceaux compte pour un. */
export function letters(text: string): number {
  const t = text.replace(/[\r\n]/g, '');
  // Le découpage exact est lent : il ne sert que si le texte contient autre chose que des lettres simples.
  if (!/[\u0300-\u036f\u200d\ufe0f\u20e3\ud800-\udfff]/.test(t)) return t.length;
  let n = 0; for (const _ of new Intl.Segmenter('fr', { granularity: 'grapheme' }).segment(t)) n++;
  return n;
}
/** « 1 caractère », « 1 250 caractères ». Les puces et les numéros ne comptent pas. */
export function lettersLabel(n: Pick<NoteRow, 'body' | 'rich'>): string { const c = letters(n.rich ? linesOf(n).map(plain).join('\n') : n.body); return `${numberText(c)} ${many(c) ? 'caractères' : 'caractère'}`; }
