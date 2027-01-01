/** Info-bulles, listes déroulantes, calendrier, heures et menus du clic droit : dessinés par l'application, et utilisables au clavier. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { addList, addTask, context, launch, until, wait } from './outils.mjs';

const task = async (page) => { await addList(page, 'Jardin'); await addTask(page, 'Tailler la haie'); await page.click('.tt'); await page.waitForSelector('.det'); };
const day = (n) => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };

test('info-bulles : à la souris après un instant, au clavier tout de suite, jamais hors de la fenêtre', async () => {
  const x = await launch(), { page } = x; await task(page);
  assert.equal(await page.locator('[title]').count(), 0, 'plus aucune info-bulle de Windows');
  await page.hover('[aria-label="Supprimer la tâche"]'); assert.equal(await page.locator('.bulle').count(), 0); await page.waitForSelector('.bulle:text-is("Supprimer la tâche")');
  await page.mouse.move(5, 300); await until(async () => !(await page.locator('.bulle').count()), 'bulle partie avec la souris');
  await page.focus('.det .note'); await page.keyboard.press('Tab'); await page.waitForSelector('.bulle:text-is("Supprimer la tâche")', { timeout: 300 });
  const b = await page.locator('.bulle').boundingBox(), h = await page.evaluate(() => innerHeight); assert.ok(b.y > 0 && b.y + b.height < h);
  await page.keyboard.press('Escape'); assert.equal(await page.locator('.bulle').count(), 0);
  assert.deepEqual(x.errors, []); await x.stop();
});

test('listes déroulantes et calendrier : souris, clavier, et Échap ne ferme que le menu', async () => {
  const x = await launch(), { page } = x; await task(page);
  const saved = async () => Object.values((await page.evaluate(() => window.mana.load())).state.tasks)[0];
  await page.click('.opts select >> nth=0'); await page.click('option:text-is("Chaque semaine")'); await until(async () => /^jours:[1-7]$/.test((await saved()).repeat), 'répétition'); assert.equal((await saved()).due, day(0), 'une date, toujours');
  await page.click('.opts select >> nth=1'); await page.waitForSelector('select:open'); await page.keyboard.press('Escape'); await page.waitForSelector('select:open', { state: 'detached' }); assert.ok(await page.$('.det'), 'le détail reste ouvert');
  await page.click('[aria-label="Échéance : ouvrir le calendrier"]'); await page.click('.cal button:text-is("Demain")'); await until(async () => (await saved()).due === day(1), 'échéance demain');
  await page.click('[aria-label="Échéance : ouvrir le calendrier"]'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter'); await until(async () => (await saved()).due === day(9), 'échéance au clavier'); assert.equal(await page.locator('.cal').count(), 0);
  await page.click('[aria-label="Échéance : ouvrir le calendrier"]'); await page.click('[aria-label="Mois suivant"]'); await page.keyboard.press('Escape'); assert.equal(await page.locator('.cal').count(), 0); assert.ok(await page.$('.det')); assert.equal((await saved()).due, day(9));
  await page.click('[aria-label="Jour du rappel : ouvrir le calendrier"]'); await page.click('.cal button:text-is("Demain")'); await page.click('[aria-label="Heure du rappel : choisir une heure"]'); await page.click('.hours button:text-is("18:30")'); await until(async () => (await saved()).reminder === `${day(1)}T18:30`, 'rappel');
  assert.deepEqual(x.errors, []); await x.stop();
});

test('clic droit dans un texte : copier, coller, clavier, sans perdre la saisie ; aussi dans un pense-bête', async () => {
  const x = await launch(), { page } = x; await task(page); const note = page.locator('.det .note'), clip = () => x.app.evaluate(({ clipboard }) => clipboard.readText());
  await x.app.evaluate(({ clipboard }) => clipboard.clear());
  await note.fill('Avant le printemps'); await note.press('Control+a'); await note.click({ button: 'right' }); await page.waitForSelector('.ctx.edit button:disabled:has-text("Coller")');
  await page.click('.ctx.edit button:has-text("Couper")'); await until(async () => (await note.inputValue()) === '' && (await clip()) === 'Avant le printemps', 'texte coupé');
  await note.click({ button: 'right' }); await page.waitForSelector('.ctx.edit button:not(:disabled):has-text("Coller")'); for (let i = 0; i < 5 && !(await page.$('.ctx .here:has-text("Coller")')); i++) await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await until(async () => (await note.inputValue()) === 'Avant le printemps', 'texte collé au clavier'); assert.equal(await page.locator('.ctx').count(), 0);
  // Renommer une liste : le menu ne valide pas la saisie en cours.
  await context(page, '.own .ni'); await page.click('.ctx button:has-text("Renommer")'); await page.click('.ren', { button: 'right' }); await page.waitForSelector('.ctx.edit'); assert.ok(await page.$('.ren')); await page.keyboard.press('Escape'); assert.equal(await page.locator('.ctx').count(), 0); assert.ok(await page.$('.ren'), 'Échap ferme seulement le menu'); await page.keyboard.press('Escape');
  await page.click('button:has-text("Épingler en pense-bête")'); const pin = await until(() => x.pins()[0], 'pense-bête'); await pin.waitForSelector('.pw'); await pin.hover('[aria-label="Retirer du bureau"]'); const b = await (await pin.waitForSelector('.bulle')).boundingBox(), w = await pin.evaluate(() => innerWidth); assert.ok(b.x >= 0 && b.x + b.width <= w, 'la bulle tient dans le pense-bête');
  assert.deepEqual(x.errors, []); await x.stop();
});

test('menu de l’icône près de l’horloge : sa petite fenêtre, puis l’action choisie', async () => {
  const x = await launch(), { page } = x, open = async () => { await x.app.evaluate(() => globalThis.openTrayForTests()); const w = await until(() => x.app.windows().find((v) => !v.isClosed() && v.url().includes('role=tray')), 'menu de l’icône'); await w.waitForSelector('button'); return w; };
  let menu = await open(); assert.deepEqual(await menu.locator('button').allInnerTexts(), ['Ouvrir Todo Mana Essai', 'Nouvelle tâche', 'Nouveau pense-bête', 'Afficher les pense-bêtes', 'Paramètres', 'Quitter']); assert.ok(await menu.isDisabled('button:has-text("Afficher")'));
  await wait(200); await menu.click('button:has-text("Paramètres")').catch(() => { /* de même, la fenêtre peut se fermer avant la fin du clic ; la page ouverte le prouve */ }); await page.waitForSelector('h1:text-is("Paramètres")'); await until(() => menu.isClosed(), 'menu fermé');
  menu = await open(); await wait(200); await menu.keyboard.press('ArrowDown'); await menu.keyboard.press('ArrowDown'); await menu.keyboard.press('ArrowDown'); await menu.keyboard.press('Enter').catch(() => { /* la fenêtre se ferme avant que la touche remonte */ }); await until(() => x.pins().length === 1, 'pense-bête posé au clavier'); await until(() => menu.isClosed(), 'menu fermé');
  assert.deepEqual(x.errors, []); await x.stop();
});
