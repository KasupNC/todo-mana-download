/** 0.5.1.1 : imprimer ou enregistrer en PDF une liste, une note, le calendrier. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { launch, until, wait } from './outils.mjs';

const has = (() => { try { execFileSync('pdftotext', ['-v'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const text = (f) => (has ? execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' }) : '');
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const DATA = [
  { table: 'lists', id: 'c', set: { name: 'Courses', emoji: '🛒', color: 'menthe', position: 1 } }, { table: 'settings', id: 'theme', set: { value: '"sombre"' } },
  ...Array.from({ length: 45 }, (_, i) => ({ table: 'tasks', id: 't' + i, set: { list_id: 'c', title: `Article ${i + 1}`, position: i, star: i === 0 } })),
  { table: 'steps', id: 's', set: { task_id: 't0', text: 'Bien mûres', done: true } }, { table: 'tasks', id: 't0', set: { note: 'Au marché\ndu samedi' } }, { table: 'tasks', id: 'fini', set: { list_id: 'c', title: 'Déjà acheté', done: true, position: 99 } },
  { table: 'notes', id: 'n', set: { title: 'Vide/grenier', body: 'Prix\nTables', rich: '', position: 1 } },
  { table: 'tasks', id: 'rdv', set: { list_id: 'tasks', title: 'Réunion de quartier', due: day(0), start_at: day(0) + 'T09:00', end_at: day(0) + 'T10:30', position: 1 } }, { table: 'tasks', id: 'long', set: { list_id: 'c', title: 'Festival du village', due: day(1), start_at: day(0), end_at: day(1), position: 2 } },
];
test('la liste, la note et la semaine en PDF, toujours sur fond clair ; renoncer ne dit rien', async () => {
  const x = await launch(), { page, dir } = x, out = (n) => path.join(dir, n);
  const to = (f) => x.app.evaluate(({ dialog }, v) => { dialog.showSaveDialog = async (_w, o) => { globalThis.asked = o; return v ? { canceled: false, filePath: v } : { canceled: true }; }; }, f);
  await page.evaluate((ops) => window.mana.apply(ops), DATA); await page.reload(); await page.waitForSelector('nav');
  const pdf = async (f) => { await to(f); await page.click('.main [aria-label="Enregistrer en PDF"]'); if (f) await page.waitForSelector(`.toast:has-text("PDF enregistré : ${path.basename(f)}")`); await until(async () => !(await page.locator('.feuille').count()), 'feuille retirée'); if (f && process.env.IMAGES) fs.copyFileSync(f, path.join(process.env.IMAGES, path.basename(f))); return f && text(f); };
  await page.click('.nav .ni:has-text("Courses")'); if (process.env.IMAGES) await page.screenshot({ path: path.join(process.env.IMAGES, 'liste-boutons.png') });
  const a = await pdf(out('liste')+'.pdf'); if (has) { for (const t of ['Courses', 'Article 45', 'Bien mûres', 'du samedi', 'Déjà acheté', '1/2', '2/2']) assert.ok(a.includes(t) || a.replace(/ /g, '').includes(t), t); assert.ok(!a.includes('Rechercher')); }
  assert.equal(path.basename((await x.app.evaluate(() => globalThis.asked)).defaultPath), 'Courses.pdf'); assert.equal(await page.title(), 'Todo Mana'); await wait(5200); await pdf(null); await wait(300); assert.equal(await page.locator('.toast').count(), 0);
  if (has) { const ppm = execFileSync('pdftoppm', ['-l', '1', '-r', '20', out('liste.pdf')]); assert.deepEqual([...ppm.subarray(-3)], [255, 255, 255], 'marges blanches'); }
  await page.click('.nav .ni:has-text("Notes")'); const b = await pdf(out('note.pdf')); if (has) assert.match(b, /Vide\/grenier\s+Prix\s+Tables/); assert.ok(!(await x.app.evaluate(() => globalThis.asked)).defaultPath.split('/').at(-1).includes('/'));
  await page.click('.nav .ni:has-text("Calendrier")'); const c = await pdf(out('semaine.pdf')); if (has) { assert.match(c, /lundi/i); assert.ok(c.includes('Réunion')); assert.equal(c.match(/Festival/g).length, new Date().getDay() === 0 ? 1 : 2); }
  await page.click('[aria-label="Affichage du calendrier"] >> text="Mois"'); await pdf(out('mois.pdf')); await page.click('[aria-label="Affichage du calendrier"] >> text="Jour"'); const d = await pdf(out('jour.pdf')); if (has) assert.match(d, /09:00 à 10:30\s+·\s+Tâches/);
  // Ctrl + P et l'icône appellent l'impression de Windows, avec la bonne orientation ; une imprimante absente se dit.
  await x.app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((v) => v.webContents.getURL().includes('role=main')).webContents; globalThis.jobs = []; w.print = (o, f) => { globalThis.jobs.push(o); f(false, globalThis.jobs.length > 1 ? 'No printers available on the network' : 'Print job canceled'); }; });
  await page.keyboard.press('Control+p'); await until(() => x.app.evaluate(() => globalThis.jobs.length === 1), 'impression demandée'); await until(async () => !(await page.locator('.feuille').count()), 'feuille retirée'); await page.click('[aria-label="Affichage du calendrier"] >> text="Semaine"'); await page.click('.main [aria-label="Imprimer"]'); await page.waitForSelector('.toast:has-text("Aucune imprimante")');
  assert.deepEqual(await x.app.evaluate(() => globalThis.jobs.map((j) => j.landscape)), [false, true]); await page.click('.nav .ni:has-text("Corbeille")'); await page.keyboard.press('Control+p'); await page.waitForSelector('.toast:has-text("Ouvrez une liste")'); assert.deepEqual(x.errors, []);
});
