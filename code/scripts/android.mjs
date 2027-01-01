/**
 * Prépare ce que l'application Android emporte, dans dist-android/assets :
 *   public/       l'interface du téléphone (src/mobile), fabriquée par vite ;
 *   schema.json   les tables de src/coeur/schema.ts, lues par android/…/Donnees.kt.
 * Ensuite, Gradle fabrique le fichier .apk. Voir android/LISEZMOI.md.
 *   node scripts/android.mjs [--public] [--apk] [--imiter]
 * « --public » : la version publique, sans l'adresse du serveur d'essai (__ESSAI__ est faux). « --apk » : lance aussi Gradle. « --imiter » : pour les essais des écrans, un serveur imité.
 */
import react from '@vitejs/plugin-react';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { build } from 'vite';
import { SCHEMA } from '../src/coeur/schema.ts';
import { publicNotes } from '../src/coeur/versions.ts';
import { canal } from './essai.mjs';
import { vitePlugin } from './langues.mjs';
import { licences } from './licences.mjs';

const publique = process.argv.includes('--public'), out = 'dist-android/assets';
fs.rmSync('dist-android', { recursive: true, force: true });
/** Tous les fichiers entrés dans l'application, pour citer les bibliothèques d'où ils viennent. */
const used = new Set(['node_modules/@capacitor/android/package.json']);
const watch = { name: 'bibliotheques', generateBundle() { for (const id of this.getModuleIds()) used.add(id); } };
const notes = { name: 'notes-publiques', enforce: 'pre', load: (id) => (publique && id.endsWith('NOTES-ANDROID.md?raw') ? `export default ${JSON.stringify(publicNotes(fs.readFileSync('NOTES-ANDROID.md', 'utf8')))}` : null) };
/** Les guillemets français ne se séparent pas de leur texte, même sur un écran étroit. */
const stick = (v) => v.replaceAll('« ', '«\u00a0').replaceAll(' »', '\u00a0»');
const quotes = { name: 'guillemets', enforce: 'pre', transform: (code, id) => (/src\/(mobile|interface|coeur)\/.*\.tsx?$|NOTES-ANDROID/.test(id) ? { code: stick(code), map: null } : null) };
await build({
  configFile: false, root: 'src/mobile', base: './', logLevel: 'warn', define: canal(publique, process.argv.includes('--imiter')), plugins: [react(), notes, vitePlugin({ phone: true, key: stick }), quotes, watch], worker: { format: 'es', plugins: () => [watch] },
  // « WebView » d'Android se met à jour par la boutique, même sur un vieux téléphone ; on accepte tout de même une version de quelques années.
  build: { outDir: `../../${out}/public`, emptyOutDir: true, target: 'chrome111', assetsInlineLimit: 0, modulePreload: { polyfill: false }, chunkSizeWarningLimit: 1500 },
});
fs.writeFileSync(`${out}/schema.json`, JSON.stringify(SCHEMA));
fs.writeFileSync(`${out}/public/LICENCES.txt`, licences(used, 'Todo Mana utilise ces bibliothèques libres. Celles d’Android (AndroidX, Google) sont sous licence Apache 2.0.'));
fs.writeFileSync('dist-android/canal.txt', publique ? 'publique' : 'essai'); // relu par Gradle : la version publique refuse une interface d'essai
if (process.argv.includes('--apk')) {
  // Sans clé de signature (TODO_MANA_SIGNATURE), Android refuserait une version « Release » : on fabrique alors une version « Debug », signée par la clé d'essai du poste.
  const signed = !!process.env.TODO_MANA_SIGNATURE, windows = process.platform === 'win32';
  if (!signed) console.log('TODO_MANA_SIGNATURE est absent : version « Debug », à installer seulement sur votre téléphone.');
  const r = spawnSync(windows ? 'gradlew.bat' : './gradlew', [`:app:assemble${publique ? 'Publique' : 'Essai'}${signed ? 'Release' : 'Debug'}`], { cwd: 'android', stdio: 'inherit', shell: windows });
  if (r.error) console.error(r.error.message);
  if (r.status !== 0) process.exit(r.status ?? 1);
}
