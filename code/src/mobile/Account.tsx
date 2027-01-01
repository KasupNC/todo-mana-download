/** « Gestion du compte » (vue « sync ») : ce qui est gardé en ligne, les appareils, la place, la protection du compte et la clé de licence. Mêmes règles que sur Windows : src/interface/compte.ts. La connexion est dans Login.tsx, « Données » dans Data.tsx. */
import { useEffect, useState, type FormEvent } from 'react';
import { canFiles, canStore, DEVICE_NAME_MAX, left, type CloudReply, type CloudStatus, type Device, type Online } from '../coeur/cloud';
import type { State } from '../coeur/schema';
import { CHOICES, cloudIcon, filesText, FREE, isActive, isFull, isShut, KEY_TEXT, keyState, lastText, maxDevices, perks, SHUT, syncText, syncTitle, WITHOUT } from '../interface/compte';
import { useDown } from '../interface/panne';
import { megas, weight } from '../interface/poids';
import { ask, mana, save, say, useApp } from '../interface/store';
import { login } from './Login';
import { go, type Place } from './nav';
import { askName, Body, Head, I, Line, Text, Toggle } from './parts';
import { AccountCard, TwoStepGone } from './Security';

/** Une demande au serveur, avec sa réponse en bas de l'écran. */
export function useAct(): { busy: boolean; act: (f: () => Promise<CloudReply>, done?: string) => Promise<boolean> } {
  const [busy, setBusy] = useState(false);
  return { busy, act: async (f, done) => { setBusy(true); let ok = false; try { const r = await f(); ok = r.ok; if (!r.ok) say(r.problem); else if (done) say(done); } catch { say('Une erreur est survenue. Réessayez.'); } setBusy(false); return ok; } };
}
/** La partie « Données » des Paramètres, aussi ouverte depuis « Gestion du compte ». */
export const DATA = 'Ce que Todo Mana garde ici et en ligne, et comment l’effacer.';
/** L'état de la synchronisation : un titre et une phrase, pour « Gestion du compte » et « Données ». */
export function useSync(c: CloudStatus, today: string): { icon: ReturnType<typeof cloudIcon>; title: string; text: string } { const down = useDown(c); return { icon: down ? 'halted' : cloudIcon(c), title: syncTitle(c, down), text: syncText(c, today, down) }; }

export function SyncPage({ place }: { place: Place }) {
  const { cloud: c, settings: o, today } = useApp(), active = isActive(c), full = isFull(c), max = maxDevices(c), { busy, act } = useAct(), missing = canStore(c) && c.sync === 'ok' && !c.devices.length, x = useSync(c, today), others = c.devices.filter((d) => !d.here), open = c.service?.signup !== false, lost = !c.email && !!c.problem;
  useEffect(() => { mana.refreshCloud(); }, []);
  useEffect(() => { if (active) mana.loadDevices(); }, [active, missing]);
  return (<>
    <Head place={place} title="Gestion du compte" />
    <Body place={place} className="col end">
      <TwoStepGone />
      {c.email || lost ? <section className="accbox state" aria-label="État de la synchronisation"><I n={x.icon} size={32} /><div className="grow"><h2>{x.title}</h2>{x.text && <p role="status">{x.text}</p>}{c.email && c.problem && <p role="alert"><strong>{c.problem}</strong></p>}</div></section>
        : <section className="accbox offer"><h2>Gardez vos données en ligne, gratuitement</h2><ul className="ticks">{perks(c).map((p) => <li key={p}><I n="check" size={20} w={2.4} /><span>{p}</span></li>)}</ul><p>{WITHOUT}</p></section>}
      {c.email ? <Choices /> : <>{!open && <p>Les inscriptions sont fermées pour le moment. Si vous avez déjà un compte, connectez-vous.</p>}
        {open && !lost && <button type="button" className="btn full" onClick={() => login('new')}>Créer un compte gratuit</button>}
        <button type="button" className={open && !lost ? 'btn alt full' : 'btn full'} onClick={() => login()}>{open && !lost ? 'J’ai déjà un compte' : 'Se connecter'}</button></>}
      {active && c.devices.length > 0 && <><h2 className="h2">Appareils synchronisés : {c.devices.length} sur {max}</h2>
        <section className="card">{c.devices.map((d) => <DeviceLine key={d.id} d={d} last={lastText(d.here && c.last ? c.last : d.last, today)} busy={busy} act={act} />)}</section>
        {others.length > 1 && !full && <button type="button" className="btn alt" disabled={busy} onClick={() => ask({ title: 'Déconnecter tous les autres appareils ?', name: `${others.length} appareils`, text: 'Seul ce téléphone restera dans votre compte. Ce que les autres contiennent ne sera pas effacé.', yes: 'Déconnecter', act: () => void act(() => mana.removeOthers(), `${others.length} appareils déconnectés`) })}>Déconnecter tous les autres</button>}
        <p className="mut small">{others.length ? 'Un appareil se déconnecte au plus tard cinq minutes après, s’il est connecté à Internet. Ce qu’il contient n’est pas effacé.' : `Votre compte synchronise ${max} appareils au plus, celui-ci compris. Les autres apparaîtront ici dès qu’ils seront reliés à votre compte.`}</p></>}
      {c.email && c.space && (active || c.space.files + c.space.text > 0) && <Space c={c} />}
      {c.email && <AccountCard />}
      {c.email && !c.access.suspended && <LicenseKey />}
      <h2 className="h2">Votre nom</h2>
      <Text label="Votre nom" className="fld" placeholder="Affiché en haut de « Listes »" max={60} value={o.name} save={(name) => save('name', name)} />
      {c.email && <div className="card"><Line tall icon="cloud" label="Données" more={DATA} go={() => go('part', 'data')} /></div>}
    </Body>
  </>);
}

