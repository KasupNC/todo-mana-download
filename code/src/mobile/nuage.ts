/**
 * Ce que le téléphone apporte au compte et à la synchronisation (src/coeur/nuage.ts). Chargé une fois l'écran affiché.
 * La copie du cloud est tenue par PowerSync dans la page ; les données de Todo Mana, elles, restent dans la base d'Android.
 * Rien n'est échangé quand l'application est fermée : ce qu'un widget a changé attend dans la file, et part à l'ouverture.
 */
import type { Schema } from '@powersync/common';
import { PowerSyncDatabase } from '@powersync/web';
import { CLOUD, type CloudConfig } from '../coeur/cloud';
import { isoMinute } from '../coeur/dates';
import { SILENCE, type Ask } from '../coeur/envoi';
import { writeFull } from '../coeur/formats';
import { Cloud, type CloudDb, type CloudFiles, type CloudVault } from '../coeur/nuage';
import { type Op } from '../coeur/schema';
import { readSettings } from '../coeur/settings';
import { lang } from '../langues/langue';
import { fileUrl, natif, readFile, stage } from './natif';
import { allFiles, link, phone, safeName } from './pont';

const config: CloudConfig = window.__cloud ?? CLOUD;
declare global { interface Window { /** Les essais donnent ici l'adresse de leur propre serveur. */ __cloud?: CloudConfig } }

/** Les repères sont lus une fois à l'ouverture, puis tenus ici ; chaque changement est aussi écrit dans la base d'Android, dans le même ordre. */
class Marks implements CloudDb {
  private get all(): Record<string, string> { return phone.info.marks; }
  get linked(): boolean { return !!this.all.user; }
  get(key: string): string { return this.all[key] ?? ''; }
  put(key: string, value: string): void { if (this.get(key) === value) return; if (value) this.all[key] = value; else delete this.all[key]; void natif.mark({ key, value }); }
  keys(prefix: string): string[] { return Object.keys(this.all).filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length)); }
  link(user: string): void { this.clear(); this.all.user = user; void natif.link({ user }); }
  unlink(): void { this.clear(); void natif.unlink(); }
  private clear(): void { for (const k of Object.keys(this.all)) if (/^(user|merged|refused|last)$|^file:/.test(k)) delete this.all[k]; }
  merged(ops: Op[]): void { this.all.merged = '1'; void natif.merged({ ops }); }
  outbox() { return link.outbox(); }
  outboxDone(last: number): Promise<void> { return natif.outboxDone({ last }); }
  pending(): boolean { return link.pending(); }
}
/** La session, chiffrée par une clé que le téléphone garde pour lui. */
const SESSION = ['session', 'session-code-verifier', 'session-user'];
const vault: CloudVault = {
  filled: async () => !!(await natif.secret({ name: SESSION[0]! })).value, clear: async () => { for (const name of SESSION) await natif.keepSecret({ name, value: '' }); },
  getItem: async (name) => (await natif.secret({ name })).value || null, setItem: (name, value) => natif.keepSecret({ name, value }), removeItem: (name) => natif.keepSecret({ name, value: '' }),
};
const files: CloudFiles = {
  has: async (f) => (await natif.exists({ id: f.id, name: safeName(f.name) })).ok, size: async (f) => (await blob(phone.filePath(f))).size,
  read: async (f, from, to) => (to === undefined ? new Uint8Array(await readFile(phone.filePath(f))) : new Uint8Array(await (await blob(phone.filePath(f))).slice(from, to).arrayBuffer())),
  put: async (f, bytes) => { const name = safeName(f.name); await natif.keep({ token: await stage(name, bytes), id: f.id, name }); },
};
async function blob(path: string): Promise<Blob> { const r = await fetch(fileUrl(path)); if (!r.ok) throw new Error('Fichier illisible'); return r.blob(); }
const ask: Ask = (method, url, headers, body, signal, sent) => new Promise((ok, no) => {
  const x = new XMLHttpRequest(); let idle: ReturnType<typeof setTimeout> | undefined;
  const alive = () => { clearTimeout(idle); idle = setTimeout(stop, SILENCE); }, stop = () => x.abort(), end = () => { clearTimeout(idle); signal.removeEventListener('abort', stop); }, cut = () => { end(); no(new Error('coupure')); };
  if (signal.aborted) return no(new Error('coupure'));
  x.open(method, url); for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
  x.upload.onprogress = (e) => { alive(); sent?.(e.loaded); }; x.onerror = x.onabort = cut; x.onload = () => { end(); ok({ status: x.status, header: (name) => x.getResponseHeader(name) ?? '' }); };
  signal.addEventListener('abort', stop); alive(); x.send(body);
});

