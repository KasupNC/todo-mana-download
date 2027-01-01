/** Le code demandé à l'ouverture (Paramètres), l'écran qui l'attend, et la protection du compte (Gestion du compte). Chaque étape s'ouvre dans une fenêtre. Les règles sont dans src/coeur/securite.ts. */
import { dateText } from '../langues/langue';
import { lockMinutes, type Settings } from '../coeur/settings';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { PASSWORD_MIN, type CloudReply } from '../coeur/cloud';
import { ME } from '../coeur/identite';
import { cleanCode, cleanRescue, LOCK_NAME, lockProblem, PIN_MAX, waitText, WORD_MAX, type LockKind, type TwoStepStart } from '../coeur/securite';
import { EraseDialog, LEFT } from './Data';
import { Dialog } from './Dialog';
import { Icon, Logo } from './icons';
import { ask, mana, save, say, useApp } from './store';
import { cssVars, useAccent } from './theme';

const OOPS = 'Une erreur est survenue. Réessayez.';
const actual = (kind: LockKind) => `Votre ${LOCK_NAME[kind]} actuel`;

/** Une case dont le contenu ne se lit pas à l'écran. */
export function Secret({ id, label, value, set, kind, fill = 'off', hint, focus, max = WORD_MAX }: { id: string; label: string; value: string; set: (v: string) => void; /** Un code PIN n'accepte que des chiffres. */ kind?: LockKind; fill?: string; hint?: string; focus?: boolean; max?: number }) {
  return <div><label className="lab" htmlFor={id} style={{ marginTop: 0 }}>{label}</label><input id={id} className="field" type="password" autoFocus={focus} autoComplete={fill} spellCheck={false} inputMode={kind === 'pin' ? 'numeric' : undefined} maxLength={kind === 'pin' ? PIN_MAX : max} value={value} onChange={(e) => set(kind === 'pin' ? e.target.value.replace(/\D/g, '') : e.target.value)} />{hint && <span className="mut" style={{ display: 'block', marginTop: 4, fontSize: 13 }}>{hint}</span>}</div>;
}
/** Les six chiffres affichés par le téléphone. */
export function PhoneCode({ id, value, set, focus }: { id: string; value: string; set: (v: string) => void; focus?: boolean }) {
  return <div><label className="lab" htmlFor={id} style={{ marginTop: 0 }}>Code à six chiffres de votre téléphone</label><input id={id} className="field code" autoFocus={focus} autoComplete="one-time-code" inputMode="numeric" spellCheck={false} maxLength={7} placeholder="000 000" value={value.replace(/^(\d{3})(\d)/, '$1 $2')} onChange={(e) => set(cleanCode(e.target.value))} /></div>;
}
/** Un texte à recopier ou à copier, montré une seule fois. */
function Once({ text, label }: { text: string; label: string }) {
  const box = useRef<HTMLSpanElement>(null);
  return <div className="wrap" style={{ alignItems: 'center', gap: 8, marginTop: 10 }}><span ref={box} className="once" role="group" aria-label={label}>{text}</span><button type="button" className="btn line" onClick={() => { getSelection()!.selectAllChildren(box.current!); document.execCommand('copy'); say('Copié'); }}>Copier</button></div>;
}
export function Form({ send, yes, no = 'Annuler', ready, problem, busy, cancel, children }: { send: () => void; yes: string; no?: string; ready: boolean; problem: string; busy: boolean; /** Absent quand cette étape est obligatoire. */ cancel?: () => void; children: ReactNode }) {
  return <form className="sform" onSubmit={(e: FormEvent) => { e.preventDefault(); if (ready && !busy) send(); }}>{children}{problem && <p className="late" role="alert">{problem}</p>}<div className="wrap acts">{cancel && <button type="button" className="btn line" disabled={busy} onClick={cancel}>{no}</button>}<button type="submit" className="btn" disabled={busy || !ready}>{busy ? 'Un instant…' : yes}</button></div></form>;
}
/** Une ligne de réglage avec ses boutons. */
function Row({ title, text, buttons }: { title: string; text: ReactNode; buttons?: ReactNode }) {
  return <div className="srow"><div className="wrap" style={{ alignItems: 'center', gap: '8px 16px' }}><div style={{ flex: '1 1 260px', minWidth: 0 }}><h3>{title}</h3><p className="mut">{text}</p></div>{buttons && <div className="wrap" style={{ gap: 8 }}>{buttons}</div>}</div></div>;
}

