/** Support technique : écrire à l'équipe, puis lire ses réponses. Les règles sont dans src/coeur/support.ts. */
import { clock, dateText, fr } from '../langues/langue';
import { useEffect, useRef, useState } from 'react';
import { canStore } from '../coeur/cloud';
import { isoMinute } from '../coeur/dates';
import { newId, type Op } from '../coeur/schema';
import { choiceName, readNotices, readTalk, SUPPORT_MONTHS, SUPPORT_STATES, supportNews, talks, type Talk } from '../coeur/support';
import { Icon, Logo } from './icons';
import { Page } from './Pages';
import { ask, current, mana, run, say, useApp } from './store';

const KINDS = [['idee', 'Une amélioration', 'Une nouveauté ou un changement que vous aimeriez voir.', 'Par exemple : pouvoir trier mes listes par couleur.'], ['souci', 'Un problème', 'Quelque chose ne marche pas comme prévu.', 'Dites ce que vous faisiez et ce qui s’est passé.'], ['question', 'Une question', 'Un point de l’application n’est pas clair.', 'Que cherchez-vous à faire ?'], ['avis', 'Un avis', 'Ce qui vous plaît ou vous plaît moins.', 'Dites ce que vous pensez de Todo Mana.']] as const;
/** Ces choix s'enregistrent et s'envoient en français : l'équipe les lit ainsi, quelle que soit la langue de la personne. */
const CLOUD_PART = fr('Compte et sauvegarde en ligne'), PARTS = [fr('Toute l’application'), fr('Tâches et listes'), fr('Notes'), fr('Pense-bêtes'), fr('Rappels'), fr('Sauvegarde'), CLOUD_PART, fr('Apparence'), fr('Autre')];
const LONG = 2000, BLANK = { kind: 'idee', part: PARTS[0]!, device: 'Windows', importance: fr('Utile'), message: '', email: '' };
const dayOf = (iso: string, year = true) => dateText(new Date(iso), { day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) });
const at = (iso: string) => `${dayOf(iso)} à ${clock(isoMinute(new Date(iso)).slice(11))}`;

export function SupportPage({ sel, pick }: { /** L'échange ouvert. */ sel: string | null; pick: (id: string | null) => void }) {
  const { state, cloud } = useApp(), list = talks(state), fresh = supportNews(state), news = fresh.replies + fresh.notices;
  const [tab, setTab] = useState<'new' | 'list'>(sel || news || !cloud.feedback ? 'list' : 'new');
  useEffect(() => mana.lookSupport(), []);
  useEffect(() => { if (sel) setTab('list'); }, [sel]);
  // Un avis est lu dès que la liste s'affiche.
  useEffect(() => { if (tab === 'list' && fresh.notices) run(readNotices(current())); }, [tab, fresh.notices]);
  const tag = !news ? '' : fresh.notices ? (news > 1 ? `${news} nouveaux` : '1 avis') : news > 1 ? `${news} réponses` : '1 réponse';
  return (
    <Page title="">
      <div><h1>Support technique</h1><p className="mut" style={{ marginTop: 6, fontSize: 16 }}>Écrivez-nous, puis lisez la réponse ici.</p></div>
      {cloud.feedback && <div className="seg" role="group" aria-label="Partie de la page" style={{ marginBottom: -6 }}><button type="button" aria-pressed={tab === 'new'} onClick={() => { setTab('new'); pick(null); }}>Nouveau message</button><button type="button" aria-pressed={tab === 'list'} onClick={() => setTab('list')}>Vos messages{tag && <span className="tag new">{tag}</span>}</button></div>}
      {tab === 'new' ? <Form sent={(id) => { setTab('list'); pick(id); }} />
        : <div className="talks">{list.map((t) => (t.bare ? <Notice key={t.id} t={t} /> : <Exchange key={t.id} t={t} open={sel === t.id} toggle={() => pick(sel === t.id ? null : t.id)} />))}
          <p className="mut" style={{ marginTop: 4, fontSize: 14 }}>{!list.length ? 'Aucun message pour le moment.' : `${canStore(cloud) ? 'Avec votre compte, vous retrouvez ces messages sur vos appareils.' : 'Ces messages s’affichent seulement sur ce PC. Une sauvegarde complète les garde aussi.'} Chaque échange est effacé ${SUPPORT_MONTHS} mois après son dernier message. Pour le faire supprimer avant, écrivez-nous.`}</p></div>}
    </Page>
  );
}

/** Le captcha travaille sans se montrer : la personne en est prévenue, là où elle envoie (2026-12-30). */
const Informations = () => <div className="infos" role="note"><Icon n="info" size={22} /><div className="grow"><strong>Informations</strong><span className="mut">Quand vous envoyez un message, un captcha est validé automatiquement en arrière-plan par Cloudflare, pour écarter les robots. Vous n’avez rien à faire. En cas de doute seulement, une petite fenêtre vous demande de cocher une case.</span></div></div>;

