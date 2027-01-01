/** Sécurité du compte : double authentification facultative, exigée partout par le serveur, et changement de mot de passe. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, test } from 'node:test';
import { admin, call, functions, member, newKey, PASSWORD, phone, sql, totp, turnOn, visitor } from './outils.mjs';

const TABLES = ['list_groups', 'lists', 'tasks', 'steps', 'notes', 'pins', 'files', 'categories', 'devices'];
const token = async (c) => (await c.auth.getSession()).data.session.access_token, claims = (t) => JSON.parse(Buffer.from(t.split('.')[1], 'base64url'));
const sign = async (email, password = PASSWORD) => { const c = visitor(), { error } = await c.auth.signInWithPassword({ email, password }); if (error) throw error; return c; };
const needs = ({ data, error }, what) => { assert.deepEqual([error?.code, error?.message], ['PT401', 'code_requis'], what); assert.equal(data, null, what); };
const seen = (id = crypto.randomUUID()) => ({ p_id: id, p_name: 'PC', p_system: 'windows', p_version: '0.4.4.1', p_new: true });
/** Le code suivant : Supabase refuse deux fois le même. */
const next = async (secret) => { await new Promise((ok) => setTimeout(ok, 30000 - (Date.now() % 30000) + 200)); return totp(secret); };
/** Ce que PowerSync répond à ce jeton : l'état HTTP, et les premières lignes reçues. */
async function stream(jwt) {
  const stop = new AbortController(), r = await fetch((process.env.POWERSYNC ?? 'http://127.0.0.1:54390') + '/sync/stream', { method: 'POST', headers: { authorization: `Token ${jwt}`, 'content-type': 'application/json' }, body: JSON.stringify({ raw_data: true, buckets: [], include_checksum: true, client_id: crypto.randomUUID() }), signal: stop.signal });
  if (!r.ok) return { status: r.status, text: await r.text() };
  const t = setTimeout(() => stop.abort(), 6000); let text = '';
  try { for await (const part of r.body) { text += Buffer.from(part); if (text.includes('checkpoint_complete')) break; } } catch { /* assez lu */ }
  clearTimeout(t); stop.abort(); return { status: r.status, text };
}

let online;
before(async () => { online = await functions(); });
after(() => online.close());

