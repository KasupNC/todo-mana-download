/** « Votre compte », dans la page « Gestion du compte » : le mot de passe, la double authentification et son code de secours, chacun sur sa page. Les règles sont dans src/coeur/securite.ts, communes à Windows. */
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { PASSWORD_MIN, type CloudReply } from '../coeur/cloud';
import { cleanCode, cleanRescue, type TwoStepStart } from '../coeur/securite';
import { ask, mana, save, say, useApp } from '../interface/store';
import { wipe } from './Data';
import { natif } from './natif';
import { go, leave, setGuard, type Place } from './nav';
import { Body, Head, I, Line } from './parts';

const OOPS = 'Une erreur est survenue. Réessayez.', DIFFER = 'Les deux saisies sont différentes.';
export function AccountCard() {
  const { cloud: c, settings } = useApp();
  const out = () => (!settings.keepData ? wipe() : ask({ title: 'Se déconnecter de ce compte ?', name: c.email, text: 'Vos données restent sur ce téléphone, sans synchronisation. Vos autres appareils ne changent pas.', yes: 'Se déconnecter', act: () => void mana.signOut().then(() => say('Vous êtes déconnecté. Vos données restent sur ce téléphone.')) }));
  return (<><h2 className="h2">Votre compte</h2>
    <div className="card"><div className="row tall"><I n="user" /><span className="grow"><b className="block">Adresse e-mail</b><small style={{ overflowWrap: 'anywhere' }}>{c.email}</small></span></div>
      <Line tall icon="lock" label="Mot de passe du compte" more="Le même sur tous vos appareils." go={() => go('password')} />
      <Line tall icon="tel" label="Double authentification" more={c.twoStep ? 'Un code est demandé à chaque connexion.' : 'Facultative.'} value={c.twoStep === null ? '' : c.twoStep ? 'Activée' : 'Désactivée'} go={() => go('twostep')} />
      {c.twoStep && c.access.rescue != null && <Line tall icon="key" label="Code de secours" more={c.access.rescue ? 'Il vous permet de vous reconnecter si vous perdez votre téléphone.' : 'Il manque encore. Sans lui, vous ne pourrez pas vous reconnecter seul si vous perdez votre téléphone.'} value={c.access.rescue ? 'Noté' : 'À créer'} go={() => go('rescue')} />}
      <Line icon="off" label="Se déconnecter" go={out} /></div></>);
}
/** La protection est retirée, par l'équipe ou avec le code de secours : la personne doit le savoir, au cas où cela ne viendrait pas d'elle. */
export function TwoStepGone() {
  const { cloud: c, settings } = useApp(), { two_step_off_at: off, two_step_rescued_at: rescued } = c.access, at = c.email ? off || rescued : null;
  if (!at || settings.twoStepOffSeen === at) return null;
  const day = new Date(at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }).replace(/^1 /, '1er ');
  return <section role="alert" className="warn" style={{ display: 'grid', gap: 10 }}><p><strong>{off ? `L’équipe de Todo Mana a retiré votre double authentification le ${day}.` : `Votre double authentification a été retirée le ${day} avec votre code de secours.`}</strong> {off ? 'Si vous ne l’avez pas demandé, changez votre mot de passe.' : 'Remettez-la avec votre nouveau téléphone. Si ce n’était pas vous, changez votre mot de passe.'}</p><button type="button" className="btn full" onClick={() => go('password')}>Changer mon mot de passe</button><button type="button" className="btn alt full" onClick={() => save('twoStepOffSeen', at)}>J’ai compris</button></section>;
}

