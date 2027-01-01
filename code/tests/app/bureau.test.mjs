import assert from 'node:assert/strict';
import test from 'node:test';
import { addList, addTask, chapter, launch, settings, until, wait } from './outils.mjs';

const shown = (x) => x.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w.isVisible()).map((w) => ({ t: w.getTitle(), top: w.isAlwaysOnTop(), b: w.getBounds() })));

test('pense-bêtes : création, synchronisation, déplacement, un seul par liste, retour après redémarrage', async () => {
  let x = await launch(); const { page, dir } = x;
  await addList(page, 'Courses'); await addTask(page, 'Pain'); await addTask(page, 'Citrons');
  await page.click('.btn.pin');
  const pin = await until(() => x.pins()[0], 'fenêtre du pense-bête');
  await pin.waitForSelector('text=Citrons');
  await page.click('.btn.pin'); await page.waitForSelector('text=déjà sur le bureau');
  assert.equal(x.pins().length, 1, 'un seul pense-bête par liste');
  await pin.click('[aria-label="Terminer : Pain"]');
  await page.waitForSelector('.gt:has-text("Terminées")');
  await addTask(page, 'Riz'); await pin.waitForSelector('text=Riz');
  // premier plan
  const w0 = (await shown(x)).find((w) => w.b.width < 300); assert.equal(w0.top, true);
  await pin.click('[aria-label="Garder au premier plan"]'); await until(async () => !(await shown(x)).find((w) => w.b.width < 300).top, 'plus au premier plan');
  // déplacement au clavier
  await pin.focus('.grip'); await pin.keyboard.press('ArrowLeft'); await pin.keyboard.press('ArrowDown');
  const moved = await until(async () => { const w = (await shown(x)).find((v) => v.b.width < 300); return w.b.x === w0.b.x - 16 && w.b.y === w0.b.y + 16 && w; }, 'position déplacée');
  await new Promise((r) => setTimeout(r, 600));
  // palette
  await pin.click('[aria-label="Changer la couleur"]');
  const pk = await until(() => x.app.windows().find((w) => !w.isClosed() && w.url().includes('role=picker')), 'palette');
  await pk.fill('#hex', '#7A5CF0'); await until(() => pin.evaluate(() => getComputedStyle(document.querySelector('.pw')).backgroundColor === 'rgb(122, 92, 240)'), 'couleur appliquée');
  // redémarrage comme au démarrage de Windows : pense-bêtes seuls
  await x.stop();
  x = await launch(dir, { args: ['--demarrage'], main: false });
  const again = await until(() => x.pins()[0], 'pense-bête rouvert'); await again.waitForSelector('text=Riz');
  const v = await until(async () => { const l = await shown(x); return l.length ? l : null; }, 'fenêtre visible');
  assert.equal(v.length, 1, 'la fenêtre principale ne s’ouvre pas'); assert.deepEqual([v[0].b.x, v[0].b.y], [moved.b.x, moved.b.y]);
  assert.deepEqual(x.errors, []); await x.stop();
});

