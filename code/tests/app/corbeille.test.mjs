/** 0.5.1.1 : la « Corbeille ». */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { addList, addTask, context, launch, settings, until, wait } from './outils.mjs';

const bin = (page) => page.click('.nav .ni:has-text("Corbeille")'), rows = (page) => page.$$eval('.bin li', (l) => l.map((e) => e.querySelector('b').textContent + ' | ' + e.querySelector('.grow .mut').textContent));
const erase = async (page, title) => { await context(page, `.task:has-text("${title}") .t`); await page.click('.ctx >> text="Supprimer la tâche"'); if (await page.$('.ask')) { assert.match(await page.textContent('.ask'), /retrouver pendant 30 jours dans la « Corbeille »/); await page.click('.ask .btn.red'); } };
const shot = async (page, name) => { if (process.env.IMAGES) await page.screenshot({ path: path.join(process.env.IMAGES, name + '.png') }); };

test('supprimer, retrouver dans la Corbeille, restaurer un élément ou tout, après un redémarrage', async () => {
  let x = await launch(), { page, dir } = x; await addList(page, 'Courses'); await addTask(page, 'Pain'); await addTask(page, 'Mangues'); await addTask(page, 'Riz');
  await erase(page, 'Pain'); await erase(page, 'Riz'); await bin(page); assert.deepEqual(await rows(page), ['Riz | Tâche de « Courses »', 'Pain | Tâche de « Courses »']);
  assert.match(await page.textContent('.bin li'), /Supprimé : aujourd’hui.*Encore 30 jours/s);
  await page.click('[aria-label="Restaurer Pain"]'); await page.waitForSelector('.toast:has-text("Tâche restaurée")'); await page.click('.toast button'); assert.equal((await rows(page)).length, 2);
  await context(page, '.nav .ni:has-text("Courses")'); await page.click('.ctx >> text=/^Supprimer/'); if (await page.$('.ask')) await page.click('.ask .btn.red');
  await bin(page); assert.deepEqual((await rows(page))[0], 'Courses | Liste, avec 1 tâche'); await wait(200); await x.stop();
  x = await launch(dir); page = x.page; await bin(page); assert.equal((await rows(page)).length, 3); await shot(page, 'corbeille');
  await page.click('button:has-text("Tout restaurer")'); await page.waitForSelector('text=La Corbeille est vide.'); await page.waitForSelector('.toast:has-text("3 éléments restaurés")');
  await page.click('.nav .ni:has-text("Courses")'); await until(async () => (await page.locator('.task').count()) === 3, 'trois tâches'); assert.deepEqual(x.errors, []);
});

test('un fichier joint reste sur le disque avec sa tâche supprimée, et part quand on vide la Corbeille d’un clic droit', async () => {
  let x = await launch(), { page, dir } = x; const src = path.join(dir, 'plan.pdf'), kept = () => fs.readdirSync(path.join(dir, 'donnees', 'fichiers')).length; fs.writeFileSync(src, 'plan du jardin');
  await x.app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, src);
  await page.click('.nav .ni:has-text("Tâches")'); await addTask(page, 'Jardin'); await page.click('.task .t'); await page.click('.det [aria-label="Joindre un fichier"]'); await page.waitForSelector('.det .file');
  await page.fill('.det [placeholder*="étape"]', 'Tondre'); await page.keyboard.press('Enter'); await page.click('.det .step [aria-label="Supprimer l’étape"]');
  await erase(page, 'Jardin'); await wait(200); await x.stop(); x = await launch(dir); page = x.page; assert.equal(kept(), 1);
  await bin(page); assert.deepEqual(await rows(page), ['Jardin | Tâche de « Tâches », avec 1 fichier', 'Tondre | Étape de « Jardin »']);
  await page.click('[aria-label="Restaurer Tondre"]', { force: true }); await page.waitForSelector('.toast:has-text("Restaurez d’abord sa tâche.")');
  await page.click('[aria-label="Restaurer Jardin"]'); await page.click('.nav .ni:has-text("Tâches")'); await page.click('.task .t'); await page.waitForSelector('.det .file:has-text("plan.pdf")'); await erase(page, 'Jardin');
  await context(page, '.nav .ni:has-text("Corbeille")'); await shot(page, 'corbeille-menu'); await page.click('.ctx >> text="Vider la Corbeille"'); assert.match(await page.textContent('.ask'), /Vider la « Corbeille » \?.*2 éléments.*revenir en arrière/s); await page.click('.ask .btn.red');
  await page.waitForSelector('.toast:has-text("Corbeille vidée")'); assert.equal(await page.locator('.toast button').count(), 0); await until(() => kept() === 0, 'fichier effacé du disque');
  await context(page, '.nav .ni:has-text("Corbeille")'); assert.deepEqual(await page.locator('.ctx [role=menuitem]').allInnerTexts(), ['Ouvrir la Corbeille']); assert.deepEqual(x.errors, []);
});

