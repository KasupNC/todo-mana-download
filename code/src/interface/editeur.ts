/** Ce que l'éditeur d'une note sait écrire, sur Windows comme sur un téléphone. Il montre et rend les lignes de coeur/notes.ts. */
import { Editor, Extension, Mark, type JSONContent } from '@tiptap/core';
import { joinTextblockBackward, joinTextblockForward } from '@tiptap/pm/commands';
import { Link } from '@tiptap/extension-link';
import { BulletList, ListItem, OrderedList } from '@tiptap/extension-list';
import { DOMParser as Reader, Slice, type Fragment, type Node as DocNode } from '@tiptap/pm/model';
import { Plugin, type EditorState } from '@tiptap/pm/state';
import { canJoin } from '@tiptap/pm/transform';
import { StarterKit } from '@tiptap/starter-kit';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { bodyOf, GLOWS, htmlOf, htmlProblem, INKS, linesOf, linkOf, plain, runs, save as saved, type Line, type Marks, type Run } from '../coeur/notes';
import type { NoteRow, Op } from '../coeur/schema';
import { setEditing } from './editing';
import { current, mana, run } from './store';

/** Une couleur se garde par son nom, sur « data-… » : une page collée n'apporte jamais les siennes. */
const named = (name: string, tag: string, key: string, all: [string, string][]) => Mark.create({
  name, excludes: name,
  addAttributes: () => ({ v: { default: null, parseHTML: (e: HTMLElement) => e.dataset[key] ?? null, renderHTML: (a: Record<string, unknown>) => ({ [`data-${key}`]: a.v }) } }),
  parseHTML: () => [{ tag: `${tag}[data-${key}]`, getAttrs: (e: HTMLElement) => (all.some(([k]) => k === e.dataset[key]) ? null : false) }],
  renderHTML: ({ HTMLAttributes }) => [tag, HTMLAttributes, 0],
});
const Ink = named('ink', 'span', 'ink', INKS), Glow = named('glow', 'mark', 'glow', GLOWS);
/** Une liste n'a qu'un niveau : une ligne de la note est une ligne de la liste. Tab garde son rôle habituel. */
const Item = ListItem.extend({ content: 'paragraph', addExtensions: () => [], addKeyboardShortcuts() { return { Enter: () => this.editor.commands.splitListItem(this.name) }; } });
/** Deux listes du même genre qui se touchent n'en font qu'une, sinon les numéros repartiraient à 1. Maj+Entrée passe à la ligne comme Entrée. */
const Tidy = Extension.create({
  name: 'tidy',
  addKeyboardShortcuts() { return { 'Shift-Enter': () => this.editor.commands.keyboardShortcut('Enter') }; },
  addProseMirrorPlugins: () => [new Plugin({ appendTransaction: (all, _old, state) => {
    if (!all.some((t) => t.docChanged)) return null;
    const tr = state.tr, spots: number[] = [];
    state.doc.forEach((n, at, i) => { const before = i ? state.doc.child(i - 1) : null; if (before && before.type === n.type && /List$/.test(n.type.name)) spots.unshift(at); });
    for (const at of spots) if (canJoin(tr.doc, at)) tr.join(at);
    return tr.docChanged ? tr : null;
  } })],
});
/**
 * Retour arrière au début d'une ligne la réunit à la précédente, et Suppr à la fin d'une ligne y ramène la suivante, dans une liste comme ailleurs.
 * La première ligne d'une liste en sort d'abord, comme dans un traitement de texte. Sans cela, une liste qui n'accepte qu'un paragraphe par ligne ne faisait rien.
 */