test('fermer la fenêtre, icône près de l’horloge, masquer et afficher', async () => {
  const x = await launch(), { page } = x;
  await page.click('nav .ni:has-text("Pense-bêtes")'); await page.click('[aria-label="Nouveau pense-bête"]'); await page.click('[aria-label="Nouveau pense-bête"]');
  await until(() => x.pins().length === 2, 'deux pense-bêtes');
  await x.pins()[0].fill('textarea', 'Appeler Sami'); await until(async () => (await page.inputValue('.pc >> nth=0 >> textarea')) === 'Appeler Sami', 'texte dans la page');
  await page.click('.pc >> nth=0 >> [aria-label="Retirer du bureau"]'); await until(() => x.pins().length === 1, 'un pense-bête retiré'); await page.click('[aria-label="Poser sur le bureau"]'); await until(() => x.pins().length === 2, 'reposé');
  await x.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('role=main')).close());
  await until(async () => (await shown(x)).length === 2, 'fenêtre cachée, pense-bêtes toujours là');
  // menu de l'icône
  const menu = (label) => x.app.evaluate((_e, l) => { const m = globalThis.trayMenuForTests(); const i = m.items.find((v) => v.label === l); if (!i) throw new Error('absent : ' + m.items.map((v) => v.label)); i.click(); }, label);
  await menu('Masquer les pense-bêtes'); await until(() => x.pins().length === 0, 'masqués');
  await menu('Afficher les pense-bêtes'); await until(() => x.pins().length === 2, 'affichés');
  await menu('Nouveau pense-bête'); await until(() => x.pins().length === 3, 'nouveau');
  await menu('Paramètres'); await page.waitForSelector('h1:has-text("Paramètres")'); await until(async () => (await shown(x)).length === 4, 'fenêtre rouverte');
  assert.deepEqual(x.errors, []); await x.stop();
});

test('en haut d’un pense-bête : aucun texte ; un titre reste sur le papier', async () => {
  const x = await launch(), { page } = x, bar = (p) => p.textContent('.ph');
  await settings(page, 'Pense-bêtes'); assert.equal(await page.locator('.main select').count(), 0); assert.equal(await page.locator('text=En haut de chaque').count(), 0);
  await addList(page, 'Courses'); await page.click('.btn.pin'); const list = await until(() => x.pins()[0], 'pense-bête de la liste'); await list.waitForSelector('.its:has-text("Courses")'); assert.equal(await bar(list), '');
  await page.click('nav .ni:has-text("Pense-bêtes")'); await page.click('[aria-label="Nouveau pense-bête"]'); const free = await until(() => x.pins().find((p) => p !== list), 'pense-bête libre'); await free.fill('textarea', 'Appeler Sami'); assert.equal(await bar(free), ''); assert.ok(await free.locator('.ph button').count() >= 2, 'les boutons restent');
  // Une note épinglée : son titre se change sur le papier, et la page « Notes » le suit.
  await page.click('nav .ni:has-text("Notes")'); await page.click('[aria-label="Nouvelle note"]'); await page.fill('[aria-label="Titre de la note"]', 'Recette'); await page.click('text=Épingler en pense-bête'); const note = await until(() => x.pins().find((p) => p !== list && p !== free), 'pense-bête de la note');
  await until(async () => (await note.inputValue('.in .pt')) === 'Recette', 'titre de la note'); assert.equal(await note.locator('.ph .pt').count(), 0); await note.fill('.in .pt', 'Recette du pain'); await until(async () => (await page.inputValue('[aria-label="Titre de la note"]')) === 'Recette du pain', 'titre repris dans la page'); await note.press('.in .pt', 'Enter'); assert.equal(await note.evaluate(() => document.activeElement.tagName), 'TEXTAREA'); assert.deepEqual(x.errors, []); await x.stop();
});

