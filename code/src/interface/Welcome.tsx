/** Première ouverture : une question ouvre le tutoriel en images, puis deux autres proposent des exemples (2026-12-27 et 28). Le tutoriel se rouvre depuis le manuel. */
import { useState } from 'react';
import { examples } from '../coeur/exemples';
import type { Settings } from '../coeur/settings';
import { lang } from '../langues/langue';
import { Dialog } from './Dialog';
import { tie } from './icons';
import { current, runWithUndo, save, useApp } from './store';
import { useDark } from './theme';

/** Trois gestes par étape : le texte, puis ce que montre son image. */
interface Step { id: string; title: string; acts: [text: string, picture: string][]; more: string }
const steps = ({ useNotes, usePins }: Settings): Step[] => [
  { id: 'taches', title: 'Créer une tâche', acts: [['Dans le menu, ouvrez « Tâches » ou une de vos listes.', '« Tâches », dans le menu de gauche'], ['Écrivez en bas de la page, puis appuyez sur Entrée.', 'La case « Ajouter une tâche », avec « Acheter du pain »'], ['Quand la tâche est faite, cochez sa case.', 'Une tâche cochée']], more: 'Cliquez sur une tâche pour lui donner un rappel, une échéance ou des étapes.' },
  { id: 'listes', title: 'Créer une liste', acts: [['Cliquez sur « Liste », en bas du menu.', 'Le bouton « Liste »'], ['Écrivez son nom, puis appuyez sur Entrée.', 'Le nom « Cuisine » en train de s’écrire'], ['Clic droit sur la liste, puis « Personnalisation » : choisissez sa couleur et son émoji.', 'Le menu du clic droit sur une liste']], more: 'Une liste réunit les tâches d’un même sujet : les courses, un projet, un voyage.' },
  { id: 'groupes', title: 'Ranger vos listes dans un groupe', acts: [['Cliquez sur « Groupe », en bas du menu.', 'Le bouton « Groupe »'], ['Écrivez son nom, puis appuyez sur Entrée.', 'Le nom « Maison » en train de s’écrire'], ['Avec la souris, glissez vos listes sur le nom du groupe.', 'La liste « Jardin » glissée vers le groupe « Maison »']], more: 'Un clic sur le nom du groupe cache ou montre ses listes.' },
  ...(useNotes ? [{ id: 'notes', title: 'Écrire une note', acts: [['Dans le menu, ouvrez « Notes ».', '« Notes », dans le menu de gauche'], ['Cliquez sur « + », en haut à droite.', 'Le bouton « + » de la page « Notes »'], ['Écrivez le titre, puis appuyez sur Entrée pour passer au texte.', 'Une note : son titre, puis son texte']], more: 'Tout s’enregistre pendant que vous écrivez.' } satisfies Step] : []),
  ...(usePins ? [{ id: 'pense-betes', title: 'Créer un pense-bête', acts: [['Dans le menu, ouvrez « Pense-bêtes ».', '« Pense-bêtes », dans le menu de gauche'], ['Cliquez sur « + ». Le papier se pose aussi sur le bureau de Windows.', 'Le bouton « + » de la page « Pense-bêtes »'], ['Écrivez sur le papier. Le bouton en bas à gauche le retire du bureau, ou l’y remet.', 'Un pense-bête jaune et son bouton']], more: 'Un pense-bête peut aussi montrer une liste, une tâche ou une note.' } satisfies Step] : []),
  { id: 'sauvegarde', title: 'Sauvegarder vos données', acts: [['En bas du menu, ouvrez « Sauvegarder ».', 'Le bouton « Sauvegarder », en bas du menu'], ['Sous « Sauvegarde automatique », choisissez tous les jours ou toutes les semaines.', 'Le choix « Tous les jours »'], ['Changez le dossier si vous préférez un autre disque ou une clé USB.', 'Le dossier des copies et son bouton « Changer »']], more: 'Pour retrouver vos données, sur ce PC ou sur un autre, utilisez « Restaurer un fichier » sur la même page.' },
];
/** Faites par scripts/images-tutoriel.mjs, dans chaque langue. */
const IMAGES = import.meta.glob<string>(['./images/tutoriel-*.webp', './images/*/tutoriel-*.webp'], { eager: true, query: '?url', import: 'default' });

