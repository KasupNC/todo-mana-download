/** Le tutoriel en images du téléphone : les mêmes sujets que sur Windows, avec les gestes du doigt. Montré à la première ouverture à qui répond oui, et rouvert depuis le manuel. */
import { useEffect, useState } from 'react';
import type { Settings } from '../coeur/settings';
import { tie } from '../interface/icons';
import { useApp } from '../interface/store';
import { lang } from '../langues/langue';
import { back, setGuard, useLook, type Place } from './nav';
import { I } from './parts';

interface Step { id: string; title: string; acts: [text: string, picture: string][]; more: string }
export const steps = ({ useNotes, usePins }: Settings): Step[] => [
  { id: 'taches', title: 'Créer une tâche', acts: [['Touchez « Ajouter une tâche », en bas de la page.', 'La case « Ajouter une tâche », en bas de l’écran'], ['Écrivez-la, puis touchez « Ajouter ».', '« Acheter du pain » en train de s’écrire, et le bouton « Ajouter »'], ['Quand la tâche est faite, cochez sa case.', 'Une tâche cochée']], more: 'Touchez une tâche pour lui donner un rappel, une échéance ou des étapes. Appuyez longtemps dessus pour la déplacer, ou pour ouvrir son menu.' },
  { id: 'listes', title: 'Créer une liste', acts: [['Ouvrez « Listes », puis touchez « Liste », sous vos listes.', 'Le bouton « Liste »'], ['Écrivez son nom, puis touchez « Créer la liste ».', 'Le nom « Cuisine » en train de s’écrire'], ['Touchez les trois points à droite de son nom, puis « Personnaliser » : choisissez sa couleur et son émoji.', 'Le menu d’une liste']], more: 'Une liste réunit les tâches d’un même sujet : les courses, un projet, un voyage.' },
  { id: 'groupes', title: 'Ranger vos listes dans un groupe', acts: [['Dans « Listes », touchez « Groupe ».', 'Le bouton « Groupe »'], ['Écrivez son nom, puis touchez « Créer le groupe ».', 'Le nom « Maison » en train de s’écrire'], ['Dans le menu d’une liste, touchez « Ranger dans un groupe ».', '« Ranger dans un groupe », dans le menu d’une liste']], more: 'Touchez le nom du groupe pour cacher ou montrer ses listes.' },
  ...(useNotes ? [{ id: 'notes', title: 'Écrire une note', acts: [['Touchez « Notes », en bas de l’écran.', '« Notes », dans la barre du bas'], ['Touchez « + », en haut à droite.', 'Le bouton « + » de la page « Notes »'], ['Écrivez le titre, puis touchez « Entrée » pour passer au texte.', 'Une note : son titre, puis son texte']], more: 'Tout s’enregistre pendant que vous écrivez.' } satisfies Step] : []),
  ...(usePins ? [{ id: 'pense-betes', title: 'Créer un pense-bête', acts: [['Touchez « Pense-bêtes », en bas de l’écran.', '« Pense-bêtes », dans la barre du bas'], ['Touchez « + », en haut à droite, puis écrivez sur le papier.', 'Le bouton « + » de la page « Pense-bêtes »'], ['Touchez la maison pour le poser sur l’écran d’accueil de votre téléphone.', 'Un pense-bête jaune et son bouton']], more: 'Un pense-bête peut aussi montrer une liste, une tâche ou une note.' } satisfies Step] : []),
  { id: 'sauvegarde', title: 'Sauvegarder vos données', acts: [['Dans « Options », ouvrez « Sauvegarder ».', 'La ligne « Sauvegarder » de la page « Options »'], ['Sous « Sauvegarde automatique », touchez « Fréquence », puis choisissez tous les jours ou toutes les semaines.', 'Le choix « Tous les jours »'], ['Vos copies sont dans « Téléchargements ». Touchez « Dossier » pour en choisir un autre.', 'Le dossier des copies']], more: 'Pour retrouver vos données, sur ce téléphone ou sur un autre, utilisez « Restaurer un fichier » sur la même page.' },
];
/** Faites par scripts/images-tutoriel-android.mjs. */
const IMAGES = import.meta.glob<string>(['./images/tuto-*.webp', './images/*/tuto-*.webp'], { eager: true, query: '?url', import: 'default' });

/** « first » : la première ouverture. « leave » : revenir à la question, avec le bouton « Retour » du téléphone. */
export function Tour({ first, close, leave }: { first?: boolean; close: () => void; leave: (() => void) | null }) {
  const { settings } = useApp(), { dark } = useLook(), all = steps(settings), [at, setAt] = useState(0), s = all[at]!, tone = dark ? 'sombre' : 'clair', last = at === all.length - 1;
  useEffect(() => { setGuard(at ? () => setAt(at - 1) : leave); return () => setGuard(null); }, [at]);
  return (
    <div className="tour">
      <header className="head"><button type="button" className="ib" aria-label="Retour" onClick={() => (at ? setAt(at - 1) : (leave ?? close)())}><I n="back" /></button><div><h1 style={{ fontSize: 24 }}>{s.title}</h1><p role="status">Étape {at + 1} sur {all.length}</p></div></header>
      <main key={s.id} className="scr"><ol>{s.acts.map(([text, picture], i) => <li key={text}><p><i>{i + 1}</i><span>{tie(text)}</span></p><img src={IMAGES[`./images/${lang() === 'fr' ? '' : lang() + '/'}tuto-${s.id}-${i + 1}-${tone}.webp`]} alt={picture} /></li>)}</ol><p className="mut">{tie(s.more)}</p></main>
      <div className="foot">{!last && <button type="button" className="btn alt" onClick={close}>{first ? 'Passer' : 'Fermer'}</button>}<button type="button" className="btn grow" onClick={() => (last ? close() : setAt(at + 1))}>{last ? 'Terminer' : 'Suivant'}</button></div>
    </div>
  );
}
export function TourPage({ place }: { place: Place }) { return <Tour key={place.n} close={() => { setGuard(null); back(); }} leave={null} />; }
