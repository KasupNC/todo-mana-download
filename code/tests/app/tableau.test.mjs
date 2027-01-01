/** Tableau de bord : modules choisis, déplacés, retirés, et utilisés sur place. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { addList, addTask, context, launch, settings, until } from './outils.mjs';

const mods = (page) => page.$$eval('.mod', (l) => l.map((e) => e.getAttribute('aria-label'))), mod = (n) => `.mod[aria-label="${n}"]`;

test('tableau de bord : choisir, déplacer et retirer des modules, tout est gardé après redémarrage', async () => {
  let x = await launch(); const { dir } = x; let { page } = x;
  assert.equal(await page.textContent('h1'), 'Ma journée', 'la page d’ouverture ne change pas'); assert.equal((await page.$$eval('.nav .ni', (l) => l.map((e) => e.textContent)))[0], 'Tableau de bord');
  await addList(page, 'Courses'); for (const t of ['Pain', 'Citrons', 'Café', 'Lessive', 'Riz', 'Thé']) await addTask(page, t); await addList(page, 'Randonnée');
  await page.click('nav .ni:has-text("Tableau de bord")'); assert.deepEqual(await mods(page), ['Ma journée', 'Planifié', 'Tâches', 'Courses', 'Randonnée', 'Notes', 'Pense-bêtes'], 'au départ, toutes les listes'); await page.waitForSelector(mod('Ma journée') + ' >> text=Rien de prévu aujourd’hui.');
  // Le panneau
  await page.click('button:text-is("Modules")'); await page.click('[role=switch][aria-label="Afficher « Important »"]'); await until(async () => (await mods(page)).at(-1) === 'Important', 'ajouté à la fin'); assert.equal((await page.$$(mod('Courses') + ' .mr')).length, 4); await page.waitForSelector(mod('Courses') + ' .mo:text-is("2 autres")');
  for (const n of ['Important', 'Randonnée', 'Notes', 'Pense-bêtes']) await page.click(`[role=switch][aria-label="Afficher « ${n} »"]`); assert.deepEqual(await mods(page), ['Ma journée', 'Planifié', 'Tâches', 'Courses']); await page.keyboard.press('Escape'); await until(async () => !(await page.$('aside')), 'panneau fermé');
  // Clavier, souris, clic droit
  await page.focus(mod('Courses') + ' .grip'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowUp'); assert.deepEqual(await mods(page), ['Ma journée', 'Courses', 'Planifié', 'Tâches']); assert.equal(await page.evaluate(() => document.activeElement.closest('.mod')?.getAttribute('aria-label')), 'Courses', 'le clavier suit le module');
  await page.dragAndDrop(mod('Tâches') + ' .mt h2', mod('Ma journée') + ' .mt h2'); await until(async () => (await mods(page))[0] === 'Tâches', 'glissé en premier'); assert.deepEqual(await mods(page), ['Tâches', 'Ma journée', 'Courses', 'Planifié']); assert.equal(await page.$('.lifted'), null);
  await page.click(mod('Planifié') + ' [data-tip="Retirer du tableau de bord"]', { force: true }); await page.waitForSelector('.toast:has-text("Module retiré du tableau de bord")'); assert.equal((await mods(page)).length, 3); await page.click('.toast button'); await until(async () => (await mods(page)).length === 4, 'module revenu'); assert.equal((await mods(page))[3], 'Planifié');
  await context(page, mod('Planifié') + ' .mt'); assert.deepEqual(await page.$$eval('.ctx [role=menuitem]', (l) => l.map((e) => e.textContent)), ['Ouvrir', 'Retirer du tableau de bord']); await page.click('.ctx >> text=Retirer du tableau de bord'); assert.equal((await mods(page)).length, 3);
  await context(page, '.own:has-text("Randonnée") .ni'); await page.click('.ctx >> text=Ajouter au tableau de bord'); await page.waitForSelector(mod('Randonnée')); await context(page, '.own:has-text("Randonnée") .ni'); await page.waitForSelector('.ctx >> text=Retirer du tableau de bord'); await page.keyboard.press('Escape');
  assert.deepEqual(x.errors, []); await x.stop();
  x = await launch(dir); page = x.page; await page.click('nav .ni:has-text("Tableau de bord")'); assert.deepEqual(await mods(page), ['Tâches', 'Ma journée', 'Courses', 'Randonnée']);
  // Une liste supprimée quitte le tableau de bord, et reprend sa place si on annule.
  await context(page, '.own:has-text("Courses") .ni'); await page.click('.ctx >> text=Supprimer la liste'); await page.click('.ask .btn.red'); await until(async () => !(await mods(page)).includes('Courses'), 'module parti'); await page.click('.toast button'); await until(async () => (await mods(page))[2] === 'Courses', 'module revenu à sa place');
  await page.click('button:text-is("Modules")'); for (const n of ['Tâches', 'Ma journée', 'Courses', 'Randonnée']) await page.click(`[role=switch][aria-label="Afficher « ${n} »"]`); await page.click('aside [aria-label="Fermer"]'); await page.waitForSelector('text=Votre tableau de bord est vide.'); await page.click('text=Choisir les modules'); await page.waitForSelector('aside h2:text-is("Modules")');
  assert.deepEqual(x.errors, []); await x.stop();
});

test('tableau de bord : cocher, ouvrir une tâche, une note ou un pense-bête ; fonctions éteintes', async () => {
  const x = await launch(), { page } = x, board = () => page.click('nav .ni:has-text("Tableau de bord")');
  await addTask(page, 'Appeler le refuge'); await addTask(page, 'Imprimer les cartes'); await page.click('nav .ni:has-text("Notes")'); await page.click('[aria-label="Nouvelle note"]'); await page.fill('[aria-label="Titre de la note"]', 'Matériel'); await page.click('nav .ni:has-text("Pense-bêtes")'); await page.click('[aria-label="Nouveau pense-bête"]'); const pin = await until(() => x.pins()[0], 'pense-bête'); await pin.fill('textarea', 'Appeler Sami\nvendredi'); await page.waitForSelector('.pc:has-text("Appeler Sami")'); await page.click('[aria-label="Retirer du bureau"]'); await until(() => !x.pins().length, 'retiré du bureau');
  await board(); await page.click('[aria-label="Terminer : Appeler le refuge"]'); await page.waitForSelector('.toast:has-text("Tâche terminée")'); assert.equal((await page.$$(mod('Ma journée') + ' .mr')).length, 1); await page.click('.toast button'); await until(async () => (await page.$$(mod('Ma journée') + ' .mr')).length === 2, 'tâche revenue');
  await page.click(mod('Ma journée') + ' .tt:text("Imprimer les cartes")'); await page.waitForSelector('.det'); assert.equal(await page.textContent('h1'), 'Ma journée'); assert.equal(await page.inputValue('.det [aria-label="Titre de la tâche"]'), 'Imprimer les cartes');
  await board(); assert.equal(await page.$('.det'), null); await page.click(mod('Notes') + ' >> text=Matériel'); assert.equal(await page.inputValue('[aria-label="Titre de la note"]'), 'Matériel');
  await board(); assert.match(await page.textContent(mod('Pense-bêtes')), /Appeler Sami.*vendredi/s); await page.click(mod('Pense-bêtes') + ' >> text=Appeler Sami'); await until(() => x.pins().length === 1, 'posé sur le bureau'); await page.waitForSelector('.toast:has-text("Pense-bête posé sur le bureau")');
  await page.click(mod('Tâches') + ' h2 button'); assert.equal(await page.textContent('h1'), 'Tâches');
  await settings(page, 'Fonctionnalités'); await page.click('[role=switch][aria-label="Notes"]'); await page.click('[role=switch][aria-label="Pense-bêtes"]'); await board(); assert.deepEqual(await mods(page), ['Ma journée', 'Planifié', 'Tâches']);
  await settings(page, 'Fonctionnalités'); await page.click('[role=switch][aria-label="Notes"]'); await board(); assert.deepEqual(await mods(page), ['Ma journée', 'Planifié', 'Tâches', 'Notes']);
  await page.fill('#find', 'cartes'); await page.waitForSelector('h1:text-is("Résultats")'); assert.deepEqual(x.errors, []); await x.stop();
});
