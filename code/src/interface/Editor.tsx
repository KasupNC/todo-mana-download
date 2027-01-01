/**
 * L'éditeur de texte d'une note (0.4.5.4) : gras, italique, souligné, barré, titres, listes, couleurs, surlignage et liens.
 * Le même sert dans la page « Notes » et dans la fenêtre d'une note. Ce qu'il sait écrire est dans editeur.ts, commun au téléphone.
 */
import type { Editor } from '@tiptap/core';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { PAPER } from '../coeur/colors';
import { GLOWS, INKS, lettersLabel, linkOf } from '../coeur/notes';
import type { NoteRow } from '../coeur/schema';
import { useJoin } from './Attachments';
import { Dialog } from './Dialog';
import { addLink, formatOf, STYLES, useEditor, useHtml } from './editeur';
import { Icon, IconButton, type IconName } from './icons';
import { useMenu } from './Menu';
import { PrintButtons } from './Print';
import { askToss } from './trash';
import { ask, mana, run, useApp } from './store';
import { pin } from './Tasks';

// ---------------------------------------------------------------- à l'écran

/** Une palette de couleurs nommées, sous son bouton. */
function Palette({ off, label, icon, none, all, kind, now, pick }: { off: boolean; label: string; icon: IconName; none: string; all: [string, string][]; kind: 'ink' | 'glow'; now: string | null; pick: (v: string | null) => void }) {
  const [at, setAt] = useState<DOMRect | null>(null), { box, key } = useMenu(!!at, () => setAt(null));
  return <><button type="button" className={'tb' + (now ? ' on' : '')} aria-label={label} data-tip={label} aria-haspopup="menu" aria-expanded={!!at} disabled={off} onMouseDown={(e) => e.preventDefault()} onClick={(e) => setAt(at ? null : e.currentTarget.getBoundingClientRect())}><Icon n={icon} size={18} /><i className={'dab ' + kind} data-v={now ?? ''} /></button>
    {at && <div ref={box} className="ctx tints" role="menu" aria-label={label} style={{ left: Math.max(8, Math.min(at.left, innerWidth - 196)), top: at.bottom + 6 + all.length * 38 + 56 < innerHeight ? at.bottom + 6 : Math.max(8, at.top - 6 - all.length * 38 - 50) }} onKeyDown={key}>
      {[['', none] as [string, string], ...all].map(([k, name]) => <button key={k} type="button" role="menuitem" tabIndex={-1} aria-current={(now ?? '') === k ? 'true' : undefined} className="hov" onClick={() => { setAt(null); pick(k || null); }}><i className={'dab big ' + kind} data-v={k} />{name}{(now ?? '') === k && <><span className="grow" /><Icon n="check" size={16} w={2.2} /></>}</button>)}</div>}</>;
}

function LinkDialog({ editor, close }: { editor: Editor; close: () => void }) {
  const at = editor.state.selection, old = editor.isActive('link') ? String(editor.getAttributes('link').href ?? '') : '', [url, setUrl] = useState(old.replace(/^mailto:/, '')), [text, setText] = useState(''), [bad, setBad] = useState(false), ask = at.empty && !old;
  const done = () => {
    const href = linkOf(url); if (!href) { setBad(true); return; }
    close();
    addLink(editor, href, ask ? text.trim() || url.trim() : null);
  };
  const enter = (e: { key: string; preventDefault: () => void }) => { if (e.key === 'Enter') { e.preventDefault(); done(); } };
  return <Dialog title={old ? 'Modifier le lien' : 'Ajouter un lien'} close={close}><div className="sform">
    <label className="lab" htmlFor="lkurl">Adresse</label><input id="lkurl" className="field" placeholder="https://exemple.fr" autoComplete="off" spellCheck={false} maxLength={2000} value={url} aria-invalid={bad} aria-describedby={bad ? 'lkbad' : undefined} onChange={(e) => { setUrl(e.target.value); setBad(false); }} onKeyDown={enter} />
    {bad && <p id="lkbad" role="alert" className="late">Écrivez l’adresse d’une page Internet ou une adresse e-mail.</p>}
    {ask && <><label className="lab" htmlFor="lktext">Texte à afficher, si vous voulez</label><input id="lktext" className="field" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={enter} /></>}
    <div className="wrap" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 18 }}><button type="button" className="btn line" onClick={close}>Annuler</button><button type="button" className="btn" disabled={!url.trim()} onClick={done}>{old ? 'Modifier' : 'Ajouter'}</button></div>
  </div></Dialog>;
}

