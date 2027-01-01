/**
 * Dépose une version d'essai d'Android là où les téléphones la cherchent : Todo-Mana-essai.apk, et essai.json qui la décrit.
 *   node scripts/depot-essai.mjs <fichier.apk signé> <dossier « android » du dépôt privé des essais>
 * Le numéro vient de NOTES-ANDROID.md et de android/fabrication.txt, comme dans Gradle. Il doit être plus grand que celui déjà déposé : Android refuserait les autres.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { readVersions } from '../src/coeur/versions.ts';

const [apk, dir] = process.argv.slice(2), notes = fs.readFileSync('NOTES-ANDROID.md', 'utf8'), version = /^## (\S+)/m.exec(notes)[1], [a, b, c = 0, d = 0] = version.split('.').map(Number), made = Number(fs.readFileSync('android/fabrication.txt', 'utf8').split(' ')[0]);
const code = (a * 100 + b) * 1_000_000 + c * 100_000 + d * 1000 + made, out = path.join(dir, 'essai.json'), bytes = fs.readFileSync(apk);
const old = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')).code : 0;
if (code <= old) { console.error(`Le numéro ${code} n'est pas plus grand que celui déjà déposé, ${old}. Augmentez android/fabrication.txt.`); process.exit(1); }
// Les dix dernières versions suffisent : la personne voit seulement celles qu'elle n'a pas.
const last = (l) => readVersions(notes, l).slice(0, 10);
fs.copyFileSync(apk, path.join(dir, 'Todo-Mana-essai.apk'));
fs.writeFileSync(out, JSON.stringify({ version, code, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), notes: { fr: last('fr'), en: last('en'), es: last('es') } }, null, 1) + '\n');
console.log(version, code, bytes.length);
