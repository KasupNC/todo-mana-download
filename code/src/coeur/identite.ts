/**
 * Nom, numéros et logo de l'application. La version d'essai a les siens (2026-12-27) : elle s'installe à côté de la version publique et ne partage rien avec elle.
 * Ne rien changer à « Todo Mana » : c'est ce qui permet aux versions publiques de se remplacer et de garder les données.
 */
export interface Identity {
  /** Aussi le nom du programme, de son dossier et de celui des données (%APPDATA%). */
  name: string;
  /** Nom court, pour le dossier des mises à jour. */ short: string;
  id: string;
  /** Windows passe par ce numéro pour rendre les clics sur les notifications. Le même que dans installateur/installateur.nsh. */ toast: string;
  logo: { sheet: string; fold: string; mark: string };
}
export const identity = (trial: boolean): Identity => (trial
  ? { name: 'Todo Mana Essai', short: 'todo-mana-essai', id: 'com.todomana.app.essai', toast: '{A3F1D7B4-2E58-4C96-8B07-51E9C4D26F30}', logo: { sheet: '#8F6BF2', fold: '#5B3BC4', mark: '#FFFFFF' } }
  : { name: 'Todo Mana', short: 'todo-mana', id: 'com.todomana.app', toast: '{6B0E3C52-6D0C-4B0B-9A3D-7C1D5F2E8A41}', logo: { sheet: '#FFD94A', fold: '#D9A900', mark: '#1E1A36' } });
/** L'application en cours. Hors d'elle, dans les scripts, « __ESSAI__ » n'existe pas. */
export const TRIAL = typeof __ESSAI__ !== 'undefined' && __ESSAI__, ME = identity(TRIAL);
