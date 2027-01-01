/** Compte et sauvegarde en ligne, gratuits : réglages publics, état montré à l'écran et messages. */
import type { FileRow } from './schema';

export interface CloudConfig {
  /** Adresse du projet Supabase ; vide : rien ne part sur Internet, pas même les messages de la personne. */
  url: string;
  /** Clé publique, faite pour être dans l'application : la base vérifie elle-même qui a le droit de quoi. */
  key: string;
  /** Adresse de l'instance PowerSync. */
  powersync: string;
  /** Page du site qui montre le captcha avant l'envoi d'un message au support. Vide : cette version ne sait pas y répondre, et le serveur accepte ses messages sans. */
  captcha?: string;
  /** Essais seulement : d'autres durées pour le repos de la connexion. */
  rest?: { after: number; every: number };
  /** Faux : comptes et synchronisation fermés. Seuls les messages de la personne partent, sans compte. */
  open?: boolean;
  /** Page des dons de Kasup.nc. Vide : rien n'en parle dans l'application. */
  don?: string;
  /** Dépôt public du code. Vide : rien n'en parle. */
  code?: string;
}
/** À remplir quand la page des dons existe sur kasup.nc : « Faire un don » apparaît alors partout. */
const DON = '';
/** À remplir le jour où le code est publié : « Voir le code » apparaît alors dans « À propos de Kasup ». */
const CODE = 'https://todomana.kasup.nc/code';
const CAPTCHA = 'https://todomana.kasup.nc/verification/';
/** Version d'essai : le serveur de « prive/essai.json », ou aucun. Version publique : le vrai projet ; son serveur dit si les inscriptions et les activations sont ouvertes. Une seule des deux adresses entre dans l'installateur. */
export const CLOUD: CloudConfig = __ESSAI__ ? {
  ...__CLOUD_ESSAI__, captcha: CAPTCHA, don: DON, code: CODE,
} : {
  url: 'https://monttkeauqikhbmdimau.supabase.co',
  key: 'sb_publishable_eAz6znqBnVdSlZ20T9_URA_5r9EQMOW',
  powersync: 'https://6b381973fe1a03f6cc89757b.powersync.journeyapps.com', captcha: CAPTCHA, open: true, don: DON, code: CODE,
};