/** « Sauvegarde en ligne », puis « Fonds d'écran et pièces jointes en ligne » : deux choix séparés, gratuits, éteints au départ. */
function Choices() {
  const { cloud: c } = useApp(), { busy, act } = useAct(), still = !!(c.access.suspended || c.access.paused);
  const put = (k: keyof Online, on: boolean) => void act(() => mana.setOnline(k, on), CHOICES[k][on ? 'on' : 'off']);
  const flip = (k: keyof Online, on: boolean) => { if (on) put(k, true); else ask({ title: CHOICES[k].ask, name: '', text: CHOICES[k].loss, yes: 'Désactiver', act: () => put(k, false) }); };
  return (<><h2 className="h2">Ce qui est gardé en ligne</h2>
    <div className="card">{(['data', 'files'] as const).map((k) => { const on = !!c.online?.[k], shut = isShut(c, k), more = [shut ? SHUT[k] : CHOICES[k].text(c), k === 'files' && filesText(c)].filter(Boolean).join(' ');
      return <Toggle key={k} on={on} off={!c.online || still || busy || shut || (k === 'files' && !c.online.data)} label={CHOICES[k].name} more={more} set={(v) => flip(k, v)} />; })}</div>
    <p className="mut small">{FREE}</p></>);
}

/** Plus de place en ligne, offerte par une clé. */
function LicenseKey() {
  const { cloud: c } = useApp(), l = c.access.license, [key, setKey] = useState(''), [refused, setRefused] = useState(''), [busy, setBusy] = useState(false);
  const redeem = async (e: FormEvent) => {
    e.preventDefault(); if (busy || !key.trim()) return;
    setBusy(true); setRefused(''); try { const r = await mana.redeem(key); if (r.ok) { setKey(''); say('Votre clé est activée.'); } else setRefused(r.problem); } catch { setRefused('Une erreur est survenue. Réessayez.'); } setBusy(false);
  };
  return <><h2 className="h2">Clé de licence</h2><section className="card pad">
    {l && <><p><strong>{keyState(c)}</strong></p><p className="mut small">Clé qui finit par {l.tail}.</p></>}
    {!(l && !l.ends_at) && <><p className="mut small" style={{ margin: l ? '12px 0 10px' : '0 0 10px' }}>{l ? 'Une autre clé peut prolonger la vôtre.' : KEY_TEXT}</p>
      <form style={{ display: 'flex', gap: 8 }} onSubmit={(e) => void redeem(e)}><input className="fld grow" aria-label="Clé de licence" placeholder="Votre clé" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={60} aria-invalid={!!refused} value={key} onChange={(e) => { setKey(e.target.value); setRefused(''); }} /><button className="btn" disabled={busy || !key.trim()}>Activer</button></form>
      {refused && <p role="alert" className="late small" style={{ marginTop: 8 }}>{refused}</p>}</>}</section></>;
}

