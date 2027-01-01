import { clock, dateText } from '../langues/langue';
import { useEffect, useState } from 'react';
import notes from '../../NOTES-DE-VERSION.md?raw';
import type { UpdateStatus } from '../coeur/bridge';
import { words } from '../langues/mots';
import { dayLabel, isoMinute } from '../coeur/dates';
import { LOOKS, nextLook, planned, readVersions, type Version } from '../coeur/versions';
import { Icon, Logo, tie } from './icons';
import { Page } from './Pages';
import { mana, save, useApp } from './store';
import { HourField } from './When';

const HISTORY = readVersions(notes);
/** Pourquoi mettre à jour : sans compte, il n'y a pas d'autre appareil avec qui s'accorder. */
const useWhy = () => (useApp().cloud.open ? 'Avec une ancienne version, la synchronisation entre vos appareils pourra mal fonctionner : des tâches ou des notes pourraient manquer.' : 'Les corrections arrivent seulement avec les nouvelles versions.');
const longDate = (d: string) => (d ? dateText(new Date(d + 'T12:00')) : '');

function useStatus(): string {
  const u = useApp().update;
  if (u.trial && !u.trial.key) return 'Pour recevoir les versions d’essai, enregistrez votre clé GitHub dans Paramètres, partie « Mises à jour ».';
  switch (u.phase) {
    case 'off': return 'Les mises à jour en ligne ne sont pas encore ouvertes.';
    case 'checking': return 'Recherche en cours…';
    case 'latest': return 'Vous avez la dernière version.';
    case 'available': return `La version ${u.version} est disponible.`;
    case 'downloading': return `Téléchargement de la version ${u.version} : ${u.percent} %`;
    case 'ready': return u.forAll ? `La version ${u.version} est prête. Todo Mana se ferme, Windows demande l’accord d’un administrateur, puis Todo Mana revient tout seul.` : `La version ${u.version} est prête. Todo Mana se ferme, s’installe, puis revient tout seul.`;
    default: return 'Aucune recherche depuis l’ouverture de Todo Mana.';
  }
}
/** Ce que dit la dernière recherche, avec une coche verte quand tout est à jour. */
function Status() { const latest = useApp().update.phase === 'latest'; return <span className={latest ? 'row good' : undefined} style={{ gap: 8 }}>{latest && <Icon n="check" size={20} w={2.8} />}<span className="say">{useStatus()}</span></span>; }
const moment = (at: string, today: string) => `${dayLabel(at.slice(0, 10), today)} à ${clock(at.slice(11))}`;
/** La dernière recherche et la prochaine, dans un bloc discret (2026-12-30). */
function Looks() {
  const { settings: o, today } = useApp(), [now, setNow] = useState(() => new Date()), auto = o.updates === 'auto', last = o.updateChecked;
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(t); }, []);
  const at = auto && planned(o.updateEvery) ? nextLook(o.updateEvery, o.updateTime, o.updateDay, now) : new Date(new Date(last || 0).getTime() + (auto ? o.updateEvery : 6) * 3600_000);
  return <dl className="looks"><div><dt>Dernière recherche :</dt><dd>{last ? moment(last, today) : 'Aucune pour le moment'}</dd></div><div><dt>Prochaine recherche :</dt><dd>{at > now ? moment(isoMinute(at), today) : 'Dans quelques minutes'}</dd></div></dl>;
}
/** Le bouton utile à cette étape : chercher, télécharger ou installer. */
function Step({ u, className = '' }: { u: UpdateStatus; className?: string }) {
  if (u.phase === 'off' || u.trial?.key === false) return null;
  const [label, act] = u.phase === 'ready' ? ['Installer maintenant', mana.installUpdate] as const : u.phase === 'available' || u.phase === 'downloading' ? [u.phase === 'available' ? 'Télécharger la mise à jour' : 'Téléchargement…', mana.downloadUpdate] as const : ['Rechercher une mise à jour', mana.checkUpdate] as const;
  return <button type="button" className={'btn ' + className} disabled={u.phase === 'checking' || u.phase === 'downloading'} onClick={() => act()}>{label}</button>;
}
function Meter({ u, className = '' }: { u: UpdateStatus; className?: string }) { return u.phase === 'downloading' ? <div className={'meter ' + className} role="progressbar" aria-label="Téléchargement de la mise à jour" aria-valuenow={u.percent} aria-valuemin={0} aria-valuemax={100}><i style={{ width: u.percent + '%' }} /></div> : null; }
function Parts({ v }: { v: Version }) { return <>{v.parts.map((p, i) => <div key={i}>{p.title && <h3>{p.title}</h3>}<ul>{p.items.map((t, j) => <li key={j}>{tie(t)}</li>)}</ul></div>)}</>; }