function Form({ sent }: { sent: (id: string) => void }) {
  const { cloud } = useApp(), [f, setF] = useState(BLANK), [err, setErr] = useState<{ msg?: string; mail?: string }>({});
  const set = (x: Partial<typeof BLANK>) => { setF({ ...f, ...x }); setErr({}); };
  const send = () => {
    const e: typeof err = {}, message = f.message.trim(), email = f.email.trim(), id = newId();
    if (!message) e.msg = 'Écrivez votre message avant de l’envoyer.';
    if (email && !/^\S+@\S+\.\S+$/.test(email)) e.mail = 'Indiquez une adresse e-mail complète, comme nom@exemple.fr.';
    if (e.msg || e.mail) { setErr(e); document.getElementById(e.msg ? 'fbmsg' : 'fbmail')?.focus(); return; }
    run([{ table: 'feedback', id, set: { kind: f.kind, part: f.part, device: f.device, importance: f.kind === 'idee' ? f.importance : '', message, email } }]);
    say('Votre message part maintenant. La réponse s’affichera ici.'); sent(id);
  };
  const choice = (label: string, key: 'part' | 'device' | 'importance', values: string[]) => <label style={{ display: 'block', fontSize: 14, fontWeight: 700 }}><span style={{ display: 'block', marginBottom: 8 }}>{label}</span><select className="sel" value={f[key]} onChange={(e) => set({ [key]: e.target.value })}>{values.map((v) => <option key={v} value={v}>{choiceName(v)}</option>)}</select></label>;
  return (
    <section className="sec" aria-label="Formulaire" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <fieldset><legend style={{ marginBottom: 8, fontSize: 14, fontWeight: 700 }}>Votre message concerne</legend><div className="cards">{KINDS.map(([k, n, d]) => <label key={k} className={'pick' + (f.kind === k ? ' on' : '')}><input type="radio" name="fbkind" checked={f.kind === k} onChange={() => set({ kind: k })} /><span className="grow"><b>{n}</b><small>{d}</small></span></label>)}</div></fieldset>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(180px,100%),1fr))', gap: 14 }}>{choice('Partie de l’application', 'part', PARTS.filter((p) => p !== CLOUD_PART || cloud.open))}{choice('Appareil', 'device', ['Windows', 'Android', fr('Les deux')])}{f.kind === 'idee' && choice('Importance pour vous', 'importance', [fr('Petit plus'), fr('Utile'), fr('Indispensable')])}</div>
      <div><label className="lab" htmlFor="fbmsg" style={{ marginTop: 0 }}>Votre message</label><p id="fbwarn" className="mut" style={{ margin: '-3px 0 8px', fontSize: 14 }}>N’écrivez ni mot de passe ni donnée bancaire.</p><textarea id="fbmsg" className="scr area" rows={6} maxLength={LONG} placeholder={KINDS.find((k) => k[0] === f.kind)![3]} aria-invalid={!!err.msg} aria-describedby="fbwarn" value={f.message} onChange={(e) => set({ message: e.target.value })} style={{ minHeight: 132, ...(err.msg ? { borderColor: 'var(--bad)' } : {}) }} />
        <div className="row" style={{ marginTop: 6, gap: 16, fontSize: 14 }}><span role="alert" className="grow late">{err.msg}</span><span className="mut" style={{ fontSize: 13 }}>{f.message.length} sur 2 000</span></div></div>
      <div><label className="lab" htmlFor="fbmail" style={{ marginTop: 0 }}>Votre adresse e-mail <span className="mut" style={{ fontWeight: 500 }}>(facultative)</span></label><input id="fbmail" type="email" className="field" placeholder="nom@exemple.fr" aria-invalid={!!err.mail} aria-describedby="fbmailp" value={f.email} onChange={(e) => set({ email: e.target.value })} style={{ maxWidth: 380, background: 'var(--side)' }} /><p id="fbmailp" className="mut" style={{ marginTop: 6, fontSize: 14 }}>La réponse s’affiche dans « Vos messages ». L’adresse sert si un e-mail est plus pratique.</p>{err.mail && <p role="alert" className="late" style={{ marginTop: 6, fontSize: 14 }}>{err.mail}</p>}</div>
      <Informations />
      <div className="wrap" style={{ alignItems: 'center', gap: '10px 16px' }}><button type="button" className="btn big" onClick={send}>Envoyer</button><span className="mut" style={{ flex: '1 1 220px', fontSize: 14 }}>Vos tâches, vos notes et vos pense-bêtes ne sont pas joints au message.</span></div>
    </section>
  );
}