const Join = Extension.create({
  name: 'join', priority: 1000,
  addKeyboardShortcuts() {
    const inList = (s: EditorState) => s.selection.$from.depth > 1 && s.selection.$from.node(-1).type.name === 'listItem', near = (s: EditorState, by: number) => { const { $from } = s.selection, k = $from.index(0) + by; return k >= 0 && k < s.doc.childCount && /List$/.test(s.doc.child(k).type.name); };
    return {
      Backspace: () => {
        const { state, view } = this.editor, { $from, empty } = state.selection; if (!empty || $from.parentOffset || !(inList(state) || near(state, -1))) return false;
        return inList(state) && !$from.index(-2) ? this.editor.commands.liftListItem('listItem') : joinTextblockBackward(state, view.dispatch, view);
      },
      Delete: () => { const { state, view } = this.editor, { $from, empty } = state.selection; return empty && $from.parentOffset === $from.parent.content.size && (inList(state) || near(state, 1)) && joinTextblockForward(state, view.dispatch, view); },
    };
  },
});
const ok = (url: string) => !!linkOf(url);
const kit = [
  StarterKit.configure({ blockquote: false, code: false, codeBlock: false, hardBreak: false, horizontalRule: false, trailingNode: false, bulletList: false, orderedList: false, listItem: false, link: false, heading: { levels: [1, 2] } }),
  BulletList, OrderedList.extend({ addAttributes: () => ({}) }), Item,
  Link.configure({ openOnClick: false, defaultProtocol: 'https', isAllowedUri: ok, shouldAutoLink: ok, HTMLAttributes: { target: null, rel: null, class: 'lk' } }), Ink, Glow, Tidy, Join,
];

const NODE = { p: ['paragraph'], h1: ['heading', 1], h2: ['heading', 2], ul: ['bulletList'], ol: ['orderedList'] } as const;
const markList = (m: Marks | undefined) => (m ? [m.b && { type: 'bold' }, m.i && { type: 'italic' }, m.u && { type: 'underline' }, m.s && { type: 'strike' }, m.c && { type: 'ink', attrs: { v: m.c } }, m.h && { type: 'glow', attrs: { v: m.h } }, m.a && { type: 'link', attrs: { href: m.a } }].filter((x) => !!x) : []);
function toDoc(lines: Line[]): JSONContent {
  const content: JSONContent[] = [];
  for (const l of lines) {
    const text = l.r.map(([t, m]): JSONContent => ({ type: 'text', text: t, marks: markList(m) })), [type, level] = NODE[l.k];
    if (l.k !== 'ul' && l.k !== 'ol') { content.push({ type, ...(level ? { attrs: { level } } : {}), content: text }); continue; }
    const item = { type: 'listItem', content: [{ type: 'paragraph', content: text }] }, last = content.at(-1);
    if (last?.type === type) last.content!.push(item); else content.push({ type, content: [item] });
  }
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
}
function fromDoc(doc: DocNode | Fragment): Line[] {
  const out: Line[] = [];
  const line = (n: DocNode, k: Line['k']) => {
    const r: Run[] = [];
    n.forEach((x) => { const m: Marks = {}; for (const k of x.marks) { const t = k.type.name; if (t === 'bold') m.b = 1; else if (t === 'italic') m.i = 1; else if (t === 'underline') m.u = 1; else if (t === 'strike') m.s = 1; else if (t === 'ink') m.c = k.attrs.v as string; else if (t === 'glow') m.h = k.attrs.v as string; else if (t === 'link') { const a = linkOf(String(k.attrs.href)); if (a) m.a = a; } } r.push([x.text ?? '', m]); });
    out.push({ k, r: runs(r) });
  };
  const walk = (n: DocNode, k: Line['k']) => {
    if (n.isTextblock) line(n, n.type.name === 'heading' ? (n.attrs.level === 1 ? 'h1' : 'h2') : k);
    else n.forEach((x) => walk(x, n.type.name === 'bulletList' ? 'ul' : n.type.name === 'orderedList' ? 'ol' : k));
  };
  doc.forEach((n) => walk(n, 'p'));
  return out;
}