/** Les fonctions en ligne n'acceptent pas les demandes d'une page : Android les fait à sa place. Le reste passe par la page. */
const viaPhone: typeof fetch = async (to, init) => {
  const url = String(to instanceof Request ? to.url : to);
  if (!url.startsWith(`${config.url}/functions/v1/`)) return fetch(to, init);
  const r = await natif.request({ url, method: init?.method ?? 'POST', headers: Object.fromEntries(new Headers(init?.headers)), body: typeof init?.body === 'string' ? init.body : '' });
  return new Response(r.body, { status: r.status, headers: { 'content-type': r.type } });
};

/** La copie du cloud, rangée par PowerSync dans l'espace de la page (IndexedDB). */
const COPY = 'cloud.db';
const store = {
  open: (schema: Schema) => new PowerSyncDatabase({ schema, database: { dbFilename: COPY, enableMultiTabs: false } }),
  drop: async () => { for (const { name } of await indexedDB.databases()) if (name?.startsWith(COPY)) await new Promise<void>((ok, no) => { const r = indexedDB.deleteDatabase(name); r.onsuccess = () => ok(); r.onerror = () => no(r.error); }); },
};

export const cloud = new Cloud({
  config, version: phone.info.version, system: 'android', deviceName: phone.info.device || 'Téléphone Android', db: new Marks(), vault, files, store, ask, fetch: viaPhone,
  browse: async (url) => { if (!(await natif.openUrl({ url })).ok) throw new Error('Aucun navigateur sur ce téléphone.'); },
  // La page du site, ouverte par Android sans accès à Todo Mana : voir Verification.kt.
  verify: async (page, site, asked) => { const u = new URL(page); u.searchParams.set('cle', site); u.searchParams.set('langue', lang()); const r = await natif.verify({ url: u.href, asked }); return r.token ? { token: r.token } : { wait: r.wait ?? 'personne' }; },
  state: link.state, changed: link.show,
  commit: (ops) => link.commit(ops),
  applyRemote: (ops) => { const before = link.state(); link.commit(ops, false, true); announce(ops, new Set(Object.keys(before.feedback_replies))); },
  safety: () => { const now = link.state(); void allFiles().then(async (all) => natif.safety({ name: `Avant synchronisation ${isoMinute().replace('T', ' ').replace(':', 'h')}.todomana`, token: await stage('avant.todomana', writeFull(now, all)) })).then(({ where }) => phone.say(`Copie de ce téléphone gardée 30 jours : ${where}`)).catch((e: unknown) => console.error(e)); },
});
/** Une réponse du support arrive pendant que la personne regarde ailleurs. */
function announce(ops: Op[], known: Set<string>): void {
  const s = link.state(), fresh = ops.filter((o) => o.table === 'feedback_replies' && o.set?.author === 'equipe' && o.set.read === false && !known.has(o.id)).map((o) => s.feedback_replies[o.id]).filter((r) => !!r), last = fresh.at(-1);
  if (last && document.hidden && readSettings(s).notify) void natif.supportReply({ talk: last.message_id, text: last.text.length > 180 ? last.text.slice(0, 180) + '…' : last.text });
}
link.start(cloud);
cloud.start();