/** Les six chiffres de l'application d'authentification, ou ceux d'un e-mail. */
/** « size » : six chiffres pour l'application d'authentification, huit pour un code reçu par e-mail. Coupé au milieu, pour se lire d'un coup d'œil. */
export function PhoneCode({ value, set, focus, label = 'Code à six chiffres', size = 6 }: { value: string; set: (v: string) => void; focus?: boolean; label?: string; size?: 6 | 8 }) {
  const half = size / 2, zeros = '0'.repeat(half);
  return <label className="lab">{label}<input className="fld digits" autoFocus={focus} autoComplete="one-time-code" inputMode="numeric" spellCheck={false} maxLength={size + 1} placeholder={`${zeros} ${zeros}`} value={value.length > half ? `${value.slice(0, half)} ${value.slice(half)}` : value} onChange={(e) => set(cleanCode(e.target.value, size))} /></label>;
}
/** Le code de secours, retapé ou recopié depuis une note : les minuscules, les espaces et les tirets ne comptent pas. */
export function RescueCode({ value, set, focus }: { value: string; set: (v: string) => void; focus?: boolean }) {
  return <label className="lab">Code de secours<input className="fld code" autoFocus={focus} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} value={value} onChange={(e) => set(e.target.value.toUpperCase())} /></label>;
}
export function Secret({ label, value, set, fill, hint, focus, max = 72 }: { label: string; value: string; set: (v: string) => void; fill: string; hint?: string; focus?: boolean; max?: number }) {
  return <label className="lab">{label}<input className="fld" type="password" autoFocus={focus} autoComplete={fill} spellCheck={false} maxLength={max} value={value} onChange={(e) => set(e.target.value)} />{hint && <span className="mut small block" style={{ marginTop: 4, fontWeight: 400 }}>{hint}</span>}</label>;
}
/** Une page du compte se ferme quand le compte n'est plus connecté : session fermée ailleurs, par exemple. */
function useMine(place: Place): void { const { cloud } = useApp(), out = !cloud.email; useEffect(() => { if (out) leave(place.n); }, [out]); }
/** Un formulaire qui attend la réponse du serveur, la montre, puis referme la page, ou passe à la suite. */
function useSend(place: Place, done: string, then?: () => void): { busy: boolean; problem: string; clear: () => void; send: (f: () => Promise<CloudReply>) => Promise<boolean> } {
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  return { busy, problem, clear: () => setProblem(''), send: async (f) => { setBusy(true); setProblem(''); try { const r = await f(); if (r.ok) { if (then) then(); else { say(done); leave(place.n); } return true; } setProblem(r.problem); } catch { setProblem(OOPS); } setBusy(false); return false; } };
}
export const Form = ({ send, yes, ready, busy, problem, children }: { send: () => void; yes: string; ready: boolean; busy: boolean; problem: string; children: ReactNode }) => <form noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); if (ready && !busy) send(); }} style={{ display: 'grid', gap: 14, padding: '0 4px' }}>{children}{problem && <p role="alert" className="late">{problem}</p>}<button className="btn" disabled={busy || !ready}>{busy ? 'Un instant…' : yes}</button></form>;

export function PasswordPage({ place }: { place: Place }) {
  const { cloud } = useApp(), [old, setOld] = useState(''), [word, setWord] = useState(''), [again, setAgain] = useState(''), [differ, setDiffer] = useState(false), x = useSend(place, 'Mot de passe modifié. Vos autres appareils devront se reconnecter.');
  useMine(place);
  const edit = (f: (v: string) => void) => (v: string) => { f(v); setDiffer(false); x.clear(); };
  return (<>
    <Head place={place} title="Mot de passe" />
    <Body place={place} className="end"><Form yes="Changer le mot de passe" ready={!!old && !!word && !!again} busy={x.busy} problem={differ ? DIFFER : x.problem} send={() => { if (word !== again) setDiffer(true); else void x.send(() => mana.changePassword(old, word)); }}>
      <p className="mut">Pour le compte {cloud.email}. Vos autres appareils devront se reconnecter avec le nouveau mot de passe.</p>
      <input type="text" autoComplete="username" value={cloud.email} readOnly hidden />
      <Secret label="Mot de passe actuel" fill="current-password" value={old} set={edit(setOld)} /><Secret label="Nouveau mot de passe" fill="new-password" value={word} set={edit(setWord)} hint={`Au moins ${PASSWORD_MIN} caractères.`} /><Secret label="Retapez le nouveau mot de passe" fill="new-password" value={again} set={edit(setAgain)} />
    </Form></Body>
  </>);
}