export interface Access {
  /** La sauvegarde en ligne est activée pour ce compte, et ni suspendue ni en pause. */
  active: boolean;
  /** Heure du serveur : celle de l'appareil peut être fausse. */
  now?: string;
  /** « Sauvegarde en ligne » éteinte : tout ce qui est en ligne sera effacé à cette date. Les appareils gardent leur copie. */
  data_until?: string | null;
  /** La même chose pour les images de fond et les pièces jointes seulement. */
  files_until?: string | null;
  /** Clé de licence valable, qui donne de la place. « tail » : ses cinq derniers caractères ; « ends_at » : null pour une clé à vie ; « space » en octets. */
  license?: { tail: string; ends_at: string | null; space: number } | null;
  /** Le service est en pause pour tout le monde : rien n'est effacé. */
  paused?: boolean;
  /** Compte suspendu par l'administrateur : rien n'est effacé. */
  suspended?: boolean;
  /** Un code de secours est enregistré pour la double authentification en cours. Null ou absent : rien à proposer. */
  rescue?: boolean | null;
  /** La double authentification a été retirée avec ce code à cette date, et elle n'est pas encore remise. */
  two_step_rescued_at?: string | null;
  /** L'administrateur a retiré la double authentification à cette date, et elle n'est pas encore remise. */
  two_step_off_at?: string | null;
}
/** Un appareil relié au compte. « last » : dernier échange, en heure de cet appareil-ci, « 2026-12-24T06:12 », vide si jamais. */
export interface Device { id: string; name: string; system: 'windows' | 'android'; version: string; last: string; here: boolean }
/** « data » : « Sauvegarde en ligne ». « files » : « Fonds d'écran et pièces jointes en ligne ». */
export interface Online { data: boolean; files: boolean }
/** Ce que l'administrateur ouvre en ce moment. « data » ou « files » faux : pas de nouvelle activation, ce qui est activé continue. « space », « file_max » en octets. */
export interface Service { signup: boolean; data: boolean; files: boolean; paused: boolean; space: number; file_max: number; devices: number }
export interface CloudStatus {
  /** Comptes et sauvegarde en ligne proposés dans cette version. */
  open: boolean;
  /** Les messages de la personne peuvent partir, même si le reste est fermé. */
  feedback: boolean;
  /** Un message au support attend que la personne réponde au captcha. */
  check: boolean;
  /** Page des dons, et dépôt public du code. Vides tant qu'ils n'existent pas. */
  don: string; code: string;
  email: string;
  access: Access;
  /** Ce que la personne a activé pour tout son compte, gratuit et éteint au départ. « files » demande « data ». Null : sans compte, ou pas encore lu. */
  online: Online | null;
  /** Lu quand une page du compte s'ouvre, même sans compte. Null : pas encore de réponse. */
  service: Service | null;
  /**
   * off : sauvegarde éteinte, ou pas de compte ; first : première réunion des données ; busy : échange en cours ; ok : à jour ;
   * offline : pas de connexion, les changements partiront plus tard ; stopped : arrêt par sécurité, voir « problem » ;
   * full : le compte a déjà tous ses appareils. Celui-ci n'est pas inscrit, garde ses données et n'échange rien ; « devices » liste les autres.
   */
  sync: 'off' | 'first' | 'busy' | 'ok' | 'offline' | 'stopped' | 'full';
  /** Dernier échange réussi, en heure de l'appareil : « 2026-12-24T06:12 ». */
  last: string;
  problem: string;
  /** Double authentification du compte. Null sans compte. */
  twoStep: boolean | null;
  /** Appareils du compte, celui-ci en premier. Dernière liste connue si le serveur ne répond pas ; vide sans compte. */
  devices: Device[];
  /** Nombre d'appareils que le serveur accepte par compte. Dernière réponse connue, null s'il n'a jamais répondu : voir alors DEVICES_MAX. */
  maxDevices: number | null;
  /** Identifiant de cet appareil, connu même sans compte : la valeur de « place » d'un fichier gardé ici. */
  device: string;
  /**
   * Espace en ligne du compte, en octets exacts, tous appareils réunis. « files » sur « total » : images et fichiers joints. « text » sur « text_total » : tâches, listes, notes et pense-bêtes.
   * Relu à l'ouverture de « Gestion du compte », après l'envoi d'un fichier et tous les quarts d'heure. Null sans compte, ou tant que le serveur n'a jamais répondu.
   */
  space: { files: number; text: number; total: number; text_total: number } | null;
  /** Taille acceptée pour un fichier en ligne, en octets. Le serveur la décide ; avant sa première réponse, celle d'aujourd'hui. */
  fileMax: number;
  /** Fichiers en route vers l'espace en ligne : identifiant, et avancement de 0 à 100. Zéro : il attend son tour. */
  sending: { id: string; percent: number }[];
}
export const NO_CLOUD: CloudStatus = { open: false, feedback: false, check: false, don: '', code: '', email: '', access: { active: false }, online: null, service: null, sync: 'off', last: '', problem: '', twoStep: null, devices: [], maxDevices: null, device: '', space: null, fileMax: 1024 * 1024, sending: [] };
/** État de départ, avant la première réponse : ce que cette version propose. */
export const atStart = (c: CloudConfig): CloudStatus => ({ ...NO_CLOUD, open: !!c.url && c.open !== false, feedback: !!c.url, don: c.don ?? '', code: c.code ?? '' });
/** « confirm » : l'adresse attend d'être confirmée par le lien reçu. Recommencer la création avec le même mot de passe renvoie ce lien. */
export type CloudReply = { ok: true } | { ok: false; problem: string; confirm?: true };
/** « alone » : des données n'existent que sur cet appareil. Rien n'est encore effacé, la personne doit confirmer. */
export type SignOutReply = { ok: true } | { ok: false; problem: string; alone: number };

type Who = Pick<CloudStatus, 'email' | 'access' | 'sync' | 'online'>;
/** Vrai si « Sauvegarde en ligne » est activée et que cet appareil a sa place dans le compte. */
export const canStore = (c: Who): boolean => !!c.email && c.access.active && c.sync !== 'full';
/** Vrai si les images de fond et les pièces jointes peuvent aussi partir en ligne. */
export const canFiles = (c: Who): boolean => canStore(c) && !!c.online?.files;
/** Place encore libre pour un fichier, en octets, en comptant ceux qui attendent d'être envoyés. Les tâches et les notes sont comptées à part. */
export function left(status: Pick<CloudStatus, 'space'>, files: Record<string, Pick<FileRow, 'size' | 'place'>>): number {
  if (!status.space) return 0;
  const here = Object.values(files).reduce((n, f) => n + (f.place ? 0 : f.size), 0);
  return Math.max(0, status.space.total - Math.max(status.space.files, here));
}
/** Même limite que dans la base en ligne : au-delà, le texte reste seulement sur l'appareil. */
export const TEXT_MAX = 1_000_000;
/** 25 Mo par fichier gardé sur l'appareil, 1 Mo par fichier en ligne et par son de rappel (2027-01-02) : la même limite que l'espace « fichiers » de la base. Un fichier plus gros, mis en ligne avant, y reste. */
export const FILE_MAX = 25 * 1024 * 1024, NET_MAX = 1024 * 1024;
/** Une clé de licence bien écrite : TM- puis quatre groupes de cinq signes. Minuscules, espaces et tirets oubliés sont acceptés à la saisie. « null » : incomplète. */
export function cleanKey(typed: string): string | null {
  const k = typed.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^TM(?=.{20}$)/, '');
  return k.length === 20 ? `TM-${k.match(/.{5}/g)!.join('-')}` : null;
}
/** Même limite que dans la base en ligne. */
export const DEVICE_NAME_MAX = 60;
/** Appareils synchronisés par compte, avant la première réponse du serveur. Le serveur décide : voir « maxDevices ». */
export const DEVICES_MAX = 3;
/** Chiffres du code reçu par e-mail. */
export const MAIL_CODE = 8;
export const PASSWORD_MIN = 8;

