/** Vrai dans la version d'essai, en développement et dans les essais. Faux seulement dans l'installateur public. Remplacé à la fabrication par scripts/build.mjs et vite.config.mts. */
declare const __ESSAI__: boolean;
/** Le serveur des versions d'essai, vide si « prive/essai.json » manque. Voir scripts/essai.mjs. */
declare const __CLOUD_ESSAI__: { url: string; key: string; powersync: string };
