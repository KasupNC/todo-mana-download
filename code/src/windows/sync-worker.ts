/** Processus à part qui lit et écrit la copie locale du cloud (cloud.db), pour ne jamais ralentir les fenêtres. */
import { startPowerSyncWorker } from '@powersync/node/worker.js';
import Database from 'better-sqlite3-multiple-ciphers';
import path from 'node:path';
import { workerData } from 'node:worker_threads';
import { baseKey } from './chiffre';

// Ce fichier est dans dist/natif, à côté des deux composants natifs : le script de construction les y place.
const nativeBinding = path.join(__dirname, 'better_sqlite3.node');
// La clé se donne dès l'ouverture : PowerSync lit déjà la base avant « initializeConnection », conseillé par sa documentation.
const { key } = (workerData ?? {}) as { key?: Uint8Array | null };
class Local extends Database { constructor(file: string, options: object) { super(file, { ...options, nativeBinding }); if (key) this.pragma(`key=${baseKey(Buffer.from(key))}`); } }
startPowerSyncWorker({
  extensionPath: () => path.join(__dirname, process.platform === 'win32' ? 'powersync.dll' : process.platform === 'darwin' ? 'powersync.dylib' : 'powersync.so'),
  loadBetterSqlite3: () => Promise.resolve(Local as never),
});
