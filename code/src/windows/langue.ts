/**
 * La langue de Todo Mana, à charger avant tout le reste : beaucoup de textes sont prêts dès le chargement des autres fichiers. En changer demande donc de relancer l'application.
 * Elle est dans le fichier « langue » du dossier des données, lisible avant le code. L'installateur l'écrit quand la personne la choisit ; sinon, au premier lancement, c'est celle de Windows, ou l'anglais.
 * Une personne qui avait Todo Mana avant ce choix (0.4.7 ou plus ancienne) garde le français.
 */
import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { ME } from '../coeur/identite';
import { langOf, localeFor, type Lang } from '../langues/langue';

app.setName(ME.name);
const data = app.getPath('userData'), file = path.join(data, 'langue');
const read = (f: string): Lang | null => { try { return langOf(fs.readFileSync(f, 'utf8').trim()); } catch { return null; } };
const preferred = app.getPreferredSystemLanguages();
const first = (): Lang => ['todomana.db', 'cloud.db', 'cle-des-donnees.json'].some((f) => fs.existsSync(path.join(data, f))) ? 'fr'
  : preferred.map((p) => langOf(p)).find((l) => l !== null) ?? 'en';
export function keepLang(l: Lang): void { fs.mkdirSync(data, { recursive: true }); fs.writeFileSync(file, l); }

const kept = read(file), lang = kept ?? first();
// Gardée tout de suite : plus tard, les données existeront, et la règle ci-dessus rendrait le français.
if (!kept) try { keepLang(lang); } catch { /* « start » dira que le dossier ne s'ouvre pas */ }
export const LOCALE = localeFor(lang, preferred);
(globalThis as { langue?: string }).langue = LOCALE;
app.commandLine.appendSwitch('lang', LOCALE);
