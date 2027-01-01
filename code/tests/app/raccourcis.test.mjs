/** 0.5.1.1 : raccourcis clavier, et petite fenêtre « Nouvelle tâche ». */
import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { addList, addTask, launch, noteRescue, settings, until, wait } from './outils.mjs';

const quick = async (x) => { await x.app.evaluate(() => globalThis.quickForTests.open()); const w = await until(() => x.app.windows().find((p) => !p.isClosed() && p.url().includes('role=quick')), 'petite fenêtre'); await w.waitForSelector('.rapide input'); return w; };
const bound = (x) => x.app.evaluate(() => globalThis.quickForTests.bound());
const title = (page) => page.textContent('.main h1');
const shot = async (page, name) => { if (process.env.IMAGES) await page.screenshot({ path: path.join(process.env.IMAGES, name + '.png') }); };

test('une tâche depuis la petite fenêtre : liste, jour, étoile, plusieurs à la suite, Échap', async () => {
  const x = await launch(), { page } = x; await addList(page, 'Courses'); await page.evaluate(() => document.activeElement.blur());
  let w = await quick(x); assert.equal(await w.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Nouvelle tâche'); assert.equal(await w.locator('button:has-text("Ajouter")').isDisabled(), true);
  await w.selectOption('select', { label: 'Courses' }); await w.click('text="Demain"'); await w.click('[aria-label="Important"]'); await w.keyboard.type('Pain'); await shot(w, 'rapide'); await w.keyboard.press('Shift+Enter'); await w.waitForSelector('text="Ajoutée : Pain"');
  await w.keyboard.type('Riz'); const gone = w.waitForEvent('close'); await w.keyboard.press('Enter').catch(() => {}); await gone;
  await page.click('.nav .ni:has-text("Courses")'); await until(async () => (await page.locator('.task').count()) === 2, 'deux tâches'); assert.equal(await page.locator('.task:has-text("Demain")').count(), 2);
  w = await quick(x); assert.equal(await w.$eval('select', (s) => s.selectedOptions[0].textContent), 'Courses'); const shut = w.waitForEvent('close'); await w.keyboard.press('Escape').catch(() => {}); await shut; assert.deepEqual(x.errors, []);
});

test('verrouillé : le code d’abord, puis la petite fenêtre', async () => {
  const x = await launch(), { page } = x; await settings(page, 'Sécurité'); await page.click('text="Choisir un code"'); await page.fill('#lknew', '4829'); await page.fill('#lkagain', '4829'); await page.click('.sform >> text="Continuer"'); await noteRescue(page, 'Activer'); await page.waitForSelector('text=Votre code PIN est demandé au lancement');
  await page.keyboard.press('Control+l'); await page.waitForSelector('#lock'); assert.ok(await bound(x)); await x.app.evaluate(() => globalThis.quickForTests.open());
  const code = await until(() => x.app.windows().find((v) => !v.isClosed() && v.url().includes('role=code')), 'code demandé'); assert.equal(x.app.windows().some((v) => v.url().includes('role=quick')), false);
  await code.fill('#lock', '4829'); await code.press('#lock', 'Enter').catch(() => {}); const w = await until(() => x.app.windows().find((p) => !p.isClosed() && p.url().includes('role=quick')), 'petite fenêtre après le code'); await w.waitForSelector('.rapide input'); await wait(200); assert.equal(w.isClosed(), false); assert.deepEqual(x.errors, []);
});

test('le raccourci de Windows : allumé au départ, changé, refusé s’il est trop simple, éteint ; gardé après un redémarrage', async () => {
  let x = await launch(), { page, dir } = x; await until(async () => (await bound(x)) === 'Control+Alt+T', 'raccourci accepté');
  await settings(page, 'Raccourcis'); await shot(page, 'raccourcis'); assert.deepEqual(await page.locator('.set:has-text("Raccourci") kbd').first().locator('xpath=ancestor::*[contains(@class,"keys")]').locator('kbd').allInnerTexts(), ['Ctrl', 'Alt', 'T']);
  await page.click('.main >> text="Changer"'); await until(async () => (await bound(x)) === '', 'muet pendant le choix'); await page.keyboard.press('Control+C'); await page.waitForSelector('text=/^Il faut deux touches/'); await page.keyboard.press('Control+Shift+K');
  await until(async () => (await bound(x)) === 'Control+Shift+K', 'nouveau raccourci'); await wait(200); await x.stop();
  x = await launch(dir); page = x.page; await until(async () => (await bound(x)) === 'Control+Shift+K', 'gardé'); await settings(page, 'Raccourcis'); await page.click('text="Rétablir"'); await until(async () => (await bound(x)) === 'Control+Alt+T', 'rétabli');
  await page.click('[role=switch][aria-label="Créer une tâche avec un raccourci de Windows"]'); await until(async () => (await bound(x)) === '', 'éteint'); assert.deepEqual(x.errors, []);
});

test('au clavier : pages du menu, note, pense-bête, manuel, paramètres, annuler', async () => {
  const x = await launch(), { page } = x, key = (k) => page.keyboard.press(k); await key('Control+Digit1'); await until(async () => (await title(page)) === 'Tableau de bord', 'page 1'); await key('Control+Digit8'); await page.waitForSelector('.cal, [aria-label="Affichage du calendrier"]');
  await key('Control+Shift+N'); await page.waitForSelector('[aria-label="Titre de la note"]'); assert.equal(await page.locator('.nl').count(), 1); await key('Control+Shift+P'); await page.waitForSelector('.pc'); await until(() => x.pins().length === 1, 'pense-bête posé');
  await key('Control+,'); await until(async () => (await title(page)) === 'Paramètres', 'paramètres'); await key('F1'); await until(async () => (await title(page)) === 'Manuel d’utilisation', 'manuel');
  await key('Control+n'); await addTask(page, 'Pain'); await key('Control+z'); assert.equal(await page.locator('.task').count(), 1, 'ajouter une tâche ne s’annule pas ainsi');
  await page.click('.task .t', { button: 'right' }); await page.click('.ctx >> text="Supprimer la tâche"'); if (await page.$('.ask')) { await key('F1'); assert.equal(await title(page), 'Tâches'); await page.click('.ask .btn.red'); }
  await until(async () => (await page.locator('.task').count()) === 0, 'supprimée'); await wait(8200); assert.equal(await page.locator('.toast').count(), 0); await key('Control+z'); await until(async () => (await page.locator('.task').count()) === 1, 'revenue après le message'); assert.deepEqual(x.errors, []);
});
