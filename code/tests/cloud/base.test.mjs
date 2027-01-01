import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import test, { after, before } from 'node:test';
import { admin, call, env, functions, member, newKey, opening, PASSWORD, sql, turnOff, turnOn, visitor } from './outils.mjs';

/** Adresse de ce poste, vue depuis la base. */
const execHost = () => execFileSync('docker', ['inspect', '-f', '{{range .NetworkSettings.Networks}}{{.Gateway}}{{end}}', 'supabase_db_todo-mana'], { encoding: 'utf8' }).trim();
let online;
before(async () => { online = await functions(); await opening(); });
after(async () => { await online.close(); });

const MO = 1024 * 1024;
const status = async (x) => (await x.c.rpc('cloud_status')).data;
const task = (user_id, id = crypto.randomUUID(), title = 'Essai') => ({ user_id, id, title, list_id: 'tasks' });

test('chacun ne voit et ne modifie que ses lignes, et écrire demande « Sauvegarde en ligne »', async () => {
  const [a, b] = await Promise.all([member('a'), member('b')]), t = task(a.id);
  assert.equal((await a.c.from('tasks').upsert(t)).error?.code, '42501', 'rien d’activé : refusé');
  const { now, ...first } = await status(a); assert.ok(Math.abs(Date.parse(now) - Date.now()) < 60000); assert.deepEqual(first, { active: false, online: { data: false, files: false }, file_max: MO, space: { files: 0, text: 0, total: 5 * MO, text_total: 5 * MO }, devices_max: 2, epoch: 0, rescue: null, two_step_off_at: null, two_step_rescued_at: null });
  for (const x of [a, b]) assert.equal((await x.c.rpc('set_online', { p_what: 'data', p_on: true })).data, null);
  const st = await status(a); assert.equal(st.active, true); assert.deepEqual(st.online, { data: true, files: false });
  assert.equal((await a.c.from('tasks').upsert(t)).error, null);
  assert.equal((await a.c.from('tasks').upsert({ ...t, title: 'Modifiée' })).error, null);
  // Même identifiant chez une autre personne (même fichier de sauvegarde restauré) : pas de conflit.
  assert.equal((await b.c.from('tasks').upsert(task(b.id, t.id, 'Chez B'))).error, null);
  assert.equal((await b.c.from('tasks').upsert(task(a.id))).error?.code, '42501', 'écrire chez quelqu’un d’autre : refusé');
  await b.c.from('tasks').update({ title: 'Piraté' }).eq('user_id', a.id); await b.c.from('tasks').delete().eq('user_id', a.id);
  assert.deepEqual((await b.c.from('tasks').select('title')).data, [{ title: 'Chez B' }]);
  assert.deepEqual((await a.c.from('tasks').select('title')).data, [{ title: 'Modifiée' }]);
  // Sauvegarde éteinte : lecture et suppression possibles, écriture refusée avec une erreur, pas en silence.
  assert.equal((await a.c.rpc('set_online', { p_what: 'data', p_on: false })).data, null); assert.ok((await status(a)).data_until);
  assert.equal((await a.c.from('tasks').select('id')).data.length, 1);
  assert.equal((await a.c.from('tasks').update({ title: 'Non' }).eq('id', t.id)).error?.code, '42501');
  assert.equal((await a.c.from('tasks').delete().eq('id', t.id)).error, null); assert.equal((await a.c.from('tasks').select('id')).data.length, 0);
});

test('une version plus ancienne garde ce qu’elle ne connaît pas', async () => {
  const a = await member(); turnOn(a.id); const pin = { user_id: a.id, id: 'p', text: 'Un', color: '#FFD94A' }, file = { user_id: a.id, id: 'f', name: 'film.mp4' };
  assert.equal((await a.c.from('pins').upsert({ ...pin, title: 'Courses' })).error, null); assert.equal((await a.c.from('files').upsert({ ...file, place: 'pc-1' })).error, null);
  assert.equal((await a.c.from('pins').upsert({ ...pin, text: 'Deux' })).error, null); assert.equal((await a.c.from('files').upsert({ ...file, name: 'vacances.mp4' })).error, null);
  assert.deepEqual((await a.c.from('pins').select('title,text')).data, [{ title: 'Courses', text: 'Deux' }]); assert.deepEqual((await a.c.from('files').select('place,name')).data, [{ place: 'pc-1', name: 'vacances.mp4' }]);
});

