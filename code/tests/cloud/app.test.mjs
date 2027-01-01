/** Compte, les deux choix, appareils : deux vraies applications reliées au même compte. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { after, before } from 'node:test';
import { addList, addTask, noteText, option, until, wait } from '../app/outils.mjs';
import { attach, attachOld, choice, choose, join, leave, lever, line, open, page, prepare, sign, status, titles, userOf, write } from './appareils.mjs';
import { admin, newKey, opening, PASSWORD, phone, sql, turnOff, turnOn, visitor } from './outils.mjs';

let online;
before(async () => { online = await prepare(); });
after(async () => { await online.close(); });

test('compte, sauvegarde activée, puis deux appareils qui se synchronisent', async () => {
  const email = `app-${crypto.randomUUID().slice(0, 8)}@exemple.fr`; let a = await open(), b;
  try {
    // Avant le compte : des données sur le premier PC.
    await addList(a.page, 'Courses'); await addTask(a.page, 'Pain'); await addTask(a.page, 'Beurre');
    await page(a, 'Gestion du compte'); await a.page.fill('#acmail', email); await a.page.fill('#acword', 'court'); await a.page.click('main button[type=submit]'); await a.page.waitForSelector('[role=alert]:has-text("au moins 8 caractères")');
    await a.page.fill('#acword', PASSWORD); await a.page.click('main button[type=submit]');
    // Le compte seul n'envoie rien : les deux choix sont éteints, et le second attend le premier.
    await a.page.waitForSelector(lever('data') + '[aria-checked=false]:not([disabled])', { timeout: 20000 }); assert.ok(await a.page.isDisabled(lever('files'))); await a.page.waitForSelector(`.me:has-text("${email}")`);
    const user = await userOf(email); await wait(1500); assert.equal((await admin.from('tasks').select('title').eq('user_id', user)).data.length, 0, 'rien ne part avant le choix'); assert.equal((await status(a)).sync, 'off');
    await a.page.click(lever('data')); await a.page.waitForSelector('.toast:has-text("La sauvegarde en ligne est activée.")'); await line(a, 'Synchronisé'); assert.equal(await a.page.getAttribute(lever('files'), 'aria-checked'), 'false');
    await until(async () => (await admin.from('tasks').select('title').eq('user_id', user)).data.length === 2, 'tâches du PC envoyées', 15000);

    // Deuxième PC, qui a déjà ses propres données : tout est réuni des deux côtés.
    b = await open(); await addTask(b.page, 'Venue du second PC').catch(async () => { await page(b, 'Tâches'); await addTask(b.page, 'Venue du second PC'); });
    await sign(b, email, false); await line(b, 'Synchronisé'); await page(b, 'Toutes'); await until(async () => (await titles(b)).length === 3, 'données réunies sur B'); assert.deepEqual(await titles(b), ['Beurre', 'Pain', 'Venue du second PC']);
    await page(a, 'Toutes'); await until(async () => (await titles(a)).length === 3, 'données réunies sur A', 15000);

    // Modifications dans les deux sens, y compris du texte tapé.
    await b.page.click('[aria-label="Terminer : Pain"]'); await a.page.waitForSelector('[aria-label="Rouvrir : Pain"], [aria-label^="Rouvrir"]', { timeout: 15000 }).catch(() => {});
    await until(async () => (await admin.from('tasks').select('done').eq('user_id', user).eq('title', 'Pain')).data[0].done, 'tâche terminée en ligne', 15000);
    await page(a, 'Notes'); await a.page.click('[aria-label="Nouvelle note"]'); await a.page.keyboard.type('Compost'); await a.page.locator('[aria-label="Texte de la note"]').pressSequentially('Une part de brun, deux parts de vert.', { delay: 15 });
    await page(b, 'Notes'); await until(async () => (await noteText(b.page)) === 'Une part de brun, deux parts de vert.', 'note reçue', 15000);
    assert.equal(await noteText(a.page), 'Une part de brun, deux parts de vert.');

    // Fichier joint et image de fond : en ligne seulement avec le second choix.
    await page(a, 'Courses'); await a.page.click('.tt:text("Beurre")'); await a.page.click('[aria-label="Joindre un fichier"]'); await a.page.click('.where button:has-text("En ligne")'); await a.page.waitForSelector('[role=dialog]:has-text("À activer dans votre compte")'); await a.page.click('text="Ouvrir « Gestion du compte »"');
    await choice(a, 'files', true); await page(a, 'Courses'); await a.page.click('.tt:text("Beurre")'); await attach(a, 'recette.txt', 'du sel'); await a.page.click('[aria-label="Fermer le détail"]');
    await a.page.click('[aria-label="Personnaliser la liste"]'); await a.page.click('.chip:has-text("Fond")'); await choose(a, path.resolve('images/logo-256.png')); await a.page.click('text=Choisir une image sur ce PC'); await a.page.waitForSelector('.wl.on:has-text("Mon image")'); await a.page.click('.cz [aria-label="Fermer"]');
    await page(b, 'Courses'); await until(async () => /app:\/\/todomana\/image\//.test((await b.page.getAttribute('main', 'style')) ?? ''), 'fond reçu', 15000);
    const found = () => { const d = path.join(b.dir, 'donnees', 'fichiers'); return fs.readdirSync(d).flatMap((i) => fs.readdirSync(path.join(d, i))).sort(); };
    await until(() => found().length === 2, 'fichiers reçus', 15000); assert.ok(found().includes('recette.txt'));

    // Suppression, et travail sans l'autre appareil : A est fermé pendant que B continue.
    await a.stop(); await page(b, 'Tâches'); await addTask(b.page, 'Pendant l’absence'); await page(b, 'Courses'); await b.page.click('.tt:text("Beurre")'); await b.page.click('[aria-label="Supprimer la tâche"]'); await b.page.click('.ask .btn.red');
    await until(async () => (await admin.from('tasks').select('title').eq('user_id', user)).data.map((t) => t.title).sort().join() === 'Pain,Pendant l’absence,Venue du second PC', 'suppression en ligne', 15000);
    a = await open(a.dir); await line(a, 'Synchronisé'); await page(a, 'Toutes'); await until(async () => (await titles(a)).join() === 'Pendant l’absence,Venue du second PC', 'A rattrape son retard', 15000).catch(async (e) => { throw new Error(e.message + ' ' + (await titles(a)).join()); });

    // Éteinte sur A : elle s'arrête partout, rien n'est effacé, les changements attendent, et repartent quand elle est rallumée.
    await choice(a, 'data', false); await a.page.waitForSelector('main >> text=Ce qui est en ligne sera effacé le'); assert.ok(!(await a.page.$('.me [aria-label="Synchronisé"]'))); await b.page.evaluate(() => window.mana.refreshCloud()); await until(async () => (await status(b)).sync === 'off', 'B l’apprend', 20000); assert.match((await status(b)).problem, /^La sauvegarde en ligne est désactivée\./);
    await page(a, 'Tâches'); await addTask(a.page, 'Sans sauvegarde'); await wait(1500); assert.equal((await admin.from('tasks').select('title').eq('user_id', user).eq('title', 'Sans sauvegarde')).data.length, 0); await page(a, 'Toutes'); assert.equal((await titles(a)).length, 3);
    await choice(a, 'data', true); await line(a, 'Synchronisé'); await page(b, 'Toutes'); await b.page.evaluate(() => window.mana.refreshCloud()); await until(async () => (await titles(b)).includes('Sans sauvegarde'), 'reprise', 20000); assert.equal((await titles(b)).length, 3);

    // Se déconnecter : les données restent.
    await leave(a); await line(a, 'Sans compte'); await page(a, 'Toutes'); assert.equal((await titles(a)).length, 3); assert.ok(!fs.existsSync(path.join(a.dir, 'donnees', 'cloud.db'))); assert.ok(!fs.existsSync(path.join(a.dir, 'donnees', 'compte.bin')));
    assert.deepEqual([...a.errors, ...b.errors], []);
  } catch (e) { e.message += '\n' + online.logs.slice(-8).join(''); await a.page.screenshot({ path: '/tmp/a.png' }).catch(() => {}); await b?.page.screenshot({ path: '/tmp/b.png' }).catch(() => {}); throw e; }
  finally { await a.stop(); await b?.stop(); }
});

test('activations fermées, puis ouvertes ; clé ; suppression du compte, tout de suite, sans rien perdre ici', async () => {
  const email = `app-${crypto.randomUUID().slice(0, 8)}@exemple.fr`; let a = await open(), b; const text = (x, t, ms = 20000) => x.page.waitForSelector(`main >> text=${t}`, { timeout: ms });
  try {
    // L'administrateur a fermé les nouvelles activations : c'est dit, et le choix revient dès qu'il les rouvre.
    await opening({ data_open: 'false', files_open: 'false' }); await addTask(a.page, 'Pain'); await sign(a, email, true); await text(a, 'Les nouvelles activations sont fermées pour le moment.'); assert.ok(await a.page.isDisabled(lever('data')));
    await opening(); await page(a, 'Tâches'); await wait(10_000); await choice(a, 'data', true); await line(a, 'Synchronisé'); const user = await userOf(email); await until(async () => (await admin.from('tasks').select('title').eq('user_id', user)).data.length === 1, 'tâche envoyée', 15000);
    b = await open(); await sign(b, email, false); await line(b, 'Synchronisé'); await page(b, 'Toutes'); await until(async () => (await titles(b)).join() === 'Pain', 'reçue sur B', 15000);

    // Une clé donne de la place, rien d'autre.
    await choice(a, 'files', true); await a.page.fill('.lic input', 'TM-FAUSSE'); await a.page.click('.lic button:text-is("Activer")'); await a.page.waitForSelector('.lic [role=alert]'); await a.page.fill('.lic input', await newKey({ p_space: 20 * 1024 * 1024 })); await a.page.click('.lic button:text-is("Activer")'); await a.page.waitForSelector('.toast:has-text("Votre clé est activée.")'); await text(a, 'Valable à vie. Votre compte a 20 Mo en ligne.'); await until(async () => (await status(a)).space.total === 20 * 1024 * 1024, 'place donnée');

    // Toute la sauvegarde en pause : dit à part, et reprise toute seule.
    await opening({ paused_at: new Date().toISOString() }); await a.page.evaluate(() => window.mana.refreshCloud()); await text(a, 'La sauvegarde en ligne est en pause pour tout le monde.'); await opening(); await a.page.evaluate(() => window.mana.refreshCloud()); await line(a, 'Synchronisé');

    // Supprimer : le mot de passe, puis la question. Les deux appareils gardent leurs données.
    await option(a.page, 'Paramètres'); await a.page.click('[aria-label="Supprimer mon compte en ligne"]'); await a.page.fill('#delword', 'pas-le-bon-mot'); await a.page.click('.dlg >> text="Continuer"'); await a.page.click('.dlg >> text="Supprimer mon compte"'); await a.page.waitForSelector('.dlg [role=alert]');
    await a.page.fill('#delword', PASSWORD); await a.page.click('.dlg >> text="Continuer"'); await a.page.waitForSelector('.dlg >> text=Votre clé de licence sera perdue.'); await a.page.click('.dlg >> text="Supprimer mon compte"'); await until(async () => !(await status(a)).email, 'déconnecté', 20000); assert.equal(sql(`select count(*) from auth.users where id = '${user}'`), '0');
    await page(a, 'Toutes'); assert.deepEqual(await titles(a), ['Pain']); await b.page.evaluate(() => window.mana.refreshCloud()); await until(async () => !(await status(b)).email, 'B l’apprend', 60000); assert.match((await status(b)).problem, /^Ce compte en ligne n’existe plus/); assert.deepEqual(await titles(b), ['Pain']);
    // La même adresse peut refaire un compte, vide.
    await sign(a, email, true); await choice(a, 'data', true); await line(a, 'Synchronisé'); const again = await userOf(email); assert.notEqual(again, user); await until(async () => (await admin.from('tasks').select('title').eq('user_id', again)).data.length === 1, 'tâche renvoyée', 15000);
    assert.deepEqual([...a.errors, ...b.errors].filter((e) => !/40[0-9]/.test(e)), []);
  } catch (e) { e.message += '\n' + online.logs.slice(-8).join('') + JSON.stringify(await status(a).catch(() => 0)); await a.page.screenshot({ path: '/tmp/a.png' }).catch(() => {}); await b?.page.screenshot({ path: '/tmp/b.png' }).catch(() => {}); throw e; }
  finally { await opening(); await a.stop(); await b?.stop(); }
});

test('appareils : liste, renommer, retirer ; arrêt et reprise vus sans rien toucher', async () => {
  const email = `app-${crypto.randomUUID().slice(0, 8)}@exemple.fr`; let a = await open(), b = await open();
  const names = (x) => x.page.$$eval('.dev', (l) => l.map((e) => e.textContent)), devs = (x, n) => until(async () => (await names(x)).length === n, `${n} appareils`, 15000), host = os.hostname();
  try {
    // Un fichier joint avant la limite de 1 Mo : il reste ici, sans gêner le reste.
    await addTask(a.page, 'Pain'); await a.page.click('.tt:text("Pain")'); await attachOld(a, 'ancien.bin', 'x'); await attachOld(a, 'petit.txt', 'du sel'); await a.stop();
    const db = new DatabaseSync(path.join(a.dir, 'donnees', 'todomana.db')); assert.equal(db.prepare("UPDATE files SET size = 1048577 WHERE name = 'ancien.bin'").run().changes, 1); db.close(); a = await open(a.dir);
    await sign(a, email, true); await a.page.waitForSelector(lever('data')); assert.equal((await names(a)).length, 0);
    await choice(a, 'data', true); await choice(a, 'files', true); await line(a, 'Synchronisé'); await line(a, email); const user = await userOf(email);
    await page(a, 'Gestion du compte'); await devs(a, 1); assert.match((await names(a))[0], new RegExp(`^${host}Cet appareil.*Windows\\. Dernière synchronisation : aujourd’hui à \\d\\d:\\d\\d`));
    await a.page.waitForSelector('[role=alert]:has-text("Un fichier trop lourd reste seulement sur cet appareil. En ligne, la limite est de 1 Mo par fichier.")', { timeout: 15000 });
    assert.deepEqual((await admin.storage.from('fichiers').list(user)).data.map((f) => f.metadata.size), [6], 'seul le petit fichier est parti');

    // Deuxième appareil, renommé depuis le premier.
    await sign(b, email, false); await line(b, 'Synchronisé'); await until(async () => !!(await admin.from('devices').select('last_sync').eq('user_id', user)).data[1]?.last_sync, 'premier échange de B', 10000);
    await page(a, 'Tâches'); await page(a, 'Gestion du compte'); await devs(a, 2); assert.match((await names(a))[1], /synchronisation : aujourd’hui à/);
    await a.page.click('.dev >> nth=1 >> [aria-label^="Renommer"]'); await a.page.keyboard.type('  Portable   du salon '); await a.page.keyboard.press('Enter'); await a.page.waitForSelector('.dev:has-text("Portable du salon")');
    await page(b, 'Tâches'); await page(b, 'Gestion du compte'); await b.page.waitForSelector('.dev:has-text("Portable du salon"):has-text("Cet appareil")', { timeout: 10000 });

    // Éteinte ailleurs : l'application le voit dès qu'elle veut envoyer quelque chose, et garde la modification. Rallumée, tout repart.
    turnOff(user); await page(b, 'Tâches'); await addTask(b.page, 'Après l’arrêt'); await until(async () => (await status(b)).sync === 'off', 'arrêt vu', 30000); turnOn(user); for (const x of [a, b]) await x.page.evaluate(() => window.mana.refreshCloud()); await line(b, 'Synchronisé'); await until(async () => (await admin.from('tasks').select('title').eq('user_id', user)).data.some((t) => t.title === 'Après l’arrêt'), 'changement envoyé', 20000); await line(a, 'Synchronisé');

    // Retiré depuis A : B se déconnecte, garde ses données, et peut revenir avec le mot de passe, sous le même nom.
    await page(a, 'Gestion du compte'); await a.page.click('[aria-label="Déconnecter Portable du salon"]'); await a.page.click('.ask button:text-is("Déconnecter")'); await devs(a, 1);
    await b.stop(); b = await open(b.dir); await line(b, 'Non synchronisé'); await page(b, 'Gestion du compte'); await b.page.waitForSelector('text=Cet appareil a été retiré de votre compte.'); assert.ok(!fs.existsSync(path.join(b.dir, 'donnees', 'compte.bin'))); assert.ok(!fs.existsSync(path.join(b.dir, 'donnees', 'cloud.db')));
    await page(b, 'Toutes'); assert.deepEqual(await titles(b), ['Après l’arrêt', 'Pain']);
    // La page ouverte avant que l'appareil ait sa place finit par le montrer aussi.
    online.line.late = { url: 'rpc/device_join', ms: 1500 }; await sign(b, email, false); await b.page.waitForSelector(`.me:has-text("${email}")`, { timeout: 15000 }); await page(b, 'Gestion du compte'); await devs(b, 2); assert.match((await names(b))[0], /^Portable du salonCet appareil/); online.line.late = null; await line(b, 'Synchronisé');

    // Se déconnecter quitte aussi la liste.
    await leave(b); await line(b, 'Sans compte'); await page(a, 'Tâches'); await page(a, 'Gestion du compte'); await devs(a, 1);
    assert.deepEqual([...a.errors, ...b.errors], []);
  } catch (e) { e.message += '\n' + online.logs.slice(-8).join(''); await a.page.screenshot({ path: '/tmp/a.png' }).catch(() => {}); await b.page.screenshot({ path: '/tmp/b.png' }).catch(() => {}); throw e; }
  finally { await a.stop(); await b.stop(); }
});

test('troisième appareil : refusé, garde ses données, prend la place libérée ; l’appareil retiré s’arrête aussitôt', async () => {
  const email = `app-${crypto.randomUUID().slice(0, 8)}@exemple.fr`, [a, b, c] = [await open(), await open(), await open()], is = (x, sync) => until(async () => (await status(x)).sync === sync, sync, 20000);
  try {
    await addTask(a.page, 'De A'); const user = await join(a, email, false); assert.equal((await status(a)).maxDevices, 2, 'nombre d’appareils donné par le serveur'); await sign(b, email, false); await is(b, 'ok');
    // Le troisième est connecté, voit les deux autres, et n'échange rien.
    await addTask(c.page, 'De C'); await sign(c, email, false); await is(c, 'full'); const s = await status(c); assert.deepEqual([s.email, s.access.active, s.devices.length, s.devices.some((d) => d.here), s.maxDevices], [email, true, 2, false, 2]);
    await wait(1500); await page(c, 'Toutes'); assert.deepEqual(await titles(c), ['De C']); assert.equal((await admin.from('tasks').select('id').eq('user_id', user)).data.length, 1); assert.ok(!fs.existsSync(path.join(c.dir, 'donnees', 'cloud.db')));
    // Il déconnecte B : il entre seul, et les données se réunissent. B s'arrête dès qu'il veut envoyer, sans perdre son changement.
    const other = (await admin.from('devices').select('id,session_id,created_at').eq('user_id', user).order('created_at')).data[1].id;
    assert.deepEqual(await c.page.evaluate((id) => window.mana.removeDevice(id), other), { ok: true }); await is(c, 'ok'); await until(async () => (await titles(c)).join() === 'De A,De C', 'données réunies');
    await page(b, 'Toutes'); await addTask(b.page, 'De B'); await until(async () => /retiré de votre compte/.test((await status(b)).problem), 'B arrêté', 15000);
    assert.ok((await titles(b)).includes('De B')); assert.ok(!fs.existsSync(path.join(b.dir, 'donnees', 'compte.bin'))); assert.ok(!(await admin.from('tasks').select('title').eq('user_id', user)).data.some((t) => t.title === 'De B'));
    // B revient quand A se déconnecte, sans nouveau mot de passe, avec son changement.
    await sign(b, email, false); await is(b, 'full'); await a.page.evaluate(() => window.mana.signOut()); await page(b, 'Gestion du compte'); await page(b, 'Toutes'); await wait(10_500); await b.page.evaluate(() => window.mana.loadDevices()); await is(b, 'ok');
    await until(async () => (await titles(c)).join() === 'De A,De B,De C', 'C reçoit le changement de B', 15000);
    assert.deepEqual([...a.errors, ...b.errors, ...c.errors], []);
  } catch (e) { e.message += '\n' + online.logs.slice(-8).join(''); throw e; }
  finally { await a.stop(); await b.stop(); await c.stop(); }
});

test('version publique sans compte : les messages partent sans compte, et le compte de la version d’essai attend', async () => {
  const email = `app-${crypto.randomUUID().slice(0, 8)}@exemple.fr`, all = async (user) => (await admin.from('tasks').select('title').eq('user_id', user)).data.map((t) => t.title).sort().join(); let x = await open();
  try {
    await addTask(x.page, 'Un'); const user = await join(x, email, false); await until(async () => (await all(user)) === 'Un', 'première tâche envoyée', 20000); await x.stop();
    const safe = path.join(x.dir, 'donnees', 'compte.bin'), before = fs.readFileSync(safe);
    x = await open(x.dir, { open: false, powersync: '' }); await until(async () => (await status(x)).feedback, 'cloud prêt'); const s = await status(x);
    assert.deepEqual([s.open, s.feedback, s.email, s.access, s.sync, s.devices, s.space], [false, true, '', { active: false }, 'off', [], null]);
    assert.equal((await x.page.evaluate((e) => window.mana.signIn(e, 'mot-de-passe-d-essai', false), email)).ok, false);
    await page(x, 'Toutes'); await addTask(x.page, 'Deux'); await write(x, 'm-' + email, email);
    const got = async () => (await admin.from('feedback').select('user_id').eq('message', email)).data; await until(async () => (await got()).length === 1, 'message reçu', 15000); assert.equal((await got())[0].user_id, null, 'le compte d’essai n’est pas joint');
    await wait(1500); assert.equal(await all(user), 'Un'); assert.deepEqual(fs.readFileSync(safe), before); assert.deepEqual(x.errors, []); await x.stop();
    // Retour à la version d'essai : même compte, et le changement fait entre-temps part.
    x = await open(x.dir); await until(async () => (await status(x)).sync === 'ok', 'compte repris', 20000); await until(async () => (await all(user)) === 'Deux,Un', 'changement envoyé', 15000);
  } finally { await x.stop(); }
});

test('support : message, réponses, suite, suppression, sans compte et sur l’autre appareil', async () => {
  const one = `s-${crypto.randomUUID()}`, two = `t-${crypto.randomUUID()}`, says = async (x) => { const s = (await x.page.evaluate(() => window.mana.load())).state; return { m: s.feedback, r: Object.values(s.feedback_replies).sort((a, b) => a.at.localeCompare(b.at)) }; };
  const apply = (x, ops) => x.page.evaluate((o) => window.mana.apply(o), ops), team = (id, text) => admin.from('support_replies').insert({ id: `${id}-r${Date.now()}`, feedback_id: id, author: 'equipe', text }).then(({ error }) => { if (error) throw error; }), row = async (id) => (await admin.from('feedback').select('*').eq('id', id)).data[0];
  let x = await open(), y;
  try {
    // Sans connexion, le message attend, avec sa clé déjà enregistrée. Il part à l'ouverture suivante.
    await x.stop(); x = await open(x.dir, { url: 'http://127.0.0.1:9' }); await until(async () => (await status(x)).feedback, 'cloud prêt'); await write(x, one, 'Trier par couleur'); await until(async () => (await says(x)).m[one].key.length === 64, 'clé tirée au sort'); await wait(500); assert.equal((await says(x)).m[one].sent_at, ''); await x.stop();
    x = await open(x.dir); await until(async () => (await says(x)).m[one].sent_at, 'message parti', 15000); let s = await says(x); assert.equal(s.m[one].server, '127.0.0.1:54398'); const kept = await row(one); assert.deepEqual([kept.message, kept.user_id, kept.version], ['Trier par couleur', null, (await x.page.evaluate(() => window.mana.load())).version]); assert.ok(!JSON.stringify(kept).includes(s.m[one].key));
    // La réponse arrive à l'ouverture suivante, non lue ; la suite repart vers le serveur.
    await team(one, 'Bonne idée, c’est noté.'); await x.stop(); x = await open(x.dir); await until(async () => (await says(x)).r.length === 1, 'réponse reçue', 15000); s = await says(x); assert.deepEqual(s.r.map((r) => [r.author, r.text, r.read, r.sent]), [['equipe', 'Bonne idée, c’est noté.', false, true]]);
    await apply(x, [{ table: 'feedback_replies', id: 'suite-' + one, set: { message_id: one, author: 'moi', text: 'Merci !', at: new Date().toISOString(), read: true } }]); await until(async () => (await says(x)).r.at(-1).sent, 'suite partie'); assert.equal((await admin.from('support_replies').select('text').eq('feedback_id', one).eq('author', 'moi')).data[0].text, 'Merci !'); assert.equal((await row(one)).unread, true);
    // L'administrateur supprime : l'échange reste lisible ici, avec un avis. La copie supprimée, tout disparaît et ne revient pas.
    sql(`delete from support_replies where feedback_id = '${one}'; update feedback set message = '', removed_at = now() where id = '${one}'`); await x.stop(); x = await open(x.dir); await until(async () => (await says(x)).m[one]?.removed, 'avis reçu', 15000); s = await says(x); assert.deepEqual([s.m[one].message, s.r.length], ['Trier par couleur', 2]);
    await apply(x, [{ table: 'feedback', id: one, set: { cleared: true } }]); await until(async () => !(await says(x)).m[one], 'avis retiré'); assert.equal(await row(one), undefined);
    // Un message écrit avec un compte se lit sur l'autre appareil, sans sa clé, et y reste quand la session se ferme.
    const email = `app-${crypto.randomUUID().slice(0, 8)}@exemple.fr`; await sign(x, email, true); await x.page.waitForSelector(lever('data')); await write(x, two, 'Avec mon compte'); await until(async () => (await says(x)).m[two].sent_at, 'message parti'); assert.equal((await row(two)).user_id, await userOf(email));
    y = await open(); await sign(y, email, false); await until(async () => (await says(y)).m[two], 'message du compte', 15000); s = await says(y); assert.deepEqual([s.m[two].message, s.m[two].key], ['Avec mon compte', '']);
    await apply(y, [{ table: 'feedback_replies', id: 'suite-' + two, set: { message_id: two, author: 'moi', text: 'De l’autre PC', at: new Date().toISOString(), read: true } }]); await until(async () => (await says(y)).r[0].sent, 'suite partie'); await y.page.evaluate(() => window.mana.signOut()); await y.stop(); y = await open(y.dir); await wait(7000); assert.equal((await says(y)).m[two].message, 'Avec mon compte');
    assert.deepEqual([...x.errors, ...y.errors], []);
  } finally { await x.stop(); await y?.stop(); }
});

test('mot de passe faux expliqué', async () => {
  const x = await open();
  try { await sign(x, 'personne@exemple.fr', false); await x.page.waitForSelector('text=Adresse e-mail ou mot de passe incorrect.'); assert.deepEqual(x.errors, []); } finally { await x.stop(); }
});

test('téléphone relié depuis un autre appareil : rien n’est effacé ici, et rien ne part', async () => {
  const email = `app-${crypto.randomUUID().slice(0, 8)}@exemple.fr`; let a;
  try {
    const c = visitor(); await c.auth.signUp({ email, password: PASSWORD }); const user = await userOf(email); turnOn(user); await c.from('tasks').insert(['Pain', 'Lait', 'Sel'].map((title) => ({ id: title, title })));
    a = await open(); await sign(a, email, false); await line(a, 'Synchronisé'); await page(a, 'Tâches'); await until(async () => (await titles(a)).join() === 'Lait,Pain,Sel', 'reçu', 15000);
    await phone(c); assert.equal((await c.from('tasks').insert({ id: 'Riz', title: 'Riz' })).error, null); await addTask(a.page, 'Beurre');
    // Le serveur refuse le jeton d'avant. PowerSync l'accepte encore jusqu'à sa fin, une heure au plus : « Riz » peut arriver.
    await wait(5000);
    assert.deepEqual((await titles(a)).filter((t) => t !== 'Riz'), ['Beurre', 'Lait', 'Pain', 'Sel']); assert.deepEqual((await c.from('tasks').select('title').order('title')).data.map((t) => t.title), ['Lait', 'Pain', 'Riz', 'Sel']);
    // Fermée puis rouverte : toujours tout.
    await a.stop(); a = await open(a.dir); await page(a, 'Tâches'); await wait(2500); assert.deepEqual((await titles(a)).filter((t) => t !== 'Riz'), ['Beurre', 'Lait', 'Pain', 'Sel']); assert.deepEqual(a.errors, []);
  } catch (e) { e.message += '\n' + online.logs.slice(-6).join('') + JSON.stringify(a && await status(a).catch(() => 0)); await a?.page.screenshot({ path: '/tmp/a.png' }).catch(() => {}); throw e; } finally { await a?.stop(); }
});

test('fermer pendant la première liaison ou la synchronisation : jamais de blocage', async () => {
  const email = `app-${crypto.randomUUID().slice(0, 8)}@exemple.fr`; let x = await open(), slow = 0;
  try {
    await addTask(x.page, 'Un'); await sign(x, email, true); await x.page.waitForSelector(lever('data')); turnOn(await userOf(email));
    for (const ms of [0, 40, 150, 300, 600, 900, 1500, 2500]) {
      await wait(ms);
      const t = Date.now(); await x.stop(); slow = Math.max(slow, Date.now() - t); assert.ok(slow < 6000, `fermeture en ${slow} ms, ${ms} ms après l’ouverture`);
      x = await open(x.dir);
    }
    await line(x, 'Synchronisé'); assert.deepEqual(x.errors, []);
  } finally { await x.stop(); }
});

test('fenêtre fermée à côté de l’horloge : la connexion se repose, puis revient prendre les nouveautés', async () => {
  const email = `app-${crypto.randomUUID().slice(0, 8)}@exemple.fr`, a = await open(undefined, { rest: { after: 1000, every: 9000 } }), b = await open(), main = (f) => a.app.evaluate(({ BrowserWindow }, what) => { const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes('role=main')); if (what === 'close') w.close(); else { w.show(); w.emit('show'); } }, f);
  try {
    await addTask(a.page, 'Pain'); const user = await join(a, email, false); await sign(b, email, false); await line(b, 'Synchronisé'); await until(async () => (await admin.from('tasks').select('id').eq('user_id', user)).data.length === 1, 'envoyée', 15000); await page(b, 'Tâches');
    await main('close'); await wait(4000); assert.equal((await status(a)).sync, 'ok', 'au repos, rien ne dit « Hors connexion »');
    const has = async (t) => Object.values((await a.page.evaluate(async () => (await window.mana.load()).state)).tasks).some((v) => v.title === t); let n = 0, t0 = Date.now();
    // Deux fois de suite : la nouveauté attend le passage suivant, et arrive.
    for (const t of ['Beurre', 'Lait']) { await addTask(b.page, t); await until(() => has(t), `${t} reçu au passage`, 20000); n = Math.max(n, Date.now() - t0); t0 = Date.now(); await wait(2500); }
    assert.ok(n > 2000, `reçu en ${n} ms : la connexion n’était pas fermée`); assert.deepEqual([...a.errors, ...b.errors], []);
  } catch (e) { e.message += '\n' + online.logs.slice(-6).join('') + JSON.stringify(await status(a).catch(() => 0)); throw e; } finally { await a.stop(); await b.stop(); }
});
