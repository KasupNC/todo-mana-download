/** Programme d'administration : première ouverture, un seul administrateur, licences, comptes, tickets et chiffres. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { admin, call, functions, member, newKey, opening, PASSWORD, phone, sql, totp, turnOff, turnOn, visitor } from './outils.mjs';

const MO = 1024 * 1024, ago = (days) => new Date(Date.now() - days * 86400000).toISOString();
const rpc = async (c, name, args) => { const { data, error } = await c.rpc(name, args); if (error) throw Object.assign(new Error(`${name} : ${error.message}`), { code: error.code, word: error.message }); return data; };
const says = (word) => (e) => e.word === word;
const code = () => sql('select code from activation');
const bearer = async (c) => ({ authorization: `Bearer ${(await c.auth.getSession()).data.session.access_token}` });

let boss, mine;
before(async () => { await opening(); sql('delete from administrateur; delete from activation; delete from tickets; delete from feedback; delete from prive.admin_log; delete from prive.manual'); });
after(() => { sql('delete from administrateur'); });

test('première ouverture : le code lu dans Supabase, un téléphone, et une seule place', async () => {
  boss = await member('patron'); const thief = await member('voleur');
  assert.equal(await rpc(visitor(), 'admin_ready'), false);
  // Demander le code ne le montre pas, et le redemander ne le change pas.
  const first = await rpc(visitor(), 'admin_code'), k = code(); assert.match(k, /^([2-9A-HJ-NP-Z]{5}-){3}[2-9A-HJ-NP-Z]{5}$/); assert.ok(!JSON.stringify(first).includes(k)); assert.equal(first.table, 'activation'); await rpc(thief.c, 'admin_code'); assert.equal(code(), k);
  for (const c of [visitor(), thief.c]) assert.ok((await c.from('activation').select('*')).error);
  // Sans téléphone, puis sans le bon code : refusé.
  assert.equal(await rpc(thief.c, 'admin_claim', { p_code: k }), 'sans_telephone'); await phone(thief.c); for (const p_code of ['', 'AAAAA-AAAAA-AAAAA-AAAAA', null]) assert.equal(await rpc(thief.c, 'admin_claim', { p_code }), 'code_faux');
  assert.ok((await visitor().rpc('admin_claim', { p_code: k })).error); assert.equal(await rpc(boss.c, 'admin_me'), 'a_activer');
  mine = await phone(boss.c); assert.equal(await rpc(boss.c, 'admin_me'), 'a_activer'); sql("update activation set valable_jusqua = now() - interval '1 second'"); assert.equal(await rpc(boss.c, 'admin_claim', { p_code: k }), 'code_faux', 'trop tard');
  await rpc(visitor(), 'admin_code'); const good = code(); assert.notEqual(good, k); assert.equal(await rpc(boss.c, 'admin_claim', { p_code: ` ${good.toLowerCase().replaceAll('-', ' ')} ` }), null);
  // La porte est fermée.
  assert.equal(await rpc(visitor(), 'admin_ready'), true); assert.equal(await rpc(visitor(), 'admin_code'), null); assert.equal(code(), ''); assert.equal(await rpc(thief.c, 'admin_claim', { p_code: good }), 'deja_pris');
  assert.equal(await rpc(boss.c, 'admin_me'), 'oui'); assert.equal(await rpc(thief.c, 'admin_me'), 'non');
});

test('toutes les fonctions sont fermées aux autres, et au mot de passe seul', async () => {
  const other = await member(), half = visitor(); await phone(other.c); turnOn(other.id); await half.auth.signInWithPassword({ email: boss.email, password: PASSWORD });
  const all = JSON.parse(sql("select json_agg(json_build_object('name', p.proname, 'args', (select coalesce(json_object_agg(n, null), '{}') from unnest(p.proargnames) n))) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'admin\\_%' and p.proname not in ('admin_ready', 'admin_code', 'admin_claim', 'admin_me')"));
  assert.ok(all.length >= 18, `${all.length} fonctions`);
  for (const { name, args } of all) for (const c of [visitor(), other.c, half]) { const { error } = await c.rpc(name, args); assert.equal(error?.code, '42501', name); }
  for (const t of ['administrateur', 'tickets', 'feedback', 'support_replies', 'licenses']) for (const c of [visitor(), other.c, boss.c]) assert.ok((await c.from(t).select('*')).error, t);
  assert.ok((await half.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Pirate' })).error, 'le mot de passe seul ne permet pas d’ajouter un téléphone');
  // Avec le code du téléphone, une nouvelle session marche ; fermée, elle est refusée tout de suite, même si son jeton est encore valable.
  await new Promise((ok) => setTimeout(ok, 30000 - (Date.now() % 30000) + 200)); const v = await half.auth.mfa.challengeAndVerify({ factorId: mine.id, code: totp(mine.secret) }); assert.equal(v.error, null); assert.equal(await rpc(half, 'admin_me'), 'oui'); await rpc(half, 'admin_users');
  sql(`delete from auth.sessions where id = '${JSON.parse(Buffer.from((await half.auth.getSession()).data.session.access_token.split('.')[1], 'base64url')).session_id}'`); assert.equal(await rpc(half, 'admin_me'), 'non'); await assert.rejects(rpc(half, 'admin_users'), { code: '42501' });
});

test('deuxième téléphone, téléphone perdu, et tout recommencer', async () => {
  const again = await member('autre'), second = await phone(boss.c, 'Tablette'); assert.equal(await rpc(boss.c, 'admin_me'), 'oui'); assert.equal(sql('select cardinality(factors) from administrateur'), '2');
  assert.equal((await boss.c.auth.mfa.unenroll({ factorId: mine.id })).error, null); mine = second; await boss.c.auth.refreshSession(); assert.equal(await rpc(boss.c, 'admin_me'), 'oui'); assert.equal(sql('select cardinality(factors) from administrateur'), '1');
  // Tous les téléphones retirés à la main dans Supabase : un nouveau téléphone, relié avec le mot de passe seul, n'ouvre rien.
  sql(`delete from auth.mfa_factors where user_id = '${boss.id}'`); const thief = visitor(); await thief.auth.signInWithPassword({ email: boss.email, password: PASSWORD }); await phone(thief, 'Pirate'); assert.equal(await rpc(thief, 'admin_me'), 'non'); await assert.rejects(rpc(thief, 'admin_users'), { code: '42501' });
  // Effacer la ligne rouvre la première ouverture, téléphones retirés et sessions fermées.
  sql('delete from administrateur'); assert.equal(sql(`select count(*) from auth.mfa_factors where user_id = '${boss.id}'`), '0'); assert.ok((await thief.auth.refreshSession()).error);
  boss.c = visitor(); await boss.c.auth.signInWithPassword({ email: boss.email, password: PASSWORD }); mine = await phone(boss.c); await rpc(boss.c, 'admin_code'); assert.equal(await rpc(boss.c, 'admin_claim', { p_code: code() }), null); await assert.rejects(rpc(again.c, 'admin_users'), { code: '42501' });
});

test('comptes : liste sans contenu, espace, suspension, suppression', async () => {
  const [user, free, lic] = await Promise.all([member('actif'), member('gratuit'), member('licence')]); turnOn(user.id); await rpc(lic.c, 'redeem_license', { p_key: await newKey({ p_note: 'Concours', p_months: 3 }) });
  const secret = { user_id: user.id, id: 't', title: 'Rendez-vous secret' }; assert.equal((await user.c.from('tasks').upsert(secret)).error, null); assert.equal((await user.c.storage.from('fichiers').upload(`${user.id}/f`, Buffer.alloc(1000))).error, null);
  await user.c.rpc('device_seen', { p_id: crypto.randomUUID(), p_name: 'PC du salon', p_system: 'windows', p_version: '0.4.1.4', p_synced: true, p_new: true });
  const list = await rpc(boss.c, 'admin_users'), of = (m, l = list) => l.find((u) => u.id === m.id), p = of(user); assert.ok(!JSON.stringify(list).includes('secret'));
  assert.equal(of(boss).admin, true); assert.equal(p.admin, false); assert.ok(p.data_on_at && p.files_on_at); assert.deepEqual([p.data_until, p.files_until], [null, null]); assert.equal(p.space.files, 1000); assert.equal(p.space.used, 1000 + p.space.text); assert.ok(p.space.text > 0); assert.deepEqual([p.space.total, p.space.own], [5 * MO, null]); assert.equal(p.devices[0].name, 'PC du salon'); assert.ok(p.seen_at >= p.created_at);
  assert.deepEqual([of(free).data_on_at, of(free).files_on_at, of(free).license, of(free).devices, of(free).space], [null, null, null, [], { used: 0, files: 0, text: 0, total: 5 * MO, text_total: 5 * MO, own: null }]); assert.deepEqual([of(lic).license.note, of(lic).data_on_at, of(lic).space.total], ['Concours', null, 25 * MO]); turnOff(user.id, 10); const off = of(user, await rpc(boss.c, 'admin_users')); for (const d of [off.data_until, off.files_until]) assert.equal(Math.round((new Date(d) - Date.now()) / 86400000), 20); turnOn(user.id);
  await rpc(boss.c, 'admin_user_space', { p_user: user.id, p_space: 40 * MO }); assert.equal((await rpc(user.c, 'cloud_status')).space.total, 40 * MO); await rpc(boss.c, 'admin_user_space', { p_user: user.id, p_space: null }); assert.equal((await rpc(user.c, 'cloud_status')).space.total, 5 * MO);
  await rpc(boss.c, 'admin_user_suspend', { p_user: user.id, p_on: true }); assert.equal((await rpc(user.c, 'cloud_status')).suspended, true); await rpc(boss.c, 'admin_user_suspend', { p_user: user.id, p_on: false }); assert.equal((await rpc(user.c, 'cloud_status')).active, true);
  // Suppression : jamais soi-même ; puis tout part, fichiers compris.
  for (const f of ['admin_user_delete', 'admin_user_suspend']) await assert.rejects(rpc(boss.c, f, { p_user: boss.id, ...(f.endsWith('d') ? { p_on: true } : {}) }), says('soi_meme')); await assert.rejects(rpc(boss.c, 'admin_user_delete', { p_user: crypto.randomUUID() }), says('absent'));
  await rpc(boss.c, 'admin_user_delete', { p_user: user.id });
  assert.equal(sql(`select (select count(*) from tasks where user_id = '${user.id}') + (select count(*) from auth.users where id = '${user.id}')`), '0'); assert.equal((await admin.rpc('erasable_files', { p_limit: 1000 })).data.filter((n) => n.startsWith(user.id)).length, 1, 'ses fichiers sont à effacer');
  const log = (await rpc(boss.c, 'admin_log')).map((l) => l.text); assert.equal(log[0], 'Un compte a été supprimé depuis l’administration'); assert.ok(log.includes('Place en ligne de [compte supprimé] : 40 Mo')); assert.ok(!JSON.stringify(log).includes(user.email), 'l’adresse ne reste pas dans le journal');
});

test('service : ouvrir, fermer, régler, mettre en pause et repartir', async () => {
  const get = () => rpc(boss.c, 'admin_service'), set = (p) => rpc(boss.c, 'admin_service_set', { p }), shown = async () => (await visitor().rpc('service')).data; let x = await get();
  assert.deepEqual(Object.keys(x).sort(), ['data', 'devices', 'file_max', 'files', 'files_total', 'paused', 'paused_at', 'places', 'signup', 'space', 'text_max', 'totals']); assert.deepEqual([x.signup, x.data, x.files, x.paused, x.paused_at, x.space, x.file_max, x.text_max, x.devices, x.places, x.files_total], [true, true, true, false, null, 5 * MO, MO, 5 * MO, 2, null, 800 * MO]); assert.equal(x.totals.bytes, Number(sql("select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects where bucket_id = 'fichiers'")));
  // L'administrateur ne se compte pas, même s'il a activé la sauvegarde.
  turnOn(boss.id); assert.deepEqual((await get()).totals, x.totals); const a = await member(); turnOn(a.id, false); let t = (await get()).totals; assert.deepEqual([t.accounts, t.data, t.files], [x.totals.accounts + 1, x.totals.data + 1, x.totals.files]); sql(`update accounts set data_on_at = null, files_on_at = null where user_id = '${boss.id}'`);
  try {
    assert.deepEqual(await set({ signup: false, files: false, space: 10 * MO, file_max: 2 * MO, text_max: 8 * MO, devices: 5, places: 90000, files_total: 2048 * MO }), await get()); assert.equal((await get()).files_total, 2048 * MO); assert.equal(sql('select prive.project_room(1900 * 1048576::bigint)'), 't'); assert.deepEqual(await shown(), { signup: false, data: true, files: false, paused: false, space: 10 * MO, file_max: 2 * MO, devices: 5 }); assert.equal(sql("select file_size_limit from storage.buckets where id = 'fichiers'"), String(2 * MO)); assert.equal((await rpc(a.c, 'cloud_status')).space.total, 10 * MO);
    assert.equal((await set({ places: null })).places, null); assert.equal((await set({})).space, 10 * MO, 'rien à changer');
    for (const p of [null, [], 'x', { prix: 1 }, { data: 'true' }, { data: null }, { space: -1 }, { space: 1.5 }, { space: '5' }, { space: null }, { space: 2 * 1024 * MO }, { file_max: 1000 }, { text_max: 0 }, { devices: 0 }, { devices: 11 }, { places: 2_000_000 }, { files_total: 50 * MO }, { files_total: null }, { files_total: 2 * 1024 * 1024 * MO }]) assert.ok((await boss.c.rpc('admin_service_set', { p })).error, JSON.stringify(p)); assert.equal((await get()).space, 10 * MO, 'un refus ne change rien');
    // Éteinte depuis 29 jours, puis quarante jours de pause : il reste un jour au retour, et l'avertissement envoyé attend aussi.
    const b = await member(); turnOn(b.id); await b.c.from('tasks').upsert({ user_id: b.id, id: 't', title: 'x' }); x = await set({ paused: true }); assert.equal(x.paused, true); assert.ok(x.paused_at); assert.equal((await set({ paused: true })).paused_at, x.paused_at); assert.equal((await shown()).paused, true); assert.equal((await rpc(a.c, 'cloud_status')).paused, true);
    sql(`update app_config set value = (now() - interval '40 days')::text where key = 'paused_at'`); turnOff(b.id, 69); sql(`insert into prive.mails (user_id, kind, about, sent_at) values ('${b.id}', 'inactif', now(), now() - interval '45 days')`); x = await set({ paused: false }); assert.deepEqual([x.paused, x.paused_at], [false, null]);
    const left = (new Date((await rpc(b.c, 'cloud_status')).data_until) - Date.now()) / 86400000; assert.ok(left > 0.9 && left < 1.1, left); assert.equal(sql(`select round(extract(epoch from now() - sent_at) / 86400) from prive.mails where user_id = '${b.id}'`), '5');
    const log = (await rpc(boss.c, 'admin_log', { p_limit: 12 })).map((l) => l.text); for (const line of ['Inscriptions fermées', 'Fichiers en ligne : activations fermées', 'Place pour les fichiers : 10 Mo', 'Taille d\'un fichier : 2 Mo', 'Place pour les textes : 8 Mo', 'Appareils par compte : 5', 'Sauvegardes activées au plus : 90000', 'Place pour les fichiers de tous les comptes : 2048 Mo', 'Sauvegardes activées : sans limite', 'Service en pause', 'Service remis en marche']) assert.equal(log.filter((l) => l === line).length, 1, line);
  } finally { await opening(); }
});

test('licences : créer, prolonger, changer l’espace, désactiver', async () => {
  const one = async (tail) => (await rpc(boss.c, 'admin_licenses')).find((l) => l.tail === tail.slice(-5)), months = (l, from = Date.now()) => Math.round((new Date(l.ends_at) - from) / 86400000 / 30.44), user = await member();
  const keys = await rpc(boss.c, 'admin_license_create', { p_note: 'Association', p_count: 3, p_months: 6, p_until: null, p_activate_before: null, p_space: 5 * MO }); assert.equal(keys.length, 3); assert.equal(new Set(keys).size, 3); const [k] = keys;
  let l = await one(k); assert.deepEqual([l.note, l.months, l.space, l.email, l.activated_at], ['Association 1', 6, 5 * MO, null, null]); assert.ok(!JSON.stringify(await rpc(boss.c, 'admin_licenses')).includes(k));
  await rpc(boss.c, 'admin_license_extend', { p_id: l.id, p_months: 1 }); assert.equal((await one(k)).months, 7); assert.equal(await rpc(user.c, 'redeem_license', { p_key: k }), null); l = await one(k); assert.equal(l.email, user.email); assert.equal(months(l), 7);
  await rpc(boss.c, 'admin_license_extend', { p_id: l.id, p_months: 3 }); assert.equal(months(await one(k)), 10); sql(`update licenses set ends_at = now() - interval '40 days' where id = '${l.id}'`); await rpc(boss.c, 'admin_license_extend', { p_id: l.id, p_months: 1 }); assert.equal(months(await one(k)), 1, 'repart d’aujourd’hui');
  await rpc(boss.c, 'admin_license_space', { p_id: l.id, p_space: 60 * MO }); assert.equal((await rpc(user.c, 'cloud_status')).space.total, 60 * MO);
  await rpc(boss.c, 'admin_license_revoke', { p_id: l.id }); assert.equal((await rpc(user.c, 'cloud_status')).space.total, 5 * MO); await assert.rejects(rpc(boss.c, 'admin_license_extend', { p_id: l.id, p_months: 1 }), says('arretee')); await rpc(boss.c, 'admin_license_revoke', { p_id: l.id, p_on: false }); assert.equal((await rpc(user.c, 'cloud_status')).space.total, 60 * MO);
  await rpc(boss.c, 'admin_license_extend', { p_id: l.id, p_months: null }); l = await one(k); assert.deepEqual([l.ends_at, l.months, l.until], [null, null, null]); assert.equal((await rpc(user.c, 'cloud_status')).license.ends_at, null); await assert.rejects(rpc(boss.c, 'admin_license_extend', { p_id: l.id, p_months: 1 }), says('a_vie'));
  const [fixed] = await rpc(boss.c, 'admin_license_create', { p_note: '', p_count: 1, p_until: new Date(Date.now() + 10 * 86400000).toISOString() }); l = await one(fixed); await rpc(boss.c, 'admin_license_extend', { p_id: l.id, p_months: 1 }); assert.ok(new Date((await one(fixed)).until) > new Date(l.until));
  await assert.rejects(rpc(boss.c, 'admin_license_create', { p_note: '', p_count: 51 }), says('nombre')); await assert.rejects(rpc(boss.c, 'admin_license_create', { p_note: '', p_until: ago(1) }), says('date'));
  const log = (await rpc(boss.c, 'admin_log')).map((x) => x.text); assert.ok(log.includes('3 clés créées pour Association')); assert.ok(log.includes(`Clé …${k.slice(-5)} (Association 1) prolongée : à vie`)); assert.ok(!JSON.stringify(log).includes(k));
});

test('tickets : créés depuis un message, suivis jusqu’à la fin', async () => {
  const row = (id, message) => ({ id, kind: 'Problème', part: 'Listes', device: 'PC Windows', importance: 'Gênant', message, email: 'camille@exemple.fr', version: '0.4.1.4' }); for (const [id, m] of [['m1', 'La liste ne s’ouvre plus.'], ['m2', 'Même souci que tout le monde.'], ['m3', 'Merci !']]) await admin.from('feedback').insert(row(id, m)); // un par un : reçus ensemble, leur ordre serait au hasard
  const msg = async (id) => { const m = (await rpc(boss.c, 'admin_feedback')).find((x) => x.id === id); return m && [m.state, m.ticket]; }, ticket = async (id) => (await rpc(boss.c, 'admin_tickets')).find((t) => t.id === id), set = (id, p_change) => rpc(boss.c, 'admin_ticket_set', { p_id: id, p_change }); assert.deepEqual(await msg('m1'), ['new', null]);
  const steps = [{ text: 'Reproduire', done: false }, { text: 'Corriger', done: false }], n = await rpc(boss.c, 'admin_ticket_create', { p_title: ' Liste bloquée ', p_kind: 'souci', p_steps: steps, p_note: 'Vu avec la 0.4.1.4.', p_feedback: 'm1' }); assert.equal(typeof n, 'number'); assert.deepEqual([await msg('m1'), await msg('m2')], [['ticket', n], ['new', null]]);
  let t = await ticket(n); assert.deepEqual(Object.keys(t).sort(), ['closed_at', 'created_at', 'due', 'feedback', 'id', 'kind', 'note', 'priority', 'state', 'steps', 'title', 'version']); assert.deepEqual([t.title, t.kind, t.priority, t.state, t.due, t.version, t.steps, t.closed_at, t.feedback], ['Liste bloquée', 'souci', 2, 'afaire', null, '', steps, null, ['m1']]);
  await rpc(boss.c, 'admin_ticket_link', { p_id: n, p_feedback: 'm2' }); steps[0].done = true; await set(n, { steps, priority: 1, due: '2027-01-15', state: 'encours' }); t = await ticket(n); assert.deepEqual([t.steps, t.priority, t.due, t.state, t.note, t.feedback], [steps, 1, '2027-01-15', 'encours', 'Vu avec la 0.4.1.4.', ['m1', 'm2']]);
  await set(n, { state: 'termine', version: '0.4.1.5' }); t = await ticket(n); assert.ok(t.closed_at); assert.equal(t.version, '0.4.1.5'); assert.deepEqual([await msg('m1'), await msg('m2')], [['done', n], ['done', n]]); await assert.rejects(rpc(boss.c, 'admin_ticket_link', { p_id: n, p_feedback: 'm3' }), says('termine'));
  await set(n, { state: 'atester', due: null }); t = await ticket(n); assert.deepEqual([t.closed_at, t.due], [null, null]); assert.deepEqual(await msg('m2'), ['ticket', n]);
  const own = await rpc(boss.c, 'admin_ticket_create', { p_title: 'Renouveler la clé Paddle', p_kind: 'interne', p_steps: null, p_note: null, p_feedback: null }); assert.equal(own, n + 1); assert.deepEqual((await ticket(own)).steps, []); await assert.rejects(rpc(boss.c, 'admin_ticket_link', { p_id: own, p_feedback: 'm1' }), says('deja'));
  await assert.rejects(set(n, { id: 5 }), says('champ')); for (const bad of [{ state: 'perdu' }, { priority: 4 }, { title: ' ' }, { steps: [{ text: 'x' }] }, { steps: {} }]) await assert.rejects(set(n, bad), { code: '23514' }); await assert.rejects(set(999999, {}), says('absent'));
  await assert.rejects(rpc(boss.c, 'admin_feedback_set', { p_id: 'm1', p_state: 'done', p_note: null }), says('ticket')); await rpc(boss.c, 'admin_feedback_set', { p_id: 'm1', p_state: null, p_note: 'Vu.' }); { const m1 = (await rpc(boss.c, 'admin_feedback')).find((m) => m.id === 'm1'); assert.deepEqual([m1.state, m1.note], ['ticket', 'Vu.']); } await rpc(boss.c, 'admin_feedback_set', { p_id: 'm3', p_state: 'done', p_note: 'Répondu.' }); await rpc(boss.c, 'admin_feedback_set', { p_id: 'm3', p_state: 'new', p_note: null }); const m3 = (await rpc(boss.c, 'admin_feedback')).find((m) => m.id === 'm3'); assert.deepEqual([m3.state, m3.note], ['new', 'Répondu.']);
  await rpc(boss.c, 'admin_ticket_delete', { p_id: n }); assert.equal(await ticket(n), undefined); assert.deepEqual(await msg('m1'), ['new', null]); await rpc(boss.c, 'admin_feedback_delete', { p_id: 'm1' }); assert.equal(await msg('m1'), undefined);
  assert.deepEqual((await rpc(boss.c, 'admin_log', { p_limit: 6 })).map((l) => l.text), ['Message du Support technique supprimé', `Ticket n° ${n} supprimé : Liste bloquée`, `Ticket n° ${own} créé : Renouveler la clé Paddle`, `Ticket n° ${n} rouvert : Liste bloquée`, `Ticket n° ${n} terminé : Liste bloquée`, `Ticket n° ${n} créé : Liste bloquée`]);
});

test('support : répondre, corriger, supprimer en prévenant la personne', async () => {
  await admin.from('feedback').delete().neq('id', ''); const print = (k) => crypto.createHash('sha256').update(k).digest('hex'), key = (id) => `cle-${id}`.padEnd(40, 'x'); const u = await member('support');
  const row = (id, more) => ({ id, kind: 'souci', part: 'Listes', device: 'PC Windows', importance: 'Gênant', message: `Texte ${id}`, email: 'camille@exemple.fr', version: '0.4.3', note: '', ...more }); { const { error } = await admin.from('feedback').insert([row('s1', { key_hash: print(key('s1')) }), row('s2', { user_id: u.id }), row('s3')]); assert.equal(error, null); }
  const msg = async (id) => (await rpc(boss.c, 'admin_feedback')).find((x) => x.id === id), read = async (...ids) => (await admin.rpc('support_read', { p_keys: ids.map((i) => print(key(i))), p_user: null })).data, answer = (id, reply, p_text) => admin.rpc('support_answer', { p_id: id, p_keys: [print(key(id))], p_user: null, p_reply: reply, p_text, p_sender: '' });
  assert.deepEqual([(await msg('s1')).can_reply, (await msg('s2')).can_reply, (await msg('s3')).can_reply], [true, true, false]); await assert.rejects(rpc(boss.c, 'admin_reply', { p_id: 's3', p_text: 'x' }), says('sans_reponse')); await assert.rejects(rpc(boss.c, 'admin_reply', { p_id: 'rien', p_text: 'x' }), says('absent'));
  // Répondre marque « traité », écrire à nouveau remet « à lire ».
  const n = await rpc(boss.c, 'admin_reply', { p_id: 's1', p_text: ' Corrigé demain. ' }); let m = await msg('s1'); assert.deepEqual([m.state, m.unread, m.replies.map((r) => [r.id, r.author, r.text])], ['done', false, [[n, 'equipe', 'Corrigé demain.']]]);
  assert.equal((await answer('s1', 'p1', 'Merci !')).data, true); m = await msg('s1'); assert.deepEqual([m.state, m.unread, m.replies.length], ['new', true, 2]); await rpc(boss.c, 'admin_feedback_read', { p_id: 's1' }); assert.equal((await msg('s1')).unread, false);
  // Corriger ou retirer seulement ses propres réponses.
  await rpc(boss.c, 'admin_reply_edit', { p_reply: n, p_text: 'Corrigé.' }); assert.equal((await read('s1')).messages[0].replies[0].text, 'Corrigé.'); await assert.rejects(rpc(boss.c, 'admin_reply_edit', { p_reply: 'p1', p_text: 'x' }), says('absent')); await assert.rejects(rpc(boss.c, 'admin_reply_delete', { p_reply: 'p1' }), says('absent')); for (const bad of [' ', 'x'.repeat(4001)]) await assert.rejects(rpc(boss.c, 'admin_reply_edit', { p_reply: n, p_text: bad }), { code: '23514' });
  // Une réponse à toutes les personnes d'un ticket, sans changer l'état du ticket.
  const t = await rpc(boss.c, 'admin_ticket_create', { p_title: 'Liste', p_kind: 'souci', p_steps: null, p_note: null, p_feedback: 's1' }); for (const id of ['s2', 's3']) await rpc(boss.c, 'admin_ticket_link', { p_id: t, p_feedback: id }); assert.equal(await rpc(boss.c, 'admin_ticket_reply', { p_id: t, p_text: 'Version prête.' }), 2);
  assert.deepEqual([(await msg('s1')).replies.at(-1).text, (await msg('s2')).replies.at(-1).text, (await msg('s3')).replies, (await msg('s1')).state], ['Version prête.', 'Version prête.', [], 'ticket']); await answer('s1', 'p2', 'Ça marche.'); m = await msg('s1'); assert.deepEqual([m.state, m.unread], ['ticket', true]);
  // Supprimer efface les textes et garde un avis ; sans clé ni compte, rien ne reste.
  await rpc(boss.c, 'admin_reply_delete', { p_reply: n }); await rpc(boss.c, 'admin_feedback_delete', { p_id: 's1' }); assert.equal(await msg('s1'), undefined); await assert.rejects(rpc(boss.c, 'admin_feedback_delete', { p_id: 's1' }), says('absent')); assert.deepEqual((await rpc(boss.c, 'admin_tickets')).find((x) => x.id === t).feedback.sort(), ['s2', 's3']);
  const left = (await admin.from('feedback').select('*').eq('id', 's1')).data[0]; assert.deepEqual([left.message, left.email, left.note, left.device, left.version], ['', '', '', '', '']); assert.equal((await admin.from('support_replies').select('id').eq('feedback_id', 's1')).data.length, 0); const x = await read('s1'); assert.deepEqual([x.messages, x.removed.map((r) => [r.id, r.kind, r.part])], [[], [['s1', 'souci', 'Listes']]]); assert.equal((await answer('s1', 'p3', 'x')).data, false);
  await rpc(boss.c, 'admin_feedback_delete', { p_id: 's3' }); assert.equal((await admin.from('feedback').select('id').eq('id', 's3')).data.length, 0); await admin.rpc('support_dismiss', { p_id: 's1', p_keys: [print(key('s1'))], p_user: null }); assert.deepEqual((await read('s1')).removed, []);
  for (const c of [visitor(), u.c]) for (const [f, p] of [['admin_reply', { p_id: 's2', p_text: 'x' }], ['admin_reply_edit', { p_reply: n, p_text: 'x' }], ['admin_reply_delete', { p_reply: n }], ['admin_ticket_reply', { p_id: t, p_text: 'x' }], ['admin_feedback_read', { p_id: 's2' }]]) await assert.rejects(rpc(c, f, p), { code: '42501' }, f);
  await rpc(boss.c, 'admin_ticket_delete', { p_id: t });
});

test('groupes : ranger les personnes, sans leur donner de droit', async () => {
  const [a, b, c] = await Promise.all([member(), member(), member()]), groups = () => rpc(boss.c, 'admin_groups'), one = async (id) => (await groups()).find((g) => g.id === id), nobody = crypto.randomUUID(); assert.deepEqual(await groups(), []);
  const id = await rpc(boss.c, 'admin_group_create', { p_name: '  Club   de voile ', p_kind: 'association', p_note: 'Contact : Camille', p_users: [a.id, a.id, nobody] }); let g = await one(id);
  assert.deepEqual(Object.keys(g).sort(), ['created_at', 'id', 'kind', 'members', 'name', 'note']); assert.deepEqual([g.name, g.kind, g.note, g.members], ['Club de voile', 'association', 'Contact : Camille', [a.id]]);
  await rpc(boss.c, 'admin_group_members', { p_id: id, p_add: [a.id, b.id, c.id, nobody], p_remove: null }); await rpc(boss.c, 'admin_group_members', { p_id: id, p_add: [], p_remove: [a.id] }); assert.deepEqual((await one(id)).members.sort(), [b.id, c.id].sort());
  // Une personne peut être dans deux groupes ; les noms se suivent dans l'ordre, et un nom ne sert qu'une fois.
  const other = await rpc(boss.c, 'admin_group_create', { p_name: 'atelier Durand', p_kind: 'entreprise', p_note: null, p_users: [b.id] }); assert.deepEqual((await groups()).map((x) => x.name), ['atelier Durand', 'Club de voile']);
  for (const [p_name, p_kind, word] of [['CLUB DE VOILE', 'autre', 'nom'], ['  ', 'autre', 'champ'], [null, 'autre', 'champ'], ['x'.repeat(81), 'autre', 'champ'], ['Autre', 'secte', 'champ']]) await assert.rejects(rpc(boss.c, 'admin_group_create', { p_name, p_kind, p_note: '', p_users: null }), says(word));
  await rpc(boss.c, 'admin_group_set', { p_id: other, p_change: { kind: 'autre' } }); await rpc(boss.c, 'admin_group_set', { p_id: other, p_change: { name: 'Atelier Martin', note: 'Repris' } }); g = await one(other); assert.deepEqual([g.name, g.kind, g.note, g.members], ['Atelier Martin', 'autre', 'Repris', [b.id]]);
  for (const [p_change, word] of [[{ name: 'club de voile' }, 'nom'], [{ name: null }, 'champ'], [{ id: nobody }, 'champ'], [null, 'champ']]) await assert.rejects(rpc(boss.c, 'admin_group_set', { p_id: other, p_change }), says(word));
  // Rien pour les autres comptes, et aucun droit en plus.
  await assert.rejects(rpc(b.c, 'admin_groups'), { code: '42501' }); await assert.rejects(rpc(b.c, 'admin_group_members', { p_id: id, p_add: [a.id] }), { code: '42501' }); assert.equal((await rpc(b.c, 'cloud_status')).active, false);
  // Une clé par membre choisi, toutes ou aucune.
  const give = (p_users, more = {}) => rpc(boss.c, 'admin_group_licenses', { p_id: id, p_users, p_months: 12, p_until: null, p_activate_before: null, p_space: 5 * MO, ...more }), count = async () => (await rpc(boss.c, 'admin_licenses')).length, before = await count();
  for (const [ask, word] of [[[[]], 'nombre'], [[[a.id]], 'nombre'], [[null], 'nombre'], [[[b.id], { p_until: ago(1) }], 'date']]) await assert.rejects(give(...ask), says(word)); await assert.rejects(rpc(b.c, 'admin_group_licenses', { p_id: id, p_users: [b.id] }), { code: '42501' }); assert.equal(await count(), before);
  const keys = await give([c.id, b.id, a.id]); assert.deepEqual(keys.map((k) => k.email), [b.email, c.email].sort()); assert.deepEqual(keys.map((k) => k.user_id).sort(), [b.id, c.id].sort()); assert.equal(await count(), before + 2);
  const mine = keys.find((k) => k.user_id === b.id).key, l = (await rpc(boss.c, 'admin_licenses')).find((x) => x.tail === mine.slice(-5)); assert.deepEqual([l.note, l.months, l.space, l.email], [`Club de voile, ${b.email}`, 12, 5 * MO, null]); assert.equal(await rpc(b.c, 'redeem_license', { p_key: mine }), null); assert.equal((await rpc(b.c, 'cloud_status')).license.tail, mine.slice(-5));
  // Un compte supprimé quitte ses groupes ; un groupe supprimé garde les comptes.
  await rpc(boss.c, 'admin_user_delete', { p_user: c.id }); assert.deepEqual((await one(id)).members, [b.id]); await rpc(boss.c, 'admin_group_delete', { p_id: id }); assert.equal(await one(id), undefined); assert.ok((await rpc(boss.c, 'admin_users')).some((u) => u.id === b.id));
  for (const [f, more] of [['admin_group_delete', {}], ['admin_group_members', { p_add: [a.id] }], ['admin_group_set', { p_change: {} }]]) await assert.rejects(rpc(boss.c, f, { p_id: id, ...more }), says('absent'));
  await rpc(boss.c, 'admin_group_delete', { p_id: other }); assert.deepEqual((await rpc(boss.c, 'admin_log', { p_limit: 9 })).map((x) => x.text), ['Groupe « Atelier Martin » supprimé', 'Groupe « Club de voile » supprimé', 'Un compte a été supprimé depuis l’administration', '2 clés créées pour le groupe « Club de voile »', 'Groupe « atelier Durand » renommé « Atelier Martin »', 'Groupe « atelier Durand » créé, 1 personne ajoutée', '1 personne retirée du groupe « Club de voile »', '2 personnes ajoutées au groupe « Club de voile »', 'Groupe « Club de voile » créé, 1 personne ajoutée']);
});

test('chiffres : base, appareils, valeurs saisies à la main', async () => {
  await rpc(boss.c, 'admin_manual', { p_name: 'powersync_synced_go', p_value: '1,2' }); const s = await rpc(boss.c, 'admin_services'); assert.ok(s.supabase.database > 5 * MO); assert.ok(s.supabase.users >= 3 && s.supabase.active_month >= 1 && s.supabase.active_month <= s.supabase.users); assert.equal(s.manual.powersync_synced_go.value, '1,2'); assert.ok(s.manual.powersync_synced_go.at);
  sql("update devices set last_sync = now() - interval '1 day'; update prive.device_peaks set n = 0"); const a = await member(); turnOn(a.id);
  for (let i = 0; i < 2; i++) await a.c.rpc('device_seen', { p_id: crypto.randomUUID(), p_name: 'PC', p_system: 'windows', p_version: '1', p_synced: true, p_new: true }); assert.deepEqual((await rpc(boss.c, 'admin_services')).powersync, { devices_now: 2, devices_peak_month: 2 });
  sql(`update devices set last_sync = now() - interval '1 hour' where user_id = '${a.id}'`); assert.deepEqual((await rpc(boss.c, 'admin_services')).powersync, { devices_now: 0, devices_peak_month: 2 }); await rpc(boss.c, 'admin_manual', { p_name: 'powersync_synced_go', p_value: null }); assert.deepEqual((await rpc(boss.c, 'admin_services')).manual, {}); await rpc(boss.c, 'admin_manual', { p_name: 'frais', p_value: 'x'.repeat(2000) }); assert.deepEqual((await rpc(boss.c, 'admin_log', { p_limit: 2 })).map((l) => l.text), ['Taux et frais réglés', 'Chiffres de PowerSync réglés']);
});

test('chiffres officiels : consommation de Supabase, pour l’administrateur seulement', async () => {
  let closed = null; const usage = http.createServer((q, r) => {
    if (closed) { r.writeHead(403, { 'content-type': 'application/json' }); return r.end(JSON.stringify({ error: { code: 'forbidden', message: 'Forbidden', description: closed } })); }
    const u = new URL(q.url, 'http://x'), send = (data, code = 200) => { r.writeHead(code, { 'content-type': 'application/json' }); r.end(JSON.stringify({ data })); }; if (q.headers.authorization !== 'Bearer sbp_essai') return send(null, 401);
    if (u.pathname === '/v2/organizations/mon-org/billing/subscription') return send({ attributes: { plan: { id: 'free', name: 'Free' }, billing_cycle: { start: ago(10), end: ago(-20) }, rates: [{ meter: 'egress', unit: { base_units: 1e9 }, included: { quantity: 5 } }] } });
    if (u.pathname === '/v2/public/usage-meter-catalog') return send([{ id: 'egress', attributes: { unit: 'byte', display_aggregation: 'sum' } }, { id: 'storage_size', attributes: { unit: 'byte', display_aggregation: 'last' } }]);
    const m = u.pathname.split('/').at(-1); assert.ok(u.searchParams.get('start_at') < u.searchParams.get('end_at')); send({ attributes: m === 'storage_size' ? { aggregation: 'sum', summary: { quantity: 99 }, buckets: [{ quantity: 1e9 }, { quantity: 5e8 }] } : { aggregation: 'sum', summary: { quantity: 1234 }, buckets: [] } });
  }); await new Promise((ok) => usage.listen(54396, '127.0.0.1', ok));
  const other = await member(), online = await functions({ USAGE_API_URL: 'http://127.0.0.1:54396', JETON_USAGE_SUPABASE: 'sbp_essai' });
  try {
    const go = async (action, c = boss.c) => { const r = await call('administration', { action }, c ? await bearer(c) : {}); return [r.status, await r.json()]; };
    for (const c of [null, other.c]) assert.deepEqual(await go('supabase', c), [403, { error: 'reserve' }]); for (const old of ['chiffres', 'client', 'autre']) assert.equal((await go(old))[0], 400);
    let u = (await go('supabase'))[1]; assert.deepEqual(u, { missing: 'jeton' }); sql("insert into app_config values ('supabase_org', 'mon-org')"); [, u] = await go('supabase');
    assert.equal(u.plan.id, 'free'); assert.deepEqual([u.meters.egress, u.meters.storage_size, u.meters.monthly_active_users], [{ value: 1234, included: 5e9 }, { value: 5e8, included: null }, { value: 1234, included: null }]);
    // Partie pas encore ouverte par Supabase : ce n'est pas la faute du jeton.
    closed = 'This endpoint is not available yet.'; assert.deepEqual((await go('supabase'))[1], { missing: 'service' }); closed = 'Missing permission.'; assert.deepEqual((await go('supabase'))[1], { missing: 'droit' });
  } finally { await online.close(); usage.closeAllConnections(); usage.close(); sql("delete from app_config where key = 'supabase_org'"); }
});