// ---------------------------------------------------------------- code à l'ouverture

/** Ce qui se passe quand un code est choisi, changé, retiré, ou quand on refait le code de secours. */
type Step = 'set' | 'off' | 'renew' | 'seal' | null;
/** « simple » : les règles du verrouillage n'apparaissent qu'avec un code. */
export function OpeningSettings({ simple }: { simple?: boolean }) {
  const { lock, settings: o } = useApp(), [open, setOpen] = useState<Step>(null), kind = lock.kind, shut = () => setOpen(null), name = kind ? LOCK_NAME[kind] : '';
  return (<>
    <div className="box"><Row title="À l’ouverture de Todo Mana" text={kind ? `Votre ${name} est demandé au lancement, puis quand Todo Mana s’est verrouillé.` : 'Rien n’est demandé. Vous pouvez choisir un code PIN ou un mot de passe.'}
      buttons={kind ? <><button type="button" className="btn line" onClick={() => setOpen('set')}>Changer</button><button type="button" className="btn line" onClick={() => setOpen('off')}>Retirer</button></> : <button type="button" className="btn line" onClick={() => setOpen('set')}>Choisir un code</button>} />
      {kind && lock.sealed && <Row title="Code de secours" text={`Il ouvre Todo Mana si vous oubliez votre ${name}. Si vous ne l’avez plus, faites-en un nouveau maintenant.`} buttons={<button type="button" className="btn line" onClick={() => setOpen('renew')}>Faire un nouveau code de secours</button>} />}
      {kind && !lock.sealed && <Row title="Vos données ne sont pas encore chiffrées" text={`Votre ${name} ferme les écrans de Todo Mana. Il peut aussi rendre vos données illisibles sans lui.`} buttons={<button type="button" className="btn" onClick={() => setOpen('seal')}>Chiffrer mes données</button>} />}
    </div>
    {mana.lockNow && (kind || !simple) && <LockRules on={!!kind} o={o} />}
    <p className="mut" style={{ fontSize: 14 }}>{!kind ? 'Avec un code, vos tâches, vos notes, vos pense-bêtes et vos fichiers joints sont aussi chiffrés sur ce PC. Ils restent protégés si le PC est volé, ou si ses fichiers sont copiés.' : lock.sealed ? 'Vos données sont chiffrées sur ce PC. Au démarrage de Windows, vos pense-bêtes reviennent verrouillés, et vos rappels sonnent sans montrer leur texte.' : 'Verrouillez aussi votre session Windows quand vous vous absentez.'}</p>
    {(open === 'set' || open === 'renew') && <NewLock now={kind} renew={open === 'renew'} close={shut} />}
    {open === 'seal' && <SealLock close={shut} />}
    {open === 'off' && kind && <Dialog title="Retirer le code" close={shut}><DropLock kind={kind} done={() => { shut(); say('Todo Mana s’ouvre maintenant sans code.'); }} cancel={shut} /></Dialog>}
  </>);
}
/** Quand Todo Mana se verrouille (2026-12-30). Les choix s'ajoutent. Sans code, ils attendent, grisés. */
function LockRules({ on, o }: { on: boolean; o: Settings }) {
  const [typed, setTyped] = useState<string | null>(null), n = typed ?? String(o.lockMinutes), put = () => { if (typed?.trim()) save('lockMinutes', lockMinutes(Number(typed))); setTyped(null); };
  const rows = [['lockIdle', 'Verrouiller après un temps sans activité', o.usePins ? 'Les pense-bêtes du bureau cachent alors leur contenu. Y écrire compte comme une activité.' : 'Les minutes se comptent depuis votre dernier geste dans Todo Mana.'], ['lockOnClose', 'Verrouiller à la fermeture de la fenêtre', o.usePins ? 'Les pense-bêtes posés sur le bureau restent affichés.' : 'Le code est demandé quand vous rouvrez la fenêtre.'], ['lockButton', 'Afficher le bouton de verrouillage', 'Un cadenas apparaît sur vos initiales, en haut à gauche, quand la souris est dessus.']] as const;
  return <section aria-labelledby="lockh"><h3 id="lockh" style={{ marginBottom: 8, fontSize: 16 }}>Verrouillage</h3>{!on && <p className="mut" style={{ marginBottom: 8, fontSize: 14 }}>Choisissez d’abord un code pour utiliser ces options.</p>}
    <div className={'box' + (on ? '' : ' dim')}>{rows.map(([k, label, more]) => <div key={k} className="set" style={{ flexWrap: 'wrap' }}><span style={{ flex: '1 1 200px' }}>{label}<small>{more}</small></span>
      {k === 'lockIdle' && o.lockIdle && <label className="row" style={{ gap: 8, fontWeight: 400 }}><input type="number" className="field" style={{ width: 84 }} min={1} max={1440} disabled={!on} aria-label="Minutes sans activité avant de verrouiller" value={n} onChange={(e) => setTyped(e.target.value)} onBlur={put} onKeyDown={(e) => { if (e.key === 'Enter') put(); }} />{Number(n) > 1 ? 'minutes' : 'minute'}</label>}
      <button type="button" className="switch" role="switch" disabled={!on} aria-checked={on && o[k]} aria-label={label} onClick={() => save(k, !o[k])}><i /></button></div>)}</div></section>;
}
/** Le code, puis son code de secours. */
function NewLock({ now, renew, close }: { now: LockKind | null; renew: boolean; close: () => void }) {
  const [rescue, setRescue] = useState(''), { lock } = useApp(), [fresh] = useState(!lock.sealed);
  const done = () => { close(); say(fresh ? 'Votre code est actif, et vos données sont chiffrées sur ce PC.' : renew ? 'Votre nouveau code de secours est enregistré.' : 'Votre nouveau code est enregistré.'); };
  if (rescue) return <RescueDialog text={rescue} yes={fresh ? 'Activer' : 'Enregistrer'} done={done} close={close} />;
  return <Dialog title={renew ? 'Nouveau code de secours' : now ? 'Changer le code' : 'Choisir un code'} close={close}>{renew && now ? <RenewRescue kind={now} done={setRescue} cancel={close} /> : <SetLock now={now} done={setRescue} cancel={close} />}</Dialog>;
}
/** Un code choisi avant le chiffrement : il ne manque que son nouveau code de secours. */
export function SealLock({ close, later }: { close: () => void; /** Proposé tout seul à l'ouverture. */ later?: () => void }) {
  const { lock } = useApp(), [rescue, setRescue] = useState(''), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false), name = LOCK_NAME[lock.kind ?? 'mot'];
  const send = async () => { setBusy(true); try { const r = await mana.offerRescue(); if (r.ok) setRescue(r.rescue ?? ''); else setProblem(r.problem); } catch { setProblem(OOPS); } setBusy(false); };
  if (rescue) return <RescueDialog text={rescue} yes="Chiffrer mes données" done={() => { close(); say('Vos données sont maintenant chiffrées sur ce PC.'); }} close={later ?? close} />;
  return <Dialog title="Chiffrer vos données" close={later ?? close}><Form send={() => void send()} yes="Continuer" no={later ? 'Plus tard' : undefined} ready problem={problem} busy={busy} cancel={later ?? close}>
    <p>Votre {name} peut maintenant protéger aussi vos données : vos tâches, vos notes, vos pense-bêtes et vos fichiers joints deviennent illisibles sans lui.</p>
    <p>Il vous faut un nouveau code de secours, à noter à l’étape suivante. L’ancien ne servira plus.</p></Form></Dialog>;
}
/** « close » absent : le code est déjà en service, il faut le noter. */
type Rescue = { text: string; yes: string; done: () => void; check?: (typed: string) => Promise<CloudReply>; lead?: string; note?: ReactNode };
function RescueDialog({ close, ...more }: Rescue & { close?: () => void }) {
  const [typing, setTyping] = useState(false);
  return <Dialog title={typing ? 'Retapez votre code de secours' : 'Notez votre code de secours'}><RescueStep {...more} cancel={close} typing={typing} setTyping={setTyping} /></Dialog>;
}
/** Montré, puis retapé sans le voir : c'est la seule preuve qu'il est bien noté. Rien n'est changé avant. */
function RescueStep({ text, yes, done, check = mana.confirmLock, lead, note, cancel, typing, setTyping }: Rescue & { cancel?: () => void; typing: boolean; setTyping: (on: boolean) => void }) {
  const [typed, setTyped] = useState(''), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  const send = async () => { setBusy(true); try { const r = await check(typed); if (r.ok) { done(); return; } setProblem(r.problem); } catch { setProblem(OOPS); } setBusy(false); };
  if (!typing) return <Form send={() => setTyping(true)} yes="C’est noté" ready problem="" busy={false} cancel={cancel}>
    <p>{lead ?? 'Il ouvre Todo Mana si vous oubliez votre code. Gardez-le ailleurs que sur ce PC : il ne sera plus affiché.'}</p><Once text={text} label="Code de secours" />
    <p className="note">{note ?? <><strong>Si vous perdez les deux codes, vos données de ce PC sont perdues.</strong> Personne ne pourra les ouvrir, pas même nous. Faites aussi des sauvegardes de temps en temps.</>}</p></Form>;
  return <Form send={() => void send()} yes={yes} no="Revoir le code" ready={!!typed.trim()} problem={problem} busy={busy} cancel={() => { setTyping(false); setTyped(''); setProblem(''); }}>
    <p>Pour vérifier qu’il est bien noté, recopiez-le depuis votre note.</p>
    <div><label className="lab" htmlFor="lkrescue" style={{ marginTop: 0 }}>Code de secours</label><input key="retape" id="lkrescue" className="field code" autoFocus autoComplete="off" spellCheck={false} maxLength={40} value={typed} onChange={(e) => { setTyped(e.target.value.toUpperCase()); setProblem(''); }} /></div></Form>;
}
function RenewRescue({ kind, done, cancel }: { kind: LockKind; done: (rescue: string) => void; cancel: () => void }) {
  const [code, setCode] = useState(''), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  const send = async () => { setBusy(true); try { const r = await mana.renewRescue(code); if (r.ok) { done(r.rescue ?? ''); return; } setProblem(r.problem); } catch { setProblem(OOPS); } setBusy(false); };
  return <Form send={() => void send()} yes="Continuer" ready={!!code} problem={problem} busy={busy} cancel={cancel}><p>L’ancien code de secours ne servira plus.</p><Secret id="lkold" label={`Votre ${LOCK_NAME[kind]}`} kind={kind} value={code} set={(v) => { setCode(v); setProblem(''); }} focus /></Form>;
}
function SetLock({ now, done, cancel }: { now: LockKind | null; done: (rescue: string) => void; cancel?: () => void }) {
  const [kind, setKind] = useState<LockKind>(now ?? 'pin'), [old, setOld] = useState(''), [code, setCode] = useState(''), [again, setAgain] = useState(''), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  const edit = (f: (v: string) => void) => (v: string) => { f(v); setProblem(''); };
  const send = async () => {
    const p = lockProblem(kind, code) || (code !== again ? 'Les deux saisies sont différentes.' : '');
    if (p) { setProblem(p); return; }
    setBusy(true);
    try { const r = await mana.setLock(old, kind, code); if (r.ok) { done(r.rescue ?? ''); return; } setProblem(r.problem); } catch { setProblem(OOPS); }
    setBusy(false);
  };
  return (
    <Form send={() => void send()} yes="Continuer" ready={!!code && !!again && (!now || !!old)} problem={problem} busy={busy} cancel={cancel}>
      {now && <Secret id="lkold" label={actual(now)} kind={now} value={old} set={edit(setOld)} focus />}
      <div className="seg" role="group" aria-label="Ce qui sera demandé">{(['pin', 'mot'] as const).map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setCode(''); setAgain(''); setProblem(''); }}>{k === 'pin' ? 'Code PIN' : 'Mot de passe'}</button>)}</div>
      <Secret key={kind} id="lknew" label={kind === 'pin' ? 'Nouveau code PIN' : 'Nouveau mot de passe'} kind={kind} value={code} set={edit(setCode)} focus={!now} hint={kind === 'pin' ? 'De 4 à 12 chiffres. Un mot de passe protège mieux.' : 'Au moins 6 caractères.'} />
      <Secret id="lkagain" label={kind === 'pin' ? 'Retapez ce code PIN' : 'Retapez ce mot de passe'} kind={kind} value={again} set={edit(setAgain)} />
    </Form>
  );
}
function DropLock({ kind, done, cancel }: { kind: LockKind; done: () => void; cancel: () => void }) {
  const [old, setOld] = useState(''), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  const send = async () => { setBusy(true); try { const r = await mana.removeLock(old); if (r.ok) { done(); return; } setProblem(r.problem); } catch { setProblem(OOPS); } setBusy(false); };
  return <Form send={() => void send()} yes="Retirer le code" ready={!!old} problem={problem} busy={busy} cancel={cancel}><p>Vos données ne seront plus chiffrées sur ce PC : une personne qui utilise votre session Windows pourra les lire.</p><Secret id="lkold" label={actual(kind)} kind={kind} value={old} set={(v) => { setOld(v); setProblem(''); }} focus /></Form>;
}

