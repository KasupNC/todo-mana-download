/** Fichiers en ligne ou gardés sur un appareil, coupures, espace plein, choix éteint et clé, avec de vraies applications. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test, { after, before } from 'node:test';
import { addTask, until, wait } from '../app/outils.mjs';
import { attach, attachOld, choice, join, line, open, page, pick, prepare, sign } from './appareils.mjs';
import { admin, call, newKey, opening, sql, turnOff } from './outils.mjs';

const MO = 1024 * 1024;
let online;
before(async () => { online = await prepare({ space: String(2 * MO) }); });
after(async () => { await online.close(); });

const mail = () => `app-${crypto.randomUUID().slice(0, 8)}@exemple.fr`;
const cloud = (x) => x.page.evaluate(async () => (await window.mana.load()).cloud), rows = async (x) => Object.values((await x.page.evaluate(async () => (await window.mana.load()).state)).files);
const row = async (x, name) => (await rows(x)).find((f) => f.name === name), put = (x, id, set) => x.page.evaluate((o) => window.mana.apply([o]), { table: 'files', id, set });
const copy = async (x, name) => { const f = await row(x, name); return f && path.join(x.dir, 'donnees', 'fichiers', f.id, name); };
const stored = async (user) => (await admin.storage.from('fichiers').list(user)).data.map((f) => f.metadata.size).sort((a, b) => a - b);
const problem = async (x, text) => until(async () => (await cloud(x)).problem.includes(text), text, 20000);
/** Quitte la page puis l'ouvre : l'application redemande l'état du compte. */
const again = async (x) => { await page(x, 'Tâches'); await page(x, 'Gestion du compte'); };
const watch = (x) => x.page.evaluate(() => { window.seen = []; window.mana.onCloud((c) => window.seen.push(c.sending)); });
const shot = async (e, ...all) => { e.message += '\n' + online.logs.slice(-8).join(''); for (const [i, x] of all.entries()) await x?.page.screenshot({ path: `/tmp/f${i}.png` }).catch(() => {}); throw e; };

test('un gros fichier passe malgré une coupure et une fermeture ; en ligne, ici, puis de nouveau en ligne', async () => {
  // L'administrateur peut permettre des fichiers plus gros : au-dessus de 1 Mo, l'envoi se fait en morceaux et reprend où il en était.
  await opening({ space: String(4 * MO), file_max: String(2 * MO) }); sql(`update storage.buckets set file_size_limit = ${2 * MO} where id = 'fichiers'`);
  const email = mail(), film = crypto.randomBytes(2 * MO), same = (f) => fs.existsSync(f) && fs.readFileSync(f).equals(film); let a = await open(), b;
  try {
    await addTask(a.page, 'Vacances'); await a.page.click('.tt:text("Vacances")'); await attachOld(a, 'petit.txt', 'du sel'); const user = await join(a, email); await until(async () => (await stored(user)).join() === '6', 'petit fichier en ligne', 15000);
    await until(async () => (await cloud(a)).space?.files === 6, 'espace connu'); let s = await cloud(a); assert.deepEqual([s.space.total, s.space.text_total, s.fileMax], [4 * MO, 5 * MO, 2 * MO]); assert.match(s.device, /^[0-9a-f-]{36}$/);
    b = await open(); await sign(b, email, false); await line(b, 'Synchronisé');

    // Coupé au milieu, puis fermé pendant la reprise : l'envoi repart seul.
    await watch(a); online.line.pieces = 0; online.line.ms = 60; online.line.cut = MO; await page(a, 'Tâches'); await a.page.click('.tt:text("Vacances")'); await attach(a, 'film.mp4', film);
    await until(() => online.line.pieces === 2, 'reprise après la coupure', 30000);
    const seen = (await a.page.evaluate(() => window.seen)).flat().map((x) => x.percent); assert.ok(new Set(seen).size > 5, `avancement montré petit à petit : ${[...new Set(seen)]}`); assert.ok(Math.max(...seen) < 100);
    let t = Date.now(); await a.stop(); assert.ok(Date.now() - t < 5000, 'fermer n’attend pas la fin de l’envoi'); a = await open(a.dir);
    await until(async () => (await stored(user)).length === 2, 'gros fichier en ligne', 40000); online.line.ms = 0; assert.ok(online.line.pieces <= 4, `${online.line.pieces} envois`);
    await until(async () => same(await copy(b, 'film.mp4')), 'reçu à l’identique sur B', 70000); await until(async () => { const { files, text } = (await cloud(a)).space; return text > 0 && files === 2 * MO + 6; }, 'espace compté'); assert.deepEqual((await cloud(a)).sending, []);

    // Espace plein : le fichier attend ici, et part dès qu'un autre laisse la place.
    await page(a, 'Tâches'); await a.page.click('.tt:text("Vacances")'); const zip = crypto.randomBytes(2 * MO); await pick(a, 'photos.zip', zip, 'En ligne'); await a.page.waitForSelector('.heavy:has-text("dans votre espace en ligne.")'); assert.equal(await row(a, 'photos.zip'), undefined); await a.page.click('.heavy >> text=Fermer');
    await attachOld(a, 'photos.zip', zip); await problem(a, 'Votre espace en ligne est plein. Un fichier reste seulement sur cet appareil.'); assert.equal((await stored(user)).length, 2);
    // Gardé sur A : effacé en ligne, B garde sa ligne avec le nom de l'appareil, et la place rendue sert au fichier qui attendait.
    const me = (await cloud(a)).device, f = await row(a, 'film.mp4'); await put(a, f.id, { place: me });
    await until(async () => (await stored(user)).join() === `6,${2 * MO}`, 'film retiré, photos envoyées', 20000); await until(async () => (await row(b, 'film.mp4')).place === me, 'B sait où il est'); assert.ok(same(await copy(a, 'film.mp4')), 'A garde le fichier'); await until(async () => !(await cloud(a)).problem, 'plus de message');
    await wait(1500); assert.equal((await stored(user)).length, 2, 'B ne le renvoie pas'); assert.equal((await cloud(b)).problem, '');
    // De nouveau en ligne après avoir retiré les photos depuis B.
    await until(async () => fs.existsSync((await copy(b, 'photos.zip')) ?? '-'), 'photos sur B', 30000); await put(b, (await row(b, 'photos.zip')).id, null); await until(async () => (await stored(user)).join() === '6', 'photos retirées', 15000);
    await until(async () => !(await row(a, 'photos.zip')), 'A le sait'); await put(a, f.id, { place: '' }); await until(async () => (await stored(user)).join() === `6,${2 * MO}`, 'film de nouveau en ligne', 20000);
    // Retiré pendant son envoi : rien ne reste en ligne.
    online.line.ms = 60; online.line.pieces = 0; await page(a, 'Tâches'); await a.page.click('.tt:text("Vacances")'); await attach(a, 'erreur.bin', crypto.randomBytes(1.5 * MO)); await until(() => online.line.pieces === 1, 'envoi commencé'); await put(a, (await row(a, 'erreur.bin')).id, null);
    await until(async () => !(await cloud(a)).sending.length, 'envoi arrêté'); online.line.ms = 0; await wait(1500); assert.deepEqual(await stored(user), [6, 2 * MO]);
    assert.deepEqual([...a.errors, ...b.errors], []);
  } catch (e) { await shot(e, a, b); } finally { online.line.ms = online.line.cut = 0; await opening({ space: String(2 * MO) }); await a.stop(); await b?.stop(); }
});

