/** Le vrai code du compte (src/coeur/nuage.ts) avec Supabase et PowerSync sur ce poste : ce que la personne active, mot de passe oublié, suppression, déconnexion. Sans fenêtre : les écrans ont leurs propres essais. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';
import { build } from 'esbuild';
import { canal } from '../../scripts/essai.mjs';
import { admin, env, functions, GATE, opening, PASSWORD, phone, sql, totp, turnOff, visitor } from './outils.mjs';

let core, online; const live = [], dir = fs.mkdtempSync(path.join(os.tmpdir(), 'parcours-'));
before(async () => {
  const out = path.resolve('node_modules/.parcours.mjs');
  await build({ stdin: { contents: "export * from './src/coeur/nuage'; export * from './src/coeur/schema'; export { PowerSyncDatabase } from '@powersync/node';", resolveDir: process.cwd(), loader: 'ts' }, outfile: out, bundle: true, format: 'esm', platform: 'node', packages: 'external', define: canal(false) });
  core = await import('file://' + out); online = await functions(); await opening();
});
after(async () => { for (const c of live) await c.stop(); await online?.close(); });

/** Un appareil : ses données, ses repères et sa session, en mémoire. */
function device(name, more = {}) {
  const marks = new Map(), vault = new Map(), { applyOps, emptyState, PowerSyncDatabase } = core, d = { state: emptyState(), safety: 0, queue: [], n: 0 }, folder = path.join(dir, crypto.randomUUID()); fs.mkdirSync(folder);
  const db = { get: (k) => marks.get(k) ?? '', put: (k, v) => { if (v) marks.set(k, v); else marks.delete(k); }, keys: (p) => [...marks.keys()].filter((k) => k.startsWith(p)).map((k) => k.slice(p.length)), get linked() { return marks.has('user'); }, link(u) { db.unlink(); marks.set('user', u); }, unlink() { d.queue = []; for (const k of ['user', 'merged', 'refused', 'last']) marks.delete(k); }, merged(ops) { marks.set('merged', '1'); d.queue.push(...ops); d.n++; }, outbox: () => { d.seen = d.n; return { upTo: d.queue.length, ops: [...d.queue] }; }, outboxDone: (k) => { d.queue.splice(0, k); }, pending: () => d.n !== d.seen };
  d.open = () => { d.cloud = new core.Cloud({ fetch: (...a) => (d.cut ? Promise.reject(new TypeError('fetch failed')) : fetch(...a)), config: { url: `http://127.0.0.1:${GATE}`, key: env.PUBLISHABLE_KEY, powersync: 'http://127.0.0.1:54390', ...more }, version: '1', system: 'windows', deviceName: name, db,
    files: { has: () => false, size: async () => 0, read: async () => new Uint8Array(), put: () => {} }, vault: { filled: () => vault.size > 0, clear: () => vault.clear(), getItem: (k) => vault.get(k) ?? null, setItem: (k, v) => void vault.set(k, v), removeItem: (k) => void vault.delete(k) },
    store: { open: (schema) => new PowerSyncDatabase({ schema, database: { /* PowerSync partage ses verrous entre copies du même nom */ dbFilename: path.basename(folder) + '.db', dbLocation: folder, implementation: { type: 'node:sqlite' } } }), drop: async () => { for (const f of fs.readdirSync(folder)) fs.rmSync(path.join(folder, f)); } },
    ask: async () => ({ status: 500, header: () => '' }), browse: async (u) => { d.opened = u; }, state: () => d.state, commit: (ops) => { d.state = applyOps(d.state, ops); if (db.linked) { d.queue.push(...ops); d.n++; } d.cloud.changed(ops); }, applyRemote: (ops) => { d.state = applyOps(d.state, ops); }, safety: () => { d.safety++; }, changed: () => {} }); live.push(d.cloud); }; d.open();
  d.add = (title) => { const at = '2027-01-01T08:00', op = { table: 'tasks', id: crypto.randomUUID(), set: { ...(Object.values(emptyState().tasks)[0] ?? {}), list_id: 'tasks', title, done: false, done_at: null, star: false, my_day: null, due: null, note: '', categories: '', position: 1, created_at: at, updated_at: at } }; d.state = applyOps(d.state, [op]); if (db.linked) { d.queue.push(op); d.n++; } d.cloud.changed([op]); };
  d.titles = () => Object.values(d.state.tasks).map((t) => t.title).sort(); d.marks = marks; d.vault = vault; return d;
}
const until = async (f, what, ms = 20000) => { const end = Date.now() + ms; while (!(await f())) { if (Date.now() > end) throw new Error('attendu : ' + what); await new Promise((r) => setTimeout(r, 100)); } };
const address = () => `parcours-${crypto.randomUUID().slice(0, 8)}@exemple.fr`, synced = (d) => until(() => d.cloud.status.sync === 'ok', 'synchronisé, pas ' + JSON.stringify(d.cloud.status.sync));
const user = (email) => sql(`select id from auth.users where email = '${email}'`);

