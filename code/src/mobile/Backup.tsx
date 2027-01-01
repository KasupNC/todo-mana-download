/** « Sauvegarder » : écrire un fichier, le protéger, les copies automatiques, restaurer, et l'échange avec d'autres applications. */
import { useEffect, useState, type ReactNode } from 'react';
import type { Picked } from '../coeur/bridge';
import { VAULT_MAX, VAULT_MIN, vaultProblem } from '../coeur/coffre';
import { dayLabel, isoDay } from '../coeur/dates';
import { clock, low } from '../langues/langue';
import { FORMATS, type Format } from '../coeur/formats';
import { FIELDS } from '../coeur/importer';
import { datedTodo } from '../coeur/ics';
import { APPS, exportAgenda, useImport } from '../interface/Import';
import { AutoBackup } from './AutoBackup';
import { mana, save, say, useApp } from '../interface/store';
import { sheet, shut, type Place } from './nav';
import { Body, choose, Head, Line, Toggle } from './parts';
import { phone } from './pont';
import { Form, Secret } from './Security';

export function BackupPage({ place }: { place: Place }) {
  const { settings: o, today } = useApp(), [fmt, setFmt] = useState<Format>('todomana'), [file, setFile] = useState<Picked | null>(null), [mode, setMode] = useState<'add' | 'swap'>('add'), [busy, setBusy] = useState(false), guarded = fmt === 'todomana' && o.backupLock;
  // « Calendrier » mène à une partie précise.
  useEffect(() => { if (place.id && !place.y) document.getElementById(place.id)?.scrollIntoView(); }, [place]);
  let last = 'aucune';
  try { const l = JSON.parse(o.lastBackup) as { at: string; file: string }; last = `${low(dayLabel(l.at.slice(0, 10), today))} à ${clock(l.at.slice(11))}, ${l.file}`; } catch { /* jamais sauvegardé */ }
  const work = async (f: () => Promise<void>, fail: string) => { setBusy(true); try { await f(); } catch { say(fail); } setBusy(false); }, name = () => 'Todo Mana ' + isoDay();
  const keep = (word?: string) => work(async () => { const p = await mana.saveBackup(fmt, name(), word); if (p) say(`${word ? 'Sauvegarde protégée enregistrée' : 'Sauvegarde enregistrée'} : ${p}`); }, 'La sauvegarde n’a pas pu être écrite. Essayez un autre dossier.');
  const send = (word?: string) => work(() => phone.shareBackup(fmt, name(), word), 'La sauvegarde n’a pas pu être envoyée.');
  /** Le mot de passe se choisit avant d'écrire le fichier. */
  const go = (f: (word?: string) => Promise<void>) => { if (guarded) sheet('Protéger cette sauvegarde', <VaultWord done={(w) => { shut(); void f(w); }} />); else void f(); };
  const open = (p: Picked) => sheet('Sauvegarde protégée', <VaultOpen token={p.token} name={p.name} done={(x) => { shut(); setFile(x); }} />);
  const pick = () => work(async () => { const r = await mana.pickBackup(); if (r) { setFile(r); setMode('add'); if (r.locked) open(r); } }, 'Ce fichier ne peut pas être ouvert.');
  const restore = () => work(async () => { const r = await mana.restore(file!.token, mode); setFile(null); say(mode === 'swap' ? `Données remplacées. Les anciennes sont gardées 30 jours : ${r.kept}` : r.changes ? 'Restauration terminée' : 'Tout était déjà présent, rien n’a été ajouté.'); }, 'La restauration a échoué. Vos données n’ont pas changé.');
  const radio = (key: string, on: boolean, title: string, tag: string, more: string, act: () => void) => <button key={key} type="button" className="card radio ring" role="radio" aria-checked={on} onClick={act}><i /><span><strong>{title}</strong>{tag && <span className="mut small" style={{ fontWeight: 600 }}> {tag}</span>}<small>{more}</small></span></button>;
  return (<>
    <Head place={place} title="Sauvegarder" />
    <Body place={place} className="col end">
      <h2 className="h2">Sauvegarder sur ce téléphone</h2><p className="mut small">Enregistre vos données dans un fichier que vous gardez.</p>
      <div role="radiogroup" aria-label="Format du fichier" style={{ display: 'grid', gap: 8 }}>{FORMATS.map((f) => radio(f.id, fmt === f.id, f.name, '.' + f.id, f.what, () => setFmt(f.id)))}</div>
      {fmt === 'todomana' && <div className="card"><Toggle on={o.backupLock} label="Protéger par un mot de passe" more="Facultatif. Le fichier est chiffré : personne ne peut le lire sans ce mot de passe." set={(on) => save('backupLock', on)} /></div>}
      <button type="button" className="btn" disabled={busy} onClick={() => go(keep)}>Sauvegarder maintenant</button>
      <button type="button" className="btn alt" disabled={busy} onClick={() => go(send)}>Envoyer le fichier</button>
      <p className="mut small" style={{ overflowWrap: 'anywhere' }}>Dernière sauvegarde : {last}.</p>
      <AutoBackup />
      <h2 className="h2">Restaurer un fichier</h2>
      <section className="card pad"><p className="mut">Un fichier fait sur votre PC s’ouvre aussi ici : le format est reconnu tout seul.</p>
        {file && <div style={{ marginTop: 14 }}><strong className="block" style={{ overflowWrap: 'anywhere' }}>{file.name}</strong><p role="status" className={'small ' + (file.known || file.locked ? 'mut' : 'late')}>{file.info}</p>
          {file.known && <div role="radiogroup" aria-label="Que faire de vos données ?" style={{ display: 'grid', gap: 8, marginTop: 12 }}>{radio('add', mode === 'add', 'Ajouter à mes données', '', 'Rien n’est effacé.', () => setMode('add'))}{radio('swap', mode === 'swap', 'Remplacer mes données', '', `Une sauvegarde complète de vos données actuelles est faite avant${o.backupLock ? ', sans mot de passe' : ''}.`, () => setMode('swap'))}</div>}</div>}
        <div style={{ display: 'grid', gap: 8, marginTop: 14 }}>{file?.known && <button type="button" className="btn" disabled={busy} onClick={() => void restore()}>Restaurer</button>}{file?.locked && <button type="button" className="btn" disabled={busy} onClick={() => open(file)}>Saisir le mot de passe</button>}<button type="button" className="btn alt" disabled={busy} onClick={() => void pick()}>{file ? 'Choisir un autre fichier' : 'Choisir un fichier'}</button></div></section>
      <Agenda />
      <Import />
    </Body>
  </>);
}
/** Choisir le mot de passe d'une sauvegarde. Sans « children », il ne sert qu'à ce fichier, et n'est gardé nulle part. */
export function VaultWord({ title = 'Protéger cette sauvegarde', label = 'Mot de passe de la sauvegarde', done, children }: { title?: string; label?: string; done: (word: string) => void; children?: ReactNode }) {
  const [word, setWord] = useState(''), [again, setAgain] = useState(''), [problem, setProblem] = useState(''), edit = (f: (v: string) => void) => (v: string) => { f(v); setProblem(''); };
  return (<><h2>{title}</h2><div className="scr"><Form send={() => { const p = vaultProblem(word, again); if (p) setProblem(p); else done(word); }} yes="Continuer" ready={!!word && !!again} problem={problem} busy={false}>
    <Secret label={label} fill="new-password" value={word} set={edit(setWord)} focus max={VAULT_MAX} hint={`Au moins ${VAULT_MIN} caractères.`} />
    <Secret label="Retapez ce mot de passe" fill="new-password" value={again} set={edit(setAgain)} max={VAULT_MAX} />
    {children ?? <p><strong>Notez-le dans un endroit sûr.</strong> Sans lui, cette sauvegarde sera perdue : personne ne pourra l’ouvrir, pas même nous.</p>}
  </Form></div></>);
}
function VaultOpen({ token, name, done }: { token: string; name: string; done: (p: Picked) => void }) {
  const [word, setWord] = useState(''), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try { const p = await mana.unlockBackup(token, word); if (p) { done(p); return; } setProblem('Ce n’est pas le bon mot de passe. Vérifiez les majuscules.'); } catch { setProblem('Ce fichier ne peut pas être ouvert. Choisissez-le à nouveau.'); }
    setBusy(false);
  };
  return <><h2>Sauvegarde protégée</h2><Form send={() => void send()} yes="Ouvrir" ready={!!word} problem={problem} busy={busy}><p className="mut" style={{ overflowWrap: 'anywhere' }}>{name}</p><Secret label="Mot de passe de la sauvegarde" fill="off" value={word} set={(v) => { setWord(v); setProblem(''); }} focus max={VAULT_MAX} /></Form></>;
}