/** Les lignes écrites en HTML. La page est lue sans être montrée ni exécutée, et seul ce que l'éditeur sait écrire est gardé : ni programme, ni image, ni style. */
export function fromHtml(e: Editor, html: string): Line[] {
  const page = new DOMParser().parseFromString(html, 'text/html'), walk = page.createTreeWalker(page.body, NodeFilter.SHOW_TEXT), block = /^(P|DIV|H[1-6]|LI|UL|OL|BODY|TD|TH|BLOCKQUOTE|SECTION|ARTICLE)$/;
  // Un retour à la ligne dans le code vaut une espace, et rien du tout au bord d'un paragraphe. Les autres espaces restent.
  for (let n = walk.nextNode(); n; n = walk.nextNode()) { let t = n.nodeValue!.replace(/[ \t]*[\r\n]\s*/g, '\n'); const edge = block.test(n.parentElement!.tagName); if (edge && !n.previousSibling) t = t.replace(/^\n/, ''); if (edge && !n.nextSibling) t = t.replace(/\n$/, ''); n.nodeValue = t.replace(/\n/g, ' '); }
  return fromDoc(Reader.fromSchema(e.schema).parse(page.body, { preserveWhitespace: true }));
}
/** La même note, écrite en HTML dans une case. Elle s'enregistre dès que toutes les balises sont fermées ; « broken » dit qu'une ne l'est pas. */
export function useHtml(n: NoteRow, e: Editor, broken: RefObject<boolean>): { text: string; problem: string; type: (v: string) => void } {
  const key = (x: Pick<NoteRow, 'body' | 'rich'>) => x.body + '\u0000' + x.rich, [text, setText] = useState(() => htmlOf(linesOf(n))), mine = useRef(key(n)), problem = htmlProblem(text);
  broken.current = !!problem;
  useEffect(() => () => { broken.current = false; }, []);
  // Modifiée ailleurs, sur un pense-bête ou un autre appareil : le code suit, sauf si on est en train d'écrire une balise.
  useEffect(() => { if (key(n) !== mine.current && !broken.current) { mine.current = key(n); setText(htmlOf(linesOf(n))); } }, [n.body, n.rich]);
  const type = (v: string) => { setText(v); if (htmlProblem(v)) return; const set = saved(fromHtml(e, v)), now = current().notes[n.id]; mine.current = key(set); if (now && key(now) !== key(set)) run([{ table: 'notes', id: n.id, set }]); };
  return { text, problem, type };
}