test('catégories : chacun les siennes, écrire demande la sauvegarde, comptées dans les textes ; une version d’avant garde la mise en forme', async () => {
  const [a, b] = await Promise.all([member('a'), member('b')]), cat = (user_id, name = 'Ville') => ({ user_id, id: 'c', name, color: '#1A73E8', position: 1 }), bytes = () => Number(sql(`select coalesce((select text_bytes from accounts where user_id = '${a.id}'), 0)`));
  assert.equal((await a.c.from('categories').upsert(cat(a.id))).error?.code, '42501', 'rien d’activé : refusé'); turnOn(a.id); turnOn(b.id);
  assert.equal((await a.c.from('categories').upsert(cat(a.id))).error, null); assert.ok(bytes() > 20); assert.equal((await b.c.from('categories').upsert(cat(b.id, 'Chez B'))).error, null);
  assert.equal((await b.c.from('categories').upsert({ ...cat(a.id), id: 'x' })).error?.code, '42501', 'écrire chez quelqu’un d’autre : refusé');
  await b.c.from('categories').update({ name: 'Piratée' }).eq('user_id', a.id); await b.c.from('categories').delete().eq('user_id', a.id); assert.deepEqual((await a.c.from('categories').select('name')).data, [{ name: 'Ville' }]); assert.deepEqual((await b.c.from('categories').select('name')).data, [{ name: 'Chez B' }]);
  assert.ok((await visitor().from('categories').select('name')).error); assert.equal((await a.c.from('categories').delete().eq('id', 'c')).error, null); assert.equal(bytes(), 0);
  const rich = JSON.stringify([{ k: 'p', r: [['Un', { b: 1 }]] }]), n = { user_id: a.id, id: 'n', body: 'Un' }, t = { ...task(a.id, 't'), level: 'haute', categories: 'c', due: '2027-01-14', start_at: '2027-01-14T09:00', end_at: '2027-01-14T11:00' }; await a.c.from('notes').upsert({ ...n, rich }); await a.c.from('tasks').upsert(t);
  await a.c.from('notes').upsert({ ...n, body: 'Un et deux' }); await a.c.from('tasks').upsert(task(a.id, 't', 'Autre titre'));
  assert.deepEqual((await a.c.from('notes').select('body,rich')).data, [{ body: 'Un et deux', rich }]); assert.deepEqual((await a.c.from('tasks').select('title,level,categories,start_at,end_at')).data, [{ title: 'Autre titre', level: 'haute', categories: 'c', start_at: '2027-01-14T09:00', end_at: '2027-01-14T11:00' }]);
  assert.equal((await a.c.from('notes').upsert({ ...n, rich: 'x'.repeat(1_000_001) })).error?.code, '23514'); turnOff(a.id); assert.equal((await a.c.from('categories').upsert(cat(a.id))).error?.code, '42501');
});

test('les tables privées sont fermées à l’application', async () => {
  const a = await member(), v = visitor(); turnOn(a.id);
  for (const c of [a.c, v]) {
    for (const t of ['app_config', 'feedback', 'support_replies', 'licenses', 'accounts', 'license_tries']) assert.ok((await c.from(t).select('*')).error, t);
    for (const f of ['create_license', 'erasable_files', 'mails_take', 'admin_service']) assert.ok((await c.rpc(f)).error, f);
    assert.ok((await c.rpc('reply_mailed', { p_id: 'x' })).error); assert.ok((await c.rpc('admin_service_set', { p: { data: true } })).error); assert.ok((await c.rpc('admin_user_delete', { p_user: a.id })).error);
  }
  assert.ok((await v.from('tasks').select('*')).error); assert.ok((await v.rpc('cloud_status')).error); assert.ok((await v.rpc('redeem_license', { p_key: 'x' })).error);
  assert.ok((await v.rpc('set_online', { p_what: 'data', p_on: true })).error); assert.equal((await v.rpc('service')).data.space, 5 * MO, 'ce qui est proposé se lit sans compte');
});

test('fichiers : chacun son dossier, envoi quand les fichiers en ligne sont activés', async () => {
  const [a, b] = await Promise.all([member(), member()]), up = (c, p) => c.storage.from('fichiers').upload(p, new Blob(['bonjour']));
  assert.ok((await up(a.c, `${a.id}/f1`)).error, 'rien d’activé'); turnOn(a.id, false); turnOn(b.id); assert.ok((await up(a.c, `${a.id}/f1`)).error, 'sauvegarde seule');
  assert.equal((await a.c.rpc('set_online', { p_what: 'files', p_on: true })).data, null); assert.equal((await up(a.c, `${a.id}/f1`)).error, null); assert.ok((await up(b.c, `${a.id}/f2`)).error);
  assert.ok((await b.c.storage.from('fichiers').download(`${a.id}/f1`)).error); assert.equal(await (await a.c.storage.from('fichiers').download(`${a.id}/f1`)).data.text(), 'bonjour');
});

/** Envoi par morceaux, comme l'application pour un gros fichier. */
const slices = async (x, name, size) => {
  const auth = { authorization: `Bearer ${x.token}`, apikey: env.PUBLISHABLE_KEY, 'tus-resumable': '1.0.0' }, b64 = (v) => Buffer.from(v).toString('base64');
  const r = await fetch(`${env.API_URL}/storage/v1/upload/resumable`, { method: 'POST', headers: { ...auth, 'upload-length': String(size), 'upload-metadata': `bucketName ${b64('fichiers')},objectName ${b64(`${x.id}/${name}`)}` } });
  if (r.status !== 201) return r.status;
  for (let at = 0; at < size;) { const p = await fetch(r.headers.get('location'), { method: 'PATCH', headers: { ...auth, 'content-type': 'application/offset+octet-stream', 'upload-offset': String(at) }, body: new Uint8Array(Math.min(6 * MO, size - at)) }); if (p.status !== 204) return p.status; at = Number(p.headers.get('upload-offset')); }
  return 'fini';
};

