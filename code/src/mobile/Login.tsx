/** Se connecter, créer un compte, confirmer son adresse, choisir un nouveau mot de passe. Une page par étape : « Retour » revient à la précédente. Mêmes règles que sur Windows. */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { MAIL_CODE, PASSWORD_MIN } from '../coeur/cloud';
import { tooShort } from '../coeur/securite';
import { mustConfirm, sitePage } from '../interface/compte';
import { mana, say, useApp } from '../interface/store';
import { go, opened, signedIn, swap, type Place } from './nav';
import type { Target } from './natif';
import { Body, Head, Out } from './parts';
import { Form, PhoneCode, RescueCode, Secret } from './Security';

/** Ce qui passe d'une étape à l'autre. Le mot de passe reste en mémoire : il n'est jamais enregistré. */
const draft = { email: '', word: '' };
export const login = (step = ''): void => go('login', step);

const KEPT = 'etape', HOUR = 3_600_000, OOPS = 'Une erreur est survenue. Réessayez.';
const isMail = (v: string) => /^\S+@\S+\.\S+$/.test(v.trim());
/** Android peut fermer Todo Mana pendant que la personne lit son e-mail. L'étape et l'adresse l'attendent une heure, le temps que dure un code. */
function useKept(step: string): void { useEffect(() => { localStorage.setItem(KEPT, JSON.stringify({ at: Date.now(), step, email: draft.email })); return () => localStorage.removeItem(KEPT); }, []); }
export function keptStep(): Target | null {
  try {
    const { at, step, email } = JSON.parse(localStorage.getItem(KEPT) ?? '') as { at: number; step: string; email: string }, ago = Date.now() - at;
    if (ago >= 0 && ago < HOUR && isMail(email)) { draft.email = email; return { view: 'login', task: step }; }
  } catch { /* rien n'attend */ }
  localStorage.removeItem(KEPT); return null;
}

/** Faux dès que la page est quittée. Une réponse du serveur peut prendre dix secondes : après « Retour », elle n'ouvre plus de page. */
function useStay(): { current: boolean } { const r = useRef(true); useEffect(() => { r.current = true; return () => { r.current = false; }; }, []); return r; }
const IN = 'Vous êtes connecté.';
export function LoginPage({ place }: { place: Place }) {
  // Le service dit si un compte peut être créé. En quittant la connexion, ce qui a été écrit est oublié.
  useEffect(() => { mana.refreshCloud(); return () => void setTimeout(() => { if (!opened('login')) Object.assign(draft, { email: '', word: '' }); }); }, []);
  const Step = { confirmer: Confirm, oubli: Forgot, code: Renew }[place.id] ?? Enter;
  return <Step place={place} />;
}
const Mail = ({ value, set, focus }: { value: string; set: (v: string) => void; focus?: boolean }) => <label className="lab">Adresse e-mail<input className="fld" type="email" autoFocus={focus} autoComplete="username" placeholder="nom@exemple.fr" maxLength={254} value={value} onChange={(e) => set(e.target.value)} /></label>;
const Captcha = () => <p className="mut small">Un captcha de Cloudflare vérifie que vous n’êtes pas un robot. <Out to={sitePage('confidentialite')}>Confidentialité</Out></p>;
const Alt = ({ busy, go: act, children }: { busy?: boolean; go: () => void; children: ReactNode }) => <button type="button" className="btn alt" disabled={busy} onClick={act}>{children}</button>;
/** Sans ce téléphone et sans code de secours, seule l'équipe peut aider. */
function Lost() {
  const { cloud: c } = useApp();
  return <section className="card pad"><p>Vous n’avez plus ce code ? Écrivez-nous dans « Support technique », avec l’adresse de votre compte. Après avoir vérifié qu’il est bien à vous, nous retirerons la double authentification. Vos données restent sur ce téléphone et dans votre compte.</p>
    {c.feedback && <button type="button" className="btn alt full" style={{ marginTop: 14 }} onClick={() => go('feedback')}>Écrire au support</button>}</section>;
}