test('notes et pense-bêtes ; après trente jours, tout part seul', async () => {
  let x = await launch(), { page, dir } = x; await page.click('.nav .ni:has-text("Notes")'); await page.click('[aria-label="Nouvelle note"]'); await page.click('.ne >> text="Supprimer"'); if (await page.$('.ask')) await page.click('.ask .btn.red');
  await page.click('.nav .ni:has-text("Pense-bêtes")'); await page.click('[aria-label="Nouveau pense-bête"]'); await page.fill('.pc textarea', 'Clés chez Sami'); await page.click('[aria-label="Supprimer le pense-bête"]'); if (await page.$('.ask')) await page.click('.ask .btn.red');
  await bin(page); assert.deepEqual(await rows(page), ['Clés chez Sami | Pense-bête', 'Nouvelle note | Note']);
  const id = await page.evaluate(async () => { const s = (await window.mana.load()).state, r = Object.values(s.bin).find((b) => b.kind === 'note'); window.mana.apply([{ table: 'bin', id: r.id, set: { at: new Date(Date.now() - 30.1 * 864e5).toISOString() } }]); return r.id; }); assert.ok(id); await wait(200);
  await x.stop(); x = await launch(dir); page = x.page; await bin(page); assert.deepEqual(await rows(page), ['Clés chez Sami | Pense-bête']);
  await page.click('[aria-label="Restaurer Clés chez Sami"]'); await until(() => x.pins().length === 1, 'le pense-bête revient sur le bureau'); assert.deepEqual(x.errors, []);
});

test('vider la Corbeille avec sa phrase : au choix, même sans les autres questions', async () => {
  const x = await launch(), { page } = x; await page.click('.nav .ni:has-text("Tâches")'); for (const t of ['Pain', 'Riz']) { await addTask(page, t); await erase(page, t); }
  await settings(page, 'Suppressions'); const sw = '[aria-label="Demander ma phrase avant de vider la « Corbeille »"]'; assert.equal(await page.getAttribute(sw, 'aria-checked'), 'false'); assert.equal(await page.$('#askmsg'), null);
  await page.click(sw); await bin(page); await page.click('button:has-text("Vider")'); assert.equal(await page.$('.ask input'), null, 'sans phrase écrite, la question habituelle'); await page.click('.ask >> text="Annuler"');
  await settings(page, 'Suppressions'); await page.fill('#askmsg', 'Je vide tout'); await page.waitForSelector('text=/avant de vider la « Corbeille », et il faudra/'); await shot(page, 'suppressions');
  // Un seul élément effacé : la question habituelle. Vider, même avec un seul élément restant : la phrase.
  await bin(page); await page.click('.bin li:has-text("Riz") [aria-label^="Supprimer"]'); assert.equal(await page.$('.ask input'), null); await page.click('.ask .btn.red'); await until(async () => (await rows(page)).length === 1, 'un seul');
  await context(page, '.nav .ni:has-text("Corbeille")'); await page.click('.ctx >> text="Vider la Corbeille"'); const q = await page.textContent('.ask'); assert.match(q, /Vider la « Corbeille » \?.*1 élément.*revenir en arrière.*Je vide tout/s); assert.ok(await page.isDisabled('.ask .btn.red')); await shot(page, 'vider-phrase');
  await page.fill('.ask input', 'je vide tout'); assert.ok(await page.isDisabled('.ask .btn.red')); await page.fill('.ask input', 'Je vide tout'); await page.click('.ask .btn.red'); await page.waitForSelector('.toast:has-text("Corbeille vidée")'); await page.waitForSelector('text=La Corbeille est vide.');
  // Les autres suppressions gardent leur propre réglage.
  await page.click('.nav .ni:has-text("Tâches")'); await addTask(page, 'Lait'); await erase(page, 'Lait'); assert.deepEqual(x.errors, []);
});
