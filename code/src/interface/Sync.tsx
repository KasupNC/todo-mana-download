/** Page « Gestion du compte » (vue « sync ») : ce qui est gardé en ligne, les appareils, l'espace, la protection du compte et la clé de licence. */
import { useEffect, useState } from 'react';
import { canFiles, canStore, DEVICE_NAME_MAX, left, type CloudReply, type Device, type Online } from '../coeur/cloud';
import { SignIn } from './Account';
import { CHOICES, cloudIcon, filesText, FREE, isActive, isFull, isShut, KEY_TEXT, keyState, lastText, maxDevices, perks, SHUT, syncText, syncTitle, WITHOUT } from './compte';
import { useDown } from './panne';
import { megas, weight } from './poids';
import { Icon } from './icons';
import { NameBox, Page } from './Pages';
import { AccountSecurity } from './Security';
import { ask, mana, say, useApp } from './store';

export function SyncPage({ go, start }: { go: (v: string) => void; start?: string }) {
  const { cloud: c, settings: o, userName, today } = useApp(), active = isActive(c), full = isFull(c), down = useDown(c), when = (at: string) => lastText(at, today), missing = canStore(c) && c.sync === 'ok' && !c.devices.length, max = maxDevices(c);
  useEffect(() => mana.refreshCloud(), []);
  useEffect(() => { if (active) mana.loadDevices(); }, [active, missing]);
  return (
    <Page title="">
      <div><h1>Gestion du compte</h1><p className="mut" style={{ marginTop: 6, fontSize: 16 }}>{c.email ? 'Ce qui est gardé en ligne, vos appareils et la protection de votre compte.' : 'Un compte gratuit garde vos données en ligne et les retrouve sur vos autres appareils.'}</p></div>
      {c.email || c.problem ? <section className="sec acc wrap" aria-label="État de la synchronisation" style={{ alignItems: 'center', gap: '12px 16px', padding: '20px 22px' }}><Icon n={down ? 'halted' : cloudIcon(c)} size={34} w={1.6} />
        <div style={{ flex: '1 1 260px', minWidth: 0 }}><h2>{syncTitle(c, down)}</h2><p role="status" style={{ marginTop: 3 }}>{syncText(c, today, down)}</p>{c.email && c.problem && <p role="alert" style={{ marginTop: 6, fontWeight: 600 }}>{c.problem}</p>}</div></section>
        : <section className="sec acc offer"><h2>Gardez vos données en ligne, gratuitement</h2><ul className="ticks">{perks(c).map((x) => <li key={x}><Icon n="check" size={18} w={2.5} /><span>{x}</span></li>)}</ul><p style={{ marginTop: 16 }}>{WITHOUT}</p></section>}
      {c.email ? <Choices /> : <SignIn go={go} create={!c.problem} />}
      {active && c.devices.length > 0 && <section><h2 style={{ marginBottom: 8 }}>Appareils synchronisés <span className="mut" style={{ fontWeight: 500 }}>{c.devices.length} sur {max}</span></h2>
        <div className="box devs">{c.devices.map((d) => <DeviceLine key={d.id} d={d} last={when(d.here && c.last ? c.last : d.last)} />)}</div>
        {!full && <Others devices={c.devices} max={max} />}</section>}
      {c.email && c.space && (active || c.space.files + c.space.text > 0) && <Space />}
      {c.email && <AccountSecurity key={c.email} go={go} start={start} />}
      {c.email && !c.access.suspended && <LicenseKey />}
      <NameBox name={o.name} hint={userName} text={`Affiché en haut du menu${c.email ? `, avec ${c.email}` : ''}.`} />
    </Page>
  );
}