/** « new » : créer un compte. « encore » : l'adresse vient d'être confirmée, il manque le mot de passe. */
function Enter({ place }: { place: Place }) {
  const { cloud: c } = useApp(), open = c.service?.signup !== false, create = place.id === 'new' && open, [email, setEmail] = useState(draft.email), [word, setWord] = useState(''), [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), [code, setCode] = useState<string | null>(null), [lost, setLost] = useState(false), [rescue, setRescue] = useState(''), half = useRef(false), stay = useStay();
  // Quitter la page avant le code : la moitié de connexion déjà faite est oubliée.
  useEffect(() => () => { if (half.current) void mana.signOut(); }, []);
  const send = async (e: FormEvent) => {
    e.preventDefault(); if (busy || (code !== null && code.length < 6)) return;
    if (code === null && (!isMail(email) || !word)) return setProblem('Indiquez une adresse e-mail complète et votre mot de passe.');
    const short = create && tooShort(word); if (short) return setProblem(short.problem);
    setBusy(true); setProblem('');
    try {
      const r = code === null ? await mana.signIn(email.trim(), word, create) : await mana.signCode(code);
      if (r.ok) { half.current = false; return stay.current ? signedIn() : say(IN); }
      if (!stay.current) return 'code' in r ? void mana.signOut() : undefined;
      if ('code' in r) { half.current = true; setCode(''); } else if (mustConfirm(r)) { draft.word = word; go('login', 'confirmer'); } else { setProblem(r.problem); if (code !== null) setCode(''); }
    } catch { setProblem(OOPS); }
    setBusy(false);
  };
  /** Téléphone perdu : le code de secours, juste après le mot de passe. */
  const revive = async (e: FormEvent) => {
    e.preventDefault(); if (busy || !rescue.trim()) return;
    setBusy(true); setProblem('');
    try { const r = await mana.signRescue(rescue); if (r.ok) { half.current = false; say('Vous êtes connecté, sans double authentification.'); return stay.current ? signedIn() : undefined; } setProblem(r.problem); } catch { setProblem(OOPS); }
    setBusy(false);
  };
  // Le mot de passe est bon, et le compte est protégé : il manque le code de l'application d'authentification.
  if (code !== null) return (<>
    <Head place={place} title={lost ? 'Téléphone perdu' : 'Double authentification'} />
    <Body place={place} className="col end">{lost ? <form onSubmit={(e) => void revive(e)} style={{ display: 'grid', gap: 14, padding: '0 4px' }}><p className="mut">Saisissez le code de secours noté à l’activation. Il retire la double authentification et ne sert qu’une fois.</p><RescueCode value={rescue} set={(v) => { setRescue(v); setProblem(''); }} focus />{problem && <p role="alert" className="late">{problem}</p>}<button className="btn" disabled={busy || !rescue.trim()}>{busy ? 'Un instant…' : 'Utiliser ce code'}</button></form>
      : <form onSubmit={(e) => void send(e)} style={{ display: 'grid', gap: 14, padding: '0 4px' }}><p className="mut">Le mot de passe est bon. Recopiez maintenant le code de votre application d’authentification pour {email.trim()}.</p><PhoneCode value={code} set={(v) => { setCode(v); setProblem(''); }} focus />{problem && <p role="alert" className="late">{problem}</p>}<button className="btn" disabled={busy || code.length < 6}>{busy ? 'Un instant…' : 'Se connecter'}</button></form>}
      <button type="button" className="btn alt" style={{ margin: '0 4px' }} onClick={() => { setLost(!lost); setProblem(''); }}>{lost ? 'J’ai mon téléphone' : 'J’ai perdu mon téléphone'}</button>
      {lost && <Lost />}</Body>
  </>);
  return (<>
    <Head place={place} title={create ? 'Créer un compte' : 'Se connecter'} />
    <Body place={place} className="end"><form noValidate onSubmit={(e) => void send(e)} style={{ display: 'grid', gap: 14, padding: '0 4px' }}>
      <p className="mut">{place.id === 'encore' ? 'Votre adresse est confirmée ? Retapez votre mot de passe pour vous connecter.' : create ? 'Une adresse e-mail et un mot de passe suffisent. Vous choisirez ensuite ce qui est gardé en ligne : rien ne part avant.' : open ? 'Utilisez le même compte que sur vos autres appareils. S’il a la sauvegarde en ligne, les données de ce téléphone seront ajoutées aux siennes.' : 'Les inscriptions sont fermées pour le moment. Si vous avez déjà un compte, connectez-vous.'}</p>
      {c.problem && !problem && <p role="alert" className="late">{c.problem}</p>}
      <Mail value={email} set={(v) => { setEmail(v); draft.email = v; setProblem(''); }} />
      <Secret label="Mot de passe" fill={create ? 'new-password' : 'current-password'} value={word} set={(v) => { setWord(v); setProblem(''); }} hint={create ? `Au moins ${PASSWORD_MIN} caractères.` : undefined} />
      {!create && <p style={{ margin: '-10px 0' }}><button type="button" className="link tall" disabled={busy} onClick={() => go('login', 'oubli')}>Mot de passe oublié ?</button></p>}
      {problem && <p role="alert" className="late">{problem}</p>}
      <button className="btn" disabled={busy}>{busy ? 'Un instant…' : create ? 'Créer le compte' : 'Se connecter'}</button>
      {create ? <><p className="mut small">En créant votre compte, vous acceptez les <Out to={sitePage('conditions')}>conditions d’utilisation</Out>.</p><Captcha /><Alt busy={busy} go={() => go('login')}>J’ai déjà un compte</Alt></> : open && <Alt busy={busy} go={() => go('login', 'new')}>Créer un compte</Alt>}
    </form></Body>
  </>);
}