/** Tout l'écran, tant que le code n'est pas donné. La fenêtre n'a encore reçu aucune donnée. */
/** « small » : la petite fenêtre ouverte depuis un pense-bête. « forgot » : elle a envoyé ici une personne qui a oublié son code. */
export function LockScreen({ small, forgot = false }: { small?: boolean; forgot?: boolean }) {
  const { lock, cloud } = useApp(), accent = useAccent(), kind = lock.kind ?? 'mot', [lost, setLost] = useState(forgot), [step, setStep] = useState<'open' | 'set' | 'show' | 'type'>('open'), [rescue, setRescue] = useState(''), [code, setCode] = useState(''), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false), [end, setEnd] = useState(() => Date.now() + lock.wait * 1000), [now, setNow] = useState(Date.now), box = useRef<HTMLInputElement>(null);
  const left = Math.max(0, Math.ceil((end - now) / 1000));
  useEffect(() => { if (!left) return; const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, [left > 0]);
  useEffect(() => {
    if (!small) { mana.onGo((to) => { if (to.view === 'lost') { setLost(true); setCode(''); setProblem(''); } }); return; }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') window.close(); }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, []);
  // La fenêtre était cachée : à son retour, le clavier est prêt.
  useEffect(() => { const f = () => box.current?.focus(); f(); window.addEventListener('focus', f); return () => window.removeEventListener('focus', f); }, [lost, left > 0]);
  const send = async () => {
    setBusy(true);
    try { const r = await mana.openLock(code, lost); if (r.ok) { if (r.renew) setStep('set'); setBusy(false); return; } if (r.lost) { if (small) { mana.codeLost?.(); return; } setLost(true); } setProblem(r.problem); setCode(''); setNow(Date.now()); setEnd(Date.now() + r.wait * 1000); } catch { setProblem(OOPS); }
    setBusy(false); box.current?.focus();
  };
  return (
    <div className={'app' + (small ? ' tiny' : '')} style={cssVars(accent)}>
      {!small && <header className="bar"><Logo /><span className="grow">{ME.name}</span></header>}
      {step !== 'open' ? <main className="lock"><div className="fresh"><h1>{step === 'set' ? 'Choisissez un nouveau code' : step === 'show' ? 'Notez votre code de secours' : 'Retapez votre code de secours'}</h1>
        {step === 'set' ? <SetLock now={null} done={(r) => { setRescue(r); setStep('show'); }} /> : <RescueStep text={rescue} yes="Enregistrer et ouvrir" done={() => { /* la fenêtre se recharge */ }} typing={step === 'type'} setTyping={(on) => setStep(on ? 'type' : 'show')} />}
      </div></main> : <main className="lock"><form onSubmit={(e) => { e.preventDefault(); if (code && !busy && !left) void send(); }}>
        <Logo size={small ? 30 : 64} /><h1>{lost ? 'Code oublié' : 'Todo Mana est verrouillé'}</h1>
        <label htmlFor="lock">{lost ? 'Saisissez le code de secours que vous avez noté. Vous choisirez ensuite un nouveau code.' : `Saisissez votre ${LOCK_NAME[kind]}.`}</label>
        <input ref={box} id="lock" className={'field' + (kind === 'pin' || lost ? ' code' : '')} type={lost ? 'text' : 'password'} autoComplete="off" spellCheck={false} inputMode={kind === 'pin' && !lost ? 'numeric' : undefined} maxLength={WORD_MAX} aria-invalid={!!problem} aria-describedby="lockp" disabled={!!left} value={code} onChange={(e) => { setCode(lost ? e.target.value.toUpperCase() : kind === 'pin' ? e.target.value.replace(/\D/g, '') : e.target.value); setProblem(''); }} />
        <p id="lockp" role="alert" className="late">{left ? `Trop d’essais. Réessayez dans ${waitText(left)}.` : problem}</p>
        <button className="btn big" disabled={busy || !code || !!left}>{busy ? 'Un instant…' : 'Ouvrir'}</button>
        <button type="button" className="link" onClick={() => { if (small) { mana.codeLost?.(); return; } setLost(!lost); setCode(''); setProblem(''); }}>{lost ? `Revenir au ${LOCK_NAME[kind]}` : kind === 'pin' ? 'Code PIN oublié ?' : 'Mot de passe oublié ?'}</button>
        {lost && <details><summary>Vous n’avez plus le code de secours ?</summary><p>Les données de ce PC ne peuvent plus être ouvertes. Pour repartir, désinstallez {ME.name} en choisissant « Supprimer mes données et mes réglages », puis réinstallez-le.{cloud.open ? ' Restaurez ensuite une sauvegarde, ou reconnectez-vous à votre compte pour retrouver vos données synchronisées.' : ' Vous pourrez ensuite restaurer une sauvegarde.'}</p></details>}
      </form></main>}
    </div>
  );
}

// ---------------------------------------------------------------- compte connecté

/** « Votre compte », dans la page Gestion du compte : l'adresse, le mot de passe et la double authentification. */
export function AccountSecurity({ start, go }: { start?: string; go: (v: string) => void }) {
  const { cloud: c, settings: o } = useApp(), [open, setOpen] = useState<'word' | 'on' | 'rescue' | 'off' | 'wipe' | null>(start === 'word' ? 'word' : null), shut = () => setOpen(null);
  const leave = () => ask({ title: 'Se déconnecter de ce compte ?', name: c.email, text: 'Vos données restent sur ce PC, sans synchronisation. Vos autres appareils ne changent pas.', yes: 'Se déconnecter', act: () => void mana.signOut().then(() => say(LEFT)) });
  return (
    <section id="compte"><h2 style={{ marginBottom: 8 }}>Votre compte</h2><div className="box">
      <Row title="Adresse e-mail" text={c.email} buttons={<button type="button" className="btn line" onClick={() => (o.keepData ? leave() : setOpen('wipe'))}><Icon n="off" size={18} w={1.9} />Se déconnecter</button>} />
      <TwoStepGone inset change={() => setOpen('word')} />
      <Row title="Mot de passe du compte" text="Le même sur tous vos appareils." buttons={<button type="button" className="btn line" onClick={() => setOpen('word')}>Modifier</button>} />
      <Row title="Double authentification" text={c.twoStep ? 'Activée. Un code de votre téléphone est demandé à chaque connexion, après le mot de passe.' : 'Facultative. Un code de votre téléphone sera demandé à chaque connexion, après le mot de passe.'}
        buttons={c.twoStep !== null && <button type="button" className="btn line" onClick={() => setOpen(c.twoStep ? 'off' : 'on')}>{c.twoStep ? 'Désactiver' : 'Activer'}</button>} />
      {c.twoStep && c.access.rescue != null && <Row title="Code de secours" text={c.access.rescue ? 'Il vous permet de vous reconnecter si vous perdez votre téléphone. Si vous ne l’avez plus, faites-en un nouveau maintenant.' : 'Il manque encore. Créez-le maintenant : il vous permettra de vous reconnecter si vous perdez votre téléphone.'}
        buttons={<button type="button" className={'btn' + (c.access.rescue ? ' line' : '')} onClick={() => setOpen('rescue')}>{c.access.rescue ? 'Faire un nouveau code de secours' : 'Créer un code de secours'}</button>} />}</div>
      {open === 'word' && <Dialog title="Changer le mot de passe" close={shut}><NewWord email={c.email} shut={shut} /></Dialog>}
      {open === 'wipe' && <EraseDialog go={go} close={shut} />}
      {open === 'on' && <TwoStepOn shut={shut} />}
      {open === 'off' && <Dialog title="Désactiver la double authentification" close={shut}><TwoStepOff shut={shut} /></Dialog>}
      {open === 'rescue' && <NewRescue shut={shut} />}</section>
  );
}
function NewWord({ email, shut }: { email: string; shut: () => void }) {
  const [old, setOld] = useState(''), [word, setWord] = useState(''), [again, setAgain] = useState(''), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  const edit = (f: (v: string) => void) => (v: string) => { f(v); setProblem(''); };
  const send = async () => {
    if (word !== again) { setProblem('Les deux saisies sont différentes.'); return; }
    setBusy(true);
    try { const r = await mana.changePassword(old, word); if (r.ok) { say('Mot de passe modifié. Vos autres appareils devront se reconnecter.'); shut(); return; } setProblem(r.problem); } catch { setProblem(OOPS); }
    setBusy(false);
  };
  return <Form send={() => void send()} yes="Changer le mot de passe" ready={!!old && !!word && !!again} problem={problem} busy={busy} cancel={shut}><input type="text" autoComplete="username" value={email} readOnly hidden />
    <Secret id="pwold" label="Mot de passe actuel" fill="current-password" value={old} set={edit(setOld)} focus /><Secret id="pwnew" label="Nouveau mot de passe" fill="new-password" value={word} set={edit(setWord)} hint={`Au moins ${PASSWORD_MIN} caractères.`} /><Secret id="pwagain" label="Retapez le nouveau mot de passe" fill="new-password" value={again} set={edit(setAgain)} /></Form>;
}
/** Un nouveau code de secours, demandé depuis Gestion du compte. */
function NewRescue({ shut }: { shut: () => void }) {
  const { cloud: c } = useApp(), [had] = useState(!!c.access.rescue), [code, setCode] = useState(''), [rescue, setRescue] = useState(''), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  const send = async () => { setBusy(true); try { const r = await mana.twoStepRescue(code); if (r.ok) setRescue(r.rescue); else { setProblem(r.problem); setCode(''); } } catch { setProblem(OOPS); } setBusy(false); };
  if (rescue) return <PhoneRescue text={rescue} done={() => { shut(); say('Votre code de secours est noté.'); }} />;
  return <Dialog title={had ? 'Nouveau code de secours' : 'Créer un code de secours'} close={shut}><Form send={() => void send()} yes="Continuer" ready={code.length === 6} problem={problem} busy={busy} cancel={shut}>
    <p>{had ? 'L’ancien code de secours ne servira plus.' : 'Il vous permettra de vous reconnecter si vous perdez votre téléphone.'}</p><PhoneCode id="mfcode" value={code} set={(v) => { setCode(v); setProblem(''); }} focus /></Form></Dialog>;
}
/** Le code de secours du téléphone, montré une seule fois puis retapé. */
function PhoneRescue({ text, done }: { text: string; done: () => void }) {
  return <RescueDialog text={text} yes="Terminer" done={done} check={(typed) => Promise.resolve(cleanRescue(typed) === cleanRescue(text) ? { ok: true } : { ok: false, problem: 'Ce n’est pas le même code. Vérifiez votre note.' })}
    lead="Il vous permet de vous reconnecter si vous perdez votre téléphone. Gardez-le ailleurs que sur ce téléphone : il ne sera plus affiché."
    note={<><strong>Il ne sert qu’une fois.</strong> Il retire alors la double authentification, que vous remettrez avec votre nouveau téléphone.</>} />;
}
/** La protection est retirée, par l'équipe ou avec le code de secours : la personne doit le savoir, au cas où cela ne viendrait pas d'elle. */
export function TwoStepGone({ change, inset }: { change: () => void; inset?: boolean }) {
  const { cloud: c, settings } = useApp(), { two_step_off_at: off, two_step_rescued_at: rescued } = c.access, at = c.email ? off || rescued : null;
  if (!at || settings.twoStepOffSeen === at) return null;
  const day = dateText(new Date(at), { day: 'numeric', month: 'long' });
  return <div role="alert" className="alert" style={{ margin: inset ? 12 : '10px 0' }}><Icon n="alert" size={26} w={2} /><div><p><strong>{off ? `L’équipe de Todo Mana a retiré votre double authentification le ${day}.` : `Votre double authentification a été retirée le ${day} avec votre code de secours.`}</strong> {off ? 'Si vous ne l’avez pas demandé, changez votre mot de passe.' : 'Remettez-la avec votre nouveau téléphone. Si ce n’était pas vous, changez votre mot de passe.'}</p><div className="wrap" style={{ gap: 8, marginTop: 10 }}><button type="button" className="btn" onClick={change}>Changer mon mot de passe</button><button type="button" className="btn line" onClick={() => save('twoStepOffSeen', at)}>J’ai compris</button></div></div></div>;
}
/** Le dessin arrive en texte SVG : écrit dans une adresse, il lui faut son codage. */
const picture = (qr: string) => (qr.startsWith('data:image/svg+xml') && !qr.includes('%3C') ? 'data:image/svg+xml,' + encodeURIComponent(qr.slice(qr.indexOf(',') + 1)) : qr);
function TwoStepOn({ shut }: { shut: () => void }) {
  const [s, setS] = useState<TwoStepStart | null>(null), [code, setCode] = useState(''), [rescue, setRescue] = useState(''), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { let on = true; void mana.twoStepStart().then((r) => { if (on) setS(r); }, () => { if (on) setS({ ok: false, problem: OOPS }); }); return () => { on = false; }; }, []);
  const send = async () => {
    if (!s?.ok) return; setBusy(true);
    try {
      const r = await mana.twoStepConfirm(s.factor, code);
      if (r.ok) {
        // La protection est active. Sans réponse ici, « Gestion du compte » propose de créer le code de secours.
        const k = await mana.twoStepRescue(null).catch(() => null);
        if (k?.ok) setRescue(k.rescue); else { say('Double authentification activée. Il reste à créer votre code de secours.'); shut(); }
        return;
      }
      setProblem(r.problem); setCode('');
    } catch { setProblem(OOPS); } finally { setBusy(false); }
  };
  if (rescue) return <PhoneRescue text={rescue} done={() => { shut(); say('Double authentification activée. Vos autres appareils devront se reconnecter.'); }} />;
  return <Dialog title="Activer la double authentification" close={shut}>{!s?.ok ? <div className="sform">{s ? <p className="late" role="alert">{s.problem}</p> : <p role="status">Un instant…</p>}<div className="wrap acts"><button type="button" className="btn line" onClick={shut}>{s ? 'Fermer' : 'Annuler'}</button></div></div> :
    <Form send={() => void send()} yes="Activer" ready={code.length === 6} problem={problem} busy={busy} cancel={shut}>
      <ol className="steps"><li>Sur votre téléphone, ouvrez une application d’authentification, comme Google Authenticator ou Microsoft Authenticator.</li><li>Avec elle, scannez ce QR code.<img src={picture(s.qr)} alt="QR code de la double authentification" width={184} height={184} />
        <details><summary>Vous ne pouvez pas le scanner ?</summary><p>Saisissez cette clé dans l’application d’authentification.</p><Once text={s.secret.replace(/(.{4})(?=.)/g, '$1 ')} label="Clé à saisir dans l’application d’authentification" /></details></li>
        <li>Recopiez ici le code à six chiffres qu’elle affiche. Votre code de secours vous sera donné ensuite.</li></ol>
      <PhoneCode id="mfcode" value={code} set={(v) => { setCode(v); setProblem(''); }} />
    </Form>}</Dialog>;
}
function TwoStepOff({ shut }: { shut: () => void }) {
  const [code, setCode] = useState(''), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  const send = async () => { setBusy(true); try { const r: CloudReply = await mana.twoStepOff(code); if (r.ok) { say('Double authentification désactivée'); shut(); return; } setProblem(r.problem); setCode(''); } catch { setProblem(OOPS); } setBusy(false); };
  return <Form send={() => void send()} yes="Désactiver" ready={code.length === 6} problem={problem} busy={busy} cancel={shut}><PhoneCode id="mfcode" value={code} set={(v) => { setCode(v); setProblem(''); }} focus /></Form>;
}
