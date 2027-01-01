/** Le compte en ligne, gratuit : ce qui est activé, l'état de la synchronisation, et toutes les phrases communes à Windows et à Android. */
import { clock, dateText, lang, low, many, numberText } from '../langues/langue';
import { canFiles, canStore, DEVICES_MAX, FILE_MAX, type CloudReply, type CloudStatus, type Online } from '../coeur/cloud';
import { dayLabel } from '../coeur/dates';
import type { IconName } from './icons';

export const day = (iso: string) => dateText(new Date(iso));

/** Mo par compte, Mo par fichier gardé ici ou en ligne, et jours pendant lesquels ce qui est en ligne y reste une fois éteint. */
const ROOM = 5;
export const HERE = FILE_MAX / 1048576, KEEP = 30;
/** Poids permis par fichier en ligne, en Mo : le serveur le donne. */
export const perFile = (c: CloudStatus) => numberText(c.fileMax / 1048576, { maximumFractionDigits: 1 });
/** Place pour les fichiers, en Mo. Une clé de licence peut en donner plus : le serveur le dit. */
export const roomOf = (c: CloudStatus): number => Math.round((c.space?.total ?? c.service?.space ?? ROOM * 1048576) / 1048576);
/** « Sauvegarde en ligne » est activée, même si cet appareil attend sa place. */
export const isActive = (c: CloudStatus) => !!c.email && c.access.active;
/** Nombre d'appareils synchronisés par compte. Le serveur le décide ; avant sa première réponse, celui d'aujourd'hui. */
export const maxDevices = (c: CloudStatus) => c.maxDevices ?? c.service?.devices ?? DEVICES_MAX;
/** Compte complet : cet appareil attend qu'on en déconnecte un autre. */
export const isFull = (c: CloudStatus) => isActive(c) && c.sync === 'full';
/** Compte créé, mais l'adresse attend le clic dans l'e-mail. */
export const mustConfirm = (r: CloudReply): boolean => !r.ok && !!r.confirm;

// ---------------------------------------------------------------- les deux choix

/** Le nom de chaque choix, ce qu'il fait, et la question posée avant de l'éteindre. */
export const CHOICES = {
  data: {
    name: 'Sauvegarde en ligne',
    text: (c: CloudStatus) => `Vos tâches, vos listes, vos notes et vos pense-bêtes sont gardés en ligne et se retrouvent sur vos appareils, ${maxDevices(c)} au plus.`,
    ask: 'Désactiver la sauvegarde en ligne ?', loss: `La synchronisation s’arrêtera sur tous vos appareils, et chacun gardera ses données. Ce qui est en ligne sera effacé dans ${KEEP} jours. Si vous réactivez la sauvegarde avant, vous retrouvez tout.`,
    on: 'La sauvegarde en ligne est activée.', off: 'La sauvegarde en ligne est désactivée.',
  },
  files: {
    name: 'Fonds d’écran et pièces jointes en ligne',
    text: (c: CloudStatus) => (isActive(c) ? `Vos images de fond, et les fichiers que vous choisissez de garder en ligne. ${roomOf(c)} Mo en tout, ${perFile(c)} Mo au plus par fichier.` : 'Activez d’abord « Sauvegarde en ligne ».'),
    ask: 'Désactiver les fonds d’écran et les pièces jointes en ligne ?', loss: `Vos tâches et vos notes restent synchronisées. Vos fichiers ne partiront plus en ligne, et ceux qui y sont seront effacés dans ${KEEP} jours. Gardez avant, sur cet appareil, ceux dont vous avez besoin.`,
    on: 'Les fonds d’écran et les pièces jointes en ligne sont activés.', off: 'Les fonds d’écran et les pièces jointes en ligne sont désactivés.',
  },
} satisfies Record<keyof Online, unknown>;
/** Ce choix ne peut pas être activé aujourd'hui. Ce qui vient d'être éteint se rallume toujours, avant la date d'effacement : le serveur l'accepte, même fermé ou complet. Les fichiers ne sont proposés que si le serveur les ouvre : sans réponse de lui, rien ne les annonce. */
export const isShut = (c: CloudStatus, k: keyof Online): boolean => !c.online?.[k] && !c.access[k === 'files' ? 'files_until' : 'data_until'] && (k === 'files' ? !c.service?.files : !!c.service && !c.service.data);
/** Les fichiers en ligne ne sont pas proposés. Une pièce jointe reste alors ici, sans poser de question. */
export const filesShut = (c: CloudStatus): boolean => isShut(c, 'files');
/** Ce que dit chaque choix quand le serveur ne permet pas de l'activer. */
export const SHUT: Record<keyof Online, string> = { data: 'Les nouvelles activations sont fermées pour le moment.', files: 'Pas encore ouvert. Vos images de fond et vos fichiers joints restent sur vos appareils.' };
export const FREE = 'C’est gratuit. Ces choix valent pour tous vos appareils, et vous pouvez en changer quand vous voulez.';
/** « En ligne » choisi pour un fichier, alors que ce n'est pas activé. */
export const TURN_ON = { title: 'À activer dans votre compte', text: 'Une pièce jointe en ligne vous suit sur vos autres appareils. C’est gratuit, avec un compte. Sans compte, vos fichiers restent sur cet appareil.' };
/** Ce qu'apporte un compte, avant d'en créer un. Les fichiers, seulement quand le serveur les ouvre. */
export const perks = (c: CloudStatus): string[] => ['Vos tâches et vos notes sont gardées en ligne.', `Vous les retrouvez sur ${maxDevices(c)} appareils, Windows ou Android.`, ...(c.service?.files ? [`Vos fonds d’écran et vos pièces jointes aussi, si vous le voulez : ${roomOf(c)} Mo en tout.`] : [])];
export const WITHOUT = 'Le compte est gratuit et facultatif. Sans lui, Todo Mana fonctionne de la même façon, et tout reste sur cet appareil.';
/** La clé de licence : plus de place en ligne, pour une personne ou un groupe. */
export const KEY_TEXT = 'Vous avez reçu une clé ? Elle ajoute de la place en ligne à votre compte.';
export const keyState = (c: CloudStatus): string => { const l = c.access.license; return !l ? '' : l.ends_at ? `Valable jusqu’au ${day(l.ends_at)}. Votre compte a ${roomOf(c)} Mo en ligne.` : `Valable à vie. Votre compte a ${roomOf(c)} Mo en ligne.`; };

