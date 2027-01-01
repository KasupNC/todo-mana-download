/** « Sauvegarder », partie « Importer depuis une autre application ». Le téléphone a son propre écran, avec les mêmes règles : APPS et useImport. */
import { useEffect, useRef, useState } from 'react';
import { BadFile } from '../coeur/formats';
import { FIELDS, importOps, readForeign, type Columns, type Found, type Source } from '../coeur/importer';
import { datedTodo } from '../coeur/ics';
import { current, mana, runWithUndo, say, useApp } from './store';

/** Le nom du fichier à demander à chaque application, et où le trouver. */
export const APPS: [name: string, how: string, kind: string][] = [
  ['Todoist', 'Dans le menu « … » du projet, exportez-le au format CSV. Un fichier par projet.', '.csv'],
  ['TickTick', 'Sur son site, dans les paramètres du compte, créez une sauvegarde.', '.csv'],
  ['Google Tasks, Google Keep', 'Sur takeout.google.com. Le fichier .zip reçu se choisit tel quel.', '.zip .json'],
  ['Outlook, Google Agenda', 'Exportez votre calendrier au format .ics. Celui de Google arrive dans un fichier .zip, à choisir tel quel.', '.ics .zip'],
  ['Trello', 'Dans le menu du tableau, exportez-le au format JSON.', '.json'],
  ['Autre application ou Excel', 'Un tableau avec une ligne par tâche, enregistré au format CSV.', '.csv'],
];

/** Le choix des fichiers, ce qui y a été trouvé, et l'ajout. */
export function useImport() {
  const [files, setFiles] = useState<Source[]>([]), [past, setPast] = useState(false), [found, setFound] = useState<Found | null>(null), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  const read = (list: Source[], columns?: Columns, old = false) => { setPast(old); try { setFound(readForeign(list, new Date(), columns, old)); setProblem(''); } catch (e) { setFound(null); setProblem(e instanceof BadFile ? e.message : 'Ce fichier ne peut pas être ouvert.'); } };
  const choose = async () => {
    setBusy(true);
    try { const r = await mana.pickImport(); if (r === 'gros') { setFiles([]); setFound(null); setProblem('Ces fichiers sont trop gros pour être importés.'); } else if (r) { setFiles(r); read(r); } } catch { setFiles([]); setFound(null); setProblem('Ce fichier ne peut pas être ouvert.'); }
    setBusy(false);
  };
  const add = () => {
    const ops = importOps(current(), found!); setFiles([]); setFound(null);
    if (ops.length) runWithUndo(ops, 'Import terminé'); else say('Tout était déjà présent, rien n’a été ajouté.');
  };
  const none = !!found && !Object.keys(found.backup.state.tasks).length && !Object.keys(found.backup.state.notes).length;
  const link = (f: (typeof FIELDS)[number][0], i: number) => { const next = { ...found!.table!.columns }; for (const [k] of FIELDS) if (i >= 0 && next[k] === i) next[k] = -1; next[f] = i; read(files, next); };
  return { files, found, problem, busy, none, link, add, choose: () => void choose(), /** Un agenda : reprendre aussi ce qui est passé. */ past, keepPast: (on: boolean) => read(files, undefined, on) };
}