test('choix éteint : les fichiers s’effacent en ligne trente jours après, et repartent s’il est rallumé', async () => {
  const email = mail(), a = await open(), clean = async () => { sql('select prive.accounts_hourly()'); assert.equal((await call('menage', {}, { 'x-menage': sql("select value from app_config where key = 'menage_token'") })).status, 200); };
  try {
    await addTask(a.page, 'Pain'); await a.page.click('.tt:text("Pain")'); await attachOld(a, 'recette.txt', 'du sel'); const user = await join(a, email); await until(async () => (await stored(user)).length === 1, 'en ligne', 15000);
    // Les fichiers seulement : les tâches continuent de passer.
    await choice(a, 'files', false); let s = await cloud(a); assert.equal(Math.round((new Date(s.access.files_until) - Date.now()) / 86400000), 30); assert.equal(s.sync, 'ok'); await clean(); assert.equal((await stored(user)).length, 1, 'encore là pendant trente jours');
    turnOff(user, 31, 'files'); await clean(); assert.equal((await stored(user)).length, 0); assert.ok(fs.existsSync(await copy(a, 'recette.txt'))); await page(a, 'Tâches'); await addTask(a.page, 'Beurre'); await until(async () => (await admin.from('tasks').select('id').eq('user_id', user)).data.length === 2, 'les tâches passent', 15000);
    await choice(a, 'files', true); await until(async () => (await stored(user)).length === 1, 'renvoyé', 20000);
    // Toute la sauvegarde : la même chose, tâches comprises.
    await choice(a, 'data', false); turnOff(user, 31); await clean(); assert.equal((await stored(user)).length, 0); assert.equal((await admin.from('tasks').select('id').eq('user_id', user)).data.length, 0); assert.ok(fs.existsSync(await copy(a, 'recette.txt')));
    await choice(a, 'data', true); await choice(a, 'files', true); await line(a, 'Synchronisé'); await until(async () => (await admin.from('tasks').select('id').eq('user_id', user)).data.length === 2, 'tâches renvoyées', 20000); await until(async () => (await stored(user)).length === 1, 'fichier renvoyé', 20000);
    assert.deepEqual(a.errors, []);
  } catch (e) { await shot(e, a); } finally { await a.stop(); }
});

test('clé terminée : rien n’est effacé, et les nouveaux fichiers attendent ici', async () => {
  const email = mail(), a = await open(), big = () => crypto.randomBytes(0.9 * MO);
  try {
    await addTask(a.page, 'Pain'); const user = await join(a, email); assert.equal(await a.page.evaluate((k) => window.mana.redeem(k).then((r) => r.ok), await newKey({ p_space: 20 * MO })), true); await until(async () => (await cloud(a)).space.total === 20 * MO, 'place de la clé');
    await page(a, 'Tâches'); await a.page.click('.tt:text("Pain")'); for (const n of ['un.bin', 'deux.bin', 'trois.bin']) await attach(a, n, big()); await until(async () => (await stored(user)).length === 3, 'trois fichiers en ligne', 30000);
    sql(`update licenses set revoked_at = now() where user_id = '${user}'`); await again(a); await until(async () => (await cloud(a)).space.total === 2 * MO, 'place habituelle'); assert.equal((await cloud(a)).sync, 'ok');
    await page(a, 'Tâches'); await a.page.click('.tt:text("Pain")'); await attachOld(a, 'quatre.bin', big()); await problem(a, 'Votre espace en ligne est plein. Un fichier reste seulement sur cet appareil.'); assert.equal((await stored(user)).length, 3);
    assert.deepEqual(a.errors, []);
  } catch (e) { await shot(e, a); } finally { await a.stop(); await opening(); }
});