test('pense-bêtes « Tâche » et « Liste » : écrire sur le bureau, Entrée passe à la ligne suivante', async () => {
  const x = await launch(), { page } = x, load = () => page.evaluate(async () => (await window.mana.load()).state), steps = async () => Object.values((await load()).steps).sort((a, b) => a.position - b.position).map((s) => s.text + (s.done ? ' ✓' : ''));
  await addList(page, 'Vide-grenier'); await addTask(page, 'Préparer'); await page.click('.tt:text("Préparer")'); await page.click('text=Épingler'); const pin = await until(() => x.pins()[0], 'pense-bête'), add = '[placeholder="Ajouter une étape"]';
  // Un clic n'importe où sur le papier suffit pour écrire la première étape.
  await pin.waitForSelector(add); await pin.click('.rest'); assert.equal(await pin.evaluate(() => document.activeElement.placeholder), 'Ajouter une étape'); for (const t of ['Trier', 'Étiqueter', 'Charger']) { await pin.keyboard.type(t); await pin.keyboard.press('Enter'); } await until(async () => (await steps()).join() === 'Trier,Étiqueter,Charger', 'trois étapes'); assert.equal(await pin.inputValue(add), '');
  // Une étape se corrige sur place, puis Entrée revient à la ligne à ajouter. Vidée, elle disparaît.
  await pin.fill('.li textarea >> nth=1', 'Mettre les prix'); await pin.press('.li textarea >> nth=1', 'Enter'); await until(async () => (await steps())[1] === 'Mettre les prix', 'corrigée'); assert.equal(await pin.evaluate(() => document.activeElement.placeholder), 'Ajouter une étape'); await pin.click('[aria-label="Terminer : Trier"]'); await pin.fill('.li textarea >> nth=2', ''); await pin.press('.li textarea >> nth=2', 'Enter'); await until(async () => (await steps()).join() === 'Trier ✓,Mettre les prix', 'cochée et retirée');
  // Un texte commencé n'est pas perdu en cliquant ailleurs, et le détail de la tâche suit.
  await pin.click(add); await pin.keyboard.type('Réserver la table'); await pin.click('[aria-label="Rouvrir : Trier"]'); await until(async () => (await steps()).join() === 'Trier,Mettre les prix,Réserver la table', 'gardée'); await page.waitForSelector('.step >> nth=2');
  // Pense-bête d'une liste : Entrée ajoute la tâche suivante.
  await page.click('nav .ni:has-text("Vide-grenier")'); await page.click('.btn.pin'); const list = await until(() => x.pins().find((p) => p !== pin), 'pense-bête de la liste'); await list.waitForSelector('[placeholder="Ajouter une tâche"]'); await list.click('.rest'); for (const t of ['Monnaie', 'Parasol']) { await list.keyboard.type(t); await list.keyboard.press('Enter'); } await until(async () => Object.values((await load()).tasks).map((t) => t.title).sort().join() === 'Monnaie,Parasol,Préparer', 'tâches ajoutées'); await page.waitForSelector('.tt:text("Parasol")');
  assert.deepEqual(x.errors, []); await x.stop();
});

