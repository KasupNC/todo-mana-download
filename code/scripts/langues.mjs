/**
 * Traduction de l'interface, à la fabrication. Le code reste écrit en français : ce fichier y trouve les textes (littéraux, gabarits, textes JSX) et les remplace par un appel à
 * « __t », qui cherche la traduction dans src/langues/en.json et es.json. La clé est le texte français, avec {0}, {1}… à la place des valeurs.
 * Une clé « Fichier.tsx|texte » donne une traduction propre à ce fichier, quand le même mot français en demande deux.
 * Le téléphone (src/mobile) a ses propres textes dans mobile-en.json et mobile-es.json ; ceux qu'il partage avec Windows restent dans en.json et es.json.
 * Seuls les textes présents dans le catalogue sont remplacés. Un texte qui n'est pas à traduire (donnée, format de fichier) est dans src/langues/ignores.json, ou écrit fr('…').
 *   node scripts/langues.mjs          vérifie que tout texte est traduit ou ignoré
 *   node scripts/langues.mjs --liste  écrit les textes manquants
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), LIB = path.join(ROOT, 'src/langues/texte.ts'), PIECES = path.join(ROOT, 'src/langues/morceaux.ts');
const K = ts.SyntaxKind;
/** Attributs JSX et appels dont le contenu n'est jamais lu par une personne. */
const PLAIN = new Set(['className', 'style', 'key', 'id', 'htmlFor', 'role', 'type', 'd', 'viewBox', 'transform', 'inputMode', 'autoComplete', 'name', 'target', 'rel']);
const CODE = /(^|\.)(querySelector|querySelectorAll|closest|matches|prepare|exec|pragma|addEventListener|removeEventListener|getContext)$|^(ipcMain|ipcRenderer)\./;
/** Dessins, adresses, noms de fichiers et de canaux, SQL : du code, malgré leurs mots. */
const NOISE = /^([A-Z][A-Z-]{2,}[:;]|\{0\};(VALUE|TZID)=|<!doctype|\.\/images\/|<\/?(action|path|circle|rect|ellipse|g|defs|svg|toast|input id|selection|clipPath|a href|span data|mark data)\b|"\/>|" fill|[Mm]\d|url\(|translateY\(|linear-gradient|https?:\/\/(?!exemple)|[a-z0-9_-]+:[a-z0-9-]+$|[\w.-]+\.(db|db-\w+|json|cjs|bin|ico|dll|so|dylib|yml|log|webp|scelle|todomana|com|org)$|(SELECT|INSERT|UPDATE|DELETE|DO) |\(prefers|data:|\{0\}\/index\.html|default-src|application\/|text\/)/;
/** Un texte lu par une personne : au moins un mot de deux lettres, et une espace, un accent ou une majuscule. */
/** « {0} : {1} », « « {0} » » : pas de mot, mais une ponctuation propre au français. */
const POINTS = /[«»]|[ \u00a0][:;!](\s|$)|\} \?|\{\d+\} à \{\d+\}|[\d}] [$€]/;
export const human = (s) => !NOISE.test(s) && (POINTS.test(s) || /\p{L}{2}/u.test(s.replace(/\{\d+\}/g, ' ')) && (/\p{L}[\s\u00a0,.:;!?’'…»]+[\p{L}{«(\d]|[«»…’]|\{\d+\}[\s\u00a0]*\p{L}|\p{L}[\s\u00a0]+\{\d+\}/u.test(s) || /[à-öø-ÿœÀ-ÖØ-Þ]/.test(s) || /^\s*\p{Lu}\p{Ll}+/u.test(s)));

/** Le texte d'un morceau de JSX, espaces réduites comme le fait React. */
function jsxText(raw) {
  const lines = raw.split(/\r?\n/); let out = '', last = 0;
  lines.forEach((l, i) => { if (/[^ \t]/.test(l)) last = i; });
  lines.forEach((l, i) => { let x = l.replace(/\t/g, ' '); if (i) x = x.replace(/^ +/, ''); if (i < lines.length - 1) x = x.replace(/ +$/, ''); if (x) { if (i !== last) x += ' '; out += x; } });
  return decode(out);
}
const ENT = { nbsp: '\u00a0', amp: '&', lt: '<', gt: '>', quot: '"' };
const decode = (s) => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m));

/** Parcourt un fichier. « seen(clé, noeud, forme) » rend la clé du catalogue si le texte est à remplacer. Rend le nouveau code, ou null si rien ne change. */
export function walk(file, code, seen) {
  const src = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS); let hits = 0;
  const q = JSON.stringify;
  /** Code du noeud, textes remplacés. */
  const out = (n) => {
    const own = one(n); if (own !== null) return own;
    let s = '', at = n.getStart(src, false); const end = n.getEnd();
    n.forEachChild((c) => { const from = c.getStart(src, false); if (from < at) return; s += code.slice(at, from) + out(c); at = c.getEnd(); });
    return s + code.slice(at, end);
  };
  const kids = (list) => {
    let key = ''; const args = [];
    for (const c of list) {
      if (c.kind === K.JsxText) key += jsxText(c.text);
      else if (c.kind === K.JsxExpression && !c.expression) continue; // commentaire
      else if (c.kind === K.JsxExpression && ts.isStringLiteralLike(c.expression) && !c.expression.text.trim()) key += c.expression.text;
      else { key += `{${args.length}}`; args.push(c); }
    }
    return [key, args];
  };
  const one = (n) => {
    const p = n.parent;
    // Classes, styles, dessins, repères : jamais des textes.
    if (n.kind === K.JsxAttribute && PLAIN.has(n.name.getText(src))) return code.slice(n.getStart(src), n.getEnd());
    if (n.kind === K.CallExpression && CODE.test(n.expression.getText(src))) return n.expression.getText(src).startsWith('ipc') ? code.slice(n.getStart(src), n.arguments[0]?.getEnd() ?? n.getEnd()) + n.arguments.slice(1).map((a) => ', ' + out(a)).join('') + (n.arguments.length ? ')' : '') : code.slice(n.getStart(src), n.getEnd());
    if ((n.kind === K.JsxElement || n.kind === K.JsxFragment) && n.children.some((c) => c.kind === K.JsxText && /[\p{L}$€]/u.test(c.text))) {
      const [key, args] = kids(n.children);
      const found = seen(key, n, 'jsx');
      if (found) { hits++; const open = n.openingElement ?? n.openingFragment, close = n.closingElement ?? n.closingFragment;
        return out(open) + `{__tx(${[q(found), ...args.map((a) => (a.kind === K.JsxExpression ? out(a.expression) : out(a)))].join(', ')})}` + code.slice(close.getStart(src), close.getEnd()); }
      return null;
    }
    if (n.kind === K.CallExpression && n.expression.getText(src) === 'fr') return code.slice(n.getStart(src), n.getEnd());
    if (n.kind === K.LiteralType || n.kind === K.ImportDeclaration || n.kind === K.ExportDeclaration || n.kind === K.InterfaceDeclaration || n.kind === K.TypeAliasDeclaration || n.kind === K.UnionType) return code.slice(n.getStart(src), n.getEnd());
    if (ts.isStringLiteralLike(n)) {
      if ((p.kind === K.PropertyAssignment || p.kind === K.PropertySignature) && p.name === n || p.kind === K.ElementAccessExpression || p.kind === K.BindingElement && p.propertyName === n) return null;
      const text = p.kind === K.JsxAttribute ? decode(n.text) : n.text;
      const found = seen(text, n, 'texte'); if (!found) return null;
      hits++; return p.kind === K.JsxAttribute ? `{__t(${q(found)})}` : `__t(${q(found)})`;
    }
    if (n.kind === K.TemplateExpression) {
      if (p.kind === K.TaggedTemplateExpression) return null;
      const key = n.head.text + n.templateSpans.map((s, i) => `{${i}}` + s.literal.text).join('');
      const found = seen(key, n, 'gabarit'); if (!found) return null;
      hits++; return `__t(${[q(found), ...n.templateSpans.map((s) => out(s.expression))].join(', ')})`;
    }
    return null;
  };
  const made = code.slice(0, src.getStart(src, false)) + (() => { let s = '', at = src.getStart(src, false); src.forEachChild((c) => { const from = c.getStart(src, false); s += code.slice(at, from) + out(c); at = c.getEnd(); }); return s + code.slice(at); })();
  return hits ? made : null;
}

const read = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {});
export const LANGS = ['en', 'es'];
export const catalog = (l) => read(path.join(ROOT, `src/langues/${l}.json`));
/** Les textes du téléphone seul. */
export const phoneCatalog = (l) => catalog(`mobile-${l}`);
const ignored = () => new Set(Object.values(read(path.join(ROOT, 'src/langues/ignores.json'))).flat());
/** Les fichiers de l'application Windows, puis ceux du téléphone. */
export const files = (of = ['coeur', 'interface', 'windows']) => of.flatMap((d) => fs.readdirSync(path.join(ROOT, 'src', d)).filter((f) => /\.tsx?$/.test(f)).map((f) => `src/${d}/${f}`));