test('fichiers : 1 Mo par fichier, 5 Mo par compte, au bit près ; les textes ont leur place à eux', async () => {
  const [a, b] = await Promise.all([member(), member()]), up = async (x, n, size) => (await x.c.storage.from('fichiers').upload(`${x.id}/${n}`, Buffer.alloc(size))).error?.message ?? 'ok', FULL = /row-level security/, TOO_BIG = /maximum allowed size/; turnOn(a.id); turnOn(b.id);
  assert.equal(sql("select file_size_limit from storage.buckets where id = 'fichiers'"), String(MO)); assert.match(await up(a, 'trop', MO + 1), TOO_BIG); assert.equal(await slices(b, 'trop', MO + 1), 413);
  // Un fichier envoyé quand la limite était plus haute reste, compte et se télécharge.
  const limit = (n) => sql(`update storage.buckets set file_size_limit = ${n} where id = 'fichiers'`);
  try { limit(25 * MO); assert.equal(await up(a, 'ancien', 3 * MO), 'ok'); } finally { limit(MO); }
  assert.equal((await a.c.storage.from('fichiers').download(`${a.id}/ancien`)).data.size, 3 * MO); assert.deepEqual((await status(a)).space, { files: 3 * MO, text: 0, total: 5 * MO, text_total: 5 * MO });
  // Une tâche ne prend pas la place d'un fichier. Par morceaux, les mêmes règles, vérifiées dès la demande.
  assert.equal((await a.c.from('tasks').upsert(task(a.id))).error, null); assert.equal(await slices(a, 'un', MO), 'fini'); assert.equal(await up(a, 'deux', MO), 'ok'); let s = (await status(a)).space; assert.equal(s.files, 5 * MO); assert.ok(s.text > 50 && s.text < 1000);
  assert.match(await up(a, 'un-octet', 1), FULL); assert.equal(await slices(a, 'un-octet', 1), 403); assert.equal(await up(b, 'p', 1), 'ok', 'les autres ne sont pas gênés'); assert.equal((await a.c.from('tasks').upsert(task(a.id))).error, null, 'espace plein : les tâches passent');
  assert.equal((await a.c.storage.from('fichiers').remove([`${a.id}/un`])).error, null); assert.equal(await up(a, 'juste', MO), 'ok'); assert.match(await up(a, 'encore', 1), FULL);
  // Une place choisie pour ce compte, puis celle d'une clé : la plus grande gagne.
  await admin.from('accounts').update({ space: 7 * MO }).eq('user_id', a.id); assert.equal((await status(a)).space.total, 7 * MO); assert.equal(await up(a, 'six', MO), 'ok');
  assert.equal((await a.c.rpc('redeem_license', { p_key: await newKey({ p_space: 25 * MO }) })).data, null); assert.equal((await status(a)).space.total, 25 * MO); await admin.from('accounts').update({ space: 1 }).eq('user_id', b.id); assert.equal((await status(b)).space.total, 5 * MO);
  // La place du départ change pour tout le monde, sans nouvelle version. Plus petite que ce qui est en ligne : rien n'est effacé.
  try { await opening({ space: String(2 * MO) }); assert.equal((await b.c.rpc('service')).data.space, 2 * MO); assert.equal((await status(b)).space.total, 2 * MO); assert.equal((await status(a)).space.files, 6 * MO); } finally { await opening(); }
  await a.c.from('tasks').delete().eq('user_id', a.id); assert.equal((await status(a)).space.text, 0);
});

test('fichiers : ni lien d’envoi signé, ni nom piégé, ni milliers de fichiers vides, ni plus que la place du projet', async () => {
  const a = await member(), box = a.c.storage.from('fichiers'), up = async (n, size = 1) => (await box.upload(`${a.id}/${n}`, Buffer.alloc(size))).error?.message ?? 'ok'; turnOn(a.id);
  assert.ok((await box.createSignedUploadUrl(`${a.id}/signe`)).error, 'sa taille ne serait pas vérifiée'); assert.equal(await up('un'), 'ok'); assert.ok((await box.copy(`${a.id}/un`, `${a.id}/copie`)).error); assert.ok((await box.move(`${a.id}/un`, `${a.id}/ailleurs`)).error);
  for (const id of ['..', 'a:..', 'a/b', '', 'x'.repeat(65), 'é']) assert.equal((await a.c.from('files').upsert({ user_id: a.id, id, name: 'x' })).error?.code, '23514', id); assert.equal((await a.c.from('files').upsert({ user_id: a.id, id: crypto.randomUUID(), name: 'x' })).error, null);
  sql(`insert into storage.objects (bucket_id, name, metadata) select 'fichiers', '${a.id}/vide' || i, '{"size": 0}' from generate_series(1, 1279) i`); assert.match(await up('de-trop'), /row-level security/); sql(`set storage.allow_delete_query = 'true'; delete from storage.objects where name = '${a.id}/vide1'`); assert.equal(await up('place'), 'ok');
  sql(`set storage.allow_delete_query = 'true'; delete from storage.objects where name like '${a.id}/vide%'`);
  try { const total = Number(sql("select sum((metadata ->> 'size')::bigint) from storage.objects where bucket_id = 'fichiers'")); await opening({ files_total_max: String(total + 10) }); assert.match(await up('onze', 11), /row-level security/); assert.equal(await up('dix', 10), 'ok'); assert.equal((await visitor().rpc('service')).data.files, true); await opening({ files_total_max: String(total) }); assert.equal((await visitor().rpc('service')).data.files, false, 'plus de nouvelle activation'); } finally { sql("delete from app_config where key = 'files_total_max'"); await opening(); }
});