const SAY: Record<string, string> = {
  invalid_credentials: 'Adresse e-mail ou mot de passe incorrect.',
  user_already_exists: 'Un compte existe déjà avec cette adresse. Connectez-vous.',
  email_exists: 'Un compte existe déjà avec cette adresse. Connectez-vous.',
  email_not_confirmed: 'Confirmez d’abord votre adresse avec le lien reçu par e-mail.',
  email_address_invalid: 'Cette adresse e-mail n’est pas acceptée.',
  validation_failed: 'Vérifiez l’adresse e-mail et le mot de passe.',
  weak_password: 'Ce mot de passe est trop simple. Choisissez-en un plus long.',
  over_email_send_rate_limit: 'Trop d’e-mails ont été envoyés. Réessayez dans une heure.',
  over_request_rate_limit: 'Trop d’essais. Attendez quelques minutes.',
  signup_disabled: 'Les inscriptions sont fermées pour le moment.',
  connexion: 'Votre session a expiré. Reconnectez-vous.',
  captcha: 'La vérification n’a pas abouti. Recommencez.',
  courrier_ferme: 'L’envoi d’e-mails n’est pas encore ouvert. Écrivez-nous depuis le « Support technique ».',
  sauvegarde_fermee: 'Les nouvelles activations sont fermées pour le moment. Vos données restent sur cet appareil.',
  fichiers_fermes: 'L’activation des fichiers en ligne est fermée pour le moment.',
  complet: 'Toutes les places de la sauvegarde en ligne sont prises pour le moment. Réessayez plus tard.',
  pause: 'La sauvegarde en ligne est en pause pour tout le monde. Rien n’est effacé. Réessayez plus tard.',
  sauvegarde_d_abord: 'Activez d’abord « Sauvegarde en ligne ».',
  adresse: 'Confirmez d’abord votre adresse avec le lien reçu par e-mail.',
  reconnexion: 'Votre session est trop ancienne. Recommencez.',
  mot_de_passe: 'Votre mot de passe actuel n’est pas celui-ci.',
  otp_expired: 'Ce code n’est pas le bon, ou il a expiré. Demandez-en un nouveau.',
  trop: 'Trop de demandes. Réessayez dans une heure.',
  appareil: 'Cet appareil n’est plus dans votre compte.',
  appareil_ici: 'Pour retirer cet appareil, déconnectez-vous.',
  nom: `Donnez un nom de 1 à ${DEVICE_NAME_MAX} caractères.`,
  cle_forme: 'Cette clé est incomplète. Vérifiez qu’elle est collée en entier.',
  cle_inconnue: 'Cette clé n’existe pas. Vérifiez chaque caractère.',
  cle_prise: 'Cette clé est déjà utilisée par un autre compte.',
  cle_tard: 'La date limite pour activer cette clé est dépassée.',
  cle_arretee: 'Cette clé a été désactivée.',
  cle_finie: 'Cette clé a déjà servi, et sa durée est terminée.',
  cle_inutile: 'Votre clé actuelle vous donne déjà autant de place. Celle-ci n’a pas été utilisée.',
  cle_essais: 'Trop d’essais. Attendez une heure avant de réessayer.',
  suspendu: 'Ce compte est suspendu.',
  supprime: 'Ce compte en ligne n’existe plus. Vos données restent sur cet appareil.',
  reseau: 'Pas de connexion à Internet. Réessayez plus tard.',
  same_password: 'Choisissez un mot de passe différent de l’ancien.',
  code_forme: 'Saisissez les six chiffres affichés par votre application d’authentification.',
  code_requis: 'Ce compte demande aussi le code de votre téléphone. Reconnectez-vous.',
  insufficient_aal: 'Ce compte demande aussi le code de votre téléphone. Reconnectez-vous.',
  mfa_verification_failed: 'Ce code n’est pas le bon. Attendez le suivant, puis réessayez.',
  mfa_verification_rejected: 'Ce code n’est pas le bon. Attendez le suivant, puis réessayez.',
  mfa_challenge_expired: 'Ce code a expiré. Saisissez le nouveau.',
  mfa_factor_not_found: 'La double authentification a changé sur ce compte. Reconnectez-vous.',
  mfa_totp_enroll_not_enabled: 'La double authentification n’est pas encore ouverte.',
  mfa_totp_verify_not_enabled: 'La double authentification n’est pas encore ouverte.',
  secours_forme: 'Ce code de secours est incomplet : il a seize lettres et chiffres.',
  secours_faux: 'Ce code de secours n’est pas le bon. Vérifiez chaque caractère.',
  sans_secours: 'Aucun code de secours n’est enregistré pour ce compte.',
  administrateur: 'Le compte administrateur garde sa propre protection : il n’a pas de code de secours ici.',
  sans_code: 'La double authentification a changé sur ce compte. Recommencez.',
  reauthentication_needed: 'Reconnectez-vous, puis changez votre mot de passe.',
};
export function explain(code: string | undefined): string { return SAY[code ?? ''] ?? 'Le service en ligne a répondu par une erreur. Réessayez plus tard.'; }