/** « Sauvegarde en ligne », puis « Fonds d'écran et pièces jointes en ligne » : deux choix séparés, gratuits, éteints au départ (2027-01-02). */
function Choices() {
  const { cloud: c } = useApp(), [busy, setBusy] = useState<keyof Online | null>(null), still = c.access.suspended || c.access.paused;
  const put = async (k: keyof Online, on: boolean) => { setBusy(k); try { const r = await mana.setOnline(k, on); say(r.ok ? CHOICES[k][on ? 'on' : 'off'] : r.problem); } catch { say('Une erreur est survenue. Réessayez.'); } setBusy(null); };
  const flip = (k: keyof Online, on: boolean) => { if (on) void put(k, true); else ask({ title: CHOICES[k].ask, name: '', text: CHOICES[k].loss, yes: 'Désactiver', act: () => void put(k, false) }); };
  return (
    <section aria-labelledby="online"><h2 id="online" style={{ marginBottom: 8 }}>Ce qui est gardé en ligne</h2><div className="box">
      {(['data', 'files'] as const).map((k) => { const on = !!c.online?.[k], shut = isShut(c, k), off = !c.online || !!still || busy !== null || shut || k === 'files' && !c.online.data, more = k === 'files' ? filesText(c) : '';
        return <div key={k} className="set choice"><span className="grow">{CHOICES[k].name}<small>{shut ? SHUT[k] : CHOICES[k].text(c)}{more && ` ${more}`}</small></span><button type="button" className="switch" role="switch" aria-checked={on} aria-label={CHOICES[k].name} aria-busy={busy === k} disabled={off} onClick={() => flip(k, !on)}><i /></button></div>; })}
    </div><p className="mut" style={{ marginTop: 8, fontSize: 14 }}>{FREE}</p></section>
  );
}

/** Plus de place en ligne, offerte par une clé. */
function LicenseKey() {
  const { cloud: c } = useApp(), l = c.access.license, [key, setKey] = useState(''), [refused, setRefused] = useState(''), [busy, setBusy] = useState(false);
  const redeem = async () => { setBusy(true); setRefused(''); try { const r = await mana.redeem(key); if (r.ok) { setKey(''); say('Votre clé est activée.'); } else setRefused(r.problem); } catch { setRefused('Une erreur est survenue. Réessayez.'); } setBusy(false); };
  return <section className="sec lic" aria-labelledby="lich"><div className="row" style={{ gap: 12 }}><Icon n="key" size={24} w={1.9} /><h2 id="lich">Clé de licence</h2></div>
    {l && <p style={{ marginTop: 10, fontWeight: 600 }}>{keyState(c)}<span className="mut" style={{ display: 'block', marginTop: 2, fontSize: 14, fontWeight: 400 }}>Clé qui finit par {l.tail}.</span></p>}
    {!(l && !l.ends_at) && <><p className="mut" style={{ margin: '6px 0 14px' }}>{l ? 'Une autre clé peut prolonger la vôtre.' : KEY_TEXT}</p>
      <form className="wrap" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); if (key.trim()) void redeem(); }}><input className="field" aria-label="Clé de licence" autoComplete="off" spellCheck={false} maxLength={60} placeholder="Votre clé" aria-invalid={!!refused} value={key} onChange={(e) => { setKey(e.target.value); setRefused(''); }} /><button className="btn big" disabled={busy || !key.trim()}>Activer</button></form>
      {refused && <p role="alert" className="late" style={{ marginTop: 10 }}>{refused}</p>}</>}</section>;
}

/** Une jauge : ce qui est pris, sur ce que le compte peut garder. */
function Gauge({ label, used, total }: { label: string; used: number; total: number }) {
  const part = total ? Math.min(100, Math.floor((used / total) * 100)) : 100;
  return <div className={'space' + (part >= 100 ? ' full' : part >= 80 ? ' near' : '')}><p className="wrap" style={{ gap: '2px 12px' }}><strong className="grow">{label}</strong><span>{weight(used)} sur {megas(total)}</span></p><div className="gauge" role="progressbar" aria-label={label} aria-valuenow={part} aria-valuemin={0} aria-valuemax={100} aria-valuetext={`${weight(used)} sur ${megas(total)}`}><i style={{ width: part + '%' }} /></div></div>;
}
/** Espace en ligne, pour tous les appareils du compte : les textes et les fichiers sont comptés à part, avec les envois qui attendent. */
function Space() {
  const { cloud: c, state } = useApp(), { total, text, text_total } = c.space!, used = Math.max(c.space!.files, total - left(c, state.files)), files = canFiles(c) || used > 0, over = files && used >= total;
  return (
    <section><h2 style={{ marginBottom: 8 }}>Espace en ligne</h2><div className="box" style={{ padding: '4px 16px 14px' }}>
      <Gauge label="Tâches, listes, notes et pense-bêtes" used={text} total={text_total} />{files && <Gauge label="Fonds d’écran et pièces jointes" used={used} total={total} />}
      {over && <p role="status" className="late" style={{ marginTop: 12, fontWeight: 600 }}>La place des fichiers est pleine. Les nouveaux restent sur ce PC, et vos tâches et vos notes continuent de se synchroniser. Retirez une pièce jointe en ligne ou une image de fond pour en libérer.</p>}
      {text >= text_total && <p role="status" className="late" style={{ marginTop: 12, fontWeight: 600 }}>La place des textes est pleine. Supprimez des notes ou des tâches pour reprendre la synchronisation.</p>}</div></section>
  );
}