/** Un échange supprimé par l'administrateur reste lisible ici, jusqu'à ce que la personne supprime sa copie. */
const dropCopy = (id: string): Op[] => [...Object.values(current().feedback_replies).filter((r) => r.message_id === id).map((r): Op => ({ table: 'feedback_replies', id: r.id, set: null })), { table: 'feedback', id, set: { cleared: true, seen: true, message: '', email: '' } }];
function Exchange({ t, open, toggle }: { t: Talk; open: boolean; toggle: () => void }) {
  const { state, cloud } = useApp(), [draft, setDraft] = useState<string | null>(null), box = useRef<HTMLElement>(null), last = t.lines.at(-1)!;
  // Ouvert et sous les yeux de la personne, l'échange est lu ; derrière une autre fenêtre, il attend son retour.
  useEffect(() => {
    if (!open || t.state !== 'nouvelle') return;
    const seen = () => { if (document.hasFocus()) run(readTalk(current(), t.id)); };
    seen(); window.addEventListener('focus', seen); return () => window.removeEventListener('focus', seen);
  }, [open, t.state, t.id]);
  useEffect(() => { if (open) box.current?.scrollIntoView({ block: 'nearest' }); else setDraft(null); }, [open]);
  const more = () => {
    const text = draft?.trim();
    if (!text) return;
    const op: Op = { table: 'feedback_replies', id: newId(), set: { message_id: t.id, author: 'moi', text, at: new Date().toISOString(), read: true } };
    run([op]); setDraft(null); say('Votre message part maintenant. La réponse s’affichera ici.');
  };
  return (
    <section ref={box} className={'talk' + (t.removed ? ' kept' : '')} data-talk={t.id}>
      {t.removed && <div className="gone" role="status"><Icon n="trash" size={22} /><div className="grow"><strong>Votre message du {dayOf(t.from, false)} a été supprimé par Todo Mana.</strong><span className="mut">Vous pouvez encore lire votre copie ici, ou la supprimer.</span></div><button type="button" className="btn line" onClick={() => ask({ title: 'Supprimer votre copie ?', name: t.lines[0]!.text, text: 'Cet échange ne pourra plus être lu.', yes: 'Supprimer', act: () => { run(dropCopy(t.id)); say('Copie supprimée'); } })}>Supprimer ma copie</button></div>}
      <h2><button type="button" aria-expanded={open} onClick={toggle}><span className="grow"><span className="cut" style={{ display: 'block' }}>{t.lines[0]!.text}</span><span className="mut">{t.about}  ·  {dayOf(t.last)}</span></span>{!t.removed && <span className={'state' + (t.state === 'nouvelle' ? ' new' : '')}>{SUPPORT_STATES[t.state]}</span>}<Icon n={open ? 'up' : 'down'} size={18} w={2.2} /></button></h2>
      {open && <div className="in">
        {t.lines.map((l) => <article key={l.id} className={l.mine ? 'mine' : 'team'}><header>{!l.mine && <Logo size={18} />}<strong>{l.mine ? 'Vous' : 'Todo Mana'}</strong><span>{at(l.at)}</span></header><p>{l.text}</p></article>)}
        {t.state === 'attente' && !t.removed && <p className="mut" style={{ fontSize: 14 }}>{cloud.check ? 'Ce message attend une vérification avant de partir.' : cloud.feedback ? 'Ce message partira dès que la connexion à Internet le permettra.' : 'Ce message est gardé sur ce PC.'}</p>}
        {t.state === 'attente' && !t.removed && cloud.check && <button type="button" className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => mana.lookSupport(true)}>Vérifier et envoyer</button>}
        {!last.mine && !t.removed && draft === null && (state.feedback[t.id]?.key || cloud.email) && <button type="button" className="btn line" style={{ alignSelf: 'flex-start' }} onClick={() => setDraft('')}>Écrire à nouveau</button>}
        {draft !== null && <div><textarea className="scr area" autoFocus rows={3} maxLength={LONG} aria-label="Votre message" placeholder="Votre message" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setDraft(null); } }} /><div style={{ marginTop: 10 }}><Informations /></div><div className="row" style={{ gap: 8, marginTop: 10 }}><button type="button" className="btn big" disabled={!draft.trim()} onClick={more}>Envoyer</button><button type="button" className="btn big line" style={{ borderColor: 'transparent' }} onClick={() => setDraft(null)}>Annuler</button></div></div>}
      </div>}
    </section>
  );
}

/** Seul l'administrateur supprime un échange. Cet appareil ne l'avait pas reçu : la personne en est avertie, puis retire l'avis elle-même. */
function Notice({ t }: { t: Talk }) {
  const hide = () => { run([{ table: 'feedback', id: t.id, set: { cleared: true, seen: true } }]); say('Avis supprimé'); };
  return <section className="gone" role="status"><Icon n="trash" size={22} /><div className="grow"><strong>Votre message du {dayOf(t.from, false)} a été supprimé par Todo Mana.</strong><span className="mut">{t.about}</span></div><button type="button" className="btn line" onClick={hide}>Supprimer cet avis</button></section>;
}
