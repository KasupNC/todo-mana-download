/** La vie d'un compte dans la vraie base : le jeton de PowerSync, l'arrêt, les comptes oubliés, les e-mails et la suppression. Les dates avancent en SQL. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test, { before } from 'node:test';
import { admin, member, opening, PASSWORD, phone, sql, turnOff, turnOn, visitor } from './outils.mjs';

before(() => opening());
const rpc = async (c, name, x = {}) => { const { data, error } = await c.rpc(name, x); if (error) throw Object.assign(new Error(error.message), { code: error.code }); return data; };
const status = (m) => rpc(m.c, 'cloud_status'), set = (m, p_what, p_on) => rpc(m.c, 'set_online', { p_what, p_on });
const row = (m, title = 'Pain') => ({ user_id: m.id, id: crypto.randomUUID(), title, list_id: 'tasks' });
const days = (at) => (Date.parse(at) - Date.now()) / 86400000, near = (a, b, d = 0.01) => assert.ok(Math.abs(a - b) < d, `${a} au lieu de ${b}`), hourly = () => sql('select prive.accounts_hourly()');
const aud = async (m) => JSON.parse(Buffer.from((await m.c.auth.refreshSession()).data.session.access_token.split('.')[1], 'base64url')).aud;
const tasks = (m) => Number(sql(`select count(*) from tasks where user_id = '${m.id}'`)), alive = (m) => sql(`select count(*) from auth.users where id = '${m.id}'`) === '1', mails = async (m) => (await rpc(admin, 'mails_take', { p_limit: 200 })).filter((x) => x.user === m.id);

test('le jeton de PowerSync : accepté seulement quand la sauvegarde marche', async () => {
  // Le vrai jeton, demandé à Supabase : le réglage « Hooks » appelle la fonction avec son propre rôle.
  const m = await member(); assert.equal(await aud(m), 'sans_droit'); assert.ok((await m.c.auth.getUser()).data.user, 'la personne reste connectée'); assert.equal(await set(m, 'data', true), null); assert.equal(await aud(m), 'authenticated');
  await set(m, 'data', false); assert.equal(await aud(m), 'sans_droit'); await set(m, 'data', true); await opening({ paused_at: new Date().toISOString() }); try { assert.equal(await aud(m), 'sans_droit', 'en pause'); } finally { await opening(); } assert.equal(await aud(m), 'authenticated');
});

test('éteinte puis rallumée : rien ne s’efface avant trente jours, et l’effacement se dit aux appareils', async () => {
  const m = await member(), n = await member(), epoch = async (x) => (await status(x)).epoch; for (const x of [m, n]) { turnOn(x.id); await x.c.from('tasks').insert([row(x), row(x, 'Lait')]); } turnOff(m.id, 29); hourly(); assert.equal(tasks(m), 2); near(days((await status(m)).data_until), 1);
  turnOff(m.id, 31); turnOff(n.id, 31); assert.equal(await set(n, 'data', true), null, 'rallumée à la dernière minute'); hourly(); assert.deepEqual([tasks(m), tasks(n)], [0, 2]); assert.deepEqual([await epoch(m), await epoch(n)], [1, 0]); const s = await status(m); assert.deepEqual([s.space.text, s.data_until], [0, undefined]); hourly(); assert.equal(await epoch(m), 1, 'une seule fois');
  assert.ok(alive(m), 'le compte reste'); assert.equal(await set(m, 'data', true), null);
});

test('compte oublié deux ans : prévenu une fois, supprimé trente jours après, sauf si la personne revient', async () => {
  const old = (m) => sql(`update auth.users set created_at = now() - interval '800 days', last_sign_in_at = now() - interval '740 days' where id = '${m.id}'; delete from auth.sessions where user_id = '${m.id}'`), [a, b, c, d] = await Promise.all([member(), member(), member(), member()]); for (const m of [a, b, d]) old(m); await rpc(c.c, 'set_lang', { p_lang: 'es', p_zone: 'Pacific/Noumea' });
  sql(`insert into accounts (user_id, lang, zone) values ('${a.id}', 'es', 'Pacific/Noumea') on conflict (user_id) do update set lang = 'es', zone = 'Pacific/Noumea'`); await admin.from('accounts').upsert({ user_id: d.id, suspended_at: new Date().toISOString() });
  const [e] = await mails(a); assert.deepEqual([e.kind, e.email, e.lang, e.zone], ['inactif', a.email, 'es', 'Pacific/Noumea']); near(days(e.erase_at), 30); assert.deepEqual(await mails(a), [], 'réservé pour une heure'); assert.deepEqual([await mails(c), await mails(d)], [[], []], 'actif, ou suspendu');
  // Pas parti : repris l'heure suivante, et la suppression recule.
  hourly(); assert.ok(alive(a)); sql(`update prive.mails set tried_at = now() - interval '1 hour' where user_id = '${a.id}'`); assert.equal((await mails(a)).length, 1);
  for (const m of [a, b]) sql(`insert into prive.mails (user_id, kind, about, sent_at) select '${m.id}', 'inactif', prive.idle_since('${m.id}'), now() - interval '31 days' on conflict (user_id, kind, about) do update set sent_at = excluded.sent_at`);
  await visitor().auth.signInWithPassword({ email: b.email, password: PASSWORD }); await opening({ paused_at: new Date().toISOString() }); try { hourly(); assert.ok(alive(a), 'rien pendant une pause'); } finally { await opening(); } hourly(); assert.deepEqual([alive(a), alive(b), alive(c), alive(d)], [false, true, true, true]);
});

test('supprimer son compte : tout de suite, avec une connexion récente et le code du téléphone', async () => {
  const old = await member(); sql(`update auth.sessions set created_at = now() - interval '11 minutes' where user_id = '${old.id}'`); assert.deepEqual(await rpc(old.c, 'account_delete'), { error: 'reconnexion' }); assert.ok(alive(old));
  const t = await member(); turnOn(t.id); await t.c.from('tasks').insert(row(t)); await t.c.storage.from('fichiers').upload(`${t.id}/f`, Buffer.alloc(9)); await phone(t.c); const c = visitor(); await c.auth.signInWithPassword({ email: t.email, password: PASSWORD }); await assert.rejects(rpc(c, 'account_delete'), /code_requis/); assert.ok(alive(t));
  assert.deepEqual(await rpc(t.c, 'account_delete'), { done: true }); assert.ok(!alive(t)); assert.equal(tasks(t), 0); assert.deepEqual((await rpc(admin, 'erasable_files')).filter((f) => f.startsWith(t.id)), [`${t.id}/f`]); assert.equal((await t.c.from('tasks').select('id')).error?.code, 'PT401');
});

test('tables et fonctions internes fermées à l’application', async () => {
  const m = await member(); for (const [f, x] of [['mails_take', {}], ['mail_sent', { p_user: m.id, p_kind: 'inactif', p_about: new Date().toISOString() }], ['account_try', { p_sender: 'x', p_email: 'x', p_what: 'creer' }], ['admin_service', {}]]) for (const c of [m.c, visitor()]) await assert.rejects(rpc(c, f, x), undefined, f);
  for (const [f, x] of [['account_delete', {}], ['set_lang', { p_lang: 'fr' }], ['set_online', { p_what: 'data', p_on: true }]]) await assert.rejects(rpc(visitor(), f, x), undefined, f);
  assert.equal(sql("select count(*) from information_schema.role_table_grants where table_schema = 'prive' and grantee in ('anon', 'authenticated', 'PUBLIC')"), '0');
  // Seulement ce que les règles des tables appellent elles-mêmes.
  assert.equal(sql("select string_agg(p.proname, ' ' order by p.proname) from pg_proc p where p.pronamespace = 'prive'::regnamespace and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))"), 'may_save may_send me room');
});