const Who = () => <strong style={{ color: 'var(--ink)', overflowWrap: 'anywhere' }}>{draft.email.trim()}</strong>;
function Confirm({ place }: { place: Place }) {
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), stay = useStay();
  useKept('confirmer');
  const send = async () => {
    // Todo Mana a été fermé entre-temps : le mot de passe n'est gardé nulle part, il faut le retaper.
    if (!draft.word) return swap('login', 'encore');
    setBusy(true); setProblem('');
    try {
      const r = await mana.signIn(draft.email.trim(), draft.word, false); if (r.ok) return stay.current ? signedIn() : say(IN);
      // Ce compte a reçu entre-temps une double authentification, sur un autre appareil : la page de connexion sait demander son code.
      if ('code' in r) { void mana.signOut(); return stay.current ? swap('login', 'encore') : undefined; }
      setProblem(mustConfirm(r) ? 'Votre adresse n’est pas encore confirmée. Ouvrez le lien reçu par e-mail, puis réessayez.' : r.problem);
    } catch { setProblem(OOPS); }
    setBusy(false);
  };
  /** Recommencer la création avec le même mot de passe renvoie le lien. */
  const again = async () => { setBusy(true); setProblem(''); try { const r = await mana.signIn(draft.email.trim(), draft.word, true); if (r.ok) return stay.current ? signedIn() : say(IN); if (mustConfirm(r)) say('E-mail envoyé de nouveau.'); else setProblem(r.problem); } catch { setProblem(OOPS); } setBusy(false); };
  return <><Head place={place} title="Confirmez votre adresse" /><Body place={place} className="end"><Form yes="J’ai confirmé mon adresse" ready busy={busy} problem={problem} send={() => void send()}>
    <p className="mut">Nous avons envoyé un e-mail à <Who />. Ouvrez-le, touchez le lien, puis revenez ici.</p><p>Rien reçu ? Regardez dans les courriers indésirables, et vérifiez l’adresse.</p>
  </Form><div style={{ display: 'grid', gap: 10, padding: '14px 4px 0' }}>{draft.word && <Alt busy={busy} go={() => void again()}>Renvoyer l’e-mail</Alt>}<Alt busy={busy} go={() => swap('login', 'new')}>Changer d’adresse</Alt></div></Body></>;
}

