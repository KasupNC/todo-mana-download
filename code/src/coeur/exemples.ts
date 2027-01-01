/**
 * Exemples proposés après le tutoriel de la première ouverture (2026-12-27) : deux groupes de listes, leurs tâches, deux notes et deux pense-bêtes.
 * Rien n'est ajouté sans l'accord de la personne. Tout se modifie et se supprime comme le reste.
 */
import { PAPER } from './colors';
import { addDays, onDays, weekday } from './dates';
import { firstPosition, lastPosition, sorted, type Op, type State } from './schema';

interface Task { title: string; /** Échéance, en jours à partir d'aujourd'hui. */ due?: number; repeat?: string; star?: boolean; day?: boolean; steps?: string[]; note?: string }
interface List { id: string; name: string; emoji: string; color: string; tasks: Task[] }
/** « rent » : jours jusqu'au premier du mois qui vient ; « friday » : jusqu'au prochain vendredi. */
const groups = (rent: number, friday: number): { id: string; name: string; lists: List[] }[] => [
  { id: 'personnel', name: 'Personnel', lists: [
    { id: 'courses', name: 'Courses', emoji: '🛒', color: 'menthe', tasks: [{ title: 'Pain' }, { title: 'Lait et œufs' }, { title: 'Fruits et légumes' }, { title: 'Lessive' }] },
    { id: 'rendez-vous', name: 'Rendez-vous', emoji: '📅', color: 'ciel', tasks: [{ title: 'Aller chez le dentiste', due: 7, note: 'Prendre la carte de santé.' }, { title: 'Réserver le contrôle de la voiture', due: 14 }] },
    { id: 'paiement', name: 'Paiement', emoji: '💰', color: 'jaune', tasks: [{ title: 'Payer le loyer', due: rent, repeat: 'mois', star: true }, { title: 'Payer la facture d’électricité', due: rent + 4, repeat: 'mois' }, { title: 'Payer le forfait du téléphone', due: rent + 9, repeat: 'mois' }, { title: 'Payer l’assurance de la maison', due: rent + 14, repeat: 'an' }] },
    { id: 'hobbies', name: 'Hobbies', emoji: '🎨', color: 'lilas', tasks: [{ title: 'Finir le livre commencé' }, { title: 'Préparer la sortie en vélo', steps: ['Gonfler les pneus', 'Remplir les gourdes', 'Regarder la météo'] }, { title: 'Essayer une nouvelle recette' }] },
    { id: 'enfants', name: 'Enfants', emoji: '👪', color: 'corail', tasks: [{ title: 'Signer le carnet de correspondance', day: true }, { title: 'Inscription à l’activité du mercredi', due: 10 }, { title: 'Acheter les fournitures', steps: ['Cahiers', 'Crayons de couleur', 'Colle'] }] },
  ] },
  { id: 'professionnel', name: 'Professionnel', lists: [
    { id: 'reunions', name: 'Réunions', emoji: '💬', color: 'ciel', tasks: [{ title: 'Préparer la réunion d’équipe', due: 2, steps: ['Écrire l’ordre du jour', 'Réserver la salle', 'Envoyer l’invitation'] }, { title: 'Envoyer le compte rendu', due: 3 }, { title: 'Faire le point de la semaine', due: friday, repeat: onDays([5]) }] },
    { id: 'projets', name: 'Projets', emoji: '🎯', color: 'lilas', tasks: [{ title: 'Terminer la présentation', due: 4, star: true, steps: ['Relire les chiffres', 'Choisir les images', 'Répéter une fois'] }, { title: 'Demander un devis', due: 6 }, { title: 'Relancer un client' }] },
    { id: 'administratif', name: 'Administratif', emoji: '📁', color: 'jaune', tasks: [{ title: 'Répondre aux e-mails en attente', day: true }, { title: 'Envoyer la note de frais', due: 8 }, { title: 'Poser les prochains congés' }] },
  ] },
];
const NOTES = [
  { id: 'cadeaux', title: 'Idées de cadeaux', body: 'Un livre de cuisine\nUne plante pour le salon\nDes places de concert' },
  { id: 'reunion', title: 'Notes de réunion', body: 'Points à aborder :\n- le planning du mois\n- les tâches de chacun\n- la date de la prochaine réunion\n\nDécisions :' },
];
const PINS = [
  { id: 'oublier', kind: 'text', ref: null, title: 'À ne pas oublier', text: 'Arroser les plantes le mercredi\nSortir les poubelles le jeudi soir', color: PAPER.jaune! },
  { id: 'courses', kind: 'list', ref: 'exemple-courses', title: '', text: '', color: PAPER.menthe! },
];

/**
 * Les identifiants sont fixes : deux appareils du même compte qui ont chacun les exemples n'en gardent qu'un exemplaire. Le compte sépare déjà les personnes.
 * Leur date est ancienne, pour la même raison : si le compte connaît déjà un exemple, coché ou modifié, c'est sa version qui reste.
 * « notes », « pins » : les fonctions allumées. Les pense-bêtes ne sont pas posés sur le bureau.
 */
const OLD = '2026-01-01T00:00:00.000Z';
export function examples(s: State, today: string, { notes = true, pins = true } = {}): Op[] {
  const ops: Op[] = [], id = (x: string) => 'exemple-' + x, day = Number(today.slice(8)), last = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)).getUTCDate();
  let g = lastPosition(Object.values(s.list_groups)), l = lastPosition(Object.values(s.lists)), t = lastPosition(Object.values(s.tasks));
  for (const group of groups(last - day + 1, (12 - weekday(today)) % 7 || 7)) {
    ops.push({ table: 'list_groups', id: id(group.id), set: { name: group.name, open: true, position: g++ } });
    for (const list of group.lists) {
      ops.push({ table: 'lists', id: id(list.id), set: { name: list.name, emoji: list.emoji, color: list.color, group_id: id(group.id), position: l++ } });
      list.tasks.forEach((x, i) => {
        const task = id(`${list.id}-${i + 1}`);
        ops.push({ table: 'tasks', id: task, set: { list_id: id(list.id), title: x.title, position: t++, due: x.due === undefined ? null : addDays(today, x.due), repeat: x.repeat ?? null, star: !!x.star, my_day: x.day ? today : null, note: x.note ?? '' } });
        x.steps?.forEach((text, n) => ops.push({ table: 'steps', id: `${task}-${n + 1}`, set: { task_id: task, text, position: n + 1 } }));
      });
    }
  }
  const top = firstPosition(sorted(s.notes)), p = lastPosition(Object.values(s.pins));
  if (notes) NOTES.forEach((n, i) => ops.push({ table: 'notes', id: id('note-' + n.id), set: { title: n.title, body: n.body, position: top + i / NOTES.length } }));
  if (pins) PINS.forEach((n, i) => { const { id: k, ...set } = n; ops.push({ table: 'pins', id: id('pense-bete-' + k), set: { ...set, position: p + i } }, { table: 'pin_windows', id: id('pense-bete-' + k), set: { x: null, y: null, w: 262, h: 260, shown: false, top: true } }); });
  return ops.map((o): Op => (o.table === 'pin_windows' || !o.set ? o : { ...o, set: { ...o.set, created_at: OLD, updated_at: OLD } } as Op));
}
