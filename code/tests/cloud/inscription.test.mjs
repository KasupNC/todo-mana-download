/** Créer un compte et demander un code : captcha, limites, e-mails. Supabase y a la création directe fermée, comme en ligne. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import http from 'node:http';
import test, { after, before } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { admin, call, env, functions, GATE, opening, sql, visitor } from './outils.mjs';

let online, outside; const got = [], used = [], docker = (...a) => execFileSync('docker', a, { encoding: 'utf8' }).trim(), SHUT = 'compte_ferme_essai';
/** Un deuxième serveur de comptes, avec « Allow new users to sign up » éteint et « Confirm email » allumé. La même base, le même secret. */
function shut() {
  const own = docker('inspect', 'supabase_auth_todo-mana', '--format', '{{range .Config.Env}}{{println .}}{{end}}').split('\n').filter((l) => /^(GOTRUE|API|DB)_/.test(l) && !/DISABLE_SIGNUP|MAILER_AUTOCONFIRM|MAILER_OTP_LENGTH/.test(l)), [image, net] = docker('inspect', 'supabase_auth_todo-mana', '--format', '{{.Config.Image}} {{range $k, $v := .NetworkSettings.Networks}}{{$k}}{{end}}').split(' ');
  try { docker('rm', '-f', SHUT); } catch { /* absent */ }
  docker('run', '-d', '--name', SHUT, '--network', net, '-p', '127.0.0.1:54389:9999', ...[...own, 'GOTRUE_DISABLE_SIGNUP=true', 'GOTRUE_MAILER_AUTOCONFIRM=false', 'GOTRUE_MAILER_OTP_LENGTH=8'].flatMap((e) => ['-e', e]), image);
}
let front;
before(async () => {
  shut();
  outside = http.createServer((q, r) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => { const x = JSON.parse(b); r.writeHead(200, { 'content-type': 'application/json' }); if (q.url === '/emails') { got.push(x); r.end('{"id":"e"}'); return; } const good = x.response.startsWith('bon:') && !used.includes(x.response); used.push(x.response); r.end(JSON.stringify(good ? { success: true, action: 'support', hostname: 'todomana.kasup.nc' } : { success: false, 'error-codes': ['invalid-input-response'] })); }); });
  await new Promise((ok) => outside.listen(54396, '127.0.0.1', ok));
  // Tout va au Supabase de ce poste, sauf les comptes, qui vont au serveur fermé.
  front = http.createServer((q, r) => { const auth = q.url.startsWith('/auth/v1'), to = auth ? { host: '127.0.0.1', port: 54389, path: q.url.slice(8) } : { host: '127.0.0.1', port: new URL(env.API_URL).port, path: q.url }, key = q.headers.apikey, headers = { ...q.headers, ...(auth && key === env.SECRET_KEY ? { authorization: `Bearer ${env.SERVICE_ROLE_KEY}` } : {}) }; const up = http.request({ ...to, method: q.method, headers }, (a) => { r.writeHead(a.statusCode, a.headers); a.pipe(r); }); up.on('error', () => { r.writeHead(503); r.end(); }); q.pipe(up); });
  await new Promise((ok) => front.listen(54388, '127.0.0.1', ok));
  online = await functions({ SUPABASE_URL: 'http://127.0.0.1:54388', RESEND_API_KEY: 're_essai', RESEND_API_URL: 'http://127.0.0.1:54396', TURNSTILE_SITE: '0x4AAAessai', TURNSTILE_SECRET: 'secret', TURNSTILE_URL: 'http://127.0.0.1:54396/siteverify' });
  await opening(); sql("insert into app_config values ('mail_from', 'Todo Mana <x@exemple.fr>') on conflict (key) do nothing"); let n = 0; while (!(await fetch('http://127.0.0.1:54389/health').catch(() => null))?.ok) { if (n++ > 100) throw new Error(docker('logs', SHUT)); await new Promise((r) => setTimeout(r, 100)); }
});
after(async () => { await online?.close(); for (const s of [outside, front]) { s?.closeAllConnections(); s?.close(); } sql("delete from app_config where key = 'mail_from'; delete from prive.account_tries"); docker('rm', '-f', SHUT); });