/** Le même message pour toutes les adresses : il ne dit pas si un compte existe. */
async function askCode(email: string): Promise<string> { try { const r = await mana.forgot(email.trim()); return r.ok ? '' : r.problem; } catch { return OOPS; } }
function Forgot({ place }: { place: Place }) {
  const [email, setEmail] = useState(draft.email), [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), stay = useStay();
  const send = async () => { if (!isMail(email)) return setProblem('Indiquez une adresse e-mail complète, comme nom@exemple.fr.'); setBusy(true); setProblem(''); const no = await askCode(email); setBusy(false); if (no) setProblem(no); else if (stay.current) go('login', 'code'); };
  return <><Head place={place} title="Mot de passe oublié" /><Body place={place} className="end"><Form yes="Recevoir un code" ready={!!email.trim()} busy={busy} problem={problem} send={() => void send()}>
    <p className="mut">Indiquez l’adresse de votre compte. Nous vous enverrons un code pour choisir un nouveau mot de passe.</p><Mail value={email} set={(v) => { setEmail(v); draft.email = v; setProblem(''); }} focus={!email} />
  </Form><div style={{ padding: '14px 4px 0' }}><Captcha /></div></Body></>;
}
function Renew({ place }: { place: Place }) {
  const { cloud: c } = useApp(), [code, setCode] = useState(''), [word, setWord] = useState(''), [phone, setPhone] = useState<string | null>(null), [lost, setLost] = useState(false), [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), stay = useStay();
  useKept('code');
  const edit = (f: (v: string) => void) => (v: string) => { f(v); setProblem(''); };
  const send = async () => {
    const short = tooShort(word); if (short) return setProblem(short.problem);
    setBusy(true); setProblem('');
    try {
      const r = await mana.resetPassword(draft.email.trim(), code, word, phone ?? undefined);
      if (r.ok) { say('Votre mot de passe est changé, et vous êtes connecté.'); return stay.current ? signedIn() : undefined; }
      if ('code' in r) setPhone(''); setProblem(r.problem);
    } catch { setProblem(OOPS); }
    setBusy(false);
  };
  const again = async () => { setBusy(true); setProblem(''); const no = await askCode(draft.email); setBusy(false); if (no) setProblem(no); else { setCode(''); setPhone(null); say('Un nouveau code vient de partir. L’ancien ne sert plus.'); } };
  return <><Head place={place} title="Nouveau mot de passe" /><Body place={place} className="end"><Form yes="Changer le mot de passe" ready={code.length === MAIL_CODE && !!word && (phone === null || phone.length === 6)} busy={busy} problem={problem} send={() => void send()}>
    <p className="mut">Si un compte existe pour <Who />, un code à {MAIL_CODE} chiffres vient de lui être envoyé. Regardez aussi dans les courriers indésirables.</p>
    <input type="text" autoComplete="username" value={draft.email} readOnly hidden />
    <PhoneCode label="Code reçu par e-mail" size={MAIL_CODE} value={code} set={edit(setCode)} focus={!code} /><Secret label="Nouveau mot de passe" fill="new-password" value={word} set={edit(setWord)} hint={`Au moins ${PASSWORD_MIN} caractères. Vos autres appareils devront se reconnecter.`} />
    {phone !== null && <div><p role="status" style={{ marginBottom: 10 }}>Ce compte est protégé par la double authentification. Il faut aussi le code de votre téléphone.</p><PhoneCode label="Code de la double authentification" value={phone} set={edit(setPhone)} focus /><button type="button" className="link tall" aria-expanded={lost} onClick={() => setLost(!lost)}>J’ai perdu mon téléphone</button>{lost && <p className="mut small">Le mot de passe ne peut pas être changé sans ce code. Écrivez-nous dans « Support technique », avec l’adresse de votre compte. Après avoir vérifié qu’il est bien à vous, nous retirerons la double authentification. {c.feedback && <Out to={() => go('feedback')}>Écrire au support</Out>}</p>}</div>}
  </Form><div style={{ display: 'grid', padding: '14px 4px 0' }}><Alt busy={busy} go={() => void again()}>Renvoyer un code</Alt></div></Body></>;
}
