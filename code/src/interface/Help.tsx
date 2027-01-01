/** « Aide : les icônes », dernier chapitre du manuel : toutes les icônes et ce qu'elles font. */
import type { CloudStatus } from '../coeur/cloud';
import type { Settings } from '../coeur/settings';
import { filesShut } from './compte';
import { Icon, type IconName } from './icons';

/** Les fonctions éteintes dans Paramètres, ou absentes de cette version, n'y sont pas expliquées. */
const help = ({ useCalendar, useNotes, usePins }: Settings, { open, feedback, don }: CloudStatus, net: boolean): [string, ([IconName, string, string] | false)[]][] => [
  ['Menu de gauche', [
    ['board', 'Tableau de bord', `Les pages du menu, vos listes${useNotes ? ' et vos notes' : ''} sur une seule page.`], ['day', 'Ma journée', 'Les tâches choisies pour aujourd’hui.'], ['star', 'Important', 'Les tâches marquées d’une étoile.'], ['plan', 'Planifié', 'Les tâches qui ont une échéance.'],
    ['all', 'Toutes', 'Toutes les tâches à faire, liste par liste.'], ['done', 'Effectuées', 'Les tâches terminées.'], ['inbox', 'Tâches', 'Les tâches qui n’ont pas de liste à elles.'],
    useCalendar && ['cal', 'Calendrier', 'Les tâches planifiées, avec leur durée, par jour, par semaine ou par mois.'], useNotes && ['note', 'Notes', 'Vos textes plus longs.'], usePins && ['pin', 'Pense-bêtes', 'Les petits papiers posés sur le bureau.'], ['trash', 'Corbeille', 'Ce que vous avez supprimé, pendant 30 jours.'], ['group', 'Nouveau groupe', 'Range plusieurs listes ensemble.'], ['search', 'Rechercher', useNotes ? 'Cherche dans les tâches, leurs étapes et les notes.' : 'Cherche dans les tâches et leurs étapes.'],
    ['lock', 'Verrouiller Todo Mana', 'Apparaît sur vos initiales quand la souris est dessus, si vous avez choisi un code.'], ['dots', 'Renommer', 'Le nom de la liste ou du groupe se modifie sur place.'], ['mouse', 'Clic droit sur une liste', 'Personnaliser la liste, la mettre au tableau de bord ou la supprimer.']]],
  ['Menu Options', [
    ['set', 'Paramètres', 'Thème, couleurs, langue, fonctionnalités, suppressions, sécurité et mises à jour.'], ['save', 'Sauvegarder', 'Enregistre ou restaure un fichier.'], open && ['cloud', 'Gestion du compte', 'Ce qui est gardé en ligne, vos appareils et votre mot de passe.'], !!don && ['heart', 'Faire un don', 'Soutenir Todo Mana, si vous le voulez.'],
    feedback && ['feed', 'Support technique', 'Écrire au support et lire ses réponses.'], ['book', 'Manuel d’utilisation', 'La page que vous lisez.'], ['news', 'Release Notes', 'Les nouveautés de chaque version.']]],
  ['Tâches et listes', [
    ['plus', 'Ajouter', `Crée une tâche, une liste${useNotes ? ', une note' : ''}${usePins ? ', un pense-bête' : ''}.`], ['send', 'Ajouter la tâche', 'Enregistre la tâche que vous venez d’écrire, comme la touche Entrée.'], ['pencil', 'Renommer la tâche', 'Change le nom de la tâche. Un double-clic sur son nom le fait aussi.'], ['bell', 'Rappel', 'La notification revient tant que vous ne cliquez pas sur « Arrêter ».'], ['clip', 'Joindre un fichier', net ? 'Demande où garder le fichier.' : 'Garde une copie d’un fichier avec la tâche, sur ce PC.'],
    net && ['pc', 'Sur ce PC', 'Le fichier reste sur cet ordinateur.'], net && ['cloud', 'En ligne', 'Le fichier se retrouve sur vos autres appareils.'],
    ['print', 'Imprimer', 'Imprime la page ouverte.'], ['pdf', 'Enregistrer en PDF', 'En fait un fichier à garder ou à envoyer.'], useCalendar && ['swap', 'Outlook et Google Agenda', 'Exporte vos tâches planifiées, ou importe un calendrier.'],
    ['trash', 'Supprimer', 'Demande une confirmation, selon vos Paramètres.'], ['mods', 'Modules', 'Ajoute ou retire un module du tableau de bord.'], ['palette', 'Personnaliser', 'Nom, couleur, émoji et fond d’écran de la liste.'],
    ['close', 'Fermer ou retirer', 'Ferme un panneau, ou enlève un rappel, une échéance, un fichier.']]],
  ['Pense-bêtes', !usePins ? [] : [
    ['deskOn', 'Poser sur le bureau', 'Affiche le pense-bête sur le bureau Windows.'], ['deskOff', 'Retirer du bureau', 'Le cache, sans le supprimer.'], ['drop', 'Changer la couleur', 'Ouvre la palette de couleurs.'],
    ['top', 'Garder au premier plan', 'Le pense-bête reste au-dessus des autres fenêtres.']]],
  ['Compte et appareils', !open ? [] : [
    ['synced', 'Synchronisé', 'Vos données sont à jour dans votre espace cloud.'], ['waiting', 'En attente', 'Un échange est en cours, ou attend le retour d’Internet.'], ['halted', 'Synchronisation arrêtée', 'Ouvrez « Gestion du compte » pour savoir pourquoi.'],
    ['pc', 'Ordinateur', 'Un PC Windows relié à votre compte.'], ['tel', 'Téléphone', 'Un téléphone Android relié à votre compte.'], ['pencil', 'Renommer', 'Change le nom d’un appareil.'], ['off', 'Déconnecter', 'Retire un appareil de votre compte, ou tous les autres d’un coup.'], ['key', 'Clé de licence', 'Ajoute de la place en ligne à votre compte.']]],
];

export type IconGroup = readonly [string, [IconName, string, string][]];
export const helpIcons = (s: Settings, c: CloudStatus): IconGroup[] => help(s, c, c.open && !filesShut(c)).map(([title, items]) => [title, items.filter((x) => x !== false)] as const).filter(([, items]) => items.length);
export function IconHelp({ groups }: { groups: IconGroup[] }) {
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>{groups.map(([title, items]) => <section key={title}><h3 style={{ marginBottom: 8, fontSize: 16 }}>{title}</h3><div className="helps">{items.map(([n, name, what]) => <div key={n}><span className="hi" aria-hidden="true"><Icon n={n} w={n === 'dots' ? 3.4 : n === 'plus' || n === 'close' ? 2.2 : 1.8} /></span><span className="grow"><strong>{name}</strong><span className="mut">{what}</span></span></div>)}</div></section>)}</div>;
}