/** « first » : la première ouverture, avec un mot d'accueil. */
export function Tour({ first, close }: { first?: boolean; close: () => void }) {
  const { settings } = useApp(), dark = useDark(), all = steps(settings), [at, setAt] = useState(first ? -1 : 0), s = all[at], tone = dark ? 'sombre' : 'clair';
  const skip = <button type="button" className="btn line" onClick={close}>{first ? 'Passer le tutoriel' : 'Fermer'}</button>;
  if (!s) return (
    <Dialog title="Voulez-vous voir le tutoriel ?">
      <p style={{ marginTop: 8, lineHeight: 1.5 }}>Bienvenue dans Todo Mana. Un court tutoriel en images vous montre comment créer vos tâches, vos listes, vos groupes, vos notes et vos pense-bêtes, puis comment les sauvegarder, en {['quatre', 'cinq', 'six'][all.length - 4]} étapes.</p>
      <p className="mut" style={{ marginTop: 8, fontSize: 14 }}>Vous le retrouverez aussi plus tard dans « Manuel d’utilisation ».</p>
      <div className="wrap acts" style={{ marginTop: 18 }}><button type="button" className="btn line" onClick={close}>Non</button><button type="button" className="btn" autoFocus onClick={() => setAt(0)}>Oui</button></div>
    </Dialog>
  );
  const last = at === all.length - 1;
  return (
    <Dialog title={s.title} close={close} big>
      <div className="tour">
        <ol key={s.id}>{s.acts.map(([text, picture], i) => <li key={text}><img src={IMAGES[`./images/${lang() === 'fr' ? '' : lang() + '/'}tutoriel-${s.id}-${i + 1}-${tone}.webp`]} alt={picture} width={264} height={220} /><span><i>{i + 1}</i>{tie(text)}</span></li>)}</ol>
        <p className="mut">{tie(s.more)}</p>
        <div className="wrap acts">{skip}<span className="grow mut" role="status" style={{ alignSelf: 'center', textAlign: 'center', fontSize: 14, whiteSpace: 'nowrap' }}>Étape {at + 1} sur {all.length}</span>
          <button type="button" className="btn line" disabled={at === 0} onClick={() => setAt(at - 1)}>Précédent</button><button type="button" className="btn" autoFocus onClick={() => (last ? close() : setAt(at + 1))}>{last ? 'Terminer' : 'Suivant'}</button></div>
      </div>
    </Dialog>
  );
}

/** Les exemples ne s'ajoutent qu'après deux « oui ». Un « non » laisse l'application vide. */
export function Questions({ go }: { go: (v: string) => void }) {
  const { settings: o, today } = useApp(), [daily, setDaily] = useState(false), end = () => save('welcome', '');
  const extra = [o.useNotes && 'deux notes', o.usePins && 'deux pense-bêtes'].filter(Boolean).join(' et ');
  const add = () => { end(); go('board'); runWithUndo(examples(current(), today, { notes: o.useNotes, pins: o.usePins }), 'Exemples ajoutés. Modifiez-les ou supprimez-les comme vous voulez.'); };
  return daily ? (
    <Dialog key="2" title="Souhaitez-vous gérer votre vie quotidienne ?">
      <p style={{ marginTop: 8, lineHeight: 1.5 }}>Todo Mana peut ajouter des exemples pour vous aider à commencer : des listes de tâches « Personnel » et « Professionnel »{extra && `, avec ${extra}`}.</p>
      <p className="mut" style={{ marginTop: 8, fontSize: 14 }}>Vous pourrez tout modifier ou supprimer. Si vous répondez non, l’application reste vide.</p>
      <div className="wrap acts" style={{ marginTop: 18 }}><button type="button" className="btn line" onClick={end}>Non</button><button type="button" className="btn" autoFocus onClick={add}>Oui, ajouter les exemples</button></div>
    </Dialog>
  ) : (
    <Dialog key="1" title="Est-ce votre première utilisation ?">
      <p style={{ marginTop: 8, lineHeight: 1.5 }}>Répondez non si vous avez déjà des données à retrouver, dans une sauvegarde ou sur un autre appareil.</p>
      <div className="wrap acts" style={{ marginTop: 18 }}><button type="button" className="btn line" onClick={end}>Non</button><button type="button" className="btn" autoFocus onClick={() => setDaily(true)}>Oui</button></div>
    </Dialog>
  );
}
