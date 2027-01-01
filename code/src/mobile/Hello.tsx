/** La première ouverture : l'accueil, les rappels, le tutoriel si la personne le veut, puis les questions qui proposent des exemples (comme sur Windows, 2026-12-27 et 28). */
import { useState, type ReactNode } from 'react';
import { examples } from '../coeur/exemples';
import { ME } from '../coeur/identite';
import { WALLS } from '../coeur/walls';
import { Logo } from '../interface/icons';
import { current, runWithUndo, save, useApp } from '../interface/store';
import { go, tab } from './nav';
import { phone } from './pont';
import { steps, Tour } from './Tour';

type Step = 'start' | 'bell' | 'tour' | 'watch' | 'new' | 'daily';
export function HelloPage() {
  const { cloud, version, settings: o, today } = useApp(), [step, setStep] = useState<Step>('start'), [login, setLogin] = useState(false), end = (view = 'day') => { save('seenVersion', version); tab(view); };
  // Qui a déjà un compte retrouve ses données : ni tutoriel, ni exemples.
  const on = (known: boolean) => { if (known) { end(); go('login'); } else setStep('tour'); }, next = (known: boolean) => { setLogin(known); if (phone.state.notifications) on(known); else setStep('bell'); };
  const allow = async () => { await phone.askNotifications(); on(login); }, add = () => { end('lists'); runWithUndo(examples(current(), today, { notes: o.useNotes, pins: o.usePins }), 'Exemples ajoutés. Modifiez-les ou supprimez-les comme vous voulez.'); };
  if (step === 'watch') return <Tour first close={() => setStep('new')} leave={() => setStep('tour')} />;
  const ask = (title: string, text: string, more: string, yes: string, go: () => void, no: string, not: () => void): ReactNode => <div key={title} role="group" aria-label={title}><h2 style={{ fontSize: 20 }}>{title}</h2><p style={{ marginTop: 6 }}>{text}</p>{more && <p className="mut small" style={{ marginTop: 6 }}>{more}</p>}<button type="button" className="btn high full" style={{ marginTop: 16 }} onClick={go}>{yes}</button><button type="button" className="btn alt high full" style={{ marginTop: 10 }} onClick={not}>{no}</button></div>;
  return (
    <div className="hello" style={{ background: WALLS.find((w) => w.id === 'aube')!.url + ' center bottom / cover no-repeat' }}>
      <div><Logo size={76} /><h1>{ME.name}</h1><p>Vos tâches, vos notes et vos <span style={{ whiteSpace: 'nowrap' }}>pense-bêtes</span>, jusque sur l’écran d’accueil.</p></div>
      <main className="card">{step === 'start' ? <><button type="button" className="btn high full" onClick={() => next(false)}>{cloud.open ? 'Commencer sans compte' : 'Commencer'}</button>{cloud.open && <button type="button" className="btn alt high full" style={{ marginTop: 10 }} onClick={() => next(true)}>J’ai déjà un compte</button>}<p className="mut small" style={{ marginTop: 14, textAlign: 'center' }}>Gratuit sur ce téléphone, sans inscription.</p></>
        : step === 'bell' ? ask('Recevoir vos rappels à l’heure', 'Android demande votre accord pour afficher les notifications. Sans lui, vos rappels restent silencieux.', '', 'Autoriser les rappels', () => void allow(), 'Pas maintenant', () => on(login))
        : step === 'tour' ? ask('Voulez-vous voir le tutoriel ?', `Il montre en images comment créer vos tâches, vos listes, vos groupes, vos notes et vos pense-bêtes, en ${steps(o).length} étapes.`, 'Vous le retrouverez aussi plus tard dans « Manuel d’utilisation ».', 'Oui', () => setStep('watch'), 'Non', () => setStep('new'))
        : step === 'new' ? ask('Est-ce votre première utilisation ?', 'Répondez non si vous avez déjà des données à retrouver, dans une sauvegarde ou sur un autre appareil.', '', 'Oui', () => setStep('daily'), 'Non', () => end())
        : ask('Souhaitez-vous gérer votre vie quotidienne ?', 'Todo Mana peut ajouter des exemples pour vous aider à commencer : des listes de tâches « Personnel » et « Professionnel », avec deux notes et deux pense-bêtes.', 'Vous pourrez tout modifier ou supprimer. Si vous répondez non, l’application reste vide.', 'Oui, ajouter les exemples', add, 'Non', () => end())}</main>
    </div>
  );
}