const top = () => document.querySelector('main.scr')?.scrollTo(0, 0);
/** Le code de secours, montré une seule fois, puis retapé sans le voir : c'est la seule preuve qu'il est bien noté. */
function Rescue({ text, done }: { text: string; done: () => void }) {
  const [typing, setTyping] = useState(false), [typed, setTyped] = useState(''), [wrong, setWrong] = useState('');
  // « Retour » remontre le code, puis demande avant de quitter : il ne sera plus affiché.
  useEffect(() => { setGuard(typing ? () => { setTyping(false); setTyped(''); setWrong(''); } : (quit) => ask({ title: 'Quitter sans avoir noté le code ?', name: 'Code de secours', text: 'Il ne sera plus affiché. Vous pourrez en faire un nouveau dans « Gestion du compte ».', yes: 'Quitter', act: quit })); return () => setGuard(null); }, [typing]);
  const copy = () => void navigator.clipboard.writeText(text).then(() => say('Code copié. Gardez-le ailleurs que sur ce téléphone.'), () => say('Le code n’a pas pu être copié. Appuyez longtemps dessus pour le sélectionner.'));
  if (!typing) return <Form yes="C’est noté" ready busy={false} problem="" send={() => { setTyping(true); top(); }}>
    <h2 style={{ fontSize: 19 }}>Notez votre code de secours</h2><p>Il vous permet de vous reconnecter si vous perdez votre téléphone. Gardez-le ailleurs que sur ce téléphone : il ne sera plus affiché.</p>
    <p className="key code" role="group" aria-label="Code de secours">{text}</p><button type="button" className="btn alt full" onClick={copy}>Copier le code</button>
    <p className="mut"><strong>Il ne sert qu’une fois.</strong> Il retire alors la double authentification, que vous remettrez avec votre nouveau téléphone.</p></Form>;
  return <Form yes="Terminer" ready={!!typed.trim()} busy={false} problem={wrong} send={() => { if (cleanRescue(typed) === cleanRescue(text)) { setGuard(null); done(); } else setWrong('Ce n’est pas le même code. Vérifiez votre note.'); }}>
    <h2 style={{ fontSize: 19 }}>Retapez votre code de secours</h2><p>Pour vérifier qu’il est bien noté, recopiez-le depuis votre note.</p><RescueCode value={typed} set={(v) => { setTyped(v); setWrong(''); }} focus /></Form>;
}
/** Un nouveau code de secours, demandé depuis « Gestion du compte ». */
export function RescuePage({ place }: { place: Place }) {
  const { cloud } = useApp(), [had] = useState(!!cloud.access.rescue), off = cloud.twoStep === false, [code, setCode] = useState(''), [rescue, setRescue] = useState(''), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  useMine(place);
  // La protection a été retirée ailleurs : il n'y a plus de code à garder.
  useEffect(() => { if (off) leave(place.n); }, [off]);
  const send = async () => { setBusy(true); try { const r = await mana.twoStepRescue(code); if (r.ok) { setRescue(r.rescue); top(); } else { setProblem(r.problem); setCode(''); } } catch { setProblem(OOPS); } setBusy(false); };
  return <><Head place={place} title="Code de secours" /><Body place={place} className="end">{rescue ? <Rescue text={rescue} done={() => { say('Votre code de secours est noté.'); leave(place.n); }} />
    : <Form yes="Continuer" ready={code.length === 6} busy={busy} problem={problem} send={() => void send()}><p className="mut">{had ? 'Vous allez recevoir un nouveau code de secours. L’ancien ne servira plus.' : 'Il vous permettra de vous reconnecter si vous perdez votre téléphone.'}</p><PhoneCode value={code} set={(v) => { setCode(v); setProblem(''); }} focus /></Form>}</Body></>;
}