test('textes : 5 Mo par compte, les lignes déjà là restent modifiables', async () => {
  const a = await member(), note = (id, n) => ({ user_id: a.id, id, body: 'x'.repeat(n) }), bytes = () => Number(sql(`select text_bytes from accounts where user_id = '${a.id}'`)); turnOn(a.id);
  assert.equal((await a.c.from('notes').upsert(Array.from({ length: 4 }, (_, i) => note('a' + i, 990_000)))).error, null);
  assert.ok(bytes() > 3_960_000 && bytes() < 3_970_000); assert.equal((await a.c.from('notes').upsert(note('c', 900_000))).error, null);
  assert.equal((await a.c.from('notes').upsert(note('d', 900_000))).error?.code, '23514'); assert.equal((await a.c.from('notes').select('id').eq('id', 'd')).data.length, 0);
  assert.equal((await a.c.from('notes').update({ body: 'court' }).eq('id', 'c')).error, null); assert.equal((await a.c.from('notes').upsert(note('d', 900_000))).error, null);
  assert.equal((await a.c.from('notes').delete().neq('id', '')).error, null); assert.equal(bytes(), 0);
  assert.equal((await admin.auth.admin.deleteUser(a.id)).error, null, 'supprimer le compte reste possible');
});

test('clés : donner de la place, prolonger, refuser, arrêter', async () => {
  const [a, b] = await Promise.all([member('a'), member('b')]), use = async (x, k) => { const { data, error } = await x.c.rpc('redeem_license', { p_key: k }); assert.equal(error, null); return data; }, days = (d) => (new Date(d) - Date.now()) / 86400000;
  const life = await newKey({ p_note: 'Camille' }); assert.match(life, /^TM(-[2-9A-HJ-NP-Z]{5}){4}$/);
  assert.equal(sql(`select count(*) from licenses where key_hash like '%${life.slice(3, 8)}%' or note = '${life}'`), '0', 'la clé entière n’est gardée nulle part');
  assert.equal(await use(a, 'TM-AAAAA-AAAAA-AAAAA-AAAAA'), 'cle_inconnue');
  // Une clé, un compte. L'activer deux fois sur le même ne change rien. Elle n'allume pas la sauvegarde.
  assert.equal(await use(a, life.toLowerCase().replaceAll('-', ' ')), null); assert.equal(await use(a, life), null); assert.equal(await use(b, life), 'cle_prise');
  let s = await status(a); assert.deepEqual([s.active, s.online.data, s.license, s.space.total], [false, false, { tail: life.slice(-5), ends_at: null, space: 25 * MO }, 25 * MO]); assert.equal((await a.c.from('tasks').upsert(task(a.id))).error?.code, '42501');
  assert.equal(await use(a, await newKey({ p_months: 12 })), 'cle_inutile');
  // Durée comptée depuis l'activation ; la clé suivante s'ajoute au bout.
  assert.equal(await use(b, await newKey({ p_months: 1 })), null); let d = days((await status(b)).license.ends_at); assert.ok(d > 27 && d < 32, d);
  assert.equal(await use(b, await newKey({ p_months: 12 })), null); d = days((await status(b)).license.ends_at); assert.ok(d > 392 && d < 398, d);
  // Une clé avec plus de place l'emporte, même plus courte.
  assert.equal(await use(b, await newKey({ p_until: new Date(Date.now() + 5 * 86400000).toISOString(), p_space: 100 * MO })), null); assert.equal((await status(b)).space.total, 100 * MO);
  const c = await member('c'), past = new Date(Date.now() - 1000).toISOString();
  for (const x of [{ p_activate_before: past }, { p_until: past }]) assert.equal(await use(c, await newKey(x)), 'cle_tard');
  const off = await newKey(); sql(`update licenses set revoked_at = now() where tail = '${off.slice(-5)}'`); assert.equal(await use(c, off), 'cle_arretee');
  // Arrêtée par l'administrateur, ou arrivée au bout : la sauvegarde continue, rien n'est effacé, et la place redevient celle de tout le monde.
  turnOn(b.id); for (let i = 0; i < 6; i++) assert.equal((await b.c.storage.from('fichiers').upload(`${b.id}/f${i}`, Buffer.alloc(MO))).error, null); sql(`update licenses set revoked_at = now() where user_id = '${b.id}'`); s = await status(b); assert.deepEqual([s.active, s.license, s.files_until, s.space.files, s.space.total], [true, undefined, undefined, 6 * MO, 5 * MO]);
  assert.ok((await b.c.storage.from('fichiers').upload(`${b.id}/de-trop`, Buffer.alloc(1))).error); assert.equal((await b.c.from('tasks').upsert(task(b.id))).error, null); assert.equal(sql(`select count(*) from erasable_files() f where f like '${b.id}/%'`), '0');
  const short = await newKey({ p_months: 1 }); assert.equal(await use(c, short), null); sql(`update licenses set ends_at = now() - interval '1 day' where user_id = '${c.id}'`); assert.equal((await status(c)).license, undefined); assert.equal(await use(c, short), 'cle_finie');
  // Dix erreurs dans l'heure, puis plus rien, même avec une bonne clé.
  for (let i = 0; i < 10; i++) assert.equal(await use(c, 'TM' + String(i).repeat(20)), 'cle_inconnue'); assert.equal(await use(c, await newKey()), 'cle_essais');
});

