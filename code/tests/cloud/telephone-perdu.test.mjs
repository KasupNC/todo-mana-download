/** Téléphone perdu : la personne retire elle-même la double authentification avec son code de secours, ou l'administrateur le fait avec son propre mot de passe. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { env, member, PASSWORD, phone, sql, turnOn, visitor } from './outils.mjs';

const rpc = async (c, name, args) => { const { data, error } = await c.rpc(name, args); if (error) throw Object.assign(new Error(`${name} : ${error.message}`), { code: error.code, word: error.message }); return data; };
const says = (word) => (e) => e.word === word;
const sign = async (email, password = PASSWORD) => { const c = visitor(), { error } = await c.auth.signInWithPassword({ email, password }); if (error) throw error; return c; };
const rescue = (c) => rpc(c, 'two_step_rescue'), use = (c, p_code) => rpc(c, 'two_step_rescue_use', { p_code }), off = (user, p_password = PASSWORD) => rpc(boss.c, 'admin_two_step_off', { p_user: user.id, p_password });
const row = async (user) => (await rpc(boss.c, 'admin_users')).find((u) => u.id === user.id).two_step, logs = async () => (await rpc(boss.c, 'admin_log')).map((l) => l.text);
const state = async (c) => { const { rescue, two_step_off_at, two_step_rescued_at } = await rpc(c, 'cloud_status'); return [rescue, two_step_off_at, two_step_rescued_at]; }, fresh = (at) => assert.ok(Date.parse(at) > Date.now() - 60000, at);
const kept = (user) => sql(`select (select count(*) from auth.sessions where user_id = '${user.id}') || ' ' || (select count(*) from auth.mfa_factors where user_id = '${user.id}')`);

let boss;
before(async () => {
  sql('delete from administrateur; delete from activation; delete from prive.admin_log'); boss = await member('patron'); await phone(boss.c); await rpc(boss.c, 'admin_code');
  assert.equal(await rpc(boss.c, 'admin_claim', { p_code: sql('select code from activation') }), null);
});
after(() => { sql('delete from administrateur'); });

test('code de secours : donné une fois, après le téléphone, et rien n’en sort ensuite', async () => {
  const a = await member('code'); assert.deepEqual(await state(a.c), [null, null, null]); assert.equal(await row(a), null); await assert.rejects(rescue(a.c), says('sans_code')); await assert.rejects(rescue(visitor()), { code: '42501' });
  await phone(a.c); assert.deepEqual(await state(a.c), [false, null, null]); const r = await row(a); fresh(r.since); assert.deepEqual(Object.keys(r).sort(), ['rescue', 'since']); assert.equal(r.rescue, false);
  const one = await rescue(a.c); assert.match(one, /^([A-HJKMNP-Z2-9]{4}-){3}[A-HJKMNP-Z2-9]{4}$/); assert.deepEqual(await state(a.c), [true, null, null]); assert.equal((await row(a)).rescue, true);
  // Le serveur ne garde que l'empreinte, propre à ce compte. Aucune réponse ne la montre.
  const print = sql(`select rescue from prive.two_step where user_id = '${a.id}'`); assert.match(print, /^[0-9a-f]{64}$/); for (const what of [await rpc(boss.c, 'admin_users'), await rpc(a.c, 'cloud_status'), await logs()]) for (const x of [one, print]) assert.ok(!JSON.stringify(what).includes(x));
  // Avec le mot de passe seul, ou depuis une session fermée, personne ne peut en créer un autre. Un nouveau remplace le précédent.
  await assert.rejects(rescue(await sign(a.email)), says('code_requis')); const two = await rescue(a.c); assert.notEqual(two, one); assert.equal(await use(await sign(a.email), one), 'secours_faux');
  const old = visitor(), { data } = await a.c.auth.getSession(); await old.auth.setSession(data.session); sql(`delete from auth.sessions where id = '${JSON.parse(Buffer.from(data.session.access_token.split('.')[1], 'base64url')).session_id}'`);
  const raw = async (name, body) => (await fetch(`${env.API_URL}/rest/v1/rpc/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: env.PUBLISHABLE_KEY, authorization: `Bearer ${data.session.access_token}` }, body: JSON.stringify(body) })).status; assert.deepEqual([await raw('two_step_rescue', {}), await raw('two_step_rescue_use', { p_code: two })], [401, 403]);
  assert.equal((await row(a)).rescue, true);
});

test('téléphone perdu : le mot de passe et le code suffisent, une seule fois, sans rien perdre', async () => {
  const a = await member('perdu'), b = await member('voisin'); turnOn(a.id); assert.equal((await a.c.from('tasks').insert({ id: 't1', title: 'Pain' })).error, null); await Promise.all([phone(a.c), phone(b.c)]);
  const half = await sign(a.email); assert.equal(await use(half, 'ABCD-EFGH-JKMN-PQRS'), 'sans_secours'); const code = await rescue(a.c), other = await rescue(b.c);
  for (const p of ['', null, '----', other, code.slice(0, -1), code + '2']) assert.equal(await use(half, p), 'secours_faux', String(p)); await assert.rejects(use(visitor(), code), { code: '42501' }); await assert.rejects(rpc(half, 'cloud_status'), says('code_requis')); assert.equal(kept(a), '2 1');

  // Minuscules, espaces et tirets ne comptent pas. Deux envois ensemble : un seul s'en sert.
  assert.deepEqual((await Promise.all([1, 2].map(() => use(half, ` ${code.toLowerCase().replaceAll('-', ' ')} `)))).sort(), ['sans_secours', null].sort()); assert.equal(kept(a), '1 0', 'seule la session qui appelle reste');
  assert.ok((await a.c.auth.refreshSession()).error, 'autre appareil fermé'); const { data, error } = await half.auth.refreshSession(); assert.equal(error, null); assert.equal(data.user.factors?.length ?? 0, 0);
  assert.deepEqual((await half.from('tasks').select('title')).data, [{ title: 'Pain' }]); let s = await state(half); assert.deepEqual(s.slice(0, 2), [null, null]); fresh(s[2]); assert.equal(sql(`select rescue is null and rescue_at is null from prive.two_step where user_id = '${a.id}'`), 't', 'code effacé'); assert.equal(await use(half, code), 'sans_secours'); assert.equal((await logs())[0], `Double authentification retirée par ${a.email} avec son code de secours`);
  // La protection remise : l'avis disparaît et l'ancien code ne sert plus, même avant d'en demander un nouveau.
  await phone(half); assert.deepEqual(await state(half), [false, null, null]); assert.equal(await use(await sign(a.email), code), 'sans_secours'); assert.match(await rescue(half), /-/); assert.equal(sql(`select rescued_at is null from prive.two_step where user_id = '${a.id}'`), 't');
  assert.equal(kept(b), '1 1', 'l’autre compte n’a pas bougé'); assert.deepEqual(await state(b.c), [true, null, null]);
});

test('protection retirée puis remise par la personne : l’ancien code ne compte plus', async () => {
  const a = await member('remise'); await phone(a.c); const code = await rescue(a.c), { data } = await a.c.auth.mfa.listFactors(); assert.equal((await a.c.auth.mfa.unenroll({ factorId: data.totp[0].id })).error, null); await a.c.auth.refreshSession(); assert.deepEqual(await state(a.c), [null, null, null]); assert.equal(await use(a.c, code), 'sans_secours');
  await phone(a.c); assert.deepEqual(await state(a.c), [false, null, null]); assert.equal((await row(a)).rescue, false); assert.equal(await use(await sign(a.email), code), 'sans_secours'); assert.equal(kept(a).split(' ')[1], '1');
});

test('administrateur : ni code de secours, ni retrait de sa propre protection', async () => {
  await assert.rejects(rescue(boss.c), says('administrateur')); assert.deepEqual(await state(boss.c), [null, null, null]); await assert.rejects(off(boss), says('soi_meme'));
  // Un code créé avant de devenir administrateur ne vaut plus rien.
  sql(`insert into prive.two_step (user_id, rescue, rescue_at) values ('${boss.id}', prive.rescue_print('${boss.id}', 'ABCD'), now())`); assert.equal(await use(await sign(boss.email), 'ABCD'), 'sans_secours'); assert.equal((await row(boss)).rescue, false); assert.equal(await rpc(boss.c, 'admin_me'), 'oui');
});

test('retrait par l’administrateur : avec son mot de passe seulement, et la personne est avertie', async () => {
  const a = await member('oubli'), b = await member('jamais'); await assert.rejects(off({ id: crypto.randomUUID() }), says('absent')); await assert.rejects(off(a), says('sans_code')); await Promise.all([phone(a.c), phone(b.c)]); const code = await rescue(a.c);
  for (const c of [visitor(), a.c, b.c, await sign(boss.email)]) await assert.rejects(rpc(c, 'admin_two_step_off', { p_user: a.id, p_password: PASSWORD }), { code: '42501' }); assert.equal(kept(a), '1 1');
  for (const m of [a, b]) {
    assert.equal(await off(m), null); assert.equal(kept(m), '0 0'); assert.equal(sql(`select rescue is null and rescue_at is null from prive.two_step where user_id = '${m.id}'`), 't', 'code effacé'); assert.equal(await row(m), null); assert.ok((await m.c.auth.refreshSession()).error, 'session fermée'); const back = await sign(m.email), s = await state(back); assert.deepEqual([s[0], s[2]], [null, null]); fresh(s[1]); await assert.rejects(off(m), says('sans_code'));
    assert.deepEqual((await logs()).filter((l) => l.includes(m.email)), [`Double authentification retirée pour ${m.email}`]); await phone(back); assert.deepEqual(await state(back), [false, null, null]); if (m === a) assert.equal(await use(await sign(a.email), code), 'sans_secours', 'le code est parti avec le téléphone');
    // Un nouveau code efface l'avis pour de bon, même si la personne retire ensuite sa protection.
    await rescue(back); const { data } = await back.auth.mfa.listFactors(); await back.auth.mfa.unenroll({ factorId: data.totp[0].id }); await back.auth.refreshSession(); assert.deepEqual(await state(back), [null, null, null]);
  }
});

test('le code part avec le compte, et la phrase secrète a disparu', async () => {
  const a = await member('parti'); await phone(a.c); await rescue(a.c); await rpc(boss.c, 'admin_user_delete', { p_user: a.id }); assert.equal(sql(`select count(*) from prive.two_step where user_id = '${a.id}'`), '0');
  // Sans « proof », les applications déjà installées cachent la phrase. Les anciens appels n'existent plus.
  assert.ok(!('proof' in await rpc(boss.c, 'cloud_status'))); for (const [name, args] of [['two_step_proof', { p_text: 'x' }], ['admin_two_step_off', { p_user: a.id, p_password: PASSWORD, p_proof: null }], ['admin_two_step_off', { p_user: a.id }]]) assert.equal((await boss.c.rpc(name, args)).error.code, 'PGRST202', name);
  assert.equal(sql(`select string_agg(p.proname, ' ') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'prive') and p.proname ~ 'proof|plain'`), '');
  assert.equal(sql(`select string_agg(p.oid::regprocedure::text, ' ') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'prive' and p.proname ~ 'rescue|two_step|is_boss|session_level|password_check' and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))`), '');
});

test('mot de passe de l’administrateur : demandé à chaque retrait, cinq erreurs puis une heure d’attente', async () => {
  const a = await member('garde'), tries = () => sql('select last_value % 10 from prive.password_tries'), at = (ago, n) => sql(`select setval('prive.password_tries', (extract(epoch from now())::bigint - ${ago}) * 10 + ${n})`), before = (await logs()).length; await phone(a.c); const code = await rescue(a.c);
  for (const p of ['', null]) assert.equal(await off(a, p), 'mot_de_passe'); assert.equal(tries(), '0', 'un champ vide n’est pas un essai');
  // Ni le code de secours ni le mot de passe de la personne ne remplacent celui de l'administrateur.
  sql(`update auth.users set encrypted_password = extensions.crypt('celui-de-la-personne', extensions.gen_salt('bf', 6)) where id = '${a.id}'`); for (const p of [code, 'celui-de-la-personne', PASSWORD.toUpperCase(), ` ${PASSWORD}`]) assert.equal(await off(a, p), 'mot_de_passe'); assert.equal(tries(), '4');
  // Un essai juste remet le compte à zéro.
  const b = await member('autre'); await phone(b.c); assert.equal(await off(b), null); assert.equal(tries(), '0');
  // Cinq essais envoyés ensemble sont tous comptés.
  const all = await Promise.all(Array.from({ length: 8 }, () => off(a, 'faux'))); assert.deepEqual([all.filter((x) => x === 'mot_de_passe').length, all.filter((x) => x === 'attendre_mot_de_passe').length], [4, 4]); for (const p of [PASSWORD, '']) assert.equal(await off(a, p), 'attendre_mot_de_passe');
  at(3590, 5); assert.equal(await off(a), 'attendre_mot_de_passe', 'une heure entière'); assert.equal(sql(`select count(*) from auth.mfa_factors where user_id = '${a.id}'`), '1', 'rien n’a été retiré');
  const added = (await logs()).slice(0, -before); assert.equal(added.filter((l) => l === 'Mot de passe administrateur faux').length, 9); assert.doesNotMatch(JSON.stringify(added), /faux-|celui-de|mot-de-passe-d-essai/);
  // L'attente finie, le compte repart de zéro. Des erreurs espacées de plus d'une heure ne s'additionnent pas.
  for (const n of [5, 4]) { at(3601, n); assert.equal(await off(a, 'faux'), 'mot_de_passe'); assert.equal(tries(), '1'); }
  // Deux retraits envoyés ensemble, comme un double clic : un seul se fait, et l'autre le trouve déjà fait.
  const both = await Promise.allSettled([off(a), off(a)]); assert.deepEqual(both.map((x) => x.status === 'fulfilled' ? x.value : x.reason.message).sort(), ['admin_two_step_off : sans_code', null]); assert.equal((await logs()).filter((l) => l.includes(a.email)).length, 1);
  // Rien de tout cela n'est lisible par l'application.
  for (const c of [visitor(), a.c, boss.c]) { assert.ok((await c.schema('prive').from('password_tries').select()).error); assert.ok((await c.schema('prive').rpc('password_check', { p_password: 'x' })).error); assert.ok((await c.rpc('password_check', { p_password: 'x' })).error); }
  assert.equal(sql(`select string_agg(r || has_sequence_privilege(r, 'prive.password_tries', 'usage, select, update') || has_function_privilege(r, 'prive.password_check(text)', 'execute'), ' ') from unnest(array['anon', 'authenticated']) r`), 'anonfalsefalse authenticatedfalsefalse');
});

test('mot de passe de l’administrateur : faire échouer la requête après coup n’efface pas le compte des essais', async () => {
  const a = await member('annule'); await phone(a.c); sql(`select setval('prive.password_tries', 1)`);
  // La conversion demandée dans l'adresse échoue après la fonction et annule la transaction : une table reprendrait sa valeur d'avant l'essai.
  const guess = (p_password) => boss.c.rpc('admin_two_step_off', { p_user: a.id, p_password }).select('pgrst_scalar::int');
  for (let i = 1; i <= 7; i++) { const { error } = await guess('faux-' + i); assert.equal(error?.code, '22P02'); assert.match(error.message, i < 5 ? /"mot_de_passe"/ : /"attendre_mot_de_passe"/); }
  assert.ok((await guess(PASSWORD)).error); assert.equal(await off(a), 'attendre_mot_de_passe'); assert.equal(sql(`select count(*) from auth.mfa_factors where user_id = '${a.id}'`), '1');
  sql(`select setval('prive.password_tries', 1)`); assert.equal(await off(a), null);
});
