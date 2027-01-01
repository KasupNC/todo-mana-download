/** Application sans compte en ligne (versions publiques jusqu'à la 0.5, ou code fabriqué sans serveur) : rien ne parle de compte ni de synchronisation. La version publique avec compte suit compte.test.mjs. */
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { addList, addTask, answers, asked, launch, noteRescue, option, publique, settings, until } from './outils.mjs';

const WORDS = /abonn|synchro|cloud(?!flare)|en ligne|licence|€|vos (autres )?appareils/i;
const options = async (page) => { const seen = await page.locator('.tiles button').allTextContents(); await page.click('.low > .ni'); const l = await page.locator('.more [role=menuitem] .grow').allInnerTexts(); await page.keyboard.press('Escape'); return [...seen, ...l].filter((n) => n !== 'Organiser les options'); };

test('sans compte en ligne : aucune page ne parle de compte en ligne, et le nom se change dans Paramètres', async () => {
  const x = await launch(undefined, publique(true)), { page } = x, clean = async (where) => { const t = (await page.evaluate(() => document.body.innerText)).replace('Les mises à jour en ligne', ''), hit = WORDS.exec(t); assert.equal(hit && t.slice(Math.max(0, hit.index - 40), hit.index + 40), null, where); };
  assert.deepEqual(await options(page), ['Paramètres', 'Sauvegarder', 'Support technique', 'Manuel d’utilisation', 'Release Notes']);
  await page.click('.me'); await page.waitForSelector('h1:text-is("Paramètres")'); await page.fill('[aria-labelledby="nameh"]', 'Camille Durand'); await page.waitForSelector('.me:has-text("Camille Durand"):has-text("Sur ce PC")'); await clean('Paramètres');
  await clean('Paramètres, simple'); await page.click('text="Afficher toutes les options"');
  const parts = await page.locator('nav[aria-label="Parties des paramètres"] button').allInnerTexts(); assert.equal(parts.length, 11); for (const p of parts) { await settings(page, p.trim()); await clean('Paramètres : ' + p); }
  await settings(page, 'Sécurité'); await page.click('text="Choisir un code"'); await page.waitForSelector('.dlg #lknew'); await clean('fenêtre du code'); await page.keyboard.press('Escape');
  for (const p of ['Sauvegarder', 'Support technique', 'Manuel d’utilisation']) { await option(page, p); await page.waitForSelector(`h1:text-is("${p}")`); await clean(p); }
  const book = page.locator('nav[aria-label="Sommaire du manuel"] button'); assert.equal(await book.count(), 9); for (const b of await book.all()) { await b.click(); await clean('manuel : ' + (await b.textContent())); }
  await option(page, 'Support technique'); await page.fill('#fbmsg', 'Bonjour'); await page.click('.sec button:text-is("Envoyer")'); await page.waitForSelector('text=Ces messages s’affichent seulement sur ce PC.'); await clean('messages du support');
  await addList(page, 'Jardin'); await addTask(page, 'Tailler la haie'); await clean('liste');
  await page.click('[aria-label="Personnaliser la liste"]'); await page.click('.cz .chip:text-is("Fond d’écran")'); await page.waitForSelector('text=Choisir une image sur ce PC'); await clean('fond d’écran'); await page.click('.cz [aria-label="Fermer"]');
  await answers(x, [['file:attach', []]]); await page.click('.tt'); await page.click('[aria-label="Joindre un fichier"]'); await until(async () => (await asked(x)).length === 1, 'choix du fichier'); assert.equal((await asked(x))[0][2], false, 'gardé sur ce PC'); assert.equal(await page.locator('.where').count(), 0); await clean('détail');
  await x.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send('go', { view: 'sync' })); await page.waitForSelector('h1:text-is("Paramètres")');
  assert.deepEqual(x.errors, []); await x.stop();
});

test('sans compte en ligne sans adresse pour les messages : pas de « Support technique »', async () => {
  const x = await launch(undefined, publique(false)); assert.deepEqual(await options(x.page), ['Paramètres', 'Sauvegarder', 'Manuel d’utilisation', 'Release Notes']); assert.deepEqual(x.errors, []); await x.stop();
});

test('sans compte en ligne : notes, catégories, import et code de secours marchent sans parler de compte', async () => {
  const x = await launch(undefined, publique(true)), { page, dir } = x, k = page.keyboard, load = () => page.evaluate(async () => (await window.mana.load()).state);
  const clean = async (where, p = page) => { const t = await p.evaluate(() => [document.body.innerText, ...[...document.querySelectorAll('[aria-label], [data-tip]')].flatMap((e) => [e.ariaLabel, e.dataset.tip])].join('\n')), hit = WORDS.exec(t); assert.equal(hit && t.slice(Math.max(0, hit.index - 40), hit.index + 40), null, where); };
  const src = path.join(dir, 'plan.pdf'), csv = path.join(dir, 'taches.csv'); fs.writeFileSync(src, 'plan'); fs.writeFileSync(csv, 'Titre;Liste\nArroser;Jardin\n');
  const pick = (p) => x.app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, p);
  // Une note : le trombone ouvre tout de suite le choix du fichier, sans demander où le garder.
  await pick(src); await page.click('.nav .ni:has-text("Notes")'); await page.click('[aria-label="Nouvelle note"]'); await k.type('Travaux'); await k.press('Enter'); await page.click('.fmt [aria-label="Gras"]'); await k.type('Devis'); await page.click('.fmt [aria-label="Joindre un fichier"]'); await page.waitForSelector('.file >> text="plan.pdf"');
  assert.equal(await page.locator('.where').count(), 0); await clean('note'); await page.click('.file', { button: 'right' }); await page.waitForSelector('.ctx'); await clean('menu du fichier'); await k.press('Escape');
  await page.click('[aria-label="Ouvrir dans une nouvelle fenêtre"]'); const w = await until(() => x.app.windows().find((v) => !v.isClosed() && v.url().includes('role=note')), 'fenêtre de la note'); await w.waitForSelector('text="Devis"'); await clean('fenêtre de la note', w); await w.close();
  await addList(page, 'Maison'); await addTask(page, 'Peindre'); await page.click('.tt', { button: 'right' }); await page.waitForSelector('.ctx >> text="Catégories"'); await clean('menu de la tâche'); await k.press('Escape'); await page.click('.tt'); await clean('détail');
  await option(page, 'Sauvegarder'); await clean('Sauvegarder'); await pick(csv); await page.click('.sec:has(#imp) button:has-text("Choisir un ou plusieurs fichiers")'); await page.click('.sec:has(#imp) button:text-is("Importer")'); await until(async () => Object.keys((await load()).tasks).length === 2, 'tâche importée'); await clean('import');
  await settings(page, 'Sécurité'); await page.click('text="Choisir un code"'); await page.fill('#lknew', '4827'); await page.fill('#lkagain', '4827'); await page.press('#lkagain', 'Enter'); await page.waitForSelector('[aria-label="Code de secours"]'); await clean('code de secours'); await noteRescue(page, 'Activer'); await until(async () => !(await page.locator('.dlg').count()), 'code posé'); await clean('Sécurité');
  assert.equal(Object.values((await load()).files).length, 1); assert.deepEqual(x.errors, []); await x.stop();
});
