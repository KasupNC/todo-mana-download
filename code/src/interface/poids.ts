/** Le poids d'un fichier, en toutes lettres. */
import { numberText } from '../langues/langue';

export const MB = 1024 * 1024;
export const megas = (n: number) => numberText(n / MB, { maximumFractionDigits: 1 }) + ' Mo';
/** Ce qui reste, sans jamais arrondir au-dessus : « 900 Ko » quand un fichier de 1 Mo n'entre plus. */
export const spare = (n: number) => (n < MB ? Math.floor(Math.max(0, n) / 1024) + ' Ko' : megas(Math.floor((n * 10) / MB) / 10 * MB));
export const weight = (n: number) => (n < MB ? (n > 0 ? Math.max(1, Math.round(n / 1024)) : 0) + ' Ko' : megas(n));