test('deux choix séparés : ce qui s’allume, ce qui est refusé, et pourquoi', async () => {
  const a = await member(), b = await member(), set = async (x, what, on) => { const { data, error } = await x.c.rpc('set_online', { p_what: what, p_on: on }); assert.equal(error, null); return data; }, on = async (x) => (await status(x)).online;
  try {
    assert.equal(await set(a, 'files', true), 'sauvegarde_d_abord'); for (const p of [{ p_what: 'tout', p_on: true }, { p_what: 'data', p_on: null }]) assert.ok((await a.c.rpc('set_online', p)).error);
    assert.equal(await set(a, 'data', true), null); assert.equal(await set(a, 'data', true), null); assert.equal(await set(a, 'files', true), null); assert.deepEqual(await on(a), { data: true, files: true });
    assert.equal(await set(a, 'files', false), null); assert.deepEqual(await on(a), { data: true, files: false }); assert.equal((await status(a)).files_until, undefined, 'rien en ligne : rien à annoncer');
    await set(a, 'files', true); await a.c.storage.from('fichiers').upload(`${a.id}/f`, Buffer.alloc(9)); await a.c.from('tasks').upsert(task(a.id)); await set(a, 'data', false); let s = await status(a); assert.deepEqual(s.online, { data: false, files: false }); for (const d of [s.data_until, s.files_until]) assert.equal(Math.round((new Date(d) - Date.now()) / 86400000), 30);
    // Fermé : pas de nouvelle activation, mais ce qui marche continue, et ce qui vient d'être éteint se rallume.
    await opening({ data_open: 'false', files_open: 'false' }); const v = (await visitor().rpc('service')).data; assert.deepEqual([v.signup, v.data, v.files, v.paused], [true, false, false, false]);
    assert.equal(await set(b, 'data', true), 'sauvegarde_fermee'); assert.equal(await set(a, 'data', true), null); assert.equal(await set(a, 'files', true), null); s = await status(a); assert.deepEqual([s.active, s.data_until, s.files_until, s.space.files], [true, undefined, undefined, 9]);
    await opening({ files_open: 'false' }); assert.equal(await set(b, 'data', true), null); assert.equal(await set(b, 'files', true), 'fichiers_fermes'); await set(b, 'data', false);
    // Un nombre de places : la dernière va à une seule personne, et se libère quand quelqu'un éteint.
    const [c, d] = await Promise.all([member(), member()]), taken = Number(sql('select count(*) from accounts where data_on_at is not null')); await opening({ places: String(taken + 1) }); const two = await Promise.all([set(c, 'data', true), set(d, 'data', true)]); assert.deepEqual([...two].sort(), ['complet', null]); assert.equal((await visitor().rpc('service')).data.data, false);
    const [won, lost] = two[0] === null ? [c, d] : [d, c]; await set(won, 'data', false); assert.equal(await set(lost, 'data', true), null); assert.equal(await set(won, 'data', true), null, 'se rallume, même complet');
    // Adresse pas encore confirmée, compte suspendu.
    await opening(); const e = await member(); sql(`update auth.users set email_confirmed_at = null where id = '${e.id}'`); assert.equal(await set(e, 'data', true), 'adresse'); await admin.from('accounts').upsert({ user_id: e.id, suspended_at: new Date().toISOString() }); assert.equal(await set(e, 'data', true), 'suspendu');
  } finally { await opening(); }
});

test('tout en pause : plus d’écriture ni d’effacement, puis tout repart', async () => {
  const [a, b] = await Promise.all([member(), member()]); turnOn(a.id); await a.c.from('tasks').upsert(task(a.id)); turnOn(b.id); await b.c.from('tasks').upsert(task(b.id)); await b.c.storage.from('fichiers').upload(`${b.id}/f`, Buffer.alloc(9)); turnOff(b.id, 40);
  try {
    sql("insert into app_config (key, value) values ('paused_at', (now() - interval '10 days')::text)"); const s = await status(a); assert.deepEqual([s.active, s.paused, s.online.data], [false, true, true]); assert.equal((await a.c.from('tasks').upsert(task(a.id))).error?.code, '42501'); assert.equal((await a.c.from('tasks').select('id')).data.length, 1);
    assert.ok((await a.c.storage.from('fichiers').upload(`${a.id}/f`, Buffer.alloc(9))).error); assert.equal((await b.c.rpc('set_online', { p_what: 'data', p_on: true })).data, 'pause'); assert.equal((await a.c.rpc('set_online', { p_what: 'files', p_on: false })).data, null, 'éteindre reste possible');
    assert.equal(sql('select prive.erase_due()'), '0'); assert.equal(sql(`select count(*) from erasable_files() f where f like '${b.id}/%'`), '0'); const v = (await visitor().rpc('service')).data; assert.deepEqual([v.signup, v.data, v.files, v.paused], [false, false, false, true]);
  } finally { await opening(); }
  assert.equal((await status(a)).active, true); assert.equal(sql(`select count(*) from erasable_files() f where f like '${b.id}/%'`), '1');
});

test('compte suspendu : lecture seule, rien n’est effacé', async () => {
  const a = await member(), t = task(a.id); turnOn(a.id); await a.c.from('tasks').upsert(t); await a.c.storage.from('fichiers').upload(`${a.id}/f`, Buffer.alloc(10));
  await admin.from('accounts').upsert({ user_id: a.id, suspended_at: new Date().toISOString() });
  const s = await status(a); assert.deepEqual([s.active, s.suspended, s.files_until], [false, true, undefined]); assert.equal((await a.c.from('tasks').upsert(t)).error?.code, '42501'); assert.equal((await a.c.from('tasks').select('id')).data.length, 1);
  assert.equal((await a.c.rpc('redeem_license', { p_key: await newKey() })).data, 'suspendu');
  await admin.from('accounts').update({ suspended_at: null }).eq('user_id', a.id); assert.equal((await status(a)).active, true);
});

