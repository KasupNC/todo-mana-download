/** Les notes : la page, et une note ouverte, avec sa mise en forme et ses fichiers. L'éditeur lui-même est commun à Windows : src/interface/editeur.ts. */
import type { Editor } from '@tiptap/core';
import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { deleteNote, filesOf } from '../coeur/actions';
import { PAPER } from '../coeur/colors';
import { GLOWS, INKS, lettersLabel, linkOf } from '../coeur/notes';
import { firstPosition, newId, sorted, type NoteRow } from '../coeur/schema';
import { addLink, formatOf, STYLES, useEditor, useHtml } from '../interface/editeur';
import { output } from '../interface/Print';
import { ask, current, mana, run, useApp } from '../interface/store';
import { askToss } from '../interface/trash';
import { Files } from './Files';
import { back, go, setGuard, sheet, shut, type Place } from './nav';
import { Body, Head, I, keepDrafts, Text, useKeep, type Sign } from './parts';
import { homeSign, pinTo } from './Pins';
import { Gone } from './Tasks';

export function NoteCard({ n }: { n: NoteRow }) { return <button type="button" className="card note" onClick={() => go('note', n.id)}><strong>{n.title || 'Sans titre'}</strong><span>{n.body.trim() || 'Note vide'}</span></button>; }
export function NotesPage({ place }: { place: Place }) {
  const { state } = useApp(), notes = sorted(state.notes);
  const add = () => { const id = newId(); run([{ table: 'notes', id, set: { title: '', position: firstPosition(notes) } }]); go('note', id); };
  return (<>
    <Head place={place} title="Notes" sub={notes.length > 1 ? `${notes.length} notes` : notes.length ? '1 note' : undefined} acts={[{ label: 'Nouvelle note', icon: 'plus', main: true, go: add }]} />
    <Body place={place} className="col">{notes.map((n) => <NoteCard key={n.id} n={n} />)}{!notes.length && <p className="card empty">Aucune note pour le moment. Le bouton « + » en crée une.</p>}</Body>
  </>);
}
export function NotePage({ place }: { place: Place }) {
  const { state } = useApp(), n = state.notes[place.id];
  // Une note ouverte puis laissée vide n'est pas gardée.
  useEffect(() => () => { keepDrafts(); const s = current(), x = s.notes[place.id]; if (x && !x.title.trim() && !x.body.trim() && !filesOf(s, x.id).length && !Object.values(s.pins).some((p) => p.ref === x.id)) run(deleteNote(s, x.id)); }, [place.id]);
  return n ? <Opened place={place} n={n} /> : <Gone place={place} what="Cette note n’existe plus." />;
}
function Opened({ place, n }: { place: Place; n: NoteRow }) {
  const { state, settings: o } = useApp(), box = useRef<HTMLDivElement>(null), { editor: e, keep } = useEditor(n, box, { onLink: () => {}, wait: 400 }), [fresh] = useState(!n.title && !n.body), [html, setHtml] = useState(false), broken = useRef(false), f = formatOf(e);
  useKeep(keep);
  const enter = (at: 'start' | 'end') => { if (!e) return; e.view.focus(); e.commands.setTextSelection(at === 'start' ? 0 : e.state.doc.content.size); };
  /** Le HTML n'est jamais montré d'avance : il se quitte avec le même bouton, ou en quittant la note. */
  const quitHtml = (quit: () => void) => { if (!broken.current) quit(); else ask({ title: 'Quitter le HTML ?', name: n.title.trim() || 'Sans titre', text: 'Une balise n’est pas terminée ou fermée. La note garde sa dernière version entière, sans vos derniers changements.', yes: 'Quitter', act: quit }); };
  const flip = () => { if (html) quitHtml(() => setHtml(false)); else { keep(); broken.current = false; setHtml(true); } };
  useEffect(() => { if (!html) return; setGuard(quitHtml); return () => setGuard(null); }, [html]);
  return (<>
    <Head place={place} title="" acts={[o.usePins && { label: homeSign(state, 'note', n.id) === 'homeDone' ? 'Retirer la note de l’écran d’accueil' : 'Poser la note sur l’écran d’accueil', icon: homeSign(state, 'note', n.id), go: () => pinTo('note', n.id, PAPER.lilas!) },
      { label: 'Imprimer ou enregistrer en PDF', icon: 'print', go: () => { keepDrafts(); void output({ what: 'note', id: n.id, title: n.title.trim() || 'Sans titre' }); } }, { label: 'Supprimer la note', icon: 'trash', go: () => askToss('note', [n.id], n.title.trim() || 'Sans titre', 'Note supprimée', { before: () => { setGuard(null); back(); } }) }]} />
    <Body place={place} className="write" label="Note"><Text label="Titre de la note" placeholder="Titre" value={n.title} save={(title) => { if (current().notes[n.id]) run([{ table: 'notes', id: n.id, set: { title } }]); }} focus={fresh} enter={() => enter('start')} />
      {html && e && <HtmlArea n={n} e={e} broken={broken} />}
      <div ref={box} hidden={html} className={'nt' + (e?.isEmpty ? ' void' : '')} data-hint="Écrire…" onClick={(x) => { if (x.target === box.current) enter('end'); }} />
      <p className="mut small count">{lettersLabel(n)}</p>
      <Files owner={n.id} off="Retirer de la note" /></Body>
    {f.href && !html && <div className="lkbar"><I n="link" size={20} /><span className="grow cut">{f.href.replace(/^mailto:/, '')}</span><button type="button" onClick={() => mana.openLink(f.href)}>Ouvrir</button><button type="button" onClick={() => linkSheet(e!)}>Modifier</button><button type="button" onMouseDown={(x) => x.preventDefault()} onClick={f.unlink}>Retirer</button></div>}
    {html ? <div className="fmt"><button type="button" className="tb word" onClick={flip}><I n="back" size={22} />Revenir à l’éditeur</button></div> : <Tools e={e} f={f} html={flip} />}
  </>);
}

