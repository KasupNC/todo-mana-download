/** Support technique : les messages de la personne et nos réponses, puis un nouveau message. Mêmes règles que src/interface/Support.tsx. */
import { useEffect, useState, type FormEvent } from 'react';
import { canStore } from '../coeur/cloud';
import { isoMinute } from '../coeur/dates';
import { newId, type Op } from '../coeur/schema';
import { choiceName, readNotices, readTalk, SUPPORT_MONTHS, SUPPORT_STATES, supportNews, talks, type Talk } from '../coeur/support';
import { Logo } from '../interface/icons';
import { ask, current, mana, run, say, useApp } from '../interface/store';
import { clock, dateText, fr } from '../langues/langue';
import type { Place } from './nav';
import { Body, choose, Head, I, Line } from './parts';

const KINDS = [['idee', 'Une amélioration', 'Par exemple : pouvoir trier mes listes par couleur.'], ['souci', 'Un problème', 'Dites ce que vous faisiez et ce qui s’est passé.'], ['question', 'Une question', 'Que cherchez-vous à faire ?'], ['avis', 'Un avis', 'Dites ce que vous pensez de Todo Mana.']] as const;
/** Ces choix s'enregistrent et s'envoient en français : l'équipe les lit ainsi, quelle que soit la langue de la personne. */
const CLOUD = fr('Compte et sauvegarde en ligne'), PARTS = [fr('Toute l’application'), fr('Tâches et listes'), fr('Notes'), fr('Pense-bêtes'), fr('Rappels'), fr('Sauvegarde'), CLOUD, fr('Apparence'), fr('Autre')], WEIGHT = [fr('Petit plus'), fr('Utile'), fr('Indispensable')], LONG = 2000;
const dayOf = (iso: string, year = true) => dateText(new Date(iso), { day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) });
const at = (iso: string) => `${dayOf(iso)} à ${clock(isoMinute(new Date(iso)).slice(11))}`;
const SENT = 'Votre message part maintenant. La réponse s’affichera ici.';