// ---------------------------------------------------------------- l'état

/** Éteinte, avec des données encore en ligne : jusqu'à quand. */
export const eraseText = (c: CloudStatus): string => (c.email && !isActive(c) && c.access.data_until ? `Ce qui est en ligne sera effacé le ${day(c.access.data_until)}. Réactivez la sauvegarde avant pour tout retrouver.` : '');
/** La même chose pour les fichiers seulement. */
export const filesText = (c: CloudStatus): string => (isActive(c) && !canFiles(c) && c.access.files_until ? `Vos fichiers en ligne seront effacés le ${day(c.access.files_until)}. Réactivez ce choix avant pour les garder.` : '');
/** L'administrateur a mis tout le service en pause. */
export const PAUSED = 'La sauvegarde en ligne est en pause pour tout le monde. Rien n’est effacé, et vos données restent sur cet appareil. Tout repartira tout seul.';
export const SUSPENDED = 'Rien n’est effacé, et vos données restent sur cet appareil.';
export const DOWN = 'La synchronisation est indisponible pour le moment. Vos changements restent sur cet appareil et partiront quand elle reviendra. Vos autres appareils ne les reçoivent pas encore.';
export function cloudIcon(c: CloudStatus): IconName { return c.sync === 'stopped' || isFull(c) || (!c.email && c.problem) ? 'halted' : !isActive(c) ? 'cloud' : c.sync === 'ok' ? 'synced' : 'waiting'; }
/** État de la synchronisation en quelques mots. */
export function cloudLine(c: CloudStatus): string {
  if (!c.email) return c.problem ? 'Non synchronisé' : 'Sans compte';
  if (c.access.suspended) return 'Compte suspendu';
  if (c.access.paused && c.online?.data) return 'Service en pause';
  if (!c.online) return 'Compte connecté';
  if (!isActive(c)) return 'Sauvegarde en ligne désactivée';
  return { off: 'Sauvegarde en ligne activée', first: 'Première synchronisation…', busy: 'Synchronisation…', ok: 'Synchronisé', offline: 'Hors connexion', stopped: 'Synchronisation arrêtée', full: `Déjà ${maxDevices(c)} appareils` }[c.sync];
}
/** Le titre de l'état, sur « Gestion du compte » et dans « Données ». « down » : voir panne.ts. */
export function syncTitle(c: CloudStatus, down = false): string {
  if (!c.email) return c.problem ? 'Synchronisation arrêtée' : 'Sans compte';
  if (!isActive(c)) return cloudLine(c);
  return down ? 'Synchronisation indisponible' : { off: 'Sauvegarde en ligne activée', first: 'Première synchronisation', busy: 'Échange en cours', ok: 'Tout est à jour', offline: 'Hors connexion', stopped: 'Synchronisation arrêtée', full: `Votre compte a déjà ${maxDevices(c)} appareils` }[c.sync];
}
/** Ce qui va sous ce titre. */
export function syncText(c: CloudStatus, today: string, down = false): string {
  if (!c.email) return c.problem || 'Vos données restent sur cet appareil.';
  if (c.access.suspended) return SUSPENDED;
  if (c.access.paused && c.online?.data) return PAUSED;
  if (!isActive(c)) return eraseText(c) || 'Vos données restent sur cet appareil.';
  if (isFull(c)) return 'Cet appareil n’est pas synchronisé. Déconnectez-en un autre pour lui laisser la place.';
  const said = { off: '', first: 'Vos données rejoignent votre espace en ligne.', busy: '', ok: '', offline: down ? DOWN : 'Vos changements sont gardés et partiront dès le retour d’Internet.', stopped: '', full: '' }[c.sync];
  return [said, c.last && `Dernière synchronisation : ${lastText(c.last, today)}.`].filter(Boolean).join(' ');
}
/** « aujourd'hui à 09:12 ». */
export const lastText = (at: string, today: string): string => (at ? `${low(dayLabel(at.slice(0, 10), today))} à ${clock(at.slice(11))}` : 'pas encore');