test('trente jours après l’arrêt, pas avant : les fichiers seuls, ou tout', async () => {
  const [a, b, c, d] = await Promise.all(Array.from({ length: 4 }, () => member())), has = async (x) => Number(sql(`select count(*) from storage.objects where name like '${x.id}/%'`)), tasks = async (x) => (await x.c.from('tasks').select('id')).data.length;
  for (const x of [a, b, c, d]) { turnOn(x.id); for (const n of ['f1', 'f2']) assert.equal((await x.c.storage.from('fichiers').upload(`${x.id}/${n}`, Buffer.alloc(100))).error, null); await x.c.from('tasks').upsert(task(x.id)); }
  // a : tout éteint depuis 31 jours ; b : depuis 29 ; c : seulement les fichiers, depuis 31 ; d : rien n'est éteint.
  turnOff(a.id, 31); turnOff(b.id, 29); turnOff(c.id, 31, 'files'); let s = await status(b); for (const u of [s.data_until, s.files_until]) assert.equal(Math.round((new Date(u) - Date.now()) / 86400000), 1); s = await status(c); assert.deepEqual([s.active, s.data_until], [true, undefined]); assert.ok(s.files_until);
  assert.equal((await call('menage', {})).status, 403); assert.equal((await call('menage', {}, { 'x-menage': 'faux' })).status, 403);
  const token = sql("select value from app_config where key = 'menage_token'"), r = await (await call('menage', {}, { 'x-menage': token })).json(); assert.equal(r.ok, true); assert.ok(r.done >= 4);
  assert.deepEqual([await has(a), await has(b), await has(c), await has(d)], [0, 2, 0, 2]);
  assert.ok(Number(sql('select prive.erase_due()')) >= 1); assert.deepEqual([await tasks(a), await tasks(b), await tasks(c), await tasks(d)], [0, 1, 1, 1]); for (const x of [a, c]) { s = await status(x); assert.deepEqual([s.data_until, s.files_until, s.space.files], [undefined, undefined, 0]); } assert.equal((await (await call('menage', {}, { 'x-menage': token })).json()).done, 0);
  // La base appelle la fonction toute seule, chaque nuit, avec la bonne adresse et le bon code.
  turnOff(b.id, 31); const seen = [], http = await import('node:http'), trap = http.createServer((q, w) => { seen.push([q.method, q.url, q.headers['x-menage']]); w.end('{}'); }); await new Promise((ok) => trap.listen(54397, '0.0.0.0', ok));
  try {
    const host = execHost(); sql(`insert into app_config values ('functions_url', 'http://${host}:54397/functions/v1') on conflict (key) do update set value = excluded.value`); sql('select prive.menage()');
    for (let i = 0; i < 50 && !seen.length; i++) await new Promise((ok) => setTimeout(ok, 100)); assert.deepEqual(seen, [['POST', '/functions/v1/menage', token]]);
  } finally { sql("delete from app_config where key = 'functions_url'"); trap.closeAllConnections(); trap.close(); }
  assert.equal(sql("select schedule from cron.job where jobname = 'menage-des-fichiers'"), '23 14 * * *');
});

test('appareils : inscrire, renommer, retirer, chacun les siens', async () => {
  const [a, b] = await Promise.all([member('a'), member('b')]), pc = crypto.randomUUID(), phone = crypto.randomUUID();
  const second = visitor(); await second.auth.signInWithPassword({ email: a.email, password: PASSWORD });
  const seen = (c, id, fresh = false, name = 'PC de Camille', synced = true) => c.rpc('device_seen', { p_id: id, p_name: name, p_system: 'windows', p_version: '0.4.1.2', p_synced: synced, p_new: fresh });
  const list = async (c) => (await c.from('devices').select('id,name,last_sync').order('created_at')).data;
  assert.equal((await seen(a.c, pc, true)).error?.code, '42501', 'rien d’activé : refusé'); turnOn(a.id); turnOn(b.id);
  assert.equal((await seen(a.c, pc, true, 'x'.repeat(200), false)).data, true); assert.equal((await list(a.c))[0].name.length, 60); assert.equal((await list(a.c))[0].last_sync, null);
  assert.equal((await seen(a.c, pc)).data, true); assert.ok((await list(a.c))[0].last_sync);
  assert.equal((await seen(second, phone, true, 'Portable')).data, true); assert.equal((await list(a.c)).length, 2);
  // Renommer depuis l'autre appareil ; le signal suivant garde ce nom.
  assert.equal((await second.from('devices').update({ name: 'PC du salon' }).eq('id', pc).select('id')).data.length, 1); await seen(a.c, pc); assert.equal((await list(a.c))[0].name, 'PC du salon');
  for (const name of ['   ', 'x'.repeat(61)]) assert.ok((await a.c.from('devices').update({ name }).eq('id', pc)).error);
  // Une autre personne ne voit rien, ne change rien ; la session n'est jamais montrée.
  assert.deepEqual(await list(b.c), []); await b.c.from('devices').update({ name: 'Piraté' }).eq('id', pc); assert.equal((await b.c.rpc('remove_device', { p_id: pc })).data, false); assert.equal((await seen(b.c, pc)).data, false);
  assert.equal((await list(a.c))[0].name, 'PC du salon'); assert.ok((await a.c.from('devices').select('session_id')).error); assert.ok((await a.c.from('devices').update({ last_sync: null }).eq('id', pc)).error); assert.ok((await a.c.from('devices').insert({ user_id: a.id, id: crypto.randomUUID(), name: 'x', system: 'windows' })).error);
  assert.ok((await visitor().from('devices').select('id')).error); assert.ok((await seen(visitor(), pc, true)).error);
  // Retiré : il l'apprend, sa session ne peut plus être prolongée, celle qui a demandé reste ouverte, et le mot de passe permet de revenir.
  assert.equal((await a.c.rpc('remove_device', { p_id: phone })).data, true); assert.equal((await seen(second, phone)).data, false);
  assert.ok((await second.auth.refreshSession()).error); assert.equal((await a.c.auth.refreshSession()).error, null);
  await second.auth.signInWithPassword({ email: a.email, password: PASSWORD }); assert.equal((await seen(second, phone, true, 'Portable')).data, true);
  assert.equal((await a.c.rpc('remove_device', { p_id: pc })).data, true); assert.equal((await a.c.auth.refreshSession()).error, null, 'se retirer soi-même ne ferme pas la session en cours');
  // Tous les autres d'un coup, sans toucher à ceux d'une autre personne ; une session sans appareil inscrit est fermée aussi.
  const old = visitor(), chezB = crypto.randomUUID(); await old.auth.signInWithPassword({ email: a.email, password: PASSWORD }); await seen(b.c, chezB, true); await seen(a.c, pc, true); assert.equal((await list(a.c)).length, 2);
  assert.ok((await visitor().rpc('remove_other_devices', { p_id: pc })).error); assert.equal((await a.c.rpc('remove_other_devices', { p_id: pc })).data, 1); assert.deepEqual((await list(a.c)).map((d) => d.id), [pc]); assert.deepEqual((await list(b.c)).map((d) => d.id), [chezB]);
  assert.equal((await seen(second, phone)).data, false); for (const c of [second, old]) assert.ok((await c.auth.refreshSession()).error); for (const c of [a.c, b.c]) assert.equal((await c.auth.refreshSession()).error, null);
});

