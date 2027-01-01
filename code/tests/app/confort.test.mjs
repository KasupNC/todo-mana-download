/** Options en bas à gauche, manuel d'utilisation, Gestion du compte, question et phrase avant de supprimer, limite de 25 Mo. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { addTask, answers, asked, chapter, cloud, launch, option, settings, until } from './outils.mjs';

const role = (page) => page.evaluate(() => document.activeElement?.textContent);

const visible = (page) => page.locator('.tiles button, .lines button').allTextContents(), hidden = async (page) => { await page.click('.low > .ni'); const l = await page.locator('.more [role=menuitem]').allTextContents(); await page.keyboard.press('Escape'); return l; };
const SORT = 'Organiser les options', FIRST = ['Paramètres', 'Sauvegarder', 'Gestion du compte'], REST = ['Support technique', 'Manuel d’utilisation', 'Release Notes'];

test('options : trois icônes visibles, les autres derrière la flèche ; clavier et fermeture', async () => {
  const x = await launch(), { page } = x, more = '[role=menu]';
  assert.deepEqual(await visible(page), FIRST); await page.click('.low > .ni'); assert.deepEqual(await page.locator('.more [role=menuitem]').allTextContents(), [...REST, SORT]); assert.equal(await role(page), REST[0]);
  await page.keyboard.press('ArrowUp'); assert.equal(await role(page), SORT); await page.keyboard.press('ArrowDown'); assert.equal(await role(page), REST[0]); await page.keyboard.press('End'); await page.keyboard.press('ArrowUp'); assert.equal(await role(page), REST[2]);
  await page.keyboard.press('Escape'); assert.equal(await page.$(more), null); assert.equal(await role(page), 'Options');
  await page.keyboard.press('Enter'); await page.waitForSelector(more); await page.click('h1'); assert.equal(await page.$(more), null, 'un clic ailleurs referme le menu');
  await page.click('.low > .ni'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await page.waitForSelector('h1:text-is("Manuel d’utilisation")'); assert.equal(await page.$(more), null); assert.ok(await page.$('.low > .ni.on'), 'la page est derrière la flèche');
  await page.click('.tiles button:has-text("Sauvegarder")'); await page.waitForSelector('h1:text-is("Sauvegarder")'); assert.equal(await page.$('.low > .ni.on'), null); assert.equal(await page.textContent('.tiles .on'), 'Sauvegarder');
  assert.deepEqual(x.errors, []); await x.stop();
});

test('options : la ligne à tirer, l’ordre et la présentation sont gardés', async () => {
  let x = await launch(), { page } = x; const { dir } = x;
  const pull = async (dy) => { const b = await page.locator('.split').boundingBox(), cx = b.x + b.width / 2, cy = b.y + b.height / 2; await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx, cy + dy / 2); await page.mouse.move(cx, cy + dy); await page.mouse.up(); };
  await pull(-70); assert.deepEqual(await visible(page), [...FIRST, ...REST]); assert.deepEqual(await hidden(page), [SORT]); await pull(300); assert.deepEqual(await visible(page), []); assert.deepEqual(await hidden(page), [...FIRST, ...REST, SORT]);
  await page.focus('.split'); await page.keyboard.press('ArrowUp'); assert.deepEqual(await visible(page), FIRST);
  // Glisser une option visible à la place d'une autre.
  await page.locator('[data-opt=sync]').dragTo(page.locator('[data-opt=settings]')); await until(async () => (await visible(page)).join() === 'Gestion du compte,Paramètres,Sauvegarder', 'ordre changé à la souris');
  await page.click('.low > .ni'); await page.click(`text="${SORT}"`); const rows = () => page.locator('.orow').allTextContents(); assert.equal(await page.textContent('.sorting .fold'), 'Derrière la flèche'); assert.ok(await page.isDisabled('[aria-label="Monter « Gestion du compte »"]'));
  await page.focus('[aria-label="Monter « Release Notes »"]'); for (let i = 0; i < 5; i++) await page.keyboard.press('Enter'); await until(async () => (await rows())[0] === 'Release Notes', 'montée jusqu’en haut au clavier'); await until(() => page.evaluate(() => document.activeElement.getAttribute('aria-label') === 'Descendre « Release Notes »'), 'le clavier reste sur l’option');
  await page.locator('.orow:has-text("Manuel")').dragTo(page.locator('.orow:has-text("Gestion du compte")')); await until(async () => (await rows())[1] === 'Manuel d’utilisation', 'ordre changé dans la liste');
  await page.click('.sorting button:text-is("En lignes")'); const two = ['Release Notes', 'Manuel d’utilisation']; assert.deepEqual(await visible(page), two); assert.equal(await page.locator('.tiles').count(), 0); await page.keyboard.press('Escape'); assert.equal(await page.locator('.sorting').count(), 0); await pull(-34); assert.deepEqual(await visible(page), [...two, 'Gestion du compte']);
  await page.click('.low > .ni'); await page.click(`text="${SORT}"`); await page.click('h1'); assert.equal(await page.locator('.sorting').count(), 0, 'un clic ailleurs referme'); assert.deepEqual(x.errors, []); await x.stop();
  x = await launch(dir); page = x.page; assert.deepEqual(await visible(page), [...two, 'Gestion du compte']);
  // Dans une petite fenêtre, les options laissent leur place aux listes.
  await page.focus('.split'); await page.keyboard.press('End'); assert.equal((await visible(page)).length, 6); await x.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1180, 480)); await until(async () => (await visible(page)).length === 3, 'moins d’options visibles');
  assert.deepEqual(x.errors, []); await x.stop();
});

test('manuel d’utilisation : avertissement, chapitres, recherche et aide des icônes', async () => {
  const x = await launch(), { page } = x, titles = () => page.locator('.topics h3').allTextContents(), nav = 'nav[aria-label="Sommaire du manuel"] button';
  await chapter(page, 'Tâches et rappels'); assert.ok((await titles()).includes('Recevoir un rappel')); assert.equal(await page.textContent('.warn h2'), 'N’enregistrez pas de mots de passe dans Todo Mana');
  assert.equal(await page.locator(nav).count(), 10); await page.fill('#manq', 'MOTS DE PASSE'); await page.waitForSelector('text=1 réponse pour « MOTS DE PASSE »'); assert.deepEqual(await titles(), ['Mots de passe']); await page.fill('#manq', 'evenement introuvable'); await page.click('text="écrire au support technique"'); await page.waitForSelector('h1:text-is("Support technique")');
  await chapter(page, 'Premiers pas'); await page.fill('#manq', 'repeter'); assert.ok((await titles()).includes('Répéter une tâche'), 'sans les accents'); await page.click('.topics section:has(h3:text-is("Répéter une tâche")) .link'); await page.waitForSelector('.chap h2:text-is("Tâches et rappels")'); assert.equal(await page.inputValue('#manq'), '');
  await page.fill('#manq', 'punaise'); await page.keyboard.press('Escape'); assert.equal(await page.inputValue('#manq'), ''); assert.ok(await page.$('h1:text-is("Manuel d’utilisation")'));
  await chapter(page, 'Aide : les icônes'); await page.waitForSelector('.warn'); const helps = await page.$$eval('.helps strong', (l) => l.map((e) => e.textContent)); for (const t of ['Synchronisation arrêtée', 'Joindre un fichier', 'Poser sur le bureau', 'Retirer du bureau', 'Support technique']) assert.ok(helps.includes(t), t); assert.equal(await page.$$eval('.helps .hi svg', (l) => l.length), helps.length, 'une icône pour chaque ligne');
  // Fenêtre étroite : le sommaire devient une liste déroulante.
  await x.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(520, 700)); await page.waitForSelector('[aria-label="Chapitre du manuel"]'); await page.selectOption('[aria-label="Chapitre du manuel"]', 'save'); await page.waitForSelector('.chap h2:text-is("Sauvegarder et restaurer")'); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(x.errors, []); await x.stop();
});

test('Paramètres : une partie à la fois, avec son sommaire', async () => {
  const x = await launch(), { page } = x, parts = () => page.$$eval('nav[aria-label="Parties des paramètres"] button', (l) => l.map((e) => e.textContent)), ALL = ['Apparence', 'Langues', 'Fonctionnalités', 'Tâches et rappels', 'Pense-bêtes', 'Windows', 'Raccourcis', 'Suppressions', 'Sécurité', 'Mises à jour', 'À propos de Kasup'];
  await option(page, 'Paramètres'); await page.click('text="Afficher toutes les options"'); await page.waitForSelector('.chap h2:text-is("Apparence")'); assert.deepEqual(await parts(), ALL); assert.equal(await page.locator('.switch').count(), 0, 'le reste est ailleurs');
  for (const p of ALL) { await settings(page, p); await page.waitForSelector(`.chap h2:text-is("${p}")`); assert.equal(await page.locator('.chap').count(), 1); }
  // Une fonction éteinte retire sa partie, et la page reste où elle est.
  await settings(page, 'Fonctionnalités'); await page.click('[role=switch][aria-label="Pense-bêtes"]'); await until(async () => !(await parts()).includes('Pense-bêtes'), 'partie retirée'); await page.waitForSelector('.chap h2:text-is("Fonctionnalités")'); await settings(page, 'Windows'); await page.waitForSelector('text=Activer le démarrage automatique du programme au démarrage de Windows');
  // Fenêtre étroite : une liste déroulante.
  await x.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(700, 700)); await page.selectOption('[aria-label="Partie des paramètres"]', 'lock'); await page.waitForSelector('.chap h2:text-is("Sécurité")'); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(x.errors, []); await x.stop();
});

test('nom, e-mail et appareils', async () => {
  const x = await launch(), { page } = x, me = () => page.textContent('.me');
  await page.click('.me'); await page.waitForSelector('h2:text-is("Créer votre compte")'); await page.fill('[aria-labelledby="nameh"]', 'Camille Durand'); assert.match(await me(), /Camille Durand.*Sans compte/); assert.equal(await page.$('.dev'), null);
  await answers(x, [['cloud:rename', { ok: true }], ['cloud:remove', { ok: false, problem: 'Pas de connexion à Internet.' }], ['cloud:others', { ok: true }], ['cloud:out', undefined]]);
  await cloud(x); await page.waitForSelector('.dev >> nth=1'); assert.match(await me(), /Camille Durand.*camille@exemple\.fr/); assert.equal(await page.$('.me .end'), null); assert.match(await page.textContent('.dev >> nth=1'), /Téléphone.*Android\. Dernière synchronisation : pas encore/); assert.equal(await page.$('[aria-label="Déconnecter PC de Camille"]'), null, 'l’appareil utilisé se déconnecte dans « Votre compte »');
  await page.click('[aria-label="Renommer Téléphone"]'); await page.keyboard.press('Escape'); await page.click('[aria-label="Renommer Téléphone"]'); await page.keyboard.type('  Mobile  '); await page.keyboard.press('Enter'); await page.waitForSelector('text=Appareil renommé');
  await page.click('[aria-label="Déconnecter Téléphone"]'); assert.match(await page.textContent('.ask'), /Déconnecter cet appareil \?.*Téléphone.*ne sera pas effacé/s); await page.click('.ask button:text-is("Annuler")'); await page.click('[aria-label="Déconnecter Téléphone"]'); await page.click('.ask button:text-is("Déconnecter")'); await page.waitForSelector('.toast:has-text("Pas de connexion à Internet.")');
  const others = 'button:text-is("Déconnecter tous les autres appareils")', dev = (id, name, here = false) => ({ id, name, system: 'windows', version: '', last: '', here }); await cloud(x, { devices: [dev('a', 'PC de Camille', true), dev('b', 'Portable'), dev('c', 'Bureau')] }); await page.click(others); assert.match(await page.textContent('.ask'), /2 appareils.*Seul cet appareil restera dans votre compte\./s); await page.click('.ask button:text-is("Déconnecter")'); await page.waitForSelector('.toast:has-text("2 appareils déconnectés")');
  await cloud(x, { devices: [dev('a', 'PC de Camille', true)] }); await page.waitForSelector('text=Votre compte synchronise 3 appareils au plus, celui-ci compris.'); assert.equal(await page.$(others), null); await page.click('#compte >> text="Se déconnecter"'); assert.match(await page.textContent('.ask'), /Se déconnecter de ce compte \?.*camille@exemple\.fr.*restent sur ce PC/s); await page.click('.ask button:text-is("Se déconnecter")'); await page.waitForSelector('.toast:has-text("Vous êtes déconnecté.")');
  assert.deepEqual(await asked(x), [['cloud:rename', 'b', 'Mobile'], ['cloud:remove', 'b'], ['cloud:others'], ['cloud:out', undefined, undefined]]);
  await cloud(x, { email: '', access: { active: false }, online: null, sync: 'off', devices: [], problem: 'Cet appareil a été retiré de votre compte.' }); await page.waitForSelector('h2:text-is("Synchronisation arrêtée")'); await page.waitForSelector('h2:text-is("Se connecter")'); assert.equal(await page.locator('text=Cet appareil a été retiré de votre compte.').count(), 1, 'dit une seule fois');
  assert.deepEqual(x.errors, []); await x.stop();
});

test('troisième appareil : la limite du serveur, puis le choix de celui à déconnecter', async () => {
  const x = await launch(), { page } = x, dev = (id, name) => ({ id, name, system: 'windows', version: '', last: '', here: false }), full = { sync: 'full', maxDevices: 2, last: '', devices: [dev('b', 'Portable'), dev('c', 'Bureau')] };
  await answers(x, [['cloud:remove', { ok: true }]]); await cloud(x, full); await page.waitForSelector('.me [aria-label="Déjà 2 appareils"]');
  await page.click('.me');
  await page.waitForSelector('h2:text-is("Votre compte a déjà 2 appareils")'); await page.waitForSelector('h2:has-text("2 sur 2")'); assert.equal(await page.$('button:text-is("Déconnecter tous les autres appareils")'), null);
  await page.click('[aria-label="Déconnecter Bureau"]'); await page.click('.ask button:text-is("Déconnecter")'); await page.waitForSelector('.toast:has-text("Appareil déconnecté")'); assert.deepEqual(await asked(x), [['cloud:remove', 'c']]);
  await cloud(x, { ...full, maxDevices: 5 }); await page.waitForSelector('h2:text-is("Votre compte a déjà 5 appareils")');
  assert.deepEqual(x.errors, []); await x.stop();
});

test('question avant de supprimer : au choix, avec une phrase à retaper à l’identique', async () => {
  const x = await launch(), { page } = x, tasks = () => page.$$eval('.task', (l) => l.length), del = '[aria-label="Supprimer la tâche"]';
  for (const t of ['Un', 'Deux']) await addTask(page, t); await page.click('.tt:text("Un")');
  await page.click(del); assert.equal(await page.textContent('#askh'), 'Supprimer cette tâche ?'); assert.equal(await page.textContent('.ask .it'), 'Un'); assert.equal(await role(page), 'Annuler');
  await page.keyboard.press('Enter'); assert.equal(await page.$('.ask'), null); assert.equal(await tasks(), 2, 'Entrée n’efface rien');
  await page.click(del); await page.keyboard.press('Control+f'); await page.keyboard.press('Escape'); assert.equal(await page.$('.ask'), null); assert.ok(await page.$('.det'), 'Échap ne ferme que la question'); assert.equal(await tasks(), 2);
  await settings(page, 'Suppressions'); assert.equal(await page.$('#askmsg'), null); await page.click('[aria-label="Écrire ma propre phrase de confirmation"]'); await page.fill('#askmsg', 'Oui, j’efface  Tout !');
  await page.click('nav .ni:has-text("Pense-bêtes")'); await page.click('[aria-label="Nouveau pense-bête"]'); await page.waitForSelector('.pc'); await page.click('.pc [aria-label="Supprimer le pense-bête"]'); assert.equal(await page.textContent('#askh'), 'Supprimer ce pense-bête ?'); assert.equal(await page.textContent('.ask .own'), 'Oui, j’efface Tout !');
  const red = '.ask .btn.red', hint = () => page.textContent('#askhint'); assert.ok(await page.isDisabled(red)); assert.equal(await page.evaluate(() => document.activeElement.tagName), 'INPUT'); await page.keyboard.press('Enter'); assert.ok(await page.$('.ask'), 'Entrée n’efface rien sans la phrase');
  for (const [t, h] of [['Oui', /Respectez/], ['oui, j’efface tout !', /Presque/], ['Oui, j’effacé Tout !', /Presque/], ['Oui, j’efface Tout', /Presque/]]) { await page.fill('.ask input', t); assert.match(await hint(), h, t); assert.ok(await page.isDisabled(red), t); }
  await page.fill('.ask input', 'Oui, j\'efface Tout !'); assert.match(await hint(), /C’est la bonne phrase/); await page.keyboard.press('Tab'); assert.equal(await role(page), 'Annuler'); await page.keyboard.press('Tab'); assert.equal(await role(page), 'Supprimer'); await page.keyboard.press('Enter'); await until(async () => !(await page.$('.pc')), 'pense-bête supprimé'); await until(() => x.pins().length === 0, 'fenêtre du pense-bête fermée'); await page.click('.toast button'); await page.waitForSelector('.pc');
  await page.click('nav .ni:has-text("Notes")'); await page.click('[aria-label="Nouvelle note"]'); await page.click('text=Supprimer'); assert.equal(await page.textContent('#askh'), 'Supprimer cette note ?'); await page.click('.ask button:text-is("Annuler")');
  await settings(page, 'Suppressions'); await page.click('[aria-label="Demander avant de supprimer une tâche ou une liste"]'); await page.click('nav .ni:has-text("Tâches")'); await page.click('.tt:text("Un")'); await page.click(del); assert.equal(await page.$('.ask'), null); assert.equal(await tasks(), 1); await page.waitForSelector('.toast:has-text("Tâche supprimée")');
  assert.deepEqual(x.errors, []); const { dir } = x; await x.stop();
  const y = await launch(dir); await settings(y.page, 'Suppressions'); assert.equal(await y.page.inputValue('#askmsg'), 'Oui, j’efface  Tout !', 'réglage gardé'); await y.stop();
});

test('fichier de plus de 25 Mo refusé, image réduite sur demande', async () => {
  const x = await launch(), { page, dir } = x, at = (n) => path.join(dir, n);
  // Une grande image faite de bruit, que le format PNG ne sait pas alléger, complétée pour dépasser la limite.
  const png = await page.evaluate(async () => { const c = new OffscreenCanvas(1600, 1200), g = c.getContext('2d'), d = g.createImageData(1600, 1200); for (let i = 0; i < d.data.length; i += 65536) crypto.getRandomValues(d.data.subarray(i, i + 65536)); for (let i = 3; i < d.data.length; i += 4) d.data[i] = 255; g.putImageData(d, 0, 0); return [...new Uint8Array(await (await c.convertToBlob()).arrayBuffer())]; });
  fs.writeFileSync(at('salle été.png'), Buffer.concat([Buffer.from(png), Buffer.alloc(24 * 1048576)])); fs.writeFileSync(at('plan.pdf'), Buffer.alloc(26214401)); fs.writeFileSync(at('juste.txt'), Buffer.alloc(26214400, 65)); assert.ok(png.length > 4e6);
  await x.app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: f }); }, ['salle été.png', 'plan.pdf', 'juste.txt'].map(at));
  await addTask(page, 'Trouver une sono'); await page.click('.tt:text("Trouver une sono")'); await page.click('[aria-label="Joindre un fichier"]'); await page.waitForSelector('.heavy >> nth=1');
  assert.deepEqual(await page.$$eval('.file .cut', (l) => l.map((e) => e.textContent)), ['juste.txt'], '25 Mo tout juste est accepté'); assert.equal(await page.$$eval('.heavy', (l) => l.filter((e) => e.textContent.includes('Réduire')).length), 1, 'seule l’image peut être réduite');
  await page.click('.heavy >> text=Réduire l’image'); await page.waitForSelector('.file:has-text("salle été.jpg")', { timeout: 20000 }); await page.click('.heavy >> text=Fermer'); assert.equal(await page.$('.heavy'), null);
  const all = fs.readdirSync(path.join(dir, 'donnees', 'fichiers')).flatMap((i) => fs.readdirSync(path.join(dir, 'donnees', 'fichiers', i)).map((n) => path.join(dir, 'donnees', 'fichiers', i, n))), jpg = fs.readFileSync(all.find((f) => f.endsWith('.jpg')));
  assert.equal(all.length, 2); assert.ok(jpg.length <= 26214400 && jpg.length > 50000, String(jpg.length)); assert.equal(jpg.readUInt16BE(0), 0xffd8);
  assert.deepEqual(x.errors, []); await x.stop();
});
