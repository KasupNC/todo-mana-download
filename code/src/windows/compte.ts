/** Ce que Windows apporte au compte et à la synchronisation (src/coeur/nuage.ts) : la session chiffrée, les fichiers, la copie du cloud et le navigateur. */
import type { Schema } from '@powersync/common';
import { PowerSyncDatabase } from '@powersync/node';
import { shell } from 'electron';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { SILENCE, type Ask } from '../coeur/envoi';
import { Cloud, type CloudHost } from '../coeur/nuage';
import { natif } from './base';
import { ZONE } from './files';
import type { Key } from './chiffre';
import type { Db } from './db';
import type { Files } from './files';
import { Vault } from './session';

const STEP = 64 * 1024;
const ask: Ask = (method, url, headers, body, signal, sent) => new Promise((ok, no) => {
  const q = (url.startsWith('https:') ? https : http).request(url, { method, headers: { ...headers, 'content-length': String(body?.length ?? 0) }, signal }, (r) => { r.resume(); r.on('error', no); r.on('end', () => ok({ status: r.statusCode ?? 0, header: (name) => String(r.headers[name] ?? '') })); });
  q.on('error', no); q.setTimeout(SILENCE, () => q.destroy(new Error('silence')));
  if (!body) { q.end(); return; }
  let at = 0;
  const next = (): void => { if (at >= body.length) { q.end(); return; } const part = body.subarray(at, at + STEP); q.write(part, (e) => { if (e) return; at += part.length; sent?.(at); next(); }); };
  next();
});

export interface WindowsHost extends Pick<CloudHost, 'config' | 'version' | 'state' | 'applyRemote' | 'commit' | 'safety' | 'changed' | 'verify'> { folder: string; packaged: boolean; readonly db: Db; readonly files: Files; /** Chiffre aussi la session et la copie du cloud. */ key: Key | null }
export class WindowsCloud extends Cloud {
  constructor(h: WindowsHost) {
    super({
      config: h.config, version: h.version, system: 'windows', deviceName: os.hostname().trim() || 'PC Windows', vault: new Vault(h.folder, h.packaged, h.key),
      // Un chiffrement remplace la base et les fichiers en cours de route : on les redemande à chaque fois.
      get db() { return h.db; },
      files: { has: (f) => h.files.has(f), size: async (f) => h.files.read(f).length, read: async (f, from, to) => new Uint8Array(h.files.read(f).subarray(from, to)), put: (f, bytes) => h.files.put(f, bytes, ZONE.FROM_NET) },
      store: {
        open: (schema: Schema) => new PowerSyncDatabase({ schema, database: { dbFilename: 'cloud.db', dbLocation: h.folder, readWorkerCount: 1, openWorker: (_url, options) => new Worker(natif('sync-worker.cjs'), { ...options, workerData: { key: h.key } }) } }),
        drop: async () => { for (const f of ['cloud.db', 'cloud.db-wal', 'cloud.db-shm', 'cloud.db-journal']) await fs.promises.rm(path.join(h.folder, f), { force: true, maxRetries: 5, retryDelay: 100 }); },
      },
      ask, browse: (url) => shell.openExternal(url),
      state: h.state, applyRemote: h.applyRemote, commit: h.commit, safety: h.safety, changed: h.changed, verify: h.verify,
    });
  }
}