/** La place des fichiers en ligne, envois qui attendent compris. Les textes sont comptés à part. */
export function room(c: CloudStatus, files: State['files']): { used: number; total: number } { const { total } = c.space!; return { used: Math.max(c.space!.files, total - left(c, files)), total }; }
/** Une jauge : ce qui est pris, sur ce que le compte peut garder. */
export function Gauge({ label, used, total }: { label: string; used: number; total: number }) {
  const part = total ? Math.min(100, Math.floor((used / total) * 100)) : 100, said = `${weight(used)} sur ${megas(total)}`;
  return <div className="room"><p><b>{label}</b><span>{said}</span></p><div className={'gauge' + (part >= 100 ? ' full' : part >= 80 ? ' near' : '')} role="progressbar" aria-label={label} aria-valuenow={part} aria-valuemin={0} aria-valuemax={100} aria-valuetext={said}><i style={{ width: part + '%' }} /></div></div>;
}
function Space({ c }: { c: CloudStatus }) {
  const { state } = useApp(), { used, total } = room(c, state.files), { text, text_total } = c.space!, files = canFiles(c) || used > 0;
  return (<><h2 className="h2">Espace en ligne</h2>
    <section className="card pad"><Gauge label="Tâches, listes, notes et pense-bêtes" used={text} total={text_total} />{files && <Gauge label="Fonds d’écran et pièces jointes" used={used} total={total} />}
      {files && used >= total && <p role="status" className="late small"><strong>La place des fichiers est pleine. Les nouveaux restent sur ce téléphone, et vos tâches et vos notes continuent de se synchroniser. Retirez une pièce jointe en ligne ou une image de fond pour en libérer.</strong></p>}
      {text >= text_total && <p role="status" className="late small"><strong>La place des textes est pleine. Supprimez des notes ou des tâches pour reprendre la synchronisation.</strong></p>}</section></>);
}
function DeviceLine({ d, last, busy, act }: { d: Device; last: string; busy: boolean; act: ReturnType<typeof useAct>['act'] }) {
  const rename = () => askName({ title: 'Nom de l’appareil', yes: 'Renommer', value: d.name, max: DEVICE_NAME_MAX, done: (name) => { if (name !== d.name) void act(() => mana.renameDevice(d.id, name), 'Appareil renommé'); } });
  const drop = () => ask({ title: 'Déconnecter cet appareil ?', name: d.name, text: 'Il se déconnectera à sa prochaine connexion à Internet. Ce qu’il contient ne sera pas effacé. Pour le relier de nouveau, il faudra l’adresse e-mail et le mot de passe du compte.', yes: 'Déconnecter', act: () => void act(() => mana.removeDevice(d.id), 'Appareil déconnecté') });
  return <div className="row tall"><I n={d.system === 'windows' ? 'pc' : 'tel'} /><span className="grow"><strong className="block" style={{ overflowWrap: 'anywhere' }}>{d.name}</strong><small>{d.here ? 'Cet appareil. ' : ''}{d.system === 'windows' ? 'Windows' : 'Android'}. {T1(last)}</small></span><button type="button" className="ib" style={{ marginRight: d.here ? -12 : -14 }} aria-label={'Renommer ' + d.name} disabled={busy} onClick={rename}><I n="pencil" size={22} /></button>{!d.here && <button type="button" className="ib" aria-label={'Déconnecter ' + d.name} disabled={busy} onClick={drop}><I n="off" size={22} /></button>}</div>;
}
const T1 = (x: string) => x[0]!.toUpperCase() + x.slice(1);
