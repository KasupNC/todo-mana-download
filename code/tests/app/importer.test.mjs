/** « Sauvegarder », partie « Importer depuis une autre application ». Fichiers fabriqués, pas de vrais exports. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { addList, folder, launch, option, until } from './outils.mjs';

const load = (page) => page.evaluate(() => window.mana.load()).then((s) => s.state), count = async (page) => Object.keys((await load(page)).tasks).length;
const give = (x, files) => x.app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async (_w, o) => { globalThis.asked = o.properties; return { canceled: false, filePaths: f }; }; }, files);
const section = '.sec:has(#imp)', said = (page) => page.locator(section + ' [role=status]').innerText();

test('importer deux projets Todoist, annuler, recommencer', async () => {
  const dir = folder(), a = path.join(dir, 'Jardin [123].csv'), b = path.join(dir, 'Courses [456].csv'), head = 'TYPE,CONTENT,DESCRIPTION,PRIORITY,INDENT,AUTHOR,RESPONSIBLE,DATE,DATE_LANG,TIMEZONE\n';
  fs.writeFileSync(a, head + 'task,Arroser,,1,1,,,every day,en,\ntask,Remplir l’arrosoir,,4,2,,,,,\n'); fs.writeFileSync(b, head + 'task,Citrons,,4,1,,,,,\ntask,Pain,,4,1,,,,,\n');
  const x = await launch(), { page } = x; await addList(page, 'Jardin'); await option(page, 'Sauvegarder'); await give(x, [a, b]); await page.click(section + ' button:has-text("Choisir un ou plusieurs fichiers")');
  await until(async () => (await said(page).catch(() => "")) === 'Todoist : 3 tâches, 2 listes.', 'fichiers reconnus'); assert.deepEqual(await x.app.evaluate(() => globalThis.asked), ['openFile', 'multiSelections']); assert.match(await page.innerText(section), /2 fichiers[\s\S]*n’exporte pas les tâches terminées/); assert.equal(await count(page), 0, 'rien avant l’accord');
  await page.click(section + ' button:text-is("Importer")'); await page.waitForSelector('.toast:has-text("Import terminé")'); await until(async () => (await count(page)) === 3, 'trois tâches'); await until(async () => (await page.locator('.nav .own').count()) === 2, 'la liste du même nom sert encore');
  await page.click('.toast button:has-text("Annuler")'); await until(async () => (await count(page)) === 0, 'tout est retiré'); assert.deepEqual(Object.values((await load(page)).lists).map((l) => l.name), ['Jardin']);
  for (const [n, toast] of [[3, 'Import terminé'], [3, 'Tout était déjà présent']]) { await page.click(section + ' button:has-text("Choisir")'); await page.click(section + ' button:text-is("Importer")'); await page.waitForSelector(`.toast:has-text("${toast}")`); await until(async () => (await count(page)) === n, toast); }
  await page.click('.nav .ni:has-text("Jardin")'); await page.waitForSelector('.task:has-text("Arroser") .m:has-text("0 sur 1")'); assert.deepEqual(x.errors, []); await x.stop();
});

test('un tableau inconnu : corriger les colonnes ; un mauvais fichier est refusé en clair', async () => {
  const dir = folder(), t = path.join(dir, 'liste.csv'), bad = path.join(dir, 'photo.png'); fs.writeFileSync(t, 'Qui;Quoi;Quand\nCamille;Repeindre;05/01/2027\nPaul;Poncer;\n'); fs.writeFileSync(bad, new Uint8Array([137, 80, 78, 71]));
  const x = await launch(), { page } = x; await option(page, 'Sauvegarder'); await give(x, [bad]); await page.click(section + ' button:has-text("Choisir un ou plusieurs fichiers")'); await until(async () => /ne reconnaît pas ce fichier/.test(await said(page).catch(() => '')), 'refus'); assert.equal(await page.locator(section + ' button:text-is("Importer")').count(), 0);
  await give(x, [t]); await page.click(section + ' button:has-text("Choisir d’autres fichiers")'); await until(async () => (await said(page).catch(() => "")) === 'Tableau : 2 tâches.', 'tableau reconnu');
  await page.selectOption(section + ' .cols label:has-text("Nom de la tâche") select', '1'); await page.selectOption(section + ' .cols label:has-text("Liste") select', '0'); await page.selectOption(section + ' .cols label:has-text("Échéance") select', '2'); await until(async () => (await said(page).catch(() => "")) === 'Tableau : 2 tâches, 2 listes.', 'colonnes corrigées');
  await page.click(section + ' button:text-is("Importer")'); await until(async () => (await count(page)) === 2, 'deux tâches'); const s = await load(page), r = Object.values(s.tasks).find((k) => k.title === 'Repeindre'); assert.equal(r.due, '2027-01-05'); assert.equal(s.lists[r.list_id].name, 'Camille');
  assert.deepEqual(x.errors, []); await x.stop();
});