test('compte, puis « Sauvegarde en ligne » : deux appareils se synchronisent ; éteinte, tout reste ici ; rallumée, tout repart', async () => {
  const a = device('A'), email = address(); a.add('Pain'); assert.equal(a.cloud.status.service, null); await a.cloud.loadDevices(); await until(() => a.cloud.status.service, 'ce qui est ouvert'); assert.deepEqual(a.cloud.status.service, { signup: true, data: true, files: true, paused: false, space: 5242880, file_max: 1048576, devices: 2 });
  assert.deepEqual(await a.cloud.signIn(email, PASSWORD, true), { ok: true }); assert.deepEqual(a.cloud.status.online, { data: false, files: false }); assert.equal(a.cloud.status.sync, 'off'); assert.equal(sql(`select count(*) from tasks where user_id = '${user(email)}'`), '0', 'rien ne part sans le demander');
  assert.equal((await a.cloud.setOnline('files', true)).problem, 'Activez d’abord « Sauvegarde en ligne ».'); assert.deepEqual(await a.cloud.setOnline('data', true), { ok: true }); await synced(a); assert.deepEqual(a.cloud.status.online, { data: true, files: false });
  const b = device('B'); b.add('Lait'); assert.deepEqual(await b.cloud.signIn(email, PASSWORD, false), { ok: true }); await until(() => b.titles().length === 2 && a.titles().length === 2, 'les deux appareils ont tout'); await synced(b);
  assert.deepEqual(await a.cloud.setOnline('files', true), { ok: true }); assert.equal(a.cloud.status.online.files, true); b.cloud.refresh(); await until(() => b.cloud.status.online.files, 'B apprend le choix');
  assert.deepEqual(await a.cloud.setOnline('data', false), { ok: true }); await until(() => a.cloud.status.sync === 'off', 'arrêt'); assert.deepEqual(a.cloud.status.online, { data: false, files: false }); assert.ok(a.cloud.status.access.data_until); assert.deepEqual(a.titles(), ['Lait', 'Pain']); b.cloud.refresh(); await until(() => b.cloud.status.sync === 'off', 'B s’arrête'); assert.match(b.cloud.status.problem, /désactivée.*restent sur cet appareil/); assert.deepEqual(b.titles(), ['Lait', 'Pain']);
  a.add('Œufs'); assert.deepEqual(await a.cloud.setOnline('data', true), { ok: true }); await synced(a); await until(() => sql(`select count(*) from tasks where user_id = '${user(email)}'`) === '3', 'envoyé'); b.cloud.refresh(); await until(() => b.titles().length === 3, 'B reprend');
  // Effacé en ligne après trente jours d'arrêt : rallumer renvoie tout ce que les appareils ont gardé.
  await a.cloud.setOnline('data', false); turnOff(user(email), 31); sql('select prive.accounts_hourly()'); assert.equal(sql(`select count(*) from tasks where user_id = '${user(email)}'`), '0'); assert.deepEqual(a.titles(), ['Lait', 'Pain', 'Œufs'].sort()); assert.deepEqual(await a.cloud.setOnline('data', true), { ok: true }); await synced(a); await until(() => sql(`select count(*) from tasks where user_id = '${user(email)}'`) === '3', 'tout est renvoyé'); b.cloud.refresh(); await synced(b); assert.equal(b.titles().length, 3);
});