/** En haut de la fenêtre : une mise à jour se télécharge, ou attend une décision. « Masquer » vaut pour le téléchargement seulement, « Plus tard » jusqu'au lendemain. */
export function UpdateBanner({ go }: { go: (v: string) => void }) {
  const { update: u, settings: o, today } = useApp(), why = useWhy(), going = u.phase === 'downloading', mark = `${u.version} ${today}${going ? ' masqué' : ''}`;
  if (!(u.phase === 'ready' || going || (o.updates === 'manuel' && u.phase === 'available')) || o.updateLater === mark) return null;
  return (
    <div className="upd" role="status">
      <p><strong>Todo Mana {u.version} {going ? `se télécharge : ${u.percent} %` : u.phase === 'ready' ? 'est prête à s’installer' : 'est disponible'}.</strong> {going ? 'Vous pouvez continuer à travailler.' : u.phase !== 'ready' ? why : u.forAll ? 'Windows demandera l’accord d’un administrateur, puis Todo Mana reviendra tout seul.' : 'Todo Mana se ferme quelques secondes, puis revient tout seul.'}</p>
      <div className="wrap" style={{ gap: 6 }}>{!going && <Step u={u} className="on-acc" />}<button type="button" className="btn line" onClick={() => go('versions')}>Voir les nouveautés</button><button type="button" className="btn line" style={{ borderColor: 'transparent' }} onClick={() => save('updateLater', mark)}>{going ? 'Masquer' : 'Plus tard'}</button></div>
      <Meter u={u} />
    </div>
  );
}

/** Version d'essai : la clé qui permet de lire le dépôt privé. Elle n'est jamais réaffichée. */
function TrialKey({ repo, saved }: { repo: string; saved: boolean }) {
  const [key, setKey] = useState(''), [problem, setProblem] = useState('');
  const send = async (k: string) => { const p = await mana.saveUpdateKey(k); setProblem(p); if (!p) setKey(''); };
  return (
    <form className="box" style={{ marginTop: 10, padding: '14px 16px' }} onSubmit={(e) => { e.preventDefault(); void send(key); }}>
      <b>Version d’essai</b>
      <p style={{ marginTop: 4 }}>Cette version cherche ses mises à jour dans votre dépôt privé « {repo} ». {saved ? 'Votre clé GitHub est enregistrée sur ce PC, chiffrée.' : 'GitHub demande une clé pour le lire.'}</p>
      {saved ? <button type="button" className="btn line" style={{ marginTop: 10 }} onClick={() => void send('')}>Retirer la clé</button> : <>
        <ol style={{ margin: '8px 0 0', paddingLeft: 20, listStyle: 'decimal' }}>
          <li>Ouvrez la page de GitHub, déjà remplie.</li>
          <li>Sous « Repository access », choisissez « Only select repositories », puis « {repo} ».</li>
          <li>Cliquez sur « Generate token », copiez la clé, puis collez-la ici.</li>
        </ol>
        <div className="wrap" style={{ gap: 8, marginTop: 12 }}>
          <button type="button" className="btn line" onClick={() => mana.createUpdateKey()}>Créer la clé sur GitHub</button>
          <input type="password" className="field" aria-label="Clé GitHub" placeholder="github_pat_…" autoComplete="off" spellCheck={false} maxLength={300} value={key} onChange={(e) => setKey(e.target.value)} style={{ flex: '1 1 200px' }} />
          <button className="btn" disabled={!key.trim()}>Enregistrer la clé</button>
        </div></>}
      {problem && <p role="alert" className="late" style={{ marginTop: 8, fontWeight: 600 }}>{problem}</p>}
    </form>
  );
}