/** « here » : on arrive de la page « Calendrier ». */
export function ImportSection({ here }: { here: boolean }) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => { if (here) void box.current?.scrollIntoView(); }, []); // Chromium rend une promesse, que React prendrait pour un ménage à faire en partant
  const { files, found, problem, busy, none, link, add, choose, past, keepPast } = useImport(), t = found?.table;
  return (
    <section className="sec" ref={box} aria-labelledby="imp"><h2 id="imp">Importer depuis une autre application</h2><p className="lead" style={{ marginBottom: 14 }}>Demandez un export à votre ancienne application, puis choisissez ce fichier ici. Todo Mana reconnaît l’application tout seul et ajoute vos tâches et vos notes. Rien n’est effacé.</p>
      <div style={{ display: 'grid', gap: 6, marginBottom: 16 }}>{APPS.map(([n, how, kind]) => <div key={n} className="from"><strong>{n}</strong><span className="mut">{how}</span><i>{kind}</i></div>)}</div>
      {(found || problem) && <div style={{ marginBottom: 16, padding: 14, borderRadius: 10, background: 'var(--side)', boxShadow: 'inset 0 0 0 1px var(--line)' }}>
        {files.length > 0 && <strong style={{ display: 'block', overflowWrap: 'anywhere' }}>{files.length > 1 ? `${files.length} fichiers` : files[0]!.name}</strong>}
        <span role="status" className={found ? 'mut' : 'late'} style={{ display: 'block', marginTop: 2, fontSize: 14 }}>{found ? `${found.from} : ${none ? (found.past ? 'aucun événement à venir' : 'aucune donnée dans ce fichier') : found.info}.` : problem}</span>
        {!!found?.past && <label className="row" style={{ gap: 9, marginTop: 10, cursor: 'pointer' }}><input type="checkbox" checked={past} onChange={(e) => keepPast(e.target.checked)} /><span>Reprendre aussi les événements passés, en tâches effectuées</span></label>}
        {t && <><p style={{ marginTop: 12, fontSize: 14 }}>Vérifiez à quoi correspond chaque colonne du tableau.</p><div className="cols">{FIELDS.map(([f, label]) => <label key={f}><span>{label}</span><select className="field" value={t.columns[f]} onChange={(e) => link(f, Number(e.target.value))}>{f !== 'title' && <option value={-1}>Aucune</option>}{f === 'title' && t.columns.title < 0 && <option value={-1}>À choisir</option>}{t.names.map((n, i) => <option key={i} value={i}>{n}</option>)}</select></label>)}</div></>}
        {found && !none && found.missed.length > 0 && <ul className="mut" style={{ margin: '10px 0 0', paddingLeft: 18, fontSize: 13, lineHeight: 1.45 }}>{found.missed.map((m) => <li key={m}>{m}</li>)}</ul>}
      </div>}
      <div className="wrap" style={{ gap: 8 }}>{found && !none && <button type="button" className="btn big" onClick={add}>Importer</button>}<button type="button" className="btn big line" disabled={busy} onClick={choose}>{found || problem ? 'Choisir d’autres fichiers' : 'Choisir un ou plusieurs fichiers'}</button></div></section>
  );
}

/** Écrit les tâches planifiées dans un fichier de calendrier, et dit ce qui a été fait. */
export async function exportAgenda(): Promise<void> {
  if (!Object.values(current().tasks).some(datedTodo)) { say('Aucune tâche à faire n’a de date.'); return; }
  try { const r = await mana.saveAgenda!(); if (r) say(r.count > 1 ? `${r.count} tâches exportées : ${r.file}` : `1 tâche exportée : ${r.file}`); } catch { say('Le calendrier n’a pas pu être écrit. Essayez un autre dossier.'); }
}
/** « Sauvegarder », partie « Outlook et Google Agenda » (2027-01-01). */
export function AgendaSection() {
  const { state } = useApp(), n = Object.values(state.tasks).filter(datedTodo).length;
  if (!mana.saveAgenda) return null;
  return (
    <section className="sec" aria-labelledby="agenda"><h2 id="agenda">Outlook et Google Agenda</h2><p className="lead" style={{ marginBottom: 14 }}>Enregistrez vos tâches planifiées dans un fichier de calendrier, puis ouvrez-le dans votre agenda. C’est une copie du moment : exportez de nouveau après vos changements.</p>
      <div style={{ display: 'grid', gap: 6, marginBottom: 16 }}>
        <div className="from"><strong>Outlook</strong><span className="mut">Dans le calendrier, « Ajouter un calendrier », puis « Charger à partir d’un fichier ».</span></div>
        <div className="from"><strong>Google Agenda</strong><span className="mut">Sur un ordinateur : « Paramètres », « Importer et exporter », puis « Importer ».</span></div></div>
      <div className="wrap" style={{ alignItems: 'center', gap: '10px 16px' }}><button type="button" className="btn big" disabled={!n} onClick={() => void exportAgenda()}>Exporter mes tâches planifiées</button><span className="mut" style={{ flex: '1 1 200px', fontSize: 14 }}>{n > 1 ? `${n} tâches à faire ont une date.` : n ? '1 tâche à faire a une date.' : 'Aucune tâche à faire n’a de date.'}</span></div>
      <p className="mut" style={{ marginTop: 14, fontSize: 14 }}>Dans l’autre sens, exportez votre agenda au format .ics, puis choisissez ce fichier dans la partie suivante.</p></section>
  );
}
