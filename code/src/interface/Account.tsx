/** Créer un compte gratuit ou se connecter. Dans « Gestion du compte », et nulle part ailleurs. */
import { useState, type ReactNode } from 'react';
import { MAIL_CODE, PASSWORD_MIN } from '../coeur/cloud';
import { mustConfirm, sitePage } from './compte';
import { PhoneCode } from './Security';
import { mana, say, useApp } from './store';

const OOPS = 'Une erreur est survenue. Réessayez.';
/** Un lien vers le site, ouvert dans le navigateur. */
const SiteLink = ({ to, children }: { to: Parameters<typeof sitePage>[0]; children: ReactNode }) => <button type="button" className="link" onClick={() => mana.openLink(sitePage(to))}>{children}</button>;

/** Le mot de passe est bon, mais le téléphone est perdu : son code de secours le remplace. */
function LostPhone({ go, signedIn }: { go: (v: string) => void; signedIn: () => void }) {
  const { cloud: c } = useApp(), [code, setCode] = useState(''), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true); setProblem('');
    try { const r = await mana.signRescue(code); if (r.ok) { say('Vous êtes connecté, sans double authentification.'); signedIn(); return; } setProblem(r.problem); } catch { setProblem('Une erreur est survenue. Réessayez.'); }
    setBusy(false);
  };
  return <div className="lost"><form onSubmit={(e) => { e.preventDefault(); if (code.trim() && !busy) void send(); }} style={{ display: 'grid', gap: 12, maxWidth: 420 }}>
    <p>Saisissez le code de secours noté à l’activation. Il retire la double authentification et ne sert qu’une fois.</p>
    <div><label className="lab" htmlFor="acrescue" style={{ marginTop: 0 }}>Code de secours</label><input id="acrescue" className="field code" autoFocus autoComplete="off" spellCheck={false} maxLength={40} value={code} onChange={(e) => { setCode(e.target.value.toUpperCase()); setProblem(''); }} /></div>
    {problem && <p className="late" role="alert">{problem}</p>}<div><button type="submit" className="btn" disabled={busy || !code.trim()}>{busy ? 'Un instant…' : 'Utiliser ce code'}</button></div></form>
    <p className="mut" style={{ marginTop: 14 }}>Vous ne l’avez plus ? Écrivez-nous dans « Support technique », avec l’adresse de votre compte. Après avoir vérifié qu’il est bien à vous, nous retirerons la double authentification. Vos données restent sur ce PC et dans votre compte.</p>
    {c.feedback && <button type="button" className="btn line" style={{ marginTop: 10 }} onClick={() => go('feedback')}>Écrire au support</button>}</div>;
}
/** Créer un compte et demander un code passent par un captcha discret : on le dit là où il travaille. */
const Robot = () => <p className="mut" style={{ fontSize: 13, lineHeight: 1.45 }}>Un captcha de Cloudflare vérifie que vous n’êtes pas un robot. <SiteLink to="confidentialite">Confidentialité</SiteLink></p>;
/** Les étapes : créer un compte, confirmer l'adresse, se connecter, code du téléphone, mot de passe oublié, nouveau mot de passe. */
type Step = 'creer' | 'confirmer' | 'connecter' | 'code' | 'oublie' | 'nouveau';
/** « create » : commencer par la création. */
export function SignIn({ go, create = false }: { go: (v: string) => void; create?: boolean }) {
  const { cloud: c } = useApp(), [step, setStep] = useState<Step>(create ? 'creer' : 'connecter'), [email, setEmail] = useState(''), [word, setWord] = useState(''), [code, setCode] = useState(''), [phone, setPhone] = useState<string | null>(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), [lost, setLost] = useState(false), open = c.service?.signup !== false, mail = email.trim();
  const to = (s: Step) => { setStep(s); setProblem(''); setLost(false); setCode(''); setPhone(null); if (s !== 'confirmer') setWord(''); }, edit = (f: (v: string) => void) => (v: string) => { f(v); setProblem(''); };
  const done = () => { setWord(''); setCode(''); setPhone(null); };
  const work = async (f: () => Promise<void>) => { if (busy) return; setBusy(true); setProblem(''); try { await f(); } catch { setProblem(OOPS); } setBusy(false); };
  const enter = (fresh: boolean) => work(async () => { const r = await mana.signIn(mail, word, fresh); if (r.ok) done(); else if ('code' in r) to('code'); else if (!mustConfirm(r)) setProblem(r.problem); else if (step !== 'confirmer') setStep('confirmer'); else if (fresh) say('E-mail envoyé de nouveau.'); else setProblem('Votre adresse n’est pas encore confirmée. Ouvrez le lien reçu par e-mail, puis réessayez.'); });
  const giveCode = () => work(async () => { const r = await mana.signCode(code); if (r.ok) done(); else { setProblem(r.problem); setCode(''); } });
  const forgot = () => work(async () => { const r = await mana.forgot(mail); if (r.ok) to('nouveau'); else setProblem(r.problem); });
  const renew = () => work(async () => { const r = await mana.resetPassword(mail, code, word, phone ?? ''); if (r.ok) { done(); say('Votre mot de passe est changé, et vous êtes connecté.'); } else { if ('code' in r) setPhone(''); setProblem(r.problem); } });
  const shell = (title: string, lead: ReactNode, body: ReactNode, after?: ReactNode) => <section className="sec" aria-label="Votre compte"><h2>{title}</h2><p className="mut" style={{ margin: '6px 0 14px', overflowWrap: 'anywhere' }}>{lead}</p>{body}{after}</section>;
  const form = (send: () => Promise<void>, yes: string, ready: boolean, other: ReactNode, fields: ReactNode, robot?: boolean) => <form key={step} onSubmit={(e) => { e.preventDefault(); if (ready) void send(); }} style={{ display: 'grid', gap: 14, maxWidth: 420 }}>{fields}{problem && <p className="late" role="alert">{problem}</p>}<div className="wrap" style={{ gap: 8 }}><button type="submit" className="btn big" disabled={busy || !ready}>{busy ? 'Un instant…' : yes}</button>{other}</div>{robot && <Robot />}</form>;
  const quietly = (label: string, f: () => void) => <button type="button" className="btn big line" style={{ borderColor: 'transparent' }} disabled={busy} onClick={f}>{label}</button>;
  const address = <div><label className="lab" htmlFor="acmail" style={{ marginTop: 0 }}>Adresse e-mail</label><input id="acmail" className="field" type="email" autoFocus autoComplete="username" value={email} maxLength={254} style={{ background: 'var(--side)' }} onChange={(e) => edit(setEmail)(e.target.value)} /></div>;
  const secret = (label: string, fresh: boolean, hint?: ReactNode) => <div><label className="lab" htmlFor="acword" style={{ marginTop: 0 }}>{label}</label><input id="acword" className="field" type="password" autoComplete={fresh ? 'new-password' : 'current-password'} value={word} maxLength={72} style={{ background: 'var(--side)' }} onChange={(e) => edit(setWord)(e.target.value)} />{hint}</div>, small = (t: string) => <span className="mut" style={{ display: 'block', marginTop: 4, fontSize: 13 }}>{t}</span>;
  const who = <strong style={{ color: 'var(--ink)' }}>{mail}</strong>;
  switch (step) {
    // Le mot de passe est bon, et le compte est protégé : il manque le code du téléphone.
    case 'code': return shell('Double authentification', <>Le mot de passe est bon. Ouvrez l’application d’authentification de votre téléphone, puis recopiez son code pour {mail}.</>,
      form(giveCode, 'Se connecter', code.length === 6, quietly('Annuler', () => { void mana.signOut(); to('connecter'); }), <PhoneCode id="accode" value={code} set={edit(setCode)} focus />),
      <><button type="button" className="link" style={{ marginTop: 14 }} aria-expanded={lost} onClick={() => setLost(!lost)}>J’ai perdu mon téléphone</button>{lost && <LostPhone go={go} signedIn={() => { setLost(false); done(); }} />}</>);
    case 'confirmer': return shell('Confirmez votre adresse', <>Nous avons envoyé un e-mail à {who}. Ouvrez-le, cliquez sur le lien, puis revenez ici.</>,
      form(() => enter(false), 'J’ai confirmé mon adresse', true, quietly('Changer d’adresse', () => to('creer')), <p>Rien reçu ? Regardez dans les courriers indésirables, et vérifiez l’adresse. Vous pouvez aussi <button type="button" className="link" disabled={busy} onClick={() => void enter(true)}>renvoyer l’e-mail</button>.</p>));
    case 'oublie': return shell('Mot de passe oublié', 'Indiquez l’adresse de votre compte. Nous vous enverrons un code pour choisir un nouveau mot de passe.', form(forgot, 'Recevoir un code', !!mail, quietly('Annuler', () => to('connecter')), address, true));
    case 'nouveau': return shell('Nouveau mot de passe', <>Si un compte existe pour {who}, un code à {MAIL_CODE} chiffres vient de lui être envoyé. Regardez aussi dans les courriers indésirables.</>,
      form(renew, 'Changer le mot de passe', code.length === MAIL_CODE && !!word && (phone === null || phone.length === 6), quietly('Renvoyer un code', () => to('oublie')), <>
        <div><label className="lab" htmlFor="acmailcode" style={{ marginTop: 0 }}>Code reçu par e-mail</label><input id="acmailcode" className="field code" autoFocus autoComplete="one-time-code" inputMode="numeric" spellCheck={false} maxLength={MAIL_CODE + 1} placeholder="0000 0000" value={code.replace(/^(\d{4})(\d)/, '$1 $2')} onChange={(e) => edit(setCode)(e.target.value.replace(/\D/g, '').slice(0, MAIL_CODE))} /></div>
        {secret('Nouveau mot de passe', true, small(`Au moins ${PASSWORD_MIN} caractères. Vos autres appareils devront se reconnecter.`))}
        {phone !== null && <div><p role="status" style={{ marginBottom: 10 }}>Ce compte est protégé par la double authentification. Il faut aussi le code de votre téléphone.</p><PhoneCode id="acphone" value={phone} set={edit((v) => setPhone(v))} focus /><button type="button" className="link" style={{ marginTop: 8 }} aria-expanded={lost} onClick={() => setLost(!lost)}>J’ai perdu mon téléphone</button>
          {lost && <p className="mut" style={{ marginTop: 8 }}>Le mot de passe ne peut pas être changé sans ce code. Écrivez-nous dans « Support technique », avec l’adresse de votre compte. Après avoir vérifié qu’il est bien à vous, nous retirerons la double authentification. {c.feedback && <button type="button" className="link" onClick={() => go('feedback')}>Écrire au support</button>}</p>}</div>}</>));
    case 'creer': if (open) return shell('Créer votre compte', 'Une adresse e-mail et un mot de passe suffisent. Vous choisirez ensuite ce qui est gardé en ligne : rien ne part avant.',
      form(() => enter(true), 'Créer le compte', !!mail && !!word, quietly('J’ai déjà un compte', () => to('connecter')), <>{address}{secret('Mot de passe', true, small(`Au moins ${PASSWORD_MIN} caractères.`))}<p className="mut" style={{ fontSize: 14 }}>En créant votre compte, vous acceptez les <SiteLink to="conditions">conditions d’utilisation</SiteLink>.</p></>, true)); // sinon, les inscriptions viennent de fermer
    default: return shell('Se connecter', open ? 'Utilisez le même compte que sur vos autres appareils. S’il a la sauvegarde en ligne, les données de ce PC seront ajoutées aux siennes.' : 'Les inscriptions sont fermées pour le moment. Si vous avez déjà un compte, connectez-vous.',
      form(() => enter(false), 'Se connecter', !!mail && !!word, open && quietly('Créer un compte', () => to('creer')), <>{address}{secret('Mot de passe', false, <div style={{ marginTop: 8 }}><button type="button" className="link" onClick={() => to('oublie')}>Mot de passe oublié ?</button></div>)}</>));
  }
}
