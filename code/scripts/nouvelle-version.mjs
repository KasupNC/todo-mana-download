/**
 * Prépare une nouvelle version : node scripts/nouvelle-version.mjs 0.4.1.2
 * Change le numéro partout et ajoute une section à remplir en haut de NOTES-DE-VERSION.md.
 * Règle : 0.4.1.1 → 0.4.1.2 pour chaque version d'essai, 0.4.1.12 → 0.4.2 quand les essais sont validés, 0.4.2 → 0.5 pour une grande étape, 1.0 : à décider le moment venu. La 0.4.2 est la première version publique.
 */
import fs from 'node:fs';
import { compareVersions, shownVersion, technicalVersion } from '../src/coeur/versions.ts';
const next = process.argv[2] ?? '', stop = (m) => { console.error(m); process.exit(1); };
let technical = ''; try { technical = technicalVersion(next); } catch (e) { stop(e.message); }
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')), lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8')), now = shownVersion(pkg.version);
if (compareVersions(next, now) <= 0) stop(`La nouvelle version doit dépasser ${now}, sinon les utilisateurs ne la recevront pas.`);
// Date du jour à Nouméa, comme pour les autres versions.
const day = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Pacific/Noumea', dateStyle: 'short' }).format(new Date());
const notes = fs.readFileSync('NOTES-DE-VERSION.md', 'utf8'), at = notes.indexOf('\n## ') + 1;
fs.writeFileSync('NOTES-DE-VERSION.md', `${notes.slice(0, at)}## ${next} (${day})\n\n### Nouveautés\n- À compléter\n  en: À compléter\n  es: À compléter\n\n### Corrections\n- À compléter\n  en: À compléter\n  es: À compléter\n\n${notes.slice(at)}`);
pkg.version = lock.version = lock.packages[''].version = technical;
fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n'); fs.writeFileSync('package-lock.json', JSON.stringify(lock, null, 2) + '\n');
console.log(`Version ${next} prête (numéro technique ${technical}). Complétez NOTES-DE-VERSION.md, puis lancez « npm run installateur -- --essai ».`);
