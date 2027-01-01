// L'horloge du programme avance de quatre jours, pour les tests.
const Real = Date, ahead = 4 * 86400000;
globalThis.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + ahead); } static now() { return Real.now() + ahead; } };