export const phoneFiles = () => files(['mobile']);
/** Une traduction propre à un fichier : « Detail.tsx|texte », ou « mobile/Tasks.tsx|texte », car le téléphone a des fichiers du même nom. */
export const ownKey = (id) => (/[\\/]mobile[\\/][^\\/]+$/.test(id) ? 'mobile/' : '') + path.basename(id) + '|';

export function list(from = files()) {
  const skip = ignored(), all = new Map();
  for (const f of from) walk(f, fs.readFileSync(path.join(ROOT, f), 'utf8'), (key, n) => { if (human(key) && !skip.has(key)) { if (!all.has(key)) all.set(key, []); all.get(key).push(`${f}:${n.getSourceFile().getLineAndCharacterOfPosition(n.getStart()).line + 1}`); } return false; });
  return all;
}

const known = (phone) => new Set([...Object.keys(catalog('en')), ...(phone ? Object.keys(phoneCatalog('en')) : [])]);
const translate = (id, code, keys) => {
  const own = ownKey(id), made = walk(id, code, (k) => (keys.has(own + k) ? own + k : keys.has(k) ? k : null)); if (made === null) return null;
  // « tx » demande React : seulement dans l'interface, jamais dans le programme principal.
  const needs = (made.includes('__t(') ? `import { t as __t } from ${JSON.stringify(LIB)}; ` : '') + (made.includes('{__tx(') ? `import { tx as __tx } from ${JSON.stringify(PIECES)}; ` : '');
  return made.replace(/^(\/\*\*[\s\S]*?\*\/\s*)?/, (m) => `${m}${needs}\n`);
};
const ours = (id) => /[\\/]src[\\/](coeur|interface|windows|mobile)[\\/][^\\/]+\.tsx?$/.test(id);
/** « phone » : pour le téléphone, avec ses propres textes. « key » : ce que la fabrication change ensuite dans les textes français, à changer aussi dans les clés. */
export const vitePlugin = ({ phone = false, key = (k) => k } = {}) => {
  const keys = known(phone);
  return { name: 'langues', enforce: 'pre',
    load: (id) => { const l = phone && /[\\/]src[\\/]langues[\\/](en|es)\.json$/.exec(id)?.[1]; return l ? { code: JSON.stringify(Object.fromEntries(Object.entries({ ...catalog(l), ...phoneCatalog(l) }).map(([k, v]) => [key(k), v]))), map: null } : null; },
    transform: (code, id) => { if (!ours(id)) return null; const made = translate(id, code, keys); return made === null ? null : { code: made, map: null }; } };
};
export const esbuildPlugin = () => { const keys = known(); return { name: 'langues', setup(b) { b.onLoad({ filter: /[\\/]src[\\/](coeur|interface|windows)[\\/][^\\/]+\.tsx?$/ }, (a) => { const code = fs.readFileSync(a.path, 'utf8'); return { contents: translate(a.path, code, keys) ?? code, loader: a.path.endsWith('x') ? 'tsx' : 'ts' }; }); } }; };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // « --mobile » : les textes du téléphone.
  const phone = process.argv.includes('--mobile'), all = list(phone ? phoneFiles() : files()), book = (l) => (phone ? { ...catalog(l), ...phoneCatalog(l) } : catalog(l));
  if (process.argv.includes('--tout')) for (const [k, where] of all) console.log(where[0] + '\t' + JSON.stringify(k));
  else {
    const missing = LANGS.map((l) => { const c = book(l); return [l, [...all].filter(([k, where]) => !(k in c) && !where.every((w) => ownKey(w.replace(/:\d+$/, '')) + k in c)).map(([k]) => k)]; });
    for (const [l, m] of missing) console.log(`${l} : ${all.size - m.length} textes sur ${all.size}`);
    if (process.argv.includes('--liste')) for (const k of missing[0][1]) console.log(JSON.stringify(k));
    process.exitCode = missing.some(([, m]) => m.length) ? 1 : 0;
  }
}
