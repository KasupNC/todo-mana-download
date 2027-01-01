/** Les mises à jour de la version publique. Un seul bouton : chercher, puis télécharger et installer. Voir pont.ts pour ce qu'il fait, et src/interface/Updates.tsx pour Windows. */
import { useState } from 'react';
import type { UpdateStatus } from '../coeur/bridge';
import { canStore } from '../coeur/cloud';
import { clock, dateText, low, numberText } from '../langues/langue';
import { dayLabel } from '../coeur/dates';
import { LOOKS } from '../coeur/versions';
import { mana, save, useApp } from '../interface/store';
import { go } from './nav';
import { choose, I, Line } from './parts';
import { phone, updateHours } from './pont';

/** Une version attend la personne. */
export const waiting = (u: UpdateStatus): boolean => u.phase === 'available' || u.phase === 'downloading' || u.phase === 'ready';
const weight = (n: number) => `${numberText(n / 1048576, { maximumFractionDigits: n < 10485760 ? 1 : 0 })} Mo`;

function Meter({ u }: { u: UpdateStatus }) { return u.phase === 'downloading' ? <span className="going high" role="progressbar" aria-label="Téléchargement de la mise à jour" aria-valuenow={u.percent} aria-valuemin={0} aria-valuemax={100}><i style={{ width: u.percent + '%' }} /></span> : null; }
/** Télécharger, installer, ou les deux à la suite. */
function Step({ u }: { u: UpdateStatus }) {
  const label = u.phase === 'downloading' ? `Téléchargement : ${u.percent} %` : u.phase === 'ready' ? 'Installer maintenant' : u.size ? `Télécharger et installer (${weight(u.size)})` : 'Télécharger et installer';
  return <button type="button" className="btn full" disabled={u.phase === 'downloading'} onClick={() => (u.phase === 'ready' ? mana.installUpdate() : mana.downloadUpdate())}>{label}</button>;
}
/** « news » : déjà dans les nouveautés, inutile d'y mener. */
export function UpdateCard({ news }: { news?: boolean }) {
  const { update: u } = useApp(); if (!waiting(u)) return null;
  return <section className="accbox" aria-label="Mise à jour"><strong className="block" style={{ fontSize: 18 }}>Todo Mana {u.version} est disponible</strong>
    <p style={{ margin: '4px 0 12px' }}>{u.phase === 'ready' ? 'Android demande votre accord, puis ferme Todo Mana quelques secondes. Rouvrez-le ensuite.' : 'Vos tâches, vos notes et vos réglages sont gardés.'}</p>
    <p className="mut small" style={{ margin: '0 0 12px' }}>La première fois, Android demande une autorisation de plus : touchez « Paramètres », puis autorisez Todo Mana.</p>
    {u.problem && <p role="alert" style={{ marginBottom: 12, fontWeight: 700 }}>{u.problem}</p>}
    <Meter u={u} /><Step u={u} />{u.problem && <button type="button" className="btn line full" style={{ marginTop: 8 }} onClick={() => mana.openDownloads()}>Télécharger à la main</button>}
    {!news && u.notes.length > 0 && <button type="button" className="btn line full" style={{ marginTop: 8 }} onClick={() => go('versions')}>Voir les nouveautés</button>}</section>;
}
/** Deux fichiers d'une même version se distinguent à leur numéro de fabrication (2027-01-01 : il avait gardé l'ancien 0.5 sans le savoir). */
function Installed({ version, last = '' }: { version: string; last?: string }) {
  const { made, madeOn } = phone.info, { today } = useApp();
  return <div className="row"><span className="grow"><b className="block">Version installée</b><small className="block">{`Fabrication ${made}, du ${dateText(new Date(madeOn + 'T12:00'))}`}</small>{last && <small className="block">{`Dernière recherche : ${low(dayLabel(last.slice(0, 10), today))} à ${clock(last.slice(11))}`}</small>}</span><b>{version}</b></div>;
}
/** Version d'essai : la clé GitHub qui permet de lire son dépôt privé. À faire une seule fois, comme sur Windows. */
function TrialKey({ repo, saved }: { repo: string; saved: boolean }) {
  const [key, setKey] = useState(''), [problem, setProblem] = useState('');
  const send = async (k: string) => { const p = await mana.saveUpdateKey(k); setProblem(p); if (!p) setKey(''); };
  return (
    <form className="card wide" aria-label="Version d’essai" onSubmit={(e) => { e.preventDefault(); void send(key); }}>
      <b className="block">Version d’essai</b>
      <p className="mut small" style={{ margin: '4px 0 0' }}>Cette version cherche ses mises à jour dans votre dépôt privé « {repo} ». {saved ? 'Votre clé GitHub est enregistrée sur ce téléphone, chiffrée.' : 'GitHub demande une clé pour le lire.'}</p>
      {saved ? <button type="button" className="btn line full" style={{ marginTop: 12 }} onClick={() => void send('')}>Retirer la clé</button> : <>
        <ol className="text small" style={{ margin: '10px 0 12px', paddingLeft: 20, display: 'grid', gap: 6, listStyle: 'decimal' }}>
          <li>Ouvrez la page de GitHub, déjà remplie.</li>
          <li>Sous « Repository access », choisissez « Only select repositories », puis « {repo} ».</li>
          <li>Touchez « Generate token », copiez la clé, puis collez-la ici.</li>
        </ol>
        <button type="button" className="btn alt full" onClick={() => mana.createUpdateKey()}>Créer la clé sur GitHub</button>
        <input type="password" className="field" aria-label="Clé GitHub" placeholder="github_pat_…" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={300} value={key} onChange={(e) => setKey(e.target.value)} style={{ margin: '12px 0 8px' }} />
        <button className="btn full" disabled={!key.trim()}>Enregistrer la clé</button></>}
      {problem && <p role="alert" className="late" style={{ marginTop: 10 }}>{problem}</p>}
    </form>
  );
}
/** Paramètres, partie « Mises à jour », comme sur Windows. Ici, la recherche se fait seulement quand Todo Mana est ouvert, donc sans heure choisie, et rien ne se télécharge tout seul : le téléphone est souvent sur son forfait. « simple » : sans le rythme des recherches. */
export function UpdateSettings({ simple }: { simple?: boolean }) {
  const { state, update: u, settings: o, version, cloud } = useApp(), busy = u.phase === 'checking', last = o.updateChecked, every = updateHours(state);
  if (u.phase === 'off') return <p className="mut">Les mises à jour en ligne ne sont pas encore ouvertes.</p>;
  return (<><UpdateCard />{u.trial && !u.trial.key && <TrialKey repo={u.trial.repo} saved={false} />}
    <div role="radiogroup" aria-label="Mises à jour" style={{ display: 'grid', gap: 8 }}>{([['auto', 'Automatique', 'Todo Mana cherche les nouvelles versions et vous prévient. Rien ne se télécharge sans votre accord.'], ['manuel', 'Manuelle', 'Todo Mana ne cherche rien tout seul. Touchez « Rechercher une mise à jour » de temps en temps.']] as const).map(([k, name, more]) => <button key={k} type="button" className="card radio ring" role="radio" aria-checked={o.updates === k} onClick={() => save('updates', k)}><i /><span><strong>{name}</strong><small>{more}</small></span></button>)}</div>
    {o.updates === 'manuel' && <section className="warn" role="note"><p style={{ margin: 0 }}><strong>Attention : pensez à faire les mises à jour.</strong> {cloud.open ? 'Avec une ancienne version, la synchronisation entre vos appareils pourra mal fonctionner : des tâches ou des notes pourraient manquer.' : 'Les corrections arrivent seulement avec les nouvelles versions.'}</p></section>}
    <div className="card">{!simple && o.updates === 'auto' && <Line label="Rechercher une mise à jour" more="Quand vous ouvrez Todo Mana." value={LOOKS.find(([h]) => h === every)?.[1]} go={() => choose({ title: 'Rechercher une mise à jour', rows: LOOKS, now: every, pick: (h) => save('updateEvery', h) })} />}<Installed version={version} last={last} /></div>
    {!waiting(u) && u.trial?.key !== false && <>{(busy || u.problem || u.phase === 'latest') && <p role="status" className={u.problem ? 'late' : 'mut'}>{busy ? 'Recherche en cours…' : u.problem || 'Vous avez la dernière version.'}</p>}
      <button type="button" className="btn alt" disabled={busy} onClick={() => mana.checkUpdate()}><I n="update" size={22} />Rechercher une mise à jour</button></>}
    {u.trial?.key && <TrialKey repo={u.trial.repo} saved />}
    {!simple && <p className="mut small">{canStore(cloud) ? 'Vos données sont sur ce téléphone et dans votre espace en ligne.' : 'Vos données restent sur ce téléphone.'} Pour les mises à jour, Todo Mana demande seulement à GitHub s’il existe une nouvelle version.</p>}
  </>);
}
/** Au-dessus de « Release Notes » : ce que la nouvelle version apporte. */
export function ComingNews({ tie }: { tie: (t: string) => string }) {
  const { update: u } = useApp(); if (!waiting(u)) return null;
  return <><UpdateCard news />{u.notes.map((v) => <section key={v.version} className="card wide text"><h2 style={{ fontSize: 19 }}>Version {v.version}</h2>{v.date && <p className="mut small">{dateText(new Date(v.date + 'T12:00'))}</p>}<ul style={{ marginTop: 12 }}>{v.parts.flatMap((p) => p.items).map((x) => <li key={x}>{tie(x)}</li>)}</ul></section>)}</>;
}
