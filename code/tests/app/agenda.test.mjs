/** 0.5.1.1 : échanger avec Outlook et Google Agenda. Fichiers fabriqués, pas de vrais exports. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { folder, launch, until } from './outils.mjs';

const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, bare = (n) => day(n).replaceAll('-', '');
const load = (page) => page.evaluate(() => window.mana.load()).then((s) => s.state);
test('du calendrier : exporter ses tâches, puis importer un agenda, avec ou sans le passé', async () => {
  const dir = folder(), out = path.join(dir, 'sortie'), from = path.join(dir, 'famille.ics'), x = await launch(), { page } = x, menu = async (t) => { await page.click('[aria-label="Échanger avec Outlook ou Google Agenda"]'); await page.click(`.ctx >> text="${t}"`); };
  await x.app.evaluate(({ dialog }, [o, f]) => { globalThis.no = true; dialog.showSaveDialog = async (_w, a) => { globalThis.asked = a.defaultPath; return globalThis.no ? { canceled: true } : { canceled: false, filePath: o }; }; dialog.showOpenDialog = async (_w, a) => { globalThis.kinds = a.filters[0].extensions; return { canceled: false, filePaths: [f] }; }; }, [out, from]);
  await page.click('.nav .ni:has-text("Calendrier")'); await menu('Exporter mes tâches'); await page.waitForSelector('.toast:has-text("Aucune tâche à faire n’a de date")');
  await page.evaluate((ops) => window.mana.apply(ops), [{ table: 'tasks', id: 'a', set: { list_id: 'tasks', title: 'Dentiste', due: day(1), start_at: day(1) + 'T09:00', end_at: day(1) + 'T10:00', position: 1 } }, { table: 'tasks', id: 'b', set: { list_id: 'tasks', title: 'Sans date', position: 2 } }]); await page.reload(); await page.click('.nav .ni:has-text("Calendrier")');
  if (process.env.IMAGES) { await page.click('[aria-label="Échanger avec Outlook ou Google Agenda"]'); await page.screenshot({ path: path.join(process.env.IMAGES, 'agenda-menu.png') }); await page.keyboard.press('Escape'); }
  await menu('Exporter mes tâches'); await until(() => x.app.evaluate(() => !!globalThis.asked), 'où enregistrer'); assert.ok(!fs.existsSync(out + '.ics')); assert.ok(path.basename(await x.app.evaluate(() => globalThis.asked)).endsWith(` ${day(0)}.ics`)); await x.app.evaluate(() => { globalThis.no = false; });
  await menu('Exporter mes tâches'); await page.waitForSelector('.toast:has-text("1 tâche exportée : sortie.ics")'); const v = fs.readFileSync(out + '.ics', 'utf8'); assert.match(v, /^BEGIN:VCALENDAR\r\n/); assert.match(v, /SUMMARY:Dentiste\r\n/); assert.ok(!v.includes('Sans date'));
  fs.writeFileSync(from, `BEGIN:VCALENDAR\nPRODID:-//Google Inc//Google Calendar 70.9054//EN\nX-WR-CALNAME:Famille\nBEGIN:VEVENT\nUID:1@google.com\nSUMMARY:Pique-nique\nDTSTART;VALUE=DATE:${bare(3)}\nDTEND;VALUE=DATE:${bare(4)}\nEND:VEVENT\nBEGIN:VEVENT\nUID:2@google.com\nSUMMARY:Déjà passé\nDTSTART;VALUE=DATE:${bare(-9)}\nDTEND;VALUE=DATE:${bare(-8)}\nEND:VEVENT\nEND:VCALENDAR\n`);
  await menu('Importer un calendrier'); const box = '.sec:has(#imp)', said = () => page.locator(box + ' [role=status]').innerText().catch(() => ''); await page.waitForSelector('#imp'); assert.ok((await page.locator('#imp').boundingBox()).y < 400); if (process.env.IMAGES) await page.locator('.sec:has(#agenda)').screenshot({ path: path.join(process.env.IMAGES, 'agenda-section.png') });
  await page.click(box + ' button:has-text("Choisir un ou plusieurs fichiers")'); await until(async () => (await said()) === 'Google Agenda : 1 tâche, 1 liste.', 'agenda reconnu'); assert.ok((await x.app.evaluate(() => globalThis.kinds)).includes('ics')); await page.waitForSelector(box + ' li:has-text("Un événement déjà passé n’est pas repris.")');
  await page.check(box + ' input[type=checkbox]'); await until(async () => (await said()) === 'Google Agenda : 2 tâches, 1 liste.', 'avec le passé'); if (process.env.IMAGES) await page.locator(box).screenshot({ path: path.join(process.env.IMAGES, 'agenda-import.png') }); await page.uncheck(box + ' input[type=checkbox]'); await until(async () => (await said()) === 'Google Agenda : 1 tâche, 1 liste.', 'sans le passé');
  await page.click(box + ' button:text-is("Importer")'); await page.waitForSelector('.toast:has-text("Import terminé")'); const s = await load(page), t = Object.values(s.tasks).find((k) => k.title === 'Pique-nique'); assert.equal(t.due, day(3)); assert.equal(s.lists[t.list_id].name, 'Famille'); assert.equal(Object.keys(s.tasks).length, 3);
  // Le fichier de ses propres tâches n'ajoute rien.
  await x.app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, out + '.ics'); await page.click(box + ' button:has-text("Choisir")'); await until(async () => /^Todo Mana : 1 tâche/.test(await said()), 'son propre fichier'); await page.click(box + ' button:text-is("Importer")'); await page.waitForSelector('.toast:has-text("Tout était déjà présent")');
  assert.deepEqual(x.errors, []); await x.stop();
});