test('Paramètres : éteindre « Notes » et « Pense-bêtes », puis tout retrouver', async () => {
  let x = await launch(); const { dir } = x; let { page } = x;
  const flip = async (name) => { await settings(page, 'Fonctionnalités'); await page.click(`[role=switch][aria-label="${name}"]`); }, nav = () => page.$$eval('.nav .ni', (l) => l.map((e) => e.textContent)), has = async (t) => (await nav()).some((n) => n.startsWith(t));
  const tray = () => x.app.evaluate(() => globalThis.trayMenuForTests().items.map((i) => i.label).filter(Boolean));
  await addList(page, 'Courses'); await addTask(page, 'Pain'); await page.click('.btn.pin'); await until(() => x.pins().length === 1, 'pense-bête de la liste');
  await page.click('nav .ni:has-text("Notes")'); await page.click('[aria-label="Nouvelle note"]'); await page.fill('[aria-label="Titre de la note"]', 'Recette du pain'); await page.click('text=Épingler en pense-bête'); await until(() => x.pins().length === 2, 'pense-bête de la note');
  // Notes : le menu, la recherche et leurs pense-bêtes disparaissent, le pense-bête de la liste reste.
  await flip('Notes'); await page.waitForSelector('text=Votre note est gardée'); await until(() => x.pins().length === 1, 'pense-bête de la note caché'); assert.equal(await has('Notes'), false); assert.ok(await has('Pense-bêtes')); assert.equal(await page.$('[aria-label="Demander avant de supprimer une note"]'), null);
  await page.fill('#find', 'pain'); await page.waitForSelector('.tt:text("Pain")'); assert.equal(await page.$('.nl'), null); await page.fill('#find', ''); await page.click('nav .ni:has-text("Pense-bêtes")'); assert.equal((await page.$$('.pc')).length, 1);
  // Pense-bêtes : plus rien sur le bureau, dans les listes ni près de l'horloge.
  await flip('Pense-bêtes'); await page.waitForSelector('text=Vos 2 pense-bêtes sont gardés. Réactivez pour tout retrouver à la même place.'); await until(() => x.pins().length === 0, 'bureau vide'); assert.equal(await has('Pense-bêtes'), false); assert.deepEqual(await tray(), ['Ouvrir Todo Mana Essai', 'Nouvelle tâche', 'Paramètres', 'Quitter']);
  await settings(page, 'Windows'); await page.waitForSelector('[aria-label="Activer le démarrage automatique du programme au démarrage de Windows"]'); await page.click('nav .ni:has-text("Courses")'); await page.click('.tt:text("Pain")'); await page.waitForSelector('.det'); assert.equal(await page.$('.btn.pin'), null); assert.equal(await page.$('text=Épingler en pense-bête'), null);
  await chapter(page, 'Aide : les icônes'); const helps = await page.$$eval('.helps strong', (l) => l.map((e) => e.textContent)); for (const t of ['Notes', 'Pense-bêtes', 'Poser sur le bureau']) assert.equal(helps.includes(t), false, t); assert.equal(await page.locator('nav[aria-label="Sommaire du manuel"] button:has-text("Notes")').count(), 0); assert.match(await page.textContent('.warn'), /peut lire vos tâches\. Gardez/);
  assert.deepEqual(x.errors, []); await x.stop();
  // Après un redémarrage, tout est encore là.
  x = await launch(dir); page = x.page; assert.equal(await has('Notes'), false); assert.equal(x.pins().length, 0); await flip('Pense-bêtes'); await until(() => x.pins().length === 1, 'pense-bête de la liste revenu'); await page.click('[role=switch][aria-label="Notes"]'); await until(() => x.pins().length === 2, 'pense-bête de la note revenu');
  assert.ok((await tray()).includes('Nouveau pense-bête')); await page.click('nav .ni:has-text("Notes")'); assert.equal(await page.inputValue('[aria-label="Titre de la note"]'), 'Recette du pain'); assert.deepEqual(x.errors, []); await x.stop();
});

test('fermeture : Alt+F4 retire un pense-bête, « --quitter » garde les autres pour la prochaine fois', async () => {
  let x = await launch(); const { page, dir } = x;
  await page.click('nav .ni:has-text("Pense-bêtes")'); await page.click('[aria-label="Nouveau pense-bête"]'); await until(() => x.pins().length === 1, 'un'); await page.click('[aria-label="Nouveau pense-bête"]'); await until(() => x.pins().length === 2, 'deux');
  const close = () => x.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('role=pin')).close());
  await close(); await until(() => x.pins().length === 1, 'retiré'); await page.waitForSelector('[aria-label="Poser sur le bureau"]');
  await close(); // fermeture imposée juste avant l'arrêt du programme : le pense-bête ne doit pas être oublié
  const { spawnSync } = await import('node:child_process'), { default: exe } = await import('electron'), done = new Promise((r) => x.app.on('close', () => r(true)));
  spawnSync(exe, ['--no-sandbox', `--user-data-dir=${dir}/donnees`, '.', '--quitter'], { env: { ...process.env, NODE_OPTIONS: '' }, timeout: 15000 });
  assert.equal(await Promise.race([done, new Promise((r) => setTimeout(() => r(false), 6000))]), true, 'application fermée');
  x = await launch(dir); await until(() => x.pins().length === 1, 'pense-bête revenu'); await x.stop();
});