/** La note en HTML, à la place de l'éditeur. */
function HtmlArea({ n, e, broken }: { n: NoteRow; e: Editor; broken: RefObject<boolean> }) {
  const { text, problem, type } = useHtml(n, e, broken);
  return <><textarea className="html" aria-label="Note en HTML" aria-describedby="htmlp" autoCapitalize="none" autoComplete="off" autoCorrect="off" spellCheck={false} value={text} onChange={(x) => type(x.target.value)} />
    <p id="htmlp" className={'small ' + (problem ? 'late' : 'mut')} role="status">{problem ? `${problem} La note garde sa dernière version entière.` : 'Titres, listes, gras, italique, couleurs et liens sont gardés. Les scripts, les images et les autres styles sont retirés.'}</p></>;
}

/** Les outils, au-dessus du clavier. Les couleurs et les styles prennent leur place le temps du choix : le clavier et la sélection ne bougent pas. */
function Tools({ e, f, html }: { e: Editor | null; f: ReturnType<typeof formatOf>; html: () => void }) {
  const [tray, setTray] = useState<'style' | 'ink' | 'glow' | null>(null), { act, on } = f, hold = (x: { preventDefault: () => void }) => x.preventDefault(), close = (go: () => void) => () => { setTray(null); go(); };
  const tool = (label: string, sign: string, active: boolean, go: () => void, dab?: 'ink' | 'glow') => <button key={label} type="button" className="tb" aria-label={label} aria-pressed={active} disabled={!e} onMouseDown={hold} onClick={go}>{sign.length === 1 ? <b aria-hidden="true" className={'l' + sign}>{sign}</b> : <I n={sign as Sign} size={22} />}{dab && <i className={'dab ' + dab} data-v={f[dab] ?? ''} />}</button>;
  const swatch = (kind: 'ink' | 'glow', none: string, all: [string, string][]) => [['', none] as [string, string], ...all].map(([k, name]) => <button key={k} type="button" className="tb" aria-label={name} aria-pressed={(f[kind] ?? '') === k} onMouseDown={hold} onClick={close(() => f.tint(kind, k || null))}><i className={'dab big ' + kind} data-v={k}>{!k && <I n={kind === 'ink' ? 'ink' : 'close'} size={18} />}</i></button>);
  return (
    <div className="fmt" role="toolbar" aria-label={tray === 'ink' ? 'Couleur du texte' : tray === 'glow' ? 'Surlignage' : tray ? 'Style du paragraphe' : 'Mise en forme'}>
      {tray ? <><button type="button" className="tb" aria-label="Revenir aux outils" onMouseDown={hold} onClick={() => setTray(null)}><I n="back" size={22} /></button>
        {tray === 'style' ? STYLES.map(([k, name]) => <button key={k} type="button" className={'tb word ' + k} aria-pressed={f.style === k} onMouseDown={hold} onClick={close(() => f.setStyle(k))}>{name}</button>) : tray === 'ink' ? swatch('ink', 'Couleur normale', INKS) : swatch('glow', 'Sans surlignage', GLOWS)}</>
        : <><button type="button" className="tb word" aria-label={'Style du paragraphe : ' + STYLES.find(([k]) => k === f.style)![1]} aria-expanded={false} disabled={!e} onMouseDown={hold} onClick={() => setTray('style')}>{STYLES.find(([k]) => k === f.style)![1]}<I n="down" size={16} w={2.2} /></button>
          {tool('Gras', 'G', on('bold'), () => act().toggleBold().run())}{tool('Italique', 'I', on('italic'), () => act().toggleItalic().run())}{tool('Souligné', 'S', on('underline'), () => act().toggleUnderline().run())}{tool('Barré', 'a', on('strike'), () => act().toggleStrike().run())}
          {tool('Liste à puces', 'all', on('bulletList'), () => f.list('bulletList'))}{tool('Liste numérotée', 'numbers', on('orderedList'), () => f.list('orderedList'))}
          {tool('Couleur du texte', 'ink', !!f.ink, () => setTray('ink'), 'ink')}{tool('Surlignage', 'glow', !!f.glow, () => setTray('glow'), 'glow')}{tool('Lien', 'link', !!f.href, () => linkSheet(e!))}{tool('Annuler', 'undo', false, () => act().undo().run())}{tool('Modifier en HTML', 'code', false, html)}</>}
    </div>
  );
}

