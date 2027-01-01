/**
 * Fabrique l'installateur Windows dans sortie/.
 *   npm run installateur              version publique, mises à jour lues dans todo-mana-download
 *   npm run installateur -- --essai   version d'essai, mises à jour lues dans un dépôt privé (src/windows/essai.ts, prive/essai.json)
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { ESSAI } from './essai.mjs';
import { identity } from '../src/coeur/identite.ts';
import { isPublic, publicNotes, shownVersion } from '../src/coeur/versions.ts';

const essai = process.argv.includes('--essai'), shown = shownVersion(JSON.parse(fs.readFileSync('package.json', 'utf8')).version), four = [...shown.split('.'), 0, 0].slice(0, 4).join('.');
const stop = (why) => { console.error(why); process.exit(1); };
const run = (...args) => { const { status } = spawnSync(process.execPath, args, { stdio: 'inherit' }); if (status !== 0) process.exit(status ?? 1); };
if (!essai && !isPublic(shown)) stop(`La ${shown} est un numéro d’essai : ajoutez « -- --essai », ou choisissez un numéro public comme 0.4.3.`);
if (essai && !/^[\w.-]+\/[\w.-]+$/.test(ESSAI.depot)) stop('Une version d’essai cherche ses mises à jour dans un dépôt privé : indiquez-le dans prive/essai.json (voir scripts/essai.mjs). Pour seulement essayer l’application : npm start.');
fs.rmSync('sortie', { recursive: true, force: true }); // jamais deux installateurs côte à côte : on pourrait publier le mauvais
run('scripts/build.mjs', 'win32-x64', ...(essai ? [] : ['--public']));
if (!essai) {
  // Rien de l'essai ne doit partir chez le public : ni le projet Supabase de test, ni son PowerSync, ni les notes des versions d'essai.
  const secrets = [...Object.values(ESSAI.cloud).filter(Boolean).map((x) => x.replace(/^https:\/\//, '')), '0.4.1.5'];
  const files = fs.readdirSync('dist', { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && /\.(cjs|js|html|css|txt)$/.test(f.name)).map((f) => `${f.parentPath}/${f.name}`);
  for (const f of files) for (const word of secrets) if (fs.readFileSync(f, 'utf8').includes(word)) stop(`« ${word} » est encore dans ${f} : cette version ne peut pas être publiée.`);
  const notes = publicNotes(fs.readFileSync('NOTES-DE-VERSION.md', 'utf8'));
  if (!notes.includes(`## ${shown} (`) || /À compléter/.test(notes)) stop(`Complétez les notes de la ${shown} dans NOTES-DE-VERSION.md.`);
  fs.writeFileSync('dist/notes-publiques.md', notes);
}
// La version d'essai s'installe à côté de la version publique : son nom, son numéro, son logo. Les valeurs publiques sont dans electron-builder.yml.
const t = identity(true), aside = {
  appId: t.id, productName: t.name, 'extraMetadata.productName': t.name, 'extraMetadata.name': t.short, 'nsis.shortcutName': t.name, 'nsis.uninstallDisplayName': t.name,
  'win.icon': 'images/essai/logo.ico', 'nsis.installerIcon': 'images/essai/logo.ico', 'nsis.uninstallerIcon': 'images/essai/logo.ico', 'nsis.installerSidebar': 'images/essai/installateur.bmp', 'nsis.uninstallerSidebar': 'images/essai/installateur.bmp',
};
const set = {
  buildVersion: four, 'extraMetadata.shortVersionWindows': four, // ce que Windows montre dans « Propriétés »
  // Public : toujours le même nom. electron-updater cherche l'ancien .blockmap à la même adresse, en changeant seulement le numéro technique de l'étiquette.
  'nsis.artifactName': `Todo-Mana-Installation${essai ? `-${shown}-essai` : ''}.\${ext}`,
  ...(essai ? { 'publish.owner': ESSAI.depot.split('/')[0], 'publish.repo': ESSAI.depot.split('/')[1], 'publish.private': 'true', ...aside } : { 'releaseInfo.releaseNotesFile': 'dist/notes-publiques.md' }),
};
run('node_modules/electron-builder/cli.js', '--win', '--publish', 'never', ...Object.entries(set).map(([k, v]) => `-c.${k}=${v}`));
console.log(`Installateur ${essai ? 'D’ESSAI' : 'public'} ${shown} prêt dans sortie/`);