// ---------------------------------------------------------------- le site

const PAGES = { confidentialite: ['/confidentialite#compte', '/en/privacy#compte', '/es/privacidad#compte'], conditions: ['/conditions#sauvegarde', '/en/terms#sauvegarde', '/es/condiciones#sauvegarde'] } as const;
export const SITE = 'todomana.kasup.nc';
export const sitePage = (p: keyof typeof PAGES): string => `https://${SITE}${PAGES[p][{ fr: 0, en: 1, es: 2 }[lang()] as 0 | 1 | 2]}`;

// ---------------------------------------------------------------- effacer

/** « Vos 128 tâches et vos 14 notes ». Vide quand il y a une seule chose, ou rien. */
const mine = (tasks: number, notes: number): string => (tasks + notes < 2 ? '' : !notes ? `Vos ${tasks} tâches` : !tasks ? `Vos ${notes} notes` : tasks > 1 && notes > 1 ? `Vos ${tasks} tâches et vos ${notes} notes` : tasks > 1 ? `Vos ${tasks} tâches et votre note` : `Votre tâche et vos ${notes} notes`);
/** Ce que l'effacement de cet appareil fait perdre, ou non. */
export function wipeText(c: CloudStatus, tasks: number, notes: number): string {
  const what = mine(tasks, notes), safe = canStore(c) && c.sync === 'ok';
  if (c.email && !isActive(c)) return (what ? `${what} seront effacées de cet appareil.` : 'Ce que contient cet appareil sera effacé.') + ' La sauvegarde en ligne est désactivée : ce qui n’est pas dans votre compte sera perdu.';
  if (!what) return safe ? 'Ce que contient cet appareil est dans votre compte et sera effacé d’ici seulement.' : 'Ce que contient cet appareil sera effacé. La synchronisation n’est pas à jour : ce qui n’est pas encore dans votre compte sera perdu.';
  return safe ? `${what} sont dans votre compte. Elles seront effacées de cet appareil seulement.` : `${what} seront effacées de cet appareil. La synchronisation n’est pas à jour : ce qui n’est pas encore dans votre compte sera perdu.`;
}
/** Un fichier encore en ligne alors que ce choix est éteint. Vide quand aucune fin n'est prévue. */
export const lastsText = (c: CloudStatus): string => { const at = c.access.files_until ?? c.access.data_until; return c.email && at ? `En ligne jusqu’au ${day(at)}` : ''; };
/** Jusqu'à quand le compte garde ce qui est en ligne, quand une fin est prévue. Vide sinon. */
export const keptUntil = (c: CloudStatus): string => (!isActive(c) && c.access.data_until ? day(c.access.data_until) : '');
/** Les fichiers gardés ici seulement, et la « Corbeille ». */
export const loseText = (files: number, bin: number): string => (files ? (many(files) ? `${files} fichiers gardés seulement ici seront perdus` : '1 fichier gardé seulement ici sera perdu') + (bin ? ', et la « Corbeille » sera vidée.' : '.') : bin ? 'La « Corbeille » sera vidée.' : '');