function linkSheet(e: Editor): void { sheet('Lien', <LinkForm e={e} />); }
function LinkForm({ e }: { e: Editor }) {
  const [old] = useState(() => (e.isActive('link') ? String(e.getAttributes('link').href ?? '') : '')), [url, setUrl] = useState(old.replace(/^mailto:/, '')), [text, setText] = useState(''), [bad, setBad] = useState(false), [ask] = useState(() => e.state.selection.empty && !old);
  const send = (x: FormEvent) => {
    x.preventDefault(); const href = linkOf(url); if (!href) { setBad(true); return; }
    shut();
    // La page derrière le panneau ne reçoit de nouveau le clavier qu'une fois le panneau parti.
    setTimeout(() => { if (!e.isDestroyed) addLink(e, href, ask ? text.trim() || url.trim() : null); });
  };
  return (
    <form onSubmit={send}><h2>{old ? 'Modifier le lien' : 'Ajouter un lien'}</h2><div style={{ display: 'grid', gap: 12 }}>
      <label className="lab">Adresse<input className="fld" autoFocus type="text" inputMode="url" autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder="https://exemple.fr" maxLength={2000} value={url} aria-invalid={bad} onChange={(x) => { setUrl(x.target.value); setBad(false); }} /></label>
      {bad && <p role="alert" className="late">Écrivez l’adresse d’une page Internet ou une adresse e-mail.</p>}
      {ask && <label className="lab">Texte à afficher, si vous voulez<input className="fld" maxLength={500} value={text} onChange={(x) => setText(x.target.value)} /></label>}
      <button className="btn full" disabled={!url.trim()}>{old ? 'Modifier' : 'Ajouter'}</button></div></form>
  );
}