interface Options { onLink: () => void; /** Millisecondes de silence avant d'enregistrer. Zéro : à chaque lettre. */ wait?: number }
/** Relie un éditeur à une note : ce qu'on tape s'enregistre, ce qui change ailleurs s'affiche sans déplacer le curseur. « keep » enregistre tout de suite ce qui attend. */
export function useEditor(n: NoteRow, box: RefObject<HTMLDivElement | null>, { onLink, wait = 0 }: Options): { editor: Editor | null; keep: () => void } {
  const [editor, setEditor] = useState<Editor | null>(null), [, draw] = useState(0), mine = useRef(''), link = useRef(onLink), later = useRef<{ timer: number; ops: Op[] }>({ timer: 0, ops: [] }), key = (x: Pick<NoteRow, 'body' | 'rich'>) => x.body + '\u0000' + x.rich;
  link.current = onLink;
  const keep = useCallback(() => { const l = later.current, ops = l.ops.filter((o) => current().notes[o.id]); clearTimeout(l.timer); l.ops = []; if (ops.length) run(ops); }, []);
  useEffect(() => {
    mine.current = key(n);
    const e = new Editor({
      element: box.current!, extensions: kit, content: toDoc(linesOf(n)), injectCSS: false, enableInputRules: ['bulletList', 'orderedList'], enablePasteRules: ['link'],
      editorProps: {
        attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Texte de la note', class: 'rt' },
        // Copié ou collé en texte seul : les mêmes puces et numéros que dans « body », et les lignes vides restent.
        clipboardTextSerializer: (s) => { const l = fromDoc(s.content); return l.length === 1 ? plain(l[0]!) : bodyOf(l); },
        clipboardTextParser: (text, _at, _plain, view) => Slice.maxOpen(view.state.schema.nodeFromJSON(toDoc(text.replace(/\r\n?/g, '\n').split('\n').map((t): Line => (/^[•·] ?/.test(t) ? { k: 'ul', r: runs([[t.replace(/^[•·] ?/, '')]]) } : { k: 'p', r: runs([[t]]) })))).content),
        handleKeyDown: (_v, ev) => { if (ev.ctrlKey && !ev.altKey && !ev.shiftKey && ev.key.toLowerCase() === 'k') { ev.preventDefault(); link.current(); return true; } return false; },
        handleClick: (_v, _at, ev) => { const a = (ev.target as HTMLElement).closest?.('a[href]'); if (a && (ev.ctrlKey || ev.metaKey)) { mana.openLink(a.getAttribute('href')!); return true; } return false; },
      },
      onUpdate: ({ editor: x }) => { const set = saved(fromDoc(x.state.doc)); if (key(set) === mine.current) return; mine.current = key(set); later.current.ops = [{ table: 'notes', id: n.id, set }]; clearTimeout(later.current.timer); if (wait) later.current.timer = window.setTimeout(keep, wait); else keep(); },
      onTransaction: () => draw((c) => c + 1),
      onFocus: ({ editor: x }) => setEditing({ dom: x.view.dom, canUndo: () => x.can().undo(), undo: () => { x.commands.undo(); } }),
    });
    setEditor(e); return () => { keep(); setEditing(null, e.view.dom); e.destroy(); setEditor(null); };
  }, [n.id]);
  useEffect(() => {
    // Ce qui vient d'être tapé ici, et qui attend encore, passe avant ce qui arrive d'ailleurs.
    if (!editor || key(n) === mine.current || later.current.ops.length) return;
    mine.current = key(n);
    // Seule la partie qui a changé est remplacée : le curseur et la sélection restent en place.
    const now = editor.state.doc, next = editor.schema.nodeFromJSON(toDoc(linesOf(n))), from = now.content.findDiffStart(next.content);
    if (from === null) return;
    const end = now.content.findDiffEnd(next.content)!, over = Math.max(0, from - Math.min(end.a, end.b));
    editor.view.dispatch(editor.state.tr.replace(from, end.a + over, next.slice(from, end.b + over)).setMeta('preventUpdate', true).setMeta('addToHistory', false));
  }, [editor, n.body, n.rich]);
  return { editor, keep };
}

export const STYLES: [string, string][] = [['p', 'Texte'], ['h1', 'Titre'], ['h2', 'Sous-titre']];
/** La mise en forme là où est le curseur, et de quoi la changer. */
export function formatOf(e: Editor | null) {
  const act = () => { e!.view.focus(); return e!.chain(); }, on = (name: string, a?: object) => !!e?.isActive(name, a), style = on('heading', { level: 1 }) ? 'h1' : on('heading', { level: 2 }) ? 'h2' : 'p';
  return {
    act, on, style, href: on('link') ? String(e!.getAttributes('link').href ?? '') : '', ink: (e?.getAttributes('ink').v as string | undefined) ?? null, glow: (e?.getAttributes('glow').v as string | undefined) ?? null,
    setStyle(k: string) { const c = act(); if (e!.isActive('bulletList')) c.toggleBulletList(); else if (e!.isActive('orderedList')) c.toggleOrderedList(); if (k === 'p') c.setParagraph().run(); else c.setHeading({ level: k === 'h1' ? 1 : 2 }).run(); },
    list(k: 'bulletList' | 'orderedList') { const c = act(); if (style !== 'p') c.setParagraph(); c.toggleList(k, 'listItem').run(); },
    tint(k: 'ink' | 'glow', v: string | null) { const c = act(); if (v) c.setMark(k, { v }).run(); else c.unsetMark(k).run(); },
    unlink() { act().extendMarkRange('link').unsetLink().run(); },
  };
}
/** « text » : le texte à écrire ; null : le lien se pose sur la sélection, ou change celui où est le curseur. */
export function addLink(e: Editor, href: string, text: string | null): void {
  e.view.focus(); const c = e.chain();
  if (text) c.insertContent([{ type: 'text', text, marks: [{ type: 'link', attrs: { href } }] }, { type: 'text', text: ' ' }]).run(); else c.extendMarkRange('link').setLink({ href }).run();
}
