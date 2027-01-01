/**
 * Construit l'application dans dist/ : interface (vite), programme principal et pont (esbuild), images, licences des bibliothèques.
 *   npm run build -- [système] [--public]
 * « --public » : la version publique, sans l'adresse du serveur d'essai (__ESSAI__ est faux).
 */
import { build as bundle } from 'esbuild';
import fs from 'node:fs';
import { build } from 'vite';
import { publicNotes } from '../src/coeur/versions.ts';
import { canal } from './essai.mjs';
import { esbuildPlugin, vitePlugin } from './langues.mjs';
import { licences } from './licences.mjs';

const publique = process.argv.includes('--public'), wanted = process.argv.slice(2).find((a) => !a.startsWith('--')), define = canal(publique);

// Les bibliothèques de synchronisation sont écrites pour les modules ES : on leur rend l'adresse du fichier qu'elles demandent.
const url = { define: { ...define, 'import.meta.url': 'fileUrl' }, banner: { js: "const fileUrl = require('node:url').pathToFileURL(__filename).href;" } };
// Composants natifs (SQLite, avec le chiffrement, et PowerSync), rangés hors de l'archive de l'application : Windows ne sait pas les charger autrement.
const target = wanted ?? `${process.platform}-${process.arch}`;
const native = { 'win32-x64': ['powersync_x64.dll', 'powersync.dll'], 'linux-x64': ['libpowersync_x64.linux.so', 'powersync.so'], 'darwin-arm64': ['libpowersync_aarch64.macos.dylib', 'powersync.dylib'] }[target];
if (!native) throw new Error(`Aucun composant natif prévu pour ${target}`);
fs.rmSync('dist', { recursive: true, force: true }); // sinon, les composants d'un autre système resteraient dans l'installateur
// « minifySyntax » retire les branches mortes : l'adresse du serveur d'essai ne doit pas rester dans la version publique.
const common = { bundle: true, platform: 'node', format: 'cjs', target: 'node24', external: ['electron'], alias: { 'better-sqlite3': 'better-sqlite3-multiple-ciphers' }, legalComments: 'none', minifySyntax: true, metafile: true, plugins: [esbuildPlugin()] };
/** Tous les fichiers entrés dans l'application, pour citer les bibliothèques d'où ils viennent. */
const used = new Set();
const watch = { name: 'bibliotheques', generateBundle() { for (const id of this.getModuleIds()) used.add(id); } };
/** La version publique ne raconte pas les versions d'essai. */
const notes = { name: 'notes-publiques', enforce: 'pre', load: (id) => (publique && id.endsWith('NOTES-DE-VERSION.md?raw') ? `export default ${JSON.stringify(publicNotes(fs.readFileSync('NOTES-DE-VERSION.md', 'utf8')))}` : null) };
const [, ...made] = await Promise.all([
  build({ logLevel: 'warn', define, plugins: [notes, watch, vitePlugin()] }),
  bundle({ ...common, ...url, entryPoints: ['src/windows/main.ts'], outfile: 'dist/main.cjs' }),
  bundle({ ...common, ...url, entryPoints: ['src/windows/sync-worker.ts'], outfile: 'dist/natif/sync-worker.cjs' }),
  bundle({ ...common, define, entryPoints: ['src/windows/preload.ts'], outfile: 'dist/preload.cjs' }),
]);
for (const { metafile } of made) for (const id of Object.keys(metafile.inputs)) used.add(id);
fs.cpSync('images', 'dist/images', { recursive: true });
// Le logo de la version d'essai a sa couleur : les mêmes fichiers, rangés dans « essai ».
if (!publique) fs.cpSync('dist/images/essai', 'dist/images', { recursive: true });
fs.rmSync('dist/images/essai', { recursive: true });
fs.copyFileSync(`node_modules/better-sqlite3-multiple-ciphers/prebuilds/${target}.node`, 'dist/natif/better_sqlite3.node');
fs.copyFileSync(`node_modules/@powersync/node/lib/${native[0]}`, `dist/natif/${native[1]}`);

fs.writeFileSync('dist/LICENCES.txt', licences(used, 'Todo Mana utilise ces bibliothèques libres. Les licences d’Electron et de Chromium sont dans deux fichiers à part.'));