const GONE = 'Ce qu’il contient ne sera pas effacé. Pour le relier de nouveau, il faudra l’adresse e-mail et le mot de passe du compte.';
/** Une demande au serveur, avec sa réponse en bas de l'écran. */
function useAct() {
  const [busy, setBusy] = useState(false);
  return { busy, act: async (f: () => Promise<CloudReply>, done: string) => { setBusy(true); try { const r = await f(); say(r.ok ? done : r.problem); } catch { say('Une erreur est survenue. Réessayez.'); } setBusy(false); } };
}
/** « Déconnecter tous les autres appareils », ou ce que l'on pourra faire ici quand il y en aura un autre. */
function Others({ devices, max }: { devices: Device[]; max: number }) {
  const { busy, act } = useAct(), n = devices.filter((d) => !d.here).length;
  if (!n) return <p className="mut" style={{ marginTop: 8, fontSize: 14 }}>Votre compte synchronise {max} appareils au plus, celui-ci compris. Les autres apparaîtront ici dès qu’ils seront reliés à votre compte.</p>;
  const all = () => ask({ title: 'Déconnecter tous les autres appareils ?', name: n > 1 ? `${n} appareils` : devices.find((d) => !d.here)!.name, text: 'Seul cet appareil restera dans votre compte. Les autres se déconnecteront à leur prochaine connexion à Internet. Ce qu’ils contiennent ne sera pas effacé.', yes: 'Déconnecter', act: () => void act(() => mana.removeOthers(), n > 1 ? `${n} appareils déconnectés` : 'Appareil déconnecté') });
  return (
    <div className="wrap" style={{ alignItems: 'center', gap: '8px 16px', marginTop: 12 }}><button type="button" className="btn line" disabled={busy} onClick={all}><Icon n="off" size={18} w={1.9} />Déconnecter tous les autres appareils</button>
      <p className="mut" style={{ flex: '1 1 260px', fontSize: 14 }}>Un appareil se déconnecte au plus tard cinq minutes après, s’il est connecté à Internet. Ce qu’il contient n’est pas effacé.</p></div>
  );
}

function DeviceLine({ d, last }: { d: Device; last: string }) {
  const [draft, setDraft] = useState<string | null>(null), { busy, act } = useAct(), system = d.system === 'windows' ? 'Windows' : 'Android';
  const rename = () => { const v = (draft ?? '').trim(); setDraft(null); if (v && v !== d.name) void act(() => mana.renameDevice(d.id, v), 'Appareil renommé'); };
  const remove = () => ask({ title: 'Déconnecter cet appareil ?', name: d.name, text: `Il se déconnectera à sa prochaine connexion à Internet. ${GONE}`, yes: 'Déconnecter', act: () => void act(() => mana.removeDevice(d.id), 'Appareil déconnecté') });
  return (
    <div className="dev"><Icon n={d.system === 'windows' ? 'pc' : 'tel'} size={24} w={1.7} />
      {draft !== null ? <><input className="field" autoFocus aria-label="Nouveau nom de l’appareil" value={draft} maxLength={DEVICE_NAME_MAX} style={{ flex: '1 1 180px', width: 'auto', minWidth: 0, background: 'var(--side)' }} onFocus={(e) => e.target.select()} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') rename(); if (e.key === 'Escape') { e.stopPropagation(); setDraft(null); } }} /><button type="button" className="btn" onClick={rename}>OK</button></>
        : <><div style={{ flex: '1 1 220px', minWidth: 0 }}><div className="wrap" style={{ alignItems: 'center', gap: '2px 8px', fontWeight: 700, overflowWrap: 'anywhere' }}>{d.name}{d.here && <span className="ext">Cet appareil</span>}</div><div className="mut" style={{ fontSize: 14 }}>{system}. Dernière synchronisation : {last}</div></div>
          <button type="button" className="ib" aria-label={'Renommer ' + d.name} data-tip="Renommer" disabled={busy} onClick={() => setDraft(d.name)}><Icon n="pencil" /></button>
          {!d.here && <button type="button" className="btn line" aria-label={'Déconnecter ' + d.name} disabled={busy} onClick={remove}>Déconnecter</button>}</>}
    </div>
  );
}
