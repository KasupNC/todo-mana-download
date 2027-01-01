import { clock, low } from '../langues/langue';
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import type { Picked } from '../coeur/bridge';
import { ACCENTS, inkOn, PAPER } from '../coeur/colors';
import { dayLabel, isoDay } from '../coeur/dates';
import { FORMATS, type Format } from '../coeur/formats';
import { firstPosition, newId, sorted, type NoteRow } from '../coeur/schema';
import type { Settings } from '../coeur/settings';
import { canStore } from '../coeur/cloud';
import { DataSettings } from './Data';
import { Dialog } from './Dialog';
import { LanguageSettings } from './Language';
import { NoteEditor } from './Editor';
import { Icon, type IconName } from './icons';
import { AgendaSection, ImportSection } from './Import';
import { AutoBackup } from './AutoBackup';
import { Kasup } from './Kasup';
import { ContextMenu, type MenuItem } from './Menu';
import { OpeningSettings } from './Security';
import { ShortcutSettings } from './Quick';
import { SoundSettings } from './Sounds';
import { askToss } from './trash';
import { mana, run, save, say, useApp } from './store';
import { pin } from './Tasks';
import { useAccent, useNarrow } from './theme';
import { UpdateSettings } from './Updates';
import { VaultOpen, VaultWord } from './Vault';

export function NotesPage({ sel, setSel, go }: { sel: string | null; setSel: (id: string) => void; go: (v: string) => void }) {
  const { state, settings } = useApp(), notes = sorted(state.notes), n = (sel && state.notes[sel]) || notes[0], fresh = useRef<string | null>(null), [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null), m = menu && state.notes[menu.id];
  const open = (id: string) => (e: MouseEvent) => { e.preventDefault(); const b = e.currentTarget.getBoundingClientRect(), hand = !e.clientX && !e.clientY; setMenu({ id, x: hand ? b.left + 24 : e.clientX, y: hand ? b.bottom : e.clientY }); };
  const items = (x: NoteRow): MenuItem[] => [{ icon: 'open', label: 'Ouvrir dans une fenêtre', go: () => mana.openNote(x.id) }, ...(settings.usePins ? [{ icon: 'pin', label: 'Épingler en pense-bête', go: () => pin('note', x.id, PAPER.lilas!) } as MenuItem] : []), { icon: 'trash', label: 'Supprimer la note', red: true, go: () => askToss('note', [x.id], x.title.trim() || 'Sans titre', 'Note supprimée') }];
  return (
    <main className="main">
      <div className="head" style={{ alignItems: 'center' }}><h1 className="grow">Notes</h1><Add kind="note" label="Nouvelle note" onClick={() => { const id = newId(); run([{ table: 'notes', id, set: { title: 'Nouvelle note', position: firstPosition(notes) } }]); fresh.current = id; setSel(id); }} /></div>
      {n ? <div className="notes"><div className="nls scr">{notes.map((x) => <button key={x.id} type="button" className={'nl' + (x.id === n.id ? ' on' : '')} aria-current={x.id === n.id ? 'true' : undefined} onClick={() => setSel(x.id)} onContextMenu={open(x.id)}><b className="cut">{x.title || 'Sans titre'}</b><span className="cut">{x.body.split('\n').find((l) => l.trim()) ?? 'Note vide'}</span></button>)}</div>
        <NoteEditor key={n.id} n={n} fresh={fresh} go={go} /></div>
        : <div className="empty">Aucune note pour le moment. Écrivez la première.</div>}
      {menu && m && <ContextMenu key={menu.x + '-' + menu.y} label={m.title || 'Sans titre'} sign={<Icon n="note" size={18} />} x={menu.x} y={menu.y} items={items(m)} close={() => setMenu(null)} />}
    </main>
  );
}

/** Bouton « + » en haut d'une page. */
export function Add({ label, kind, onClick }: { label: string; /** Pour son raccourci clavier. */ kind: string; onClick: () => void }) { return <button type="button" className="btn plus" data-new={kind} aria-label={label} data-tip={label} onClick={onClick}><Icon n="plus" size={22} w={2.2} /></button>; }