const token = () => 'bon:' + crypto.randomUUID(), fresh = () => sql('delete from prive.account_tries'), address = () => `neuf-${crypto.randomUUID().slice(0, 8)}@exemple.fr`;
const ask = async (b) => { const r = await call('compte', { captcha: token(), lang: 'fr', ...b }); return [r.status, await r.json()]; }, make = (email, password = 'mot-de-passe-1', more = {}) => ask({ action: 'creer', email, password, ...more });
const closed = () => createClient('http://127.0.0.1:54388', env.PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const confirm = async (mail) => { const u = new URL(mail.text.match(/https?:\/\/\S+verify\S+/)[0]); const r = await fetch('http://127.0.0.1:54389/verify' + u.search, { redirect: 'manual' }); return r.headers.get('location'); };

test('créer un compte : captcha obligatoire, e-mail dans sa langue, adresse confirmée par le lien', async () => {
  fresh(); const email = address(); assert.equal((await closed().auth.signUp({ email, password: 'mot-de-passe-1' })).error.code, 'signup_disabled');
  for (const captcha of [undefined, null, '', true, 0, [], 'faux']) assert.deepEqual(await make(email, 'mot-de-passe-1', { captcha }), [403, { error: 'captcha', site: '0x4AAAessai' }]);
  assert.deepEqual(await make(email, 'mot-de-passe-1', { lang: 'es' }), [200, { ok: true, confirm: true }]); const m = got.at(-1); assert.deepEqual(m.to, [email]); assert.match(m.subject, /^Confirma tu/); assert.match(m.html, /<a href="http/);
  assert.equal((await closed().auth.signInWithPassword({ email, password: 'mot-de-passe-1' })).error.code, 'email_not_confirmed');
  // Inscrite avant par quelqu'un d'autre : c'est le dernier mot de passe choisi qui compte.
  assert.equal((await make(email, 'mot-de-passe-2'))[0], 200); await confirm(got.at(-1)); assert.equal((await closed().auth.signInWithPassword({ email, password: 'mot-de-passe-1' })).error?.code, 'invalid_credentials'); assert.equal((await closed().auth.signInWithPassword({ email, password: 'mot-de-passe-2' })).error, null);
  assert.deepEqual(await make(email, 'mot-de-passe-3'), [400, { error: 'user_already_exists' }]); assert.equal((await closed().auth.signInWithPassword({ email, password: 'mot-de-passe-2' })).error, null, 'un compte confirmé ne change pas');
});

test('mot de passe oublié : un code, et la même réponse sans compte à cette adresse', async () => {
  fresh(); const email = address(); await make(email); await confirm(got.at(-1)); const n = got.length;
  assert.deepEqual(await ask({ action: 'oublie', email, lang: 'en' }), [200, { ok: true }]); const code = got.at(-1).text.match(/^\d{8}$/m)[0]; assert.match(got.at(-1).subject, /your Todo Mana code/); assert.equal(got.length, n + 1);
  assert.deepEqual(await ask({ action: 'oublie', email: address() }), [200, { ok: true }]); assert.equal(got.length, n + 1);
  const c = closed(); assert.equal((await c.auth.verifyOtp({ email, token: code, type: 'recovery' })).error, null); assert.equal((await c.auth.updateUser({ password: 'tout-nouveau-9' })).error, null);
});

test('limites, inscriptions fermées, demandes mal faites', async () => {
  fresh(); const email = address(); for (let i = 0; i < 4; i++) assert.equal((await ask({ action: 'oublie', email: email.replace('@', `+${i}@`) }))[0], 200); { const a = address(); await make(a); await confirm(got.at(-1)); fresh(); for (let i = 0; i < 4; i++) await ask({ action: 'oublie', email: a }); const n = got.length; assert.deepEqual(await ask({ action: 'oublie', email: a }), [200, { ok: true }]); assert.equal(got.length, n, 'une boîte déjà servie quatre fois ne reçoit plus rien, et personne ne l’apprend'); assert.equal((await make(a))[1].error, 'user_already_exists', 'créer se compte à part'); } fresh();
  for (let i = 0; i < 10; i++) assert.equal((await ask({ action: 'oublie', email: address() }))[0], 200); assert.equal((await ask({ action: 'oublie', email: address() }))[0], 429, 'dix par appareil');
  fresh(); for (const e of ['rien', 'a@b', 'a b@c.fr', '']) assert.equal((await make(e))[1].error, 'email_address_invalid'); assert.equal((await make(address(), 'court'))[1].error, 'weak_password'); assert.equal((await ask({ action: 'autre', email }))[1].error, 'demande');
  await opening({ signup_open: 'false' }); assert.equal((await make(address()))[1].error, 'signup_disabled'); await opening({ paused_at: new Date().toISOString() }); assert.equal((await make(address()))[1].error, 'pause'); await opening();
  assert.ok((await visitor().rpc('account_try', { p_sender: 'x', p_email: 'x', p_what: 'creer' })).error);
});

test('compte suspendu puis supprimé : son adresse ne revient pas, et ne reste écrite nulle part', async () => {
  fresh(); const email = address(); await make(email); await confirm(got.at(-1)); const c = closed(); const { data } = await c.auth.signInWithPassword({ email, password: 'mot-de-passe-1' }), id = data.user.id; await admin.from('accounts').upsert({ user_id: id, suspended_at: new Date().toISOString() });
  sql(`insert into prive.admin_log (text) values ('Compte ${email} suspendu')`); await admin.from('feedback').insert({ id: crypto.randomUUID(), kind: 'idee', part: 'Notes', device: 'Windows', message: 'x', email: email.toUpperCase() });
  assert.deepEqual((await c.rpc('account_delete')).data, { done: true }); assert.equal(sql(`select (select count(*) from auth.users where email = '${email}') + (select count(*) from prive.admin_log where text like '%${email}%') + (select count(*) from feedback where lower(email) = '${email}')`), '0');
  fresh(); assert.deepEqual(await make(email.replace('@', '+2@')), [403, { error: 'suspendu' }]); sql("update prive.suspended set at = now() - interval '25 months'; select prive.accounts_hourly()"); assert.equal((await make(email))[0], 200);
});

test('écrire au support depuis le site : lu par le site seulement, réponse par e-mail dans la bonne langue, une seule fois', async () => {
  await admin.from('feedback').delete().neq('id', ''); const site = 'https://todomana.kasup.nc', shown = (r) => r.headers.get('access-control-allow-origin'), url = `http://127.0.0.1:${GATE}/functions/v1/support`;
  const pre = await fetch(url, { method: 'OPTIONS', headers: { origin: site, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } }); assert.equal(pre.status, 204); assert.equal(shown(pre), site); assert.match(pre.headers.get('access-control-allow-headers'), /content-type/); for (const q of [{ method: 'GET' }, { method: 'POST', body: 'rien' }]) assert.equal(shown(await fetch(url, q)), site, 'refus lisibles aussi');
  const key = crypto.randomBytes(32).toString('hex'), m = { action: 'envoyer', key, id: crypto.randomUUID(), kind: 'question', part: 'Autre', device: 'Site', importance: '', message: 'Hola <b>¿cómo?</b>', email: 'camille@exemple.fr', version: 'Site', lang: 'es', captcha: token() }, send = async (b) => { const r = await call('support', b); assert.equal(shown(r), site); return r.status; }; assert.equal(await send({ ...m, captcha: '' }), 403); assert.equal(await send(m), 200);
  // Les mêmes, depuis une application, ou sans adresse : la réponse se lit dans l'application, ou sur la page du site.
  const app = { ...m, id: crypto.randomUUID(), version: '0.5.2', captcha: token() }, mute = { ...m, id: crypto.randomUUID(), email: '', captcha: token() }; for (const x of [app, mute]) assert.equal(await send(x), 200);
  await admin.from('support_replies').insert([m, app, mute].map((x, i) => ({ id: `e${i}-${m.id}`, feedback_id: x.id, author: 'equipe', text: 'Abre «Opciones».' })));
  const mail = async () => (await call('courrier', {}, { 'x-menage': sql("select value from app_config where key = 'menage_token'") })).json(), n = got.length; const r = await mail(); assert.equal(r.ok, true); const mine = got.slice(n).filter((g) => g.to[0] === 'camille@exemple.fr'); assert.equal(mine.length, 1); assert.match(mine[0].subject, /^Respuesta del soporte/); assert.match(mine[0].text, /Abre «Opciones»[\s\S]*Tu mensaje/); assert.ok(mine[0].html.includes('&lt;b&gt;')); assert.ok(!mine[0].text.includes(key));
  const again = got.length; await mail(); assert.equal(got.slice(again).filter((g) => g.to[0] === 'camille@exemple.fr').length, 0);
  // Double authentification retirée par l'équipe : un e-mail aussi, une seule fois.
  fresh(); const email = address(); await make(email, 'mot-de-passe-1', { lang: 'en' }); const id = sql(`select id from auth.users where email = '${email}'`); sql(`insert into accounts (user_id, lang, zone) values ('${id}', 'en', 'Pacific/Noumea') on conflict (user_id) do update set lang = 'en'; insert into prive.two_step (user_id, off_at) values ('${id}', now())`); const from = got.length; for (let i = 0; i < 2; i++) await mail(); const warn = got.slice(from).filter((g) => g.to[0] === email); assert.equal(warn.length, 1); assert.match(warn[0].subject, /^Two-factor/);
});