/** « simple » : sans le rythme des recherches. */
export function UpdateSettings({ simple }: { simple?: boolean }) {
  const { update: u, settings: o, version } = useApp(), why = useWhy();
  return (
    <fieldset aria-label="Mises à jour">
      <div className="cards">{([['auto', 'Automatique', `Les nouvelles versions se téléchargent toutes seules. Todo Mana vous prévient quand il n’y a plus qu’à installer${u.forAll ? ', avec l’accord d’un administrateur.' : '. Sinon, elles s’installent quand vous quittez Todo Mana.'}`], ['manuel', 'Manuelle', 'Todo Mana vous prévient d’une nouvelle version. Rien ne se télécharge sans votre accord.']] as const).map(([k, n, d]) => <label key={k} className={'pick' + (o.updates === k ? (k === 'auto' ? ' on ok' : ' on risk') : '')} style={{ background: 'var(--card)' }}><input type="radio" name="updates" checked={o.updates === k} onChange={() => save('updates', k)} /><span className="grow"><b>{n}</b><small>{d}</small></span></label>)}</div>
      {!simple && o.updates === 'auto' && u.phase !== 'off' && <div className="box" style={{ marginTop: 10, fontWeight: 500 }}><label className="wrap" style={{ alignItems: 'center', gap: '8px 16px', padding: '10px 16px' }}><span style={{ flex: '1 1 240px' }}>Rechercher une mise à jour</span><select className="sel" style={{ flex: '0 1 220px', width: 'auto', minWidth: 0 }} value={o.updateEvery} onChange={(e) => save('updateEvery', Number(e.target.value))}>{LOOKS.map(([h, n]) => <option key={h} value={h}>{n}</option>)}</select></label>
        {planned(o.updateEvery) ? <div className="plan-at"><div className="wrap" style={{ alignItems: 'center', gap: '8px 12px' }}><span style={{ flex: '1 1 200px' }}>{o.updateEvery >= 168 ? 'Le jour et l’heure' : 'L’heure'}</span>
          {o.updateEvery >= 168 && <select className="sel" aria-label="Jour de la recherche" value={o.updateDay} onChange={(e) => save('updateDay', Number(e.target.value))}>{words().week.map((n, i) => <option key={n} value={i + 1}>{n[0]!.toUpperCase() + n.slice(1)}</option>)}</select>}
          <HourField label="Heure de la recherche" value={o.updateTime} change={(t) => save('updateTime', t)} /></div><p className="mut">Si Todo Mana est fermé ou si le PC est en veille à cette heure-là, la recherche attend la fois suivante.</p></div>
        : <label className="row" style={{ gap: 12, minHeight: 48, padding: '6px 16px', borderTop: '1px solid var(--line)', cursor: 'pointer' }}><input type="checkbox" checked={o.updateOnOpen} onChange={(e) => save('updateOnOpen', e.target.checked)} />Rechercher aussi à chaque ouverture de Todo Mana</label>}</div>}
      {o.updates === 'manuel' && <div role="note" className="alert"><Icon n="alert" size={26} w={2} /><p><strong>Attention : pensez à faire les mises à jour.</strong> {why}</p></div>}
      <div className="box set" style={{ marginTop: 10 }}><Logo size={26} /><span className="grow">Version installée</span><strong>{version}</strong>{u.trial && <span className="ext">Version d’essai</span>}</div>
      {u.trial?.key !== false && <div className="box set" style={{ flexWrap: 'wrap', marginTop: 10, padding: '10px 16px' }}><span style={{ flex: '1 1 240px' }} role="status"><Status />{u.problem && <small className="late">{u.problem}</small>}</span><Step u={u} className={u.phase === 'ready' || u.phase === 'available' ? '' : 'line'} /><Meter u={u} className="line" /></div>}
      {u.phase !== 'off' && u.trial?.key !== false && <Looks />}
      {u.trial && <TrialKey key={String(u.trial.key)} repo={u.trial.repo} saved={u.trial.key} />}
    </fieldset>
  );
}

export function VersionsPage() {
  const { update: u, settings: o, version } = useApp(), why = useWhy(), waiting = u.phase === 'available' || u.phase === 'downloading' || u.phase === 'ready';
  useEffect(() => { if (o.seenVersion !== version) save('seenVersion', version); }, [o.seenVersion, version]);
  return (
    <Page title="">
      <div><h1>Release Notes</h1><p className="mut" style={{ marginTop: 6, fontSize: 16 }}>Les nouveautés et les corrections de chaque version de Todo Mana.</p></div>
      <section className={'sec ver' + (waiting ? ' acc' : '')} aria-label="Mise à jour">
        <h2>{waiting ? `Version ${u.version}` : `Vous avez la version ${version}`}{u.trial && <span className="ext">Version d’essai</span>}</h2>
        <p style={{ marginTop: 6 }} role="status"><Status /></p><Meter u={u} className="top" />
        {u.problem && <p role="alert" style={{ marginTop: 8, fontWeight: 600 }} className={waiting ? '' : 'late'}>{u.problem}</p>}
        {waiting && u.notes.map((v) => <div key={v.version}>{u.notes.length > 1 && <h3>Version {v.version}</h3>}<Parts v={v} /></div>)}
        {waiting && <p style={{ marginTop: 14, fontWeight: 500 }}>{why}</p>}
        {u.phase !== 'off' && <div className="wrap" style={{ gap: 8, marginTop: 16 }}><Step u={u} className={'big' + (waiting ? ' on-acc' : ' line')} />{u.problem && <button type="button" className="btn big line" onClick={() => mana.openDownloads()}>Télécharger à la main</button>}</div>}
      </section>
      {HISTORY.map((v) => <section key={v.version} className="sec ver"><h2>Version {v.version}{v.version === version && <span className="ext">Installée</span>}{v.date && <small className="mut">{longDate(v.date)}</small>}</h2><Parts v={v} /></section>)}
    </Page>
  );
}