export function SupportPage({ place }: { place: Place }) {
  const { state, cloud } = useApp(), list = talks(state), fresh = supportNews(state), [open, setOpen] = useState(place.id);
  useEffect(() => mana.lookSupport(), []);
  useEffect(() => { if (fresh.notices) run(readNotices(current())); }, [fresh.notices]);
  return (<>
    <Head place={place} title="Support technique" />
    <Body place={place} className="col end">
      <h2 className="h2">Vos messages</h2>
      {list.map((t) => (t.bare ? <Notice key={t.id} t={t} /> : <Exchange key={t.id} t={t} open={open === t.id} toggle={() => setOpen(open === t.id ? '' : t.id)} />))}
      <p className="mut small">{!list.length ? 'Aucun message pour le moment.' : `${canStore(cloud) ? 'Avec votre compte, vous retrouvez ces messages sur vos appareils.' : 'Ces messages s’affichent seulement sur ce téléphone. Une sauvegarde complète les garde aussi.'} Chaque échange est effacé ${SUPPORT_MONTHS} mois après son dernier message. Pour le faire supprimer avant, écrivez-nous. Votre copie reste lisible ici jusqu’à ce que vous la supprimiez.`}</p>
      {cloud.feedback && <Form open={cloud.open} sent={setOpen} />}
    </Body>
  </>);
}
function Form({ open, sent }: { open: boolean; sent: (id: string) => void }) {
  const [f, setF] = useState({ kind: 'idee', part: PARTS[0]!, importance: fr('Utile'), message: '', email: '' }), [err, setErr] = useState(''), set = (x: Partial<typeof f>) => { setF({ ...f, ...x }); setErr(''); };
  const send = (e: FormEvent) => {
    e.preventDefault(); const message = f.message.trim(), email = f.email.trim(), id = newId();
    if (!message) return setErr('Écrivez votre message avant de l’envoyer.');
    if (email && !/^\S+@\S+\.\S+$/.test(email)) return setErr('Indiquez une adresse e-mail complète, comme nom@exemple.fr.');
    run([{ table: 'feedback', id, set: { kind: f.kind, part: f.part, device: 'Android', importance: f.kind === 'idee' ? f.importance : '', message, email } }]); setF({ ...f, message: '' }); say(SENT); sent(id); document.querySelector('main.scr')?.scrollTo({ top: 0, behavior: 'smooth' });
  };
  return (
    <form onSubmit={send} style={{ display: 'grid', gap: 12 }}>
      <h2 className="h2">Nouveau message</h2>
      <div className="two" role="radiogroup" aria-label="Votre message concerne">{KINDS.map(([k, n]) => <button key={k} type="button" className="card ring" role="radio" aria-checked={f.kind === k} style={{ minHeight: 52, padding: '0 16px', fontWeight: 700 }} onClick={() => set({ kind: k })}>{n}</button>)}</div>
      <div className="card"><Line label="Partie de l’application" value={choiceName(f.part)} go={() => choose({ title: 'Partie de l’application', rows: PARTS.filter((p) => p !== CLOUD || open).map((p) => [p, choiceName(p)] as const), now: f.part, pick: (part) => set({ part }) })} />{f.kind === 'idee' && <Line label="Importance pour vous" value={choiceName(f.importance)} go={() => choose({ title: 'Importance pour vous', rows: WEIGHT.map((p) => [p, choiceName(p)] as const), now: f.importance, pick: (importance) => set({ importance }) })} />}</div>
      <label className="lab">Votre message<textarea className="fld" maxLength={LONG} placeholder={KINDS.find((k) => k[0] === f.kind)![2]} value={f.message} style={{ minHeight: 120 }} onChange={(e) => set({ message: e.target.value })} /></label>
      <p className="mut small">N’écrivez ni mot de passe ni donnée bancaire.</p>
      <label className="lab">Votre adresse e-mail <span className="mut" style={{ fontWeight: 500 }}>(facultative)</span><input type="email" className="fld" placeholder="nom@exemple.fr" autoComplete="email" value={f.email} onChange={(e) => set({ email: e.target.value })} /></label>
      {err && <p role="alert" className="late">{err}</p>}
      <div className="infos" role="note"><I n="info" size={22} /><div className="grow"><strong>Informations</strong><span className="mut">Quand vous envoyez un message, un captcha est validé automatiquement en arrière-plan par Cloudflare, pour écarter les robots. Vous n’avez rien à faire. En cas de doute seulement, une petite fenêtre vous demande de cocher une case.</span></div></div>
      <button className="btn">Envoyer</button>
      <p className="mut small">Vos tâches, vos notes et vos pense-bêtes ne sont pas joints au message.</p>
    </form>
  );
}
/** Un échange supprimé par l'administrateur reste lisible ici, jusqu'à ce que la personne supprime sa copie. */
const dropCopy = (id: string): Op[] => [...Object.values(current().feedback_replies).filter((r) => r.message_id === id).map((r): Op => ({ table: 'feedback_replies', id: r.id, set: null })), { table: 'feedback', id, set: { cleared: true, seen: true, message: '', email: '' } }];
function Exchange({ t, open, toggle }: { t: Talk; open: boolean; toggle: () => void }) {
  const { state, cloud } = useApp(), [draft, setDraft] = useState<string | null>(null), last = t.lines.at(-1)!;
  useEffect(() => { if (open && t.state === 'nouvelle') run(readTalk(current(), t.id)); if (!open) setDraft(null); }, [open, t.state, t.id]);
  const more = () => { const text = draft?.trim(); if (text) { run([{ table: 'feedback_replies', id: newId(), set: { message_id: t.id, author: 'moi', text, at: new Date().toISOString(), read: true } }]); setDraft(null); say(SENT); } };
  return (
    <section className="card talk" data-talk={t.id}>
      {t.removed && <div className="gone" role="status"><strong>Votre message du {dayOf(t.from, false)} a été supprimé par Todo Mana.</strong><p className="mut small">Vous pouvez encore lire votre copie ici, ou la supprimer.</p><button type="button" className="btn alt full" onClick={() => ask({ title: 'Supprimer votre copie ?', name: t.lines[0]!.text, text: 'Cet échange ne pourra plus être lu.', yes: 'Supprimer', act: () => { run(dropCopy(t.id)); say('Copie supprimée'); } })}>Supprimer ma copie</button></div>}
      <button type="button" aria-expanded={open} onClick={toggle}><span className="grow"><span className="cut block" style={{ fontWeight: 600 }}>{t.lines[0]!.text}</span><span className="mut small block">{t.about}  ·  {dayOf(t.last, false)}</span></span>{!t.removed && <span className={'state' + (t.state === 'nouvelle' ? ' new' : '')}>{SUPPORT_STATES[t.state]}</span>}<I n={open ? 'up' : 'down'} size={20} /></button>
      {open && <div className="in">{t.lines.map((l) => <article key={l.id} className={l.mine ? 'mine' : 'team'}><header>{!l.mine && <Logo size={18} />}<strong>{l.mine ? 'Vous' : 'Todo Mana'}</strong><span className="mut">{at(l.at)}</span></header><p>{l.text}</p></article>)}
        {t.state === 'attente' && !t.removed && <p className="mut small">{cloud.check ? 'Ce message attend une vérification avant de partir.' : cloud.feedback ? 'Ce message partira dès que la connexion à Internet le permettra.' : 'Ce message est gardé sur ce téléphone.'}</p>}
        {t.state === 'attente' && !t.removed && cloud.check && <button type="button" className="btn" onClick={() => mana.lookSupport(true)}>Vérifier et envoyer</button>}
        {!last.mine && !t.removed && draft === null && (state.feedback[t.id]?.key || cloud.email) && <button type="button" className="btn alt" onClick={() => setDraft('')}>Écrire à nouveau</button>}
        {draft !== null && <><textarea className="fld" autoFocus maxLength={LONG} aria-label="Votre message" placeholder="Votre message" value={draft} style={{ minHeight: 96 }} onChange={(e) => setDraft(e.target.value)} /><div className="two"><button type="button" className="btn alt" onClick={() => setDraft(null)}>Annuler</button><button type="button" className="btn" disabled={!draft.trim()} onClick={more}>Envoyer</button></div></>}</div>}
    </section>
  );
}
/** Seul l'administrateur supprime un échange. Ce téléphone ne l'avait pas reçu : la personne en est avertie, puis retire l'avis elle-même. */
function Notice({ t }: { t: Talk }) {
  return <section className="card pad" role="status"><strong>Votre message du {dayOf(t.from, false)} a été supprimé par Todo Mana.</strong><p className="mut small">{t.about}</p><button type="button" className="btn alt full" style={{ marginTop: 12 }} onClick={() => { run([{ table: 'feedback', id: t.id, set: { cleared: true, seen: true } }]); say('Avis supprimé'); }}>Supprimer cet avis</button></section>;
}