test('tout en pause, ou activations fermées : dit clairement, et repris tout seul', async () => {
  const a = device('A'), email = address(); a.add('Pain'); await a.cloud.signIn(email, PASSWORD, true);
  try {
    await opening({ data_open: 'false' }); assert.match((await a.cloud.setOnline('data', true)).problem, /nouvelles activations sont fermées/); await opening({ signup_open: 'false' }); assert.match((await device('C').cloud.signIn(address(), PASSWORD, true)).problem, /inscriptions sont fermées/); await opening(); await a.cloud.setOnline('data', true); await synced(a);
    await opening({ paused_at: new Date().toISOString() }); a.cloud.refresh(); await until(() => a.cloud.status.sync === 'off', 'arrêt'); assert.match(a.cloud.status.problem, /en pause pour tout le monde/); a.add('Lait'); assert.equal(a.titles().length, 2);
  } finally { await opening(); }
  a.cloud.refresh(); await synced(a); await until(() => sql(`select count(*) from tasks where user_id = '${user(email)}'`) === '2', 'repris');
});

test('adresse pas encore confirmée : dit à part des autres refus', async () => {
  const email = address(), a = device('A'); await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: false });
  assert.deepEqual(await a.cloud.signIn(email, PASSWORD, false), { ok: false, confirm: true, problem: 'Confirmez d’abord votre adresse avec le lien reçu par e-mail.' }); assert.equal((await a.cloud.signIn(email, 'pas-le-bon', false)).confirm, undefined);
});

test('mot de passe oublié : code reçu, nouveau mot de passe, puis le code du téléphone s’il y en a un', async () => {
  const email = address(), x = visitor(); await x.auth.signUp({ email, password: PASSWORD }); const code = async () => (await admin.auth.admin.generateLink({ type: 'recovery', email })).data.properties.email_otp, a = device('A');
  assert.equal((await a.cloud.resetPassword(email, '00000000', 'nouveau-mot-1')).problem, 'Ce code n’est pas le bon, ou il a expiré. Demandez-en un nouveau.'); assert.match((await a.cloud.resetPassword(email, '12345678', 'court')).problem, /au moins 8/);
  assert.deepEqual(await a.cloud.resetPassword(email, await code(), 'nouveau-mot-1'), { ok: true }); assert.equal(a.cloud.status.email, email); assert.equal((await visitor().auth.signInWithPassword({ email, password: PASSWORD })).error.code, 'invalid_credentials');
  const y = visitor(); await y.auth.signInWithPassword({ email, password: 'nouveau-mot-1' }); const p = await phone(y), b = device('B'), otp = await code();
  const first = await b.cloud.resetPassword(email, otp, 'nouveau-mot-2'); assert.equal(first.code, true); assert.equal(b.vault.size, 0, 'rien n’est gardé avant la fin'); assert.equal((await b.cloud.resetPassword(email, otp, 'nouveau-mot-2', '000000')).ok, false);
  await new Promise((r) => setTimeout(r, 30000 - (Date.now() % 30000) + 200)); assert.deepEqual(await b.cloud.resetPassword(email, otp, 'nouveau-mot-2', totp(p.secret)), { ok: true }); assert.equal(b.cloud.status.email, email); assert.equal((await visitor().auth.signInWithPassword({ email, password: 'nouveau-mot-2' })).error, null);
});