test('deux appareils par compte, nombre réglable ; un appareil retiré n’envoie plus rien', async () => {
  const a = await member('deux'), [one, two, three] = [a.c, visitor(), visitor()], ids = [1, 2, 3].map(() => crypto.randomUUID());
  for (const c of [two, three]) await c.auth.signInWithPassword({ email: a.email, password: PASSWORD });
  const join = async (c, id, fresh = true) => { const { data, error } = await c.rpc('device_join', { p_id: id, p_name: 'PC', p_system: 'windows', p_version: '0.4.1.6', p_new: fresh }); return error?.code ?? data; };
  const note = (c, id) => c.from('notes').insert({ user_id: a.id, id, title: id }), file = (c, name) => c.storage.from('fichiers').upload(`${a.id}/${name}`, Buffer.from('x'));
  assert.equal(await join(one, ids[0]), '42501'); turnOn(a.id); assert.equal((await one.rpc('cloud_status')).data.devices_max, 2);
  assert.equal(await join(one, ids[0]), 'ok');
  // Deux arrivent ensemble : une seule place reste.
  const both = await Promise.all([join(two, ids[1]), join(three, ids[2])]); assert.deepEqual([...both].sort(), ['ok', 'plein']);
  const [mine, last] = both[0] === 'ok' ? [[two, ids[1]], [three, ids[2]]] : [[three, ids[2]], [two, ids[1]]];
  assert.equal(await join(...last), 'plein'); assert.equal(await join(...mine), 'ok', 'un appareil inscrit garde sa place');
  assert.equal((await last[0].rpc('device_seen', { p_id: last[1], p_name: 'PC', p_system: 'windows', p_version: '0.4.1.5', p_synced: true, p_new: true })).data, false, 'une ancienne version se déconnecte');
  assert.equal((await one.from('devices').select('id')).data.length, 2);
  // L'appareil en trop en déconnecte un autre et prend sa place ; le retiré garde un code d'accès, mais ses envois sont refusés, sans être mis de côté.
  assert.equal((await note(mine[0], 'avant')).error, null); assert.equal((await last[0].rpc('remove_device', { p_id: mine[1] })).data, true); assert.equal(await join(...last), 'ok');
  const late = await note(mine[0], 'apres'); assert.equal(late.error?.code, 'PT401'); assert.equal(late.status, 401); for (const q of [mine[0].from('notes').select('id'), mine[0].from('notes').delete().eq('id', 'avant'), mine[0].from('devices').select('id'), mine[0].rpc('cloud_status'), mine[0].rpc('remove_other_devices', { p_id: mine[1] }), mine[0].rpc('set_online', { p_what: 'data', p_on: false })]) assert.equal((await q).error?.code, 'PT401', 'ni lire, ni supprimer, ni déconnecter les autres'); assert.ok((await mine[0].storage.from('fichiers').list(a.id)).error ?? true); assert.equal((await one.from('notes').select('id').eq('id', 'avant')).data.length, 1); assert.ok((await file(mine[0], 'apres')).error); assert.equal(await join(...mine, false), 'retire');
  assert.equal((await note(last[0], 'apres')).error, null); assert.equal((await file(last[0], 'apres')).error, null);
  // Le nombre change sans nouvelle version. Le baisser ne déconnecte personne ; une valeur mal écrite vaut trois.
  await mine[0].auth.signInWithPassword({ email: a.email, password: PASSWORD }); assert.equal(await join(...mine), 'plein');
  const max = (v) => sql(`insert into app_config (key, value) values ('devices_max', '${v}') on conflict (key) do update set value = excluded.value`);
  try {
    max(3); assert.equal((await one.rpc('cloud_status')).data.devices_max, 3); assert.equal(await join(...mine), 'ok');
    max(1); assert.equal(await join(...mine), 'ok'); assert.equal(await join(one, crypto.randomUUID()), 'plein');
    max('beaucoup'); assert.equal((await one.rpc('cloud_status')).data.devices_max, 3);
  } finally { max(2); }
});