/** La note en HTML, à la place de l'éditeur. */
function HtmlArea({ n, e, broken }: { n: NoteRow; e: Editor; broken: RefObject<boolean> }) {
  const { text, problem, type } = useHtml(n, e, broken), box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { box.current?.focus(); box.current?.setSelectionRange(0, 0); }, []);
  return <><textarea ref={box} className="html scr" aria-label="Note en HTML" aria-describedby="htmlp" spellCheck={false} value={text} onChange={(x) => type(x.target.value)} />
    <div id="htmlp" className="htmlbar" style={{ padding: '6px 22px' }} role="status">{problem ? <span className="late">{problem} La note garde sa dernière version entière.</span> : <span className="mut">Titres, listes, gras, italique, couleurs et liens sont gardés. Les scripts, les images et les autres styles sont retirés.</span>}</div></>;
}

/** Une note entière : titre, outils, texte, fichiers joints. « own » : elle est dans sa propre fenêtre. */
export function NoteEditor({ n, own, fresh, go }: { n: NoteRow; own?: boolean; /** Vient d'être créée : son titre est sélectionné. */ fresh?: RefObject<string | null>; go: (v: string) => void }) {
  const { settings } = useApp(), title = useRef<HTMLInputElement>(null), box = useRef<HTMLDivElement>(null), [link, setLink] = useState(false), [raw, setRaw] = useState(''), html = raw === n.id, broken = useRef(false), { editor: e, keep } = useEditor(n, box, { onLink: () => setLink(true) }), join = useJoin(n.id, go, 'Retirer de la note');
  useEffect(() => { if (fresh?.current && fresh.current === n.id) { title.current?.focus(); title.current?.select(); fresh.current = null; } });
  // Le clavier revient tout de suite dans le texte : une lettre tapée juste après un clic ne se perd pas.
  const enter = (at: 'start' | 'end') => { if (!e) return; e.view.focus(); e.commands.setTextSelection(at === 'start' ? 0 : e.state.doc.content.size); };
  // Le HTML n'est jamais montré d'avance : il se quitte avec le même bouton, ou en changeant de note.
  const leave = () => setRaw(''), flip = () => { if (!html) { keep(); setRaw(n.id); } else if (broken.current) ask({ title: 'Quitter le HTML ?', name: n.title.trim() || 'Sans titre', text: 'Une balise n’est pas terminée ou fermée. La note garde sa dernière version entière, sans vos derniers changements.', yes: 'Quitter', act: leave }); else leave(); };
  const f = formatOf(e), { act, on, style, href } = f;
  const tool = (label: string, tip: string, icon: IconName | string, active: boolean, act: () => void) => <button key={label} type="button" className={'tb' + (active && !html ? ' on' : '')} aria-label={label} data-tip={label + tip} aria-pressed={active && !html} disabled={!e || html} onMouseDown={(x) => x.preventDefault()} onClick={act}>{icon.length === 1 ? <b aria-hidden="true" className={'l' + icon}>{icon}</b> : <Icon n={icon as IconName} size={18} />}</button>;
  return (
    <div className="ne"><div className="row"><input ref={title} className="grow" aria-label="Titre de la note" placeholder="Titre" value={n.title} onChange={(x) => run([{ table: 'notes', id: n.id, set: { title: x.target.value } }])} onKeyDown={(x) => { if (x.key === 'Enter') { x.preventDefault(); enter('start'); } }} />
        {!own && <span style={{ padding: '12px 14px 0 0' }}><IconButton label="Ouvrir dans une nouvelle fenêtre" n="open" size={19} onClick={() => mana.openNote(n.id)} /></span>}</div>
      <div className="fmt" role="toolbar" aria-label="Mise en forme">
        <select aria-label="Style du paragraphe" data-tip="Style du paragraphe" value={style} disabled={!e || html} onChange={(x) => f.setStyle(x.target.value)}>{STYLES.map(([k, name]) => <option key={k} value={k}>{name}</option>)}</select>
        {tool('Gras', ' (Ctrl+B)', 'G', on('bold'), () => act().toggleBold().run())}{tool('Italique', ' (Ctrl+I)', 'I', on('italic'), () => act().toggleItalic().run())}{tool('Souligné', ' (Ctrl+U)', 'S', on('underline'), () => act().toggleUnderline().run())}{tool('Barré', ' (Ctrl+Maj+S)', 'a', on('strike'), () => act().toggleStrike().run())}
        {tool('Liste à puces', '', 'all', on('bulletList'), () => f.list('bulletList'))}{tool('Liste numérotée', '', 'numbers', on('orderedList'), () => f.list('orderedList'))}
        <Palette off={html} label="Couleur du texte" icon="ink" none="Normale" all={INKS} kind="ink" now={f.ink} pick={(v) => f.tint('ink', v)} />
        <Palette off={html} label="Surlignage" icon="glow" none="Aucun" all={GLOWS} kind="glow" now={f.glow} pick={(v) => f.tint('glow', v)} />
        {tool('Lien', ' (Ctrl+K)', 'link', on('link'), () => setLink(true))}
        <button type="button" className={'tb' + (join.open ? ' on' : '')} aria-label="Joindre un fichier" data-tip="Joindre un fichier" aria-expanded={join.expanded} onClick={join.toggle}><Icon n="clip" size={18} /></button>
        <PrintButtons sheet={{ what: 'note', id: n.id, title: n.title.trim() || 'Sans titre' }} className="tb" size={18} before={keep} />
        <button type="button" className={'tb' + (html ? ' on' : '')} aria-label="Modifier en HTML" data-tip={html ? 'Revenir à l’éditeur' : 'Modifier en HTML, pour les utilisateurs avancés'} aria-pressed={html} disabled={!e} onClick={flip}><Icon n="code" size={18} /></button>
      </div>
      {html && e && <HtmlArea key={n.id} n={n} e={e} broken={broken} />}
      <div ref={box} hidden={html} className={'text scr' + (e?.isEmpty ? ' void' : '')} onMouseDown={(x) => { if (x.target === box.current) { x.preventDefault(); enter('end'); } }} />
      {href && !html && <div className="lkbar"><Icon n="link" size={17} /><span className="grow cut mut" data-tip={href}>{href.replace(/^mailto:/, '')}</span><button type="button" className="link" onClick={() => mana.openLink(href)}>Ouvrir</button><button type="button" className="link" onClick={() => setLink(true)}>Modifier</button><button type="button" className="link" onClick={f.unlink}>Retirer</button></div>}
      {join.panel && <div className="files scr">{join.panel}</div>}
      <div className="foot"><span className="count" data-tip="Espaces compris, sans les retours à la ligne">{lettersLabel(n)}</span>{settings.usePins && <button type="button" className="btn line" style={{ padding: '0 14px' }} onClick={() => pin('note', n.id, PAPER.lilas!)}>Épingler en pense-bête</button>}{!own && <button type="button" className="btn line mut" style={{ borderColor: 'transparent', padding: '0 14px' }} onClick={() => askToss('note', [n.id], n.title.trim() || 'Sans titre', 'Note supprimée')}>Supprimer</button>}</div>
      {link && e && <LinkDialog editor={e} close={() => setLink(false)} />}
    </div>
  );
}