test('supprimer son compte : mot de passe redemandé, immédiat, les données de l’appareil restent', async () => {
  const email = address(), a = device('A'); a.add('Pain'); await a.cloud.signIn(email, PASSWORD, true); await a.cloud.setOnline('data', true); await synced(a);
  assert.equal((await a.cloud.deleteAccount('faux-mot-de-passe')).problem, 'Votre mot de passe actuel n’est pas celui-ci.'); assert.ok(user(email)); const r = await a.cloud.deleteAccount(PASSWORD); assert.equal(r.ok, true, r.problem); assert.equal(user(email), ''); assert.equal(a.cloud.status.email, ''); assert.equal(a.vault.size, 0); assert.deepEqual(a.titles(), ['Pain']);
});

test('se déconnecter : les données restent, ou s’effacent après une deuxième confirmation si elles ne sont qu’ici', async () => {
  const email = address(), a = device('A'); a.add('Pain'); await a.cloud.signIn(email, PASSWORD, true); let r = await a.cloud.signOut(true); assert.equal(r.ok, false); assert.equal(r.alone, 1); assert.equal(a.cloud.status.email, email); assert.deepEqual(a.titles(), ['Pain'], 'rien n’est fait sans la deuxième confirmation');
  await a.cloud.setOnline('data', true); await synced(a); a.add('Lait'); await until(() => sql(`select count(*) from tasks where user_id = '${user(email)}'`) === '2', 'envoyé'); await synced(a); await until(() => a.cloud.there, 'fichiers relus');
  assert.deepEqual(await a.cloud.signOut(true), { ok: true }); assert.deepEqual(a.titles(), []); assert.equal(a.cloud.status.email, ''); assert.equal(sql(`select count(*) from tasks where user_id = '${user(email)}'`), '2', 'rien n’est effacé en ligne');
  const b = device('B'); await b.cloud.signIn(email, PASSWORD, false); await until(() => b.titles().length === 2, 'tout revient'); assert.deepEqual(await b.cloud.signOut(), { ok: true }); assert.equal(b.titles().length, 2);
});

test('ouverte sans Internet plus d’une heure après : le compte reste là, et tout repart avec le réseau', async () => {
  const a = device('A'), email = address(), expire = () => { const s = JSON.parse(a.vault.get('session')); a.vault.set('session', JSON.stringify({ ...s, expires_at: Math.floor(Date.now() / 1000) - 60 })); };
  a.add('Pain'); assert.ok((await a.cloud.signIn(email, PASSWORD, true)).ok); assert.ok((await a.cloud.setOnline('data', true)).ok); await synced(a); await until(() => sql(`select count(*) from public.tasks where user_id = '${user(email)}'`) === '1', 'tâche envoyée');
  const again = async () => { await a.cloud.stop(); expire(); a.open(); a.cloud.start(); };
  a.cut = true; await again(); await until(() => a.cloud.status.email === email, 'compte montré aussitôt', 2000); assert.equal(a.cloud.status.sync, 'offline');
  a.add('Lait'); await until(() => a.cloud.running, 'échange prêt', 45000); assert.deepEqual([a.cloud.status.email, a.cloud.status.sync, a.cloud.status.problem], [email, 'offline', '']); assert.ok(a.vault.get('session'));
  a.cut = false; await until(() => a.cloud.status.sync === 'ok', 'repris tout seul', 90000); await until(() => sql(`select count(*) from public.tasks where user_id = '${user(email)}'`) === '2', 'changement envoyé'); assert.ok(!a.marks.get('refused'));
  // Une session que le serveur refuse vraiment se ferme toujours.
  sql(`delete from auth.sessions where user_id = '${user(email)}'`); await again(); await until(() => /a expiré/.test(a.cloud.status.problem), 'session fermée'); assert.equal(a.cloud.status.email, ''); assert.deepEqual(a.titles(), ['Lait', 'Pain']);
});