/** Le sommaire d'une page en plusieurs parties : une colonne à gauche, ou une liste déroulante dans une fenêtre étroite. « now » vide : aucune partie n'est ouverte. */
export function Contents({ label, choose, parts, now, open }: { label: string; choose: string; parts: { id: string; title: string; icon: IconName }[]; now: string; open: (id: string) => void }) {
  return useNarrow() ? <select className="sel" aria-label={choose} value={now || parts[0]!.id} onChange={(e) => open(e.target.value)} style={{ flex: '1 1 100%', background: 'var(--card)', fontWeight: 600 }}>{parts.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select>
    : <nav aria-label={label}>{parts.map((c) => <button key={c.id} type="button" className={'ni hov' + (c.id === now ? ' on' : '')} aria-current={c.id === now ? 'true' : undefined} onClick={() => open(c.id)}><Icon n={c.icon} size={19} />{c.title}</button>)}</nav>;
}

export function Page({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) { return <main className="main"><div className={'page scr ' + className}><div>{title && <h1>{title}</h1>}{children}</div></div></main>; }

type Bool = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];
type Row = [Bool, string, string?] | false;
/** Les réglages à bascule de chaque partie. Ceux d'une fonction éteinte ne s'affichent pas. */
function switches(part: Part, o: Settings, notes: number, pins: number): Row[] {
  switch (part) {
    case 'features': return [
      ['useCalendar', 'Calendrier', o.useCalendar ? 'La page « Calendrier » du menu : vos tâches planifiées, par jour, par semaine ou par mois.' : 'Le menu n’affiche plus le calendrier. Vos tâches gardent leur début et leur fin.'],
      ['useNotes', 'Notes', o.useNotes ? 'La page « Notes » du menu, pour vos textes plus longs.' : (notes ? (notes > 1 ? `Vos ${notes} notes sont gardées, avec leurs pense-bêtes.` : 'Votre note est gardée, avec son pense-bête si elle en a un.') + ' Réactivez pour tout retrouver.' : 'Le menu et la recherche n’affichent plus les notes.')],
      ['usePins', 'Pense-bêtes', o.usePins ? 'Les petits papiers posés sur le bureau de Windows.' : (pins ? (pins > 1 ? `Vos ${pins} pense-bêtes sont gardés.` : 'Votre pense-bête est gardé.') + ' Réactivez pour tout retrouver à la même place.' : 'Le menu et les listes ne proposent plus les pense-bêtes.')]];
    case 'tasks': return [['starFirst', 'Placer les tâches importantes en premier'], ['newFirst', 'Ajouter les nouvelles tâches en haut de la liste'], ['doneCount', 'Afficher le nombre de tâches effectuées dans le menu'], ['notify', 'Afficher les rappels dans les notifications Windows', 'Les rappels s’affichent tant que Todo Mana est ouvert, même fenêtre fermée.']];
    case 'pins': return [['pinsOnTop', 'Garder les nouveaux pense-bêtes au premier plan']];
    case 'windows': return [
      ['startWithWindows', 'Activer le démarrage automatique du programme au démarrage de Windows', o.usePins ? 'Todo Mana s’ouvre sans fenêtre : vos pense-bêtes reviennent sur le bureau, et vos rappels sonnent.' : 'Todo Mana s’ouvre sans fenêtre, et vos rappels sonnent.'],
      ['keepOpen', 'Garder Todo Mana ouvert après la fermeture de la fenêtre', o.usePins ? 'Sinon, fermer la fenêtre quitte Todo Mana : les rappels et les pense-bêtes du bureau s’arrêtent.' : 'Sinon, fermer la fenêtre quitte Todo Mana : les rappels s’arrêtent.'],
      ['tray', 'Afficher l’icône dans la barre de notifications, près de l’horloge', !o.tray && o.keepOpen ? 'Sans l’icône, le raccourci de Todo Mana rouvre la fenêtre.' : 'Un clic ouvre la fenêtre, un clic droit ouvre un petit menu.']];
    case 'erase': return [['askTask', 'Demander avant de supprimer une tâche ou une liste'], o.usePins && ['askPin', 'Demander avant de supprimer un pense-bête'], o.useNotes && ['askNote', 'Demander avant de supprimer une note'], ['ownMsg', 'Écrire ma propre phrase de confirmation', o.askTask || (o.usePins && o.askPin) || (o.useNotes && o.askNote) ? 'Il faudra la retaper pour supprimer.' : 'Activez une des questions au-dessus pour l’utiliser.'], ['phraseBin', 'Demander ma phrase avant de vider la « Corbeille »', 'Sinon, Todo Mana pose seulement une question.']];
    default: return [];
  }
}
/** Le nom en haut du menu. Sur la page Gestion du compte, ou dans Paramètres quand cette version n'a pas de compte. */
export function NameBox({ name, hint, text }: { name: string; hint: string; text: string }) {
  return <section><h2 id="nameh" style={{ marginBottom: 8 }}>Votre nom</h2><div className="box" style={{ padding: '12px 16px' }}><input className="field" aria-labelledby="nameh" placeholder={hint} value={name} maxLength={60} style={{ background: 'var(--side)' }} onChange={(e) => save('name', e.target.value)} /><p className="mut" style={{ marginTop: 8, fontSize: 14, overflowWrap: 'anywhere' }}>{text}</p></div></section>;
}
const PARTS = [['look', 'Apparence', 'palette', 'Le thème et la couleur de Todo Mana.'], ['lang', 'Langues', 'globe', 'La langue de Todo Mana.'], ['features', 'Fonctionnalités', 'mods', 'Ce que vous n’utilisez pas peut disparaître du menu. Rien n’est effacé.'], ['tasks', 'Tâches et rappels', 'done', 'L’ordre de vos tâches et leurs notifications.'], ['pins', 'Pense-bêtes', 'pin', 'Les petits papiers posés sur le bureau de Windows.'], ['windows', 'Windows', 'pc', 'Le démarrage du PC, la fermeture de la fenêtre et l’icône près de l’horloge.'],
  ['keys', 'Raccourcis', 'keys', 'Aller plus vite avec le clavier.'],
  ['erase', 'Suppressions', 'trash', 'La question posée avant de supprimer.'], ['lock', 'Sécurité', 'lock', 'Le code demandé pour ouvrir Todo Mana, et quand le demander.'], ['data', 'Données', 'cloud', 'Ce qui est gardé ici, ce qui est en ligne, et comment l’effacer.'], ['updates', 'Mises à jour', 'update', 'Quand et comment recevoir les nouvelles versions.'], ['about', 'À propos de Kasup', 'heart', '']] as const;
type Part = (typeof PARTS)[number][0];
const VIEWS = [['simple', 'Simple'], ['expert', 'Expert']] as const;
/** Le titre de la page, et le choix entre l'essentiel et toutes les options (2026-12-27). */
function Top() {
  const { settings: o } = useApp(), simple = o.optionsView === 'simple';
  return <div className="wrap" style={{ alignItems: 'center', gap: '10px 20px' }}><div style={{ flex: '1 1 260px' }}><h1>Paramètres</h1><p className="mut" role="status" style={{ marginTop: 6 }}>{simple ? 'Les options essentielles. Les autres gardent leur réglage.' : 'Toutes les options, rangées par parties.'}</p></div>
    <div className="seg" role="group" aria-label="Options affichées" style={{ alignSelf: 'center' }}>{VIEWS.map(([k, n]) => <button key={k} type="button" aria-pressed={o.optionsView === k} onClick={() => save('optionsView', k)}>{n}</button>)}</div></div>;
}
/** « off » : une option grisée. Elle garde son réglage, et reprend quand elle redevient utile. */
function Switches({ rows, off, children }: { rows: [Bool, string, string?][]; off?: Bool | false; children?: ReactNode }) {
  const { settings: o } = useApp();
  return <div className="box">{rows.map(([k, label, more]) => <div key={k} className={'set' + (k === off ? ' dim' : '')}><span className="grow">{label}{more && <small>{more}</small>}</span><button type="button" className="switch" role="switch" disabled={k === off} aria-checked={k !== off && o[k]} aria-label={label} onClick={() => save(k, !o[k])}><i /></button></div>)}{children}</div>;
}
/** « start » : la partie à ouvrir, quand un autre écran y conduit (« settings:lock »). */
export function SettingsPage({ go, start }: { go: (v: string) => void; start?: string }) {
  return useApp().settings.optionsView === 'simple' ? <SimpleSettings go={go} start={start} /> : <ExpertSettings go={go} start={start} />;
}
/** L'essentiel sur une seule page : thème, couleur, rappels, code à l'ouverture et mises à jour. Les titres sont ceux des parties de « Expert ». */
function SimpleSettings({ go, start }: { go: (v: string) => void; start?: string }) {
  const { settings: o, cloud, userName } = useApp(), there = useRef<HTMLElement>(null);
  useEffect(() => { void there.current?.scrollIntoView(); }, []); // Chromium rend une promesse, que React prendrait pour un ménage à faire en partant
  const part = (id: Part, title: string, inside: ReactNode) => <section key={id} ref={start === id ? there : undefined} aria-labelledby={'part-' + id}><h2 id={'part-' + id}>{title}</h2>{inside}</section>;
  return (
    <main className="main"><div className="page scr simple"><div>
      <Top />
      {part('look', 'Apparence', <>{!cloud.open && <NameBox name={o.name} hint={userName} text="Affiché en haut du menu." />}<Look /></>)}
      {part('lang', 'Langues', <LanguageSettings />)}
      {part('tasks', 'Rappels', <Switches rows={switches('tasks', o, 0, 0).filter((r) => r !== false && r[0] === 'notify') as [Bool, string, string?][]} />)}
      {part('lock', 'Sécurité', <OpeningSettings simple />)}
      {cloud.email && part('data', 'Données', <DataSettings go={go} simple />)}
      {part('updates', 'Mises à jour', <UpdateSettings simple />)}
      <div className="box set" style={{ flexWrap: 'wrap' }}><span style={{ flex: '1 1 300px' }}>D’autres options sont disponibles<small>{o.usePins ? 'Fonctionnalités, ordre des tâches, pense-bêtes, Windows, raccourcis et suppressions.' : 'Fonctionnalités, ordre des tâches, Windows, raccourcis et suppressions.'}</small></span><button type="button" className="btn line" onClick={() => save('optionsView', 'expert')}>Afficher toutes les options</button></div>
      {part('about', 'À propos de Kasup', <Kasup />)}
    </div></div></main>
  );
}
function ExpertSettings({ go, start }: { go: (v: string) => void; start?: string }) {
  const { state, settings: o, cloud, userName } = useApp(), [id, setId] = useState(start ?? 'look'), page = useRef<HTMLDivElement>(null);
  const parts = PARTS.filter(([k]) => (k !== 'pins' || o.usePins) && (k !== 'data' || cloud.email)), [part, title,, intro] = parts.find(([k]) => k === id) ?? parts[0]!, rows = switches(part, o, Object.keys(state.notes).length, Object.keys(state.pins).length).filter((r) => r !== false);
  // Sans aucune question avant de supprimer, la phrase ne sert pas. Elle est gardée, et revient avec la première question remise (2026-12-30).
  const asks = o.askTask || (o.usePins && o.askPin) || (o.useNotes && o.askNote);
  return (
    <main className="main"><div className="page scr tabs" ref={page}><div>
      <Top />
      <div className="wrap" style={{ alignItems: 'flex-start', gap: '18px 24px' }}>
        <Contents label="Parties des paramètres" choose="Partie des paramètres" parts={parts.map(([k, t, icon]) => ({ id: k, title: t, icon }))} now={part} open={(k) => { setId(k); page.current?.scrollTo({ top: 0 }); }} />
        <div className="chap" key={part}><h2>{title}</h2>{intro && <p className="mut">{intro}</p>}
          {part === 'look' && <>{!cloud.open && <NameBox name={o.name} hint={userName} text="Affiché en haut du menu." />}<Look /></>}
          {rows.length > 0 && <Switches rows={rows} off={!asks && 'ownMsg'}>
            {part === 'erase' && ((o.ownMsg && asks) || o.phraseBin) && <div style={{ padding: '4px 16px 16px' }}><label className="lab" htmlFor="askmsg" style={{ marginTop: 0 }}>Votre phrase de confirmation</label><textarea id="askmsg" rows={2} maxLength={200} placeholder="Par exemple : je veux vraiment supprimer" value={o.askText} onChange={(e) => save('askText', e.target.value)} style={{ display: 'block', width: '100%', padding: '10px 12px', border: '1px solid var(--line)', borderRadius: 9, background: 'var(--side)', resize: 'vertical', lineHeight: 1.5 }} /><p className="mut" style={{ marginTop: 8, fontSize: 13 }}>{o.askText.trim() ? (o.ownMsg && asks ? 'Elle s’affichera avant chaque suppression, et il faudra la retaper à l’identique, avec les mêmes majuscules, accents et ponctuation.' : 'Elle s’affichera avant de vider la « Corbeille », et il faudra la retaper à l’identique, avec les mêmes majuscules, accents et ponctuation.') : 'Tant que cette case est vide, la question habituelle s’affiche.'}</p></div>}</Switches>}
          {part === 'lang' && <LanguageSettings />}
          {part === 'tasks' && o.notify && <SoundSettings />}
          {part === 'keys' && <ShortcutSettings />}
          {part === 'lock' && <OpeningSettings />}
          {part === 'data' && <DataSettings go={go} />}
          {part === 'about' && <Kasup />}
          {part === 'updates' && <><UpdateSettings /><p className="mut" style={{ fontSize: 14 }}>{cloud.email && cloud.access.active ? 'Vos données sont sur ce PC et dans votre espace cloud.' : 'Vos données restent sur ce PC.'} Pour les mises à jour, Todo Mana demande seulement à GitHub s’il existe une nouvelle version.</p></>}
        </div>
      </div>
    </div></div></main>
  );
}
function Look() {
  const { settings: o } = useApp(), accent = useAccent(), L = '#EEECF4', D = '#1C1A28';
  const themes = [['clair', 'Clair', 'Toujours clair', L, L, '#B9B4CB', '#FFFFFF'], ['sombre', 'Sombre', 'Toujours sombre', D, D, '#6D6888', '#3A3650'], ['windows', 'Windows', 'Suit le réglage du PC', L, D, '#B9B4CB', '#8F89AB']] as const;
  return (<>
    <fieldset><legend style={{ marginBottom: 10, fontSize: 18, fontWeight: 700 }}>Thème</legend><div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(170px,100%),1fr))', gap: 12 }}>{themes.map(([k, name, desc, a, b, la, lb]) => <label key={k} className={'th' + (o.theme === k ? ' on' : '')}>
        <svg aria-hidden="true" viewBox="0 0 160 92"><rect width="160" height="92" fill={a} /><path d="M160 0V92H50L110 0z" fill={b} /><rect x="12" y="14" width="34" height="7" rx="3.5" fill={accent.c} />{[28, 40].map((y) => <rect key={y} x="12" y={y} width="28" height="5" rx="2.5" fill={la} />)}{[14, 36, 58].map((y) => <rect key={y} x="62" y={y} width="84" height="16" rx="4" fill={lb} />)}</svg>
        <span className="row" style={{ gap: 9, marginTop: 10, fontWeight: 700 }}><input type="radio" name="theme" checked={o.theme === k} onChange={() => save('theme', k)} />{name}</span><span className="mut" style={{ display: 'block', margin: '2px 0 0 27px', fontSize: 13 }}>{desc}</span></label>)}</div></fieldset>
    <fieldset><legend style={{ marginBottom: 8, fontSize: 18, fontWeight: 700 }}>Couleur principale <span className="mut" style={{ fontWeight: 500 }}>{accent.name}</span></legend><div className="dots">{ACCENTS.map(([k, name, c]) => <button key={k} type="button" aria-label={name} data-tip={name} aria-pressed={o.accent === k} style={{ background: c, color: inkOn(c) }} onClick={() => save('accent', k)}>{o.accent === k && <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M7 12.5l3.500 3.500L17.500 8.500" /></svg>}</button>)}</div></fieldset>
  </>);
}

export function BackupPage({ go, start }: { go: (v: string) => void; start?: string }) {
  const { settings: o, today, cloud, lock } = useApp(), [fmt, setFmt] = useState<Format>('todomana'), [name, setName] = useState(() => 'Todo Mana ' + isoDay()), [rst, setRst] = useState<Picked | null>(null), [mode, setMode] = useState<'add' | 'swap'>('add'), [busy, setBusy] = useState(false), [asking, setAsking] = useState<'set' | 'open' | null>(null), guarded = fmt === 'todomana' && o.backupLock;
  let last = 'aucune';
  try { const l = JSON.parse(o.lastBackup) as { at: string; file: string }; last = `${low(dayLabel(l.at.slice(0, 10), today))} à ${clock(l.at.slice(11))}, ${l.file}`; } catch { /* jamais sauvegardé */ }
  const work = async (f: () => Promise<void>, fail: string) => { setBusy(true); try { await f(); } catch { say(fail); } setBusy(false); };
  const backup = (word?: string) => work(async () => { const p = await mana.saveBackup(fmt, name, word); if (p) say(`${word ? 'Sauvegarde protégée enregistrée' : 'Sauvegarde enregistrée'} : ${p.split(/[\\/]/).pop()}`); }, 'La sauvegarde n’a pas pu être écrite. Essayez un autre dossier.');
  const choose = () => work(async () => { const r = await mana.pickBackup(); if (r) { setRst(r); setMode('add'); if (r.locked) setAsking('open'); } }, 'Ce fichier ne peut pas être ouvert.');
  const restore = () => work(async () => { const r = await mana.restore(rst!.token, mode); setRst(null); say(mode === 'swap' ? `Données remplacées. Les anciennes sont gardées ici : ${r.kept}` : r.changes ? 'Restauration terminée' : 'Tout était déjà présent, rien n’a été ajouté.'); }, 'La restauration a échoué. Vos données n’ont pas changé.');
  return (
    <Page title="Sauvegarder">
      <section className="sec"><h2>Sauvegarder sur ce PC</h2><p className="lead">Enregistre vos données dans un fichier que vous gardez.</p>
        <fieldset><legend style={{ marginBottom: 8, fontSize: 14, fontWeight: 700 }}>Format du fichier</legend><div className="cards">{FORMATS.map((f) => <label key={f.id} className={'pick' + (fmt === f.id ? ' on' : '')}><input type="radio" name="format" checked={fmt === f.id} onChange={() => setFmt(f.id)} /><span className="grow"><b>{f.name}<span className="ext">.{f.id}</span></b><small>{f.what}</small></span></label>)}</div></fieldset>
        <label className="lab" htmlFor="fname">Nom du fichier</label><div className="row" style={{ maxWidth: 460, height: 42, border: '1px solid var(--line)', borderRadius: 9, background: 'var(--side)', overflow: 'hidden' }}><input id="fname" className="grow" style={{ height: '100%', padding: '0 12px', border: 0, background: 'none' }} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} /><span className="row" style={{ height: '100%', padding: '0 12px', background: 'var(--soft)', fontWeight: 600 }}>.{fmt}</span></div>
        {fmt === 'todomana' && <label className="pick" style={{ marginTop: 16 }}><input type="checkbox" checked={o.backupLock} onChange={(e) => save('backupLock', e.target.checked)} /><span className="grow"><b>Protéger par un mot de passe</b><small>{lock.sealed && !o.backupLock ? 'Facultatif. Vos données sont chiffrées sur ce PC, mais cette sauvegarde ne le sera pas si la case est décochée.' : 'Facultatif. Le fichier est chiffré : personne ne peut le lire sans ce mot de passe.'}</small></span></label>}
        <div className="wrap" style={{ alignItems: 'center', gap: '10px 16px', marginTop: 16 }}><button type="button" className="btn big" disabled={busy} onClick={() => (guarded ? setAsking('set') : void backup())}>Sauvegarder maintenant</button><span className="mut" style={{ flex: '1 1 200px', fontSize: 14, overflowWrap: 'anywhere' }}>Dernière sauvegarde : {last}</span></div></section>
      <AutoBackup />
      <section className="sec"><h2>Restaurer un fichier</h2><p className="lead" style={{ marginBottom: 14 }}>Le format est reconnu à l’extension du fichier.</p>
        <div style={{ display: 'grid', gap: 6, marginBottom: 16 }}>{FORMATS.map((f) => <div key={f.id} className="row" style={{ gap: 10, padding: '8px 12px', borderRadius: 9, fontSize: 14, background: rst?.known && rst.format === f.id ? 'var(--soft)' : undefined }}><strong style={{ flex: '0 0 96px' }}>.{f.id}</strong><span className="grow">{f.back}</span></div>)}</div>
        {rst && <div style={{ marginBottom: 16, padding: 14, borderRadius: 10, background: 'var(--side)', boxShadow: 'inset 0 0 0 1px var(--line)' }}><strong style={{ display: 'block', overflowWrap: 'anywhere' }}>{rst.name}</strong><span role="status" className={rst.known || rst.locked ? 'mut' : 'late'} style={{ display: 'block', marginTop: 2, fontSize: 14 }}>{rst.info}</span>
          {rst.known && <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>{([['add', 'Ajouter à mes données', 'Rien n’est effacé.'], ['swap', 'Remplacer mes données', `Une sauvegarde complète de vos données actuelles est faite avant${lock.sealed ? ', protégée par votre code de secours' : o.backupLock ? ', sans mot de passe' : ''}.`]] as const).map(([k, n, d]) => <label key={k} style={{ display: 'flex', gap: 10, cursor: 'pointer' }}><input type="radio" name="mode" checked={mode === k} onChange={() => setMode(k)} /><span><span style={{ fontWeight: 600 }}>{n}</span><span className="mut" style={{ display: 'block', fontSize: 13 }}>{d}</span></span></label>)}</div>}</div>}
        <div className="wrap" style={{ gap: 8 }}>{rst?.known && <button type="button" className="btn big" disabled={busy} onClick={() => void restore()}>Restaurer</button>}{rst?.locked && <button type="button" className="btn big" disabled={busy} onClick={() => setAsking('open')}>Saisir le mot de passe</button>}<button type="button" className="btn big line" disabled={busy} onClick={() => void choose()}>{rst ? 'Choisir un autre fichier' : 'Choisir un fichier'}</button></div></section>
      <AgendaSection />
      <ImportSection here={start === 'importer'} />
      {cloud.open && <section className="sec acc"><h2>Sauvegarde en ligne</h2><p style={{ margin: '6px 0 16px', fontSize: 16, maxWidth: '52ch' }}>{canStore(cloud) ? 'Elle est activée : vos tâches, vos notes et vos pense-bêtes se gardent en ligne tout seuls. Un fichier reste utile pour revenir en arrière.' : 'Retrouvez vos tâches, vos notes et vos pense-bêtes sur un autre téléphone ou un autre PC. C’est gratuit, avec un compte.'}</p><button type="button" className="btn big on-acc" onClick={() => go('sync')}>Gestion du compte</button></section>}
      {asking === 'set' && <Dialog title="Protéger cette sauvegarde" close={() => setAsking(null)}><VaultWord cancel={() => setAsking(null)} done={(w) => { setAsking(null); void backup(w); }} /></Dialog>}
      {asking === 'open' && rst?.locked && <Dialog title="Sauvegarde protégée" close={() => setAsking(null)}><VaultOpen token={rst.token} name={rst.name} cancel={() => setAsking(null)} done={(p) => { setAsking(null); setRst(p); }} /></Dialog>}
    </Page>
  );
}