test('sans téléphone relié, rien ne change ; avec, le mot de passe seul n’ouvre plus rien', async () => {
  const a = await member('protege'), b = await member('voisin'); turnOn(a.id); turnOn(b.id);
  const old = await sign(a.email), pc = seen(), ok = async (r) => { const { data, error } = await r; assert.equal(error, null); return data; };
  assert.equal(await ok(old.rpc('device_join', pc)), 'ok'); await ok(old.from('tasks').insert({ id: 't1', title: 'Pain' }).select()); await ok(old.storage.from('fichiers').upload(`${a.id}/f1`, Buffer.from('sel')));
  assert.equal(claims(await token(old)).aud, 'authenticated'); assert.equal((await ok(old.rpc('cloud_status'))).active, true);

  // Relié depuis un autre appareil : la session ouverte avec le mot de passe seul est fermée, et son jeton encore valable ne sert plus à rien.
  const mine = await phone(a.c); assert.equal(claims(await token(a.c)).aal, 'aal2'); assert.equal(claims(await token(a.c)).aud, 'authenticated');
  assert.equal(sql(`select count(*) from auth.sessions where user_id = '${a.id}'`), '1'); const half = await sign(a.email); assert.equal(claims(await token(half)).aud, 'code_requis');
  for (const [name, c] of [['ancienne session', old], ['mot de passe seul', half]]) {
    for (const t of TABLES) needs(await c.from(t).select(t === 'devices' ? 'id' : '*'), `${name}, lire ${t}`);
    needs(await c.from('tasks').insert({ id: 't2', title: 'Lait' }), `${name}, ajouter`); needs(await c.from('tasks').upsert({ user_id: a.id, id: 't1', title: 'Volé' }), `${name}, remplacer`);
    needs(await c.from('tasks').update({ title: 'Volé' }).eq('id', 't1'), `${name}, modifier`); needs(await c.from('tasks').delete().eq('id', 't1'), `${name}, supprimer`); needs(await c.from('devices').update({ name: 'Volé' }).eq('id', pc.p_id), `${name}, renommer`);
    for (const [f, args] of [['cloud_status'], ['device_join', seen()], ['device_join', pc], ['device_seen', { ...pc, p_synced: true }], ['remove_device', { p_id: pc.p_id }], ['remove_other_devices', { p_id: pc.p_id }], ['redeem_license', { p_key: await newKey() }]]) needs(await c.rpc(f, args), `${name}, ${f}`);
    const box = c.storage.from('fichiers'); for (const r of [await box.download(`${a.id}/f1`), await box.list(a.id), await box.upload(`${a.id}/f2`, Buffer.from('x')), await box.remove([`${a.id}/f1`]), await box.createSignedUrl(`${a.id}/f1`, 60)]) { assert.match(r.error.message, /PT401/, `${name}, fichiers`); assert.equal(r.data, null); }
  }
  // Une table vide répond aussi par un refus : l'appareil ne doit pas la prendre pour des données supprimées.
  const empty = await member('vide'); await phone(empty.c); needs(await (await sign(empty.email)).from('notes').select(), 'table vide');
  assert.equal(sql(`select title from tasks where user_id = '${a.id}'`), 'Pain'); assert.equal(sql(`select count(*) from storage.objects where name like '${a.id}/%'`), '1');

  // Avec le code, tout revient. Les autres comptes n'ont rien vu.
  assert.equal((await half.auth.mfa.challengeAndVerify({ factorId: mine.id, code: await next(mine.secret) })).error, null); assert.equal(claims(await token(half)).aud, 'authenticated');
  for (const c of [a.c, half]) { assert.equal((await ok(c.from('tasks').select()))[0].title, 'Pain'); assert.equal((await ok(c.rpc('cloud_status'))).active, true); assert.equal(await (await ok(c.storage.from('fichiers').download(`${a.id}/f1`))).text(), 'sel'); }
  assert.equal(await ok(half.rpc('device_join', pc)), 'ok'); await ok(half.from('tasks').insert({ id: 't3', title: 'Lait' })); await ok(b.c.from('tasks').insert({ id: 't1', title: 'Voisin' })); assert.equal((await ok(b.c.from('tasks').select())).length, 1);
  // Seul le code permet de retirer le téléphone. Ensuite, le mot de passe suffit de nouveau.
  const thief = await sign(a.email); assert.ok((await thief.auth.mfa.unenroll({ factorId: mine.id })).error); assert.ok((await thief.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Pirate' })).error);
  assert.equal((await a.c.auth.mfa.unenroll({ factorId: mine.id })).error, null); assert.equal((await ok((await sign(a.email)).from('tasks').select())).length, 2); assert.equal((await ok(a.c.rpc('cloud_status'))).active, true);
});

test('PowerSync refuse la connexion au lieu de rendre une base vide', async () => {
  const a = await member('flux'); turnOn(a.id); await a.c.from('tasks').insert({ id: 't1', title: 'Pain du flux' }); await a.c.auth.refreshSession(); await new Promise((ok) => setTimeout(ok, 1500));
  const free = await stream(await token(a.c)); assert.equal(free.status, 200); assert.match(free.text, /Pain du flux/);
  await phone(a.c); const half = await sign(a.email), no = await stream(await token(half)); assert.equal(no.status, 401, no.text); assert.match(no.text, /PSYNC_S2105/); assert.doesNotMatch(no.text, /Pain du flux/);
  const full = await stream(await token(a.c)); assert.equal(full.status, 200); assert.match(full.text, /Pain du flux/);
  // Téléphone perdu : après le code de secours, la même connexion suffit, une fois son jeton renouvelé.
  const code = (await a.c.rpc('two_step_rescue')).data; assert.equal(claims(await token(half)).aud, 'code_requis'); assert.deepEqual(await half.rpc('two_step_rescue_use', { p_code: code }).then(({ data, error }) => [data, error]), [null, null]);
  assert.equal((await stream(await token(half))).status, 401, 'ancien jeton'); assert.equal((await half.auth.refreshSession()).error, null); assert.equal(claims(await token(half)).aud, 'authenticated'); const back = await stream(await token(half)); assert.equal(back.status, 200); assert.match(back.text, /Pain du flux/);
});

test('support technique : ouvert comme sans compte quand le code du téléphone manque', async () => {
  const a = await member('aide'), key = crypto.randomBytes(24).toString('hex'), auth = async (c) => ({ authorization: `Bearer ${await token(c)}` }), ask = async (c, name, body) => { const r = await call(name, body, await auth(c)); return [r.status, await r.json()]; };
  assert.deepEqual(await ask(a.c, 'support', { action: 'envoyer', id: 'aide-' + a.id, key, kind: 'probleme', part: 'Notes', device: 'PC Windows', importance: 'Utile', message: 'Bonjour', email: '', version: '1' }), [200, { ok: true }]);
  const other = await sign(a.email); let [, r] = await ask(other, 'support', { action: 'lire', keys: [] }); assert.deepEqual([r.account, r.messages.length], [true, 1]);
  await phone(a.c); const half = await sign(a.email);
  [, r] = await ask(half, 'support', { action: 'lire', keys: [] }); assert.deepEqual([r.account, r.messages.length], [false, 0]); [, r] = await ask(half, 'support', { action: 'lire', keys: [key] }); assert.equal(r.messages.length, 1);
  assert.deepEqual(await ask(half, 'support', { action: 'repondre', id: 'aide-' + a.id, reply: 'r1', text: 'Volé' }), [400, { error: 'demande' }]);
  const lost = crypto.randomBytes(24).toString('hex'); assert.deepEqual(await ask(half, 'support', { action: 'envoyer', id: 'perdu-' + a.id, key: lost, kind: 'probleme', part: 'Compte', device: 'PC Windows', importance: 'Utile', message: 'J’ai perdu mon téléphone', email: '', version: '1' }), [200, { ok: true }]);
  assert.equal(sql(`select user_id is null from feedback where id = 'perdu-${a.id}'`), 't'); [, r] = await ask(a.c, 'support', { action: 'lire', keys: [] }); assert.deepEqual([r.account, r.messages.length], [true, 1]);
});

test('mot de passe : changé sans e-mail, l’ancien ne sert plus et les autres sessions sont fermées', async () => {
  const a = await member('passe'); turnOn(a.id); const other = await sign(a.email), fresh = 'un-autre-mot-de-passe';
  // L'ancien mot de passe est vérifié dans une connexion à part, refermée ensuite : celle de l'appareil ne bouge pas.
  await assert.rejects(sign(a.email, 'faux-mot-de-passe'), /Invalid login credentials/); const check = await sign(a.email); assert.equal((await check.auth.signOut({ scope: 'local' })).error, null);
  // Le serveur redemande l'ancien : une application laissée ouverte ne suffit pas pour le remplacer.
  assert.equal((await a.c.auth.updateUser({ password: fresh })).error?.code, 'current_password_required'); assert.ok((await a.c.auth.updateUser({ password: fresh, current_password: 'faux-mot-de-passe' })).error); await sign(a.email).then((c) => c.auth.signOut({ scope: 'local' }));
  const { error } = await a.c.auth.updateUser({ password: fresh, current_password: PASSWORD }); assert.equal(error, null);
  assert.equal(sql(`select count(*) from auth.sessions where user_id = '${a.id}'`), '1'); assert.ok((await other.auth.refreshSession()).error); assert.equal((await other.from('tasks').insert({ id: 't1', title: 'Pain' })).error.code, 'PT401');
  assert.equal((await a.c.auth.refreshSession()).error, null); assert.equal((await a.c.from('tasks').insert({ id: 't1', title: 'Pain' })).error, null);
  await assert.rejects(sign(a.email), /Invalid login credentials/); await sign(a.email, fresh);
  // Avec un téléphone relié, le mot de passe seul ne permet pas de le changer.
  await phone(a.c); const half = await sign(a.email, fresh), r = await half.auth.updateUser({ password: 'mot-de-passe-du-pirate', current_password: fresh }); assert.ok(r.error, 'refusé sans le code'); assert.equal((await a.c.auth.updateUser({ password: PASSWORD, current_password: fresh })).error, null); await sign(a.email);
});