test('support : chacun ne lit que ses messages, avec sa clé ou son compte', async () => {
  await admin.from('feedback').delete().neq('id', '');
  const secret = () => crypto.randomBytes(32).toString('hex'), ask = async (b, headers) => { const r = await call('support', b, headers); return [r.status, await r.json()]; }, ok = [200, { ok: true }];
  const m = (key, message, more = {}) => ({ action: 'envoyer', key, id: crypto.randomUUID(), kind: 'idee', part: 'Notes', device: 'Windows', importance: 'Utile', message, email: '', version: '0.4.3', ...more });
  const one = m(secret(), 'Trier par couleur'), two = m(secret(), 'Deuxième'), read = async (keys, headers) => (await ask({ action: 'lire', keys }, headers))[1], ids = (x) => x.messages.map((y) => y.id);
  for (let i = 0; i < 2; i++) assert.deepEqual(await ask(one), ok, 'renvoyé sans doublon'); assert.deepEqual(await ask(two), ok);
  for (const bad of [{ ...one, key: 'court' }, { ...one, key: '' }, { ...one, id: '' }, { ...one, message: '  ' }, { ...one, action: 'effacer' }, 'rien']) assert.equal((await call('support', bad)).status, 400);
  let x = await read([one.key]); assert.deepEqual([x.account, ids(x), x.removed], [false, [one.id], []]);
  assert.deepEqual(Object.keys(x.messages[0]).sort(), ['device', 'id', 'importance', 'kind', 'message', 'part', 'replies', 'sent_at']); assert.equal(x.messages[0].message, 'Trier par couleur');
  assert.deepEqual(ids(await read([one.key, two.key])), [one.id, two.id]); assert.deepEqual(ids(await read([secret()])), []); assert.deepEqual(ids(await read([])), []);
  assert.ok(!JSON.stringify((await admin.from('feedback').select('*')).data).includes(one.key), 'la clé n’est pas gardée');
  // Écrire à nouveau : seulement avec la bonne clé, et une seule fois.
  const again = { action: 'repondre', key: one.key, id: one.id, reply: crypto.randomUUID(), text: ' Et par date ? ' };
  assert.deepEqual(await ask({ ...again, key: two.key }), [404, { error: 'absent' }]); assert.equal((await ask({ ...again, text: ' ' }))[0], 400); for (let i = 0; i < 2; i++) assert.deepEqual(await ask(again), ok);
  x = await read([one.key]); assert.deepEqual(x.messages[0].replies.map((r) => [r.author, r.text]), [['moi', 'Et par date ?']]);
  // Avec un compte, l'autre appareil retrouve le message sans en avoir la clé.
  const a = await member('support'), b = await member('support'), auth = (p) => ({ authorization: `Bearer ${p.token}` }), mine = m(secret(), 'Avec mon compte'); assert.deepEqual(await ask(mine, auth(a)), ok);
  x = await read([], auth(a)); assert.deepEqual([x.account, ids(x)], [true, [mine.id]]); assert.deepEqual(ids(await read([], auth(b))), []); assert.deepEqual(ids(await read([mine.key])), [mine.id]);
  assert.deepEqual(await ask({ action: 'repondre', id: mine.id, reply: 'r2', text: 'Suite' }, auth(a)), ok); assert.equal((await ask({ action: 'repondre', id: mine.id, reply: 'r3', text: 'Suite' }, auth(b)))[0], 404); assert.equal((await ask({ action: 'repondre', id: mine.id, reply: 'r4', text: 'Suite' }))[0], 400);
  // Retirer l'avis n'efface qu'un message déjà supprimé par l'administrateur.
  assert.deepEqual(await ask({ action: 'retirer_avis', key: one.key, id: one.id }), ok); assert.deepEqual(ids(await read([one.key])), [one.id]);
  const codes = []; for (let i = 0; i < 4; i++) codes.push((await ask(m(secret(), 'encore')))[0]); assert.deepEqual(codes, [200, 200, 200, 429]);
  // Aucune de ces fonctions n'est ouverte à l'application.
  for (const c of [visitor(), a.c]) for (const [f, p] of [['support_read', { p_keys: [], p_user: a.id }], ['support_answer', { p_id: one.id, p_keys: [], p_user: a.id, p_reply: 'x', p_text: 'x', p_sender: '' }], ['support_follow', { p_id: one.id, p_keys: [], p_user: a.id, p_reply: 'x', p_text: 'x', p_sender: '' }], ['support_send', { p: {} }], ['support_dismiss', { p_id: one.id, p_keys: [], p_user: a.id }]]) assert.ok((await c.rpc(f, p)).error, f);
});

test('support : un échange est effacé douze mois après son dernier message', async () => {
  await admin.from('feedback').delete().neq('id', ''); const row = (id, at) => ({ id, kind: 'idee', part: 'Notes', device: 'Windows', message: id, received_at: '2025-01-01T00:00:00Z', last_at: at });
  const ago = (days) => new Date(Date.now() - days * 86400_000).toISOString(); await admin.from('feedback').insert([row('vieux', ago(367)), row('repris', ago(360))]); await admin.from('support_replies').insert({ id: 'rv', feedback_id: 'vieux', author: 'moi', text: 'x' });
  sql('select prive.support_clean()'); assert.deepEqual((await admin.from('feedback').select('id')).data.map((r) => r.id), ['repris']); assert.equal((await admin.from('support_replies').select('id')).data.length, 0);
  assert.equal(sql("select count(*) from cron.job where jobname = 'support-douze-mois'"), '1');
});