const KEEP = '[aria-label="Garder Todo Mana ouvert après la fermeture de la fenêtre"]', ICON = '[aria-label="Afficher l’icône dans la barre de notifications, près de l’horloge"]';
const closeMain = (x) => x.app.evaluate(({ BrowserWindow }) => { setTimeout(() => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('role=main')).close(), 50); });
const again = async (x, ...args) => { const { spawnSync } = await import('node:child_process'), { default: exe } = await import('electron'); spawnSync(exe, ['--no-sandbox', `--user-data-dir=${x.dir}/donnees`, '.', ...args], { env: { ...process.env, NODE_OPTIONS: '' }, timeout: 15000 }); };

test('sans l’icône, Todo Mana reste ouvert, et son raccourci rouvre la fenêtre', async () => {
  const x = await launch(), { page } = x; await settings(page, 'Windows'); for (const s of [KEEP, ICON, '[aria-label^="Activer le démarrage automatique"]']) assert.equal(await page.getAttribute(s, 'aria-checked'), 'true', s);
  await page.click(ICON); await page.waitForSelector('text=Sans l’icône, le raccourci de Todo Mana rouvre la fenêtre.'); await closeMain(x); await until(async () => (await shown(x)).length === 0, 'fenêtre cachée');
  await again(x, '--demarrage'); await wait(400); assert.equal((await shown(x)).length, 0, 'discret'); await again(x); await until(async () => (await shown(x)).length === 1, 'fenêtre rouverte'); assert.deepEqual(x.errors, []); await x.stop();
});

test('au démarrage de Windows : aucune fenêtre, avec ou sans l’icône, et les pense-bêtes reviennent', async () => {
  let x = await launch(); const { dir } = x; await settings(x.page, 'Windows'); await x.page.click(ICON); await x.page.click('nav .ni:has-text("Pense-bêtes")'); await x.page.click('[aria-label="Nouveau pense-bête"]'); await until(() => x.pins().length === 1, 'pense-bête'); await wait(500); await x.stop();
  x = await launch(dir, { args: ['--demarrage'], main: false }); await until(() => x.pins().length === 1, 'pense-bête revenu'); await wait(500); assert.equal((await shown(x)).length, 1, 'seulement le pense-bête'); await again(x); await until(async () => (await shown(x)).length === 2, 'fenêtre ouverte par le raccourci'); await x.stop();
});

test('« Garder Todo Mana ouvert » éteint : fermer la fenêtre quitte, même avec l’icône et un pense-bête', async () => {
  const x = await launch(), { page } = x; await page.click('nav .ni:has-text("Pense-bêtes")'); await page.click('[aria-label="Nouveau pense-bête"]'); await until(() => x.pins().length === 1, 'pense-bête');
  await settings(page, 'Windows'); await page.click(KEEP); await wait(200); const done = new Promise((r) => x.app.on('close', () => r(true))); await closeMain(x); assert.equal(await Promise.race([done, wait(6000)]), true);
  const y = await launch(x.dir); await until(() => y.pins().length === 1, 'le pense-bête revient à la prochaine ouverture'); await y.stop();
});

test('mise à jour depuis une version d’avant : chacun garde ce que faisait la fermeture chez lui', async () => {
  const { DatabaseSync } = await import('node:sqlite'), old = async (tray, pin) => {
    const x = await launch(); if (pin) { await x.page.click('nav .ni:has-text("Pense-bêtes")'); await x.page.click('[aria-label="Nouveau pense-bête"]'); await until(() => x.pins().length === 1, 'pense-bête'); await wait(500); } await x.stop();
    const db = new DatabaseSync(`${x.dir}/donnees/todomana.db`); db.exec("DELETE FROM settings WHERE id IN ('keepOpen', 'tray')"); if (!tray) db.exec("INSERT INTO settings (id, value) VALUES ('tray', 'false')"); db.close();
    const y = await launch(x.dir); await settings(y.page, 'Windows'); const on = await y.page.getAttribute(KEEP, 'aria-checked'); await y.stop(); return on;
  };
  assert.equal(await old(true, false), 'true'); assert.equal(await old(false, false), 'false'); assert.equal(await old(false, true), 'true');
});