export function TwoStepPage({ place }: { place: Place }) {
  const { cloud } = useApp(), [off] = useState(cloud.twoStep === true);
  useMine(place);
  return <><Head place={place} title="Double authentification" /><Body place={place} className="end">{off ? <Off place={place} /> : <On place={place} email={cloud.email} />}</Body></>;
}
/** Le dessin arrive en texte SVG : écrit dans une adresse, il lui faut son codage. */
const picture = (qr: string) => (qr.startsWith('data:image/svg+xml') && !qr.includes('%3C') ? 'data:image/svg+xml,' + encodeURIComponent(qr.slice(qr.indexOf(',') + 1)) : qr);
/** L'adresse que les applications d'authentification savent ouvrir : la clé y est, sans rien recopier. */
const otpauth = (email: string, secret: string) => `otpauth://totp/${encodeURIComponent('Todo Mana' + ':' + email)}?secret=${encodeURIComponent(secret)}&issuer=${encodeURIComponent('Todo Mana')}`;
function On({ place, email }: { place: Place; email: string }) {
  const [s, setS] = useState<TwoStepStart | null>(null), [code, setCode] = useState(''), [other, setOther] = useState(false), [rescue, setRescue] = useState(''), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { let on = true; void mana.twoStepStart().then((r) => { if (on) setS(r); }, () => { if (on) setS({ ok: false, problem: OOPS }); }); return () => { on = false; }; }, []);
  if (rescue) return <Rescue text={rescue} done={() => { say('Double authentification activée. Vos autres appareils devront se reconnecter.'); leave(place.n); }} />;
  if (!s) return <p role="status" className="mut">Un instant…</p>;
  if (!s.ok) return <p role="alert" className="late">{s.problem}</p>;
  const send = async () => {
    setBusy(true); setProblem('');
    try {
      const r = await mana.twoStepConfirm(s.factor, code);
      if (r.ok) {
        // La protection est active. Sans réponse ici, « Gestion du compte » propose de créer le code de secours.
        const k = await mana.twoStepRescue(null).catch(() => null);
        if (k?.ok) { setRescue(k.rescue); top(); } else { say('Double authentification activée. Il reste à créer votre code de secours.'); leave(place.n); }
        return;
      }
      setProblem(r.problem); setCode('');
    } catch { setProblem(OOPS); } finally { setBusy(false); }
  };
  const add = () => void natif.openUrl({ url: otpauth(email, s.secret) }).then((r) => { if (!r.ok) say('Aucune application d’authentification n’a répondu. Installez-en une, puis réessayez.'); }, () => say(OOPS));
  const copy = () => void navigator.clipboard.writeText(s.secret).then(() => say('Clé copiée'), () => say('La clé n’a pas pu être copiée. Appuyez longtemps dessus pour la sélectionner.'));
  return (
    <Form yes="Activer" ready={code.length === 6} busy={busy} problem={problem} send={() => void send()}>
      <p className="mut">Un code sera demandé à chaque connexion, après le mot de passe. Il faut une application d’authentification, comme Google Authenticator ou Microsoft Authenticator.</p>
      <section className="card pad"><h2 style={{ fontSize: 17 }}>1. Ajoutez votre compte</h2><button type="button" className="btn full" style={{ marginTop: 10 }} onClick={add}>Ajouter à mon application</button>
        <button type="button" className="btn alt full" style={{ marginTop: 8 }} aria-expanded={other} onClick={() => setOther(!other)}>Elle ne s’ouvre pas, ou elle est ailleurs</button>
        {other && <div className="small" style={{ marginTop: 12 }}><p>Sur un autre appareil, scannez ce QR code avec elle.</p><img src={picture(s.qr)} alt="QR code de la double authentification" width={200} height={200} style={{ display: 'block', margin: '10px auto', padding: 8, borderRadius: 12, background: '#FFFFFF' }} /><p>Sur ce téléphone, saisissez cette clé dans l’application.</p><p className="key" role="group" aria-label="Clé à saisir dans l’application d’authentification">{s.secret.replace(/(.{4})(?=.)/g, '$1 ')}</p><button type="button" className="btn alt full" onClick={copy}>Copier la clé</button></div>}</section>
      <section className="card pad"><h2 style={{ fontSize: 17 }}>2. Recopiez le code affiché</h2><p className="small" style={{ margin: '4px 0 10px' }}>Votre code de secours vous sera donné ensuite.</p><PhoneCode value={code} set={(v) => { setCode(v); setProblem(''); }} /></section>
    </Form>
  );
}
function Off({ place }: { place: Place }) {
  const [code, setCode] = useState(''), x = useSend(place, 'Double authentification désactivée');
  return <Form yes="Désactiver" ready={code.length === 6} busy={x.busy} problem={x.problem} send={() => void x.send(() => mana.twoStepOff(code)).then((ok) => { if (!ok) setCode(''); })}><p className="mut">Elle est activée. Pour la retirer, saisissez le code de votre application d’authentification. Le mot de passe suffira ensuite pour se connecter.</p><PhoneCode value={code} set={(v) => { setCode(v); x.clear(); }} focus /></Form>;
}