/** « Outlook et Google Agenda » : un fichier de calendrier, à ouvrir dans l'un ou l'autre. */
function Agenda() {
  const { state } = useApp(), n = Object.values(state.tasks).filter(datedTodo).length, send = () => void phone.shareAgenda().catch(() => say('Le calendrier n’a pas pu être envoyé.'));
  return (<>
    <h2 id="agenda" className="h2">Outlook et Google Agenda</h2>
    <section className="card pad"><p className="mut">Enregistrez vos tâches planifiées dans un fichier de calendrier, puis ouvrez-le dans votre agenda, sur un ordinateur. C’est une copie du moment : exportez de nouveau après vos changements.</p>
      <p className="small" style={{ marginTop: 10 }}><strong>Outlook</strong><span className="mut block">Dans le calendrier, « Ajouter un calendrier », puis « Charger à partir d’un fichier ».</span></p>
      <p className="small" style={{ marginTop: 8 }}><strong>Google Agenda</strong><span className="mut block">« Paramètres », « Importer et exporter », puis « Importer ».</span></p>
      <p className="small" style={{ margin: '12px 0', fontWeight: 600 }}>{n > 1 ? `${n} tâches à faire ont une date.` : n ? '1 tâche à faire a une date.' : 'Aucune tâche à faire n’a de date.'}</p>
      <div style={{ display: 'grid', gap: 8 }}><button type="button" className="btn" disabled={!n} onClick={() => void exportAgenda()}>Exporter mes tâches planifiées</button><button type="button" className="btn alt" disabled={!n} onClick={send}>Envoyer le calendrier</button></div>
      <p className="mut small" style={{ marginTop: 12 }}>Dans l’autre sens, exportez votre agenda au format .ics, puis choisissez ce fichier dans la partie suivante.</p></section>
  </>);
}
function Import() {
  const { files, found, problem, busy, none, link, add, choose: pick, past, keepPast } = useImport(), t = found?.table, [apps, setApps] = useState(false);
  return (<>
    <h2 id="importer" className="h2">Importer depuis une autre application</h2>
    <section className="card pad"><p className="mut">Demandez un export à votre ancienne application, puis choisissez ce fichier ici. Todo Mana reconnaît l’application tout seul et ajoute vos tâches et vos notes. Rien n’est effacé.</p>
      {(found || problem) && <div style={{ marginTop: 14 }}>{files.length > 0 && <strong className="block" style={{ overflowWrap: 'anywhere' }}>{files.length > 1 ? `${files.length} fichiers` : files[0]!.name}</strong>}
        <p role="status" className={'small ' + (found ? 'mut' : 'late')}>{found ? `${found.from} : ${none ? (found.past ? 'aucun événement à venir' : 'aucune donnée dans ce fichier') : found.info}.` : problem}</p>
        {!!found?.past && <div className="ring" style={{ marginTop: 12, borderRadius: 14, overflow: 'hidden' }}><Toggle on={past} label="Reprendre aussi les événements passés, en tâches effectuées" set={keepPast} /></div>}
        {t && <><p className="small" style={{ margin: '12px 0 6px' }}>Vérifiez à quoi correspond chaque colonne du tableau.</p><div className="ring" style={{ borderRadius: 14 }}>{FIELDS.map(([f, label]) => <Line key={f} label={label} value={t.names[t.columns[f]] ?? (f === 'title' ? 'À choisir' : 'Aucune')} go={() => choose({ title: label, rows: [...(f === 'title' ? [] : [[-1, 'Aucune'] as const]), ...t.names.map((n, i) => [i, n] as const)], now: t.columns[f], pick: (i) => link(f, i) })} />)}</div></>}
        {found && !none && found.missed.length > 0 && <ul className="mut small" style={{ margin: '10px 0 0', paddingLeft: 18 }}>{found.missed.map((m) => <li key={m}>{m}</li>)}</ul>}</div>}
      <div style={{ display: 'grid', gap: 8, marginTop: 14 }}>{found && !none && <button type="button" className="btn" onClick={add}>Importer</button>}<button type="button" className="btn alt" disabled={busy} onClick={pick}>{found || problem ? 'Choisir d’autres fichiers' : 'Choisir un ou plusieurs fichiers'}</button></div></section>
    <div className="card"><Line label="Où trouver l’export ?" more="Todoist, TickTick, Google, Outlook, Trello ou Excel." icon={apps ? 'up' : 'down'} go={() => setApps(!apps)} />{apps && APPS.map(([n, how, kind]) => <div key={n} className="sep" style={{ padding: '12px 16px' }}><strong>{n}</strong> <span className="mut small">{kind}</span><p className="mut small" style={{ marginTop: 2 }}>{how}</p></div>)}</div>
  </>);
}
