/** Le « Calendrier » : début, durée et fin d'une tâche, les trois vues, glisser, tirer, ajouter dans une case. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { addTask, chapter, folder, launch, settings, until, wait } from './outils.mjs';

const day = (n) => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); }, wd = new Date().getDay() || 7;
/** Le jour de cette semaine : 1 pour lundi. */
const D = (k) => day(k - wd);
const named = async (page, title) => Object.values((await page.evaluate(() => window.mana.load())).state.tasks).filter((t) => t.title === title);
const one = async (page, title) => { const { due, start_at, end_at } = (await named(page, title))[0]; return [due, start_at, end_at]; };
/** Ajoute des tâches déjà planifiées, puis ouvre le calendrier. */
async function open(tasks, more) {
  const x = await launch(folder(), more), { page } = x, now = new Date().toISOString(); page.setDefaultTimeout(6000); await x.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 900));
  await page.evaluate((ops) => window.mana.apply(ops), Object.entries(tasks).map(([id, [title, due, start_at, end_at, set]], i) => ({ table: 'tasks', id, set: { list_id: 'tasks', title, done: false, done_at: null, star: false, my_day: null, due, start_at: start_at ?? null, end_at: end_at ?? null, reminder: null, repeat: null, repeat_day: null, note: '', level: null, categories: '', position: i + 1, created_at: now, updated_at: now, ...set } })));
  await until(async () => (await named(page, Object.values(tasks)[0][0])).length, 'tâches enregistrées'); await page.reload(); await page.click('nav .ni:has(svg):has-text("Cal")'); await page.waitForSelector('.caln .gc'); return x;
}
/** Glisse d'un point à un autre ; « key » : une touche avant de lâcher. */
async function drag(page, [x, y], [dx, dy], key) { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 3 }); await page.mouse.move(x + dx, y + dy, { steps: 3 }); if (key) await page.keyboard.press(key); await page.mouse.up(); await wait(90); }
const centre = async (page, sel, dy) => { const b = await page.locator(sel).first().boundingBox(); return [b.x + b.width / 2, b.y + (dy ?? b.height / 2)]; };
const toast = (page, text) => page.waitForSelector(`.toast:has-text("${text}")`);

test('le détail : un début, une durée et une fin qui vont ensemble, puis plus rien', async () => {
  const x = await launch(), { page } = x; page.setDefaultTimeout(6000); await addTask(page, 'Trier les livres'); await page.click('.tt:text-is("Trier les livres")');
  assert.deepEqual(await page.locator('.opts .k').allInnerTexts().then((l) => l.filter(Boolean).slice(0, 2)), ['Échéance', 'Rappel']); await page.fill('#due', day(3)); await until(async () => (await named(page, 'Trier les livres'))[0].due === day(3), 'échéance');
  await page.click('.opts .addw button'); assert.deepEqual(await until(async () => { const v = await one(page, 'Trier les livres'); return v[1] && v; }, 'horaire proposé'), [day(3), day(3) + 'T09:00', day(3) + 'T10:00']); assert.equal(await page.locator('#due').count(), 0, 'la fin remplace l’échéance');
  await page.selectOption('#long', '120'); await until(async () => (await one(page, 'Trier les livres'))[2] === day(3) + 'T11:00', 'la durée déplace la fin');
  await page.fill('[aria-label="Heure du début"]', '14:30'); await until(async () => (await one(page, 'Trier les livres'))[2] === day(3) + 'T16:30', 'le début garde la durée');
  await page.fill('[aria-label="Heure de la fin"]', '15:15'); await until(async () => (await one(page, 'Trier les livres'))[2] === day(3) + 'T15:15', 'la fin recalcule la durée'); assert.equal(await page.locator('#long option:checked').innerText(), '45 minutes');
  await page.fill('[aria-label="Heure de la fin"]', '13:00'); await page.waitForSelector('.sumw.bad'); assert.equal((await one(page, 'Trier les livres'))[2], day(3) + 'T15:15', 'une fin impossible n’est pas gardée');
  await page.fill('#end', day(5)); await until(async () => (await one(page, 'Trier les livres'))[0] === day(5), 'le jour de la fin est l’échéance'); await page.waitForSelector('.sumw:not(.bad)');
  await page.selectOption('#long', 'autre'); await page.fill('[aria-label="Heures"]', '5'); await page.fill('[aria-label="Minutes"]', '20'); await until(async () => (await one(page, 'Trier les livres'))[2]?.startsWith(day(3) + 'T'), 'autre durée'); assert.deepEqual(await one(page, 'Trier les livres'), [day(3), day(3) + 'T14:30', day(3) + 'T19:50']);
  await page.click('[aria-label="Retirer le début et la fin"]'); await until(async () => (await one(page, 'Trier les livres'))[1] === null, 'horaire retiré'); assert.deepEqual(await one(page, 'Trier les livres'), [day(3), null, null], 'l’échéance reste');
  assert.deepEqual(x.errors, []); await x.stop();
});

test('semaine, jour et mois montrent les mêmes tâches ; un clic ouvre le détail', async () => {
  const x = await open({ a: ['Préparer les étiquettes', D(3), D(3) + 'T09:00', D(3) + 'T11:00'], b: ['Payer la cantine', D(3)], c: ['Week-end au refuge', D(7), D(6) + 'T08:00', D(7) + 'T18:00'], d: ['Passer à la pharmacie', D(3), D(3) + 'T17:30'], e: ['Sans date', null], f: ['Arroser les plantes', D(2), null, null, { repeat: 'jours:2,5' }], g: ['Livres rendus', D(1), null, null, { done: true, done_at: D(1) }] }), { page } = x;
  assert.equal(await page.locator('.seg [aria-pressed=true]').innerText(), 'Semaine'); assert.deepEqual((await page.locator('[data-ev]').evaluateAll((l) => l.map((e) => e.dataset.ev))).sort(), ['a', 'b', 'c', 'd', 'f', 'g']); assert.equal(await page.locator('.ev:has(.rp)').count(), 1, 'la prochaine fois, sans case à cocher');
  assert.ok(await page.locator('.strip [data-ev=b]').count(), 'sans heure : en haut'); assert.ok(await page.locator('.strip [data-ev=c]').count(), 'plusieurs jours : une bande'); assert.ok(await page.locator('.gc [data-ev=a]').count());
  await page.click('[data-ev=a] .go'); await until(async () => (await page.inputValue('.det [aria-label="Titre de la tâche"]')) === 'Préparer les étiquettes', 'détail ouvert'); await page.click('[data-ev=a] .go'); await page.waitForSelector('.det', { state: 'detached' });
  await page.locator('.dh button').nth(2).click(); assert.deepEqual((await page.locator('[data-ev]').evaluateAll((l) => l.map((e) => e.dataset.ev))).sort(), ['a', 'b', 'd']); assert.match(await page.locator('.per .what').innerText(), /^Mercredi /);
  await page.click('[aria-label="Jour suivant"]'); assert.match(await page.locator('.per .what').innerText(), /^Jeudi /); await page.click('.seg button:text-is("Mois")'); await page.waitForSelector('.month'); assert.equal(await page.locator('.mday').count() % 7, 0);
  await page.click('[aria-label="Mois suivant"]'); await page.click('.ctl button:text-is("Aujourd’hui")'); await page.waitForSelector('.mday.today'); await page.click('[data-ev=b] .ck'); await until(async () => (await named(page, 'Payer la cantine'))[0].done, 'cochée depuis le mois');
  await page.click('.per .what'); await page.click('.when .days button:text-is("15") >> nth=0'); await page.waitForSelector('.when', { state: 'detached' });
  assert.deepEqual(x.errors, []); await x.stop();
});

test('glisser déplace la tâche, tirer le bas change sa durée, « Annuler » et Échap', async () => {
  const x = await open({ a: ['Préparer les étiquettes', D(3), D(3) + 'T09:00', D(3) + 'T11:00'], b: ['Payer la cantine', D(3)], c: ['Vacances', D(4), D(2), D(4)] }), { page } = x, w = (await page.locator('.gc').boundingBox()).width / 7;
  await drag(page, await centre(page, '[data-ev=a] .go'), [w, 56 * 1.5]); await toast(page, 'Déplacée'); assert.deepEqual(await one(page, 'Préparer les étiquettes'), [D(4), D(4) + 'T10:30', D(4) + 'T12:30']); assert.equal(await page.locator('.det').count(), 0, 'le geste n’ouvre pas le détail');
  await page.click('.toast button'); await until(async () => (await one(page, 'Préparer les étiquettes'))[0] === D(3), 'annulé'); assert.deepEqual(await one(page, 'Préparer les étiquettes'), [D(3), D(3) + 'T09:00', D(3) + 'T11:00']);
  await page.hover('[data-ev=a]'); await drag(page, await centre(page, '[data-ev=a] .rz'), [0, 28]); await toast(page, 'Durée : 2 heures 30'); assert.equal((await one(page, 'Préparer les étiquettes'))[2], D(3) + 'T11:30');
  await drag(page, await centre(page, '[data-ev=a] .go'), [w, 0], 'Escape'); assert.equal((await one(page, 'Préparer les étiquettes'))[0], D(3), 'Échap arrête le geste');
  const grid = await page.locator('.gc').boundingBox(), scroll = await page.locator('.gridbox').evaluate((e) => e.scrollTop), from = await centre(page, '[data-ev=b] .go'); await drag(page, from, [w, grid.y + 14 * 56 + 4 - from[1]]); assert.ok(scroll > 0); assert.deepEqual(await one(page, 'Payer la cantine'), [D(4), D(4) + 'T14:00', D(4) + 'T15:00'], 'dans la grille, elle prend une heure');
  const at = await centre(page, '[data-ev=b] .go', 10), strip = await page.locator('.strip').boundingBox(); await drag(page, at, [-w, strip.y + strip.height - 6 - at[1]]); assert.deepEqual(await one(page, 'Payer la cantine'), [D(3), null, null], 'en haut, elle n’a plus d’heure');
  await drag(page, await centre(page, '[data-ev=c] .go'), [2 * w, 0]); assert.deepEqual(await one(page, 'Vacances'), [D(6), D(4), D(6)], 'une bande garde sa longueur');
  await page.click('.seg button:text-is("Mois")'); await page.waitForSelector('.month'); const cell = (await page.locator('.mday').first().boundingBox()).width; await drag(page, await centre(page, '[data-ev=a] .go'), [-cell, 0]); assert.deepEqual(await one(page, 'Préparer les étiquettes'), [D(2), D(2) + 'T09:00', D(2) + 'T11:30'], 'au mois, l’heure reste');
  assert.deepEqual(x.errors, []); await x.stop();
});

test('ajouter dans une case vide, en haut de la journée, au mois et avec Ctrl+N', async () => {
  const x = await open({ a: ['Une tâche', D(1), D(1) + 'T09:00', D(1) + 'T10:00'] }), { page } = x, g = await page.locator('.gc').boundingBox(), at = (k, h) => [g.x + (g.width * (k - 0.5)) / 7, g.y + h * 56 + 8];
  await page.mouse.click(...at(5, 14)); await page.waitForSelector('.quick'); assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Titre de la tâche'); assert.ok(await page.isDisabled('.quick .btn')); await page.keyboard.type('Laver les vitres'); assert.equal(await page.locator('.blank .tt').innerText(), 'Laver les vitres'); await page.keyboard.press('Enter');
  await toast(page, 'Tâche ajoutée'); assert.deepEqual(await one(page, 'Laver les vitres'), [D(5), D(5) + 'T14:00', D(5) + 'T15:00']);
  await page.mouse.click(...at(4, 14)); await page.waitForSelector('.quick'); await page.mouse.click(...at(4, 17)); await page.waitForSelector('.quick', { state: 'detached' }); await wait(80); assert.equal(await page.locator('.quick').count(), 0, 'un clic ailleurs ferme seulement');
  await page.mouse.click(...at(4, 14)); await page.waitForSelector('.quick'); await page.keyboard.press('Escape'); await page.waitForSelector('.quick', { state: 'detached' });
  const s = await page.locator('.strip').boundingBox(); await page.mouse.click(at(2, 0)[0], s.y + s.height / 2); await page.keyboard.type('Rendre les livres'); await page.keyboard.press('Enter'); await until(async () => (await named(page, 'Rendre les livres')).length, 'ajoutée en haut'); assert.deepEqual(await one(page, 'Rendre les livres'), [D(2), null, null]);
  await page.keyboard.press('Control+n'); await page.waitForSelector('.quick'); await page.keyboard.type('Appeler Louise'); await page.click('.quick .btn'); await until(async () => (await named(page, 'Appeler Louise')).length, 'Ctrl+N'); assert.deepEqual(await one(page, 'Appeler Louise'), [day(0), null, null]);
  await page.click('.seg button:text-is("Mois")'); const today = await page.locator('.mday.today').boundingBox(); await page.mouse.click(today.x + today.width - 8, today.y + 6); // le 1er du mois, « 1 janv. » tient plus de place await page.keyboard.type('Depuis le mois'); await page.keyboard.press('Enter'); await until(async () => (await named(page, 'Depuis le mois')).length, 'au mois'); assert.deepEqual(await one(page, 'Depuis le mois'), [day(0), null, null]);
  assert.deepEqual(x.errors, []); await x.stop();
});

test('« Fonctionnalités » éteint le calendrier : menu, manuel, sans perdre les horaires ; les trois langues', async () => {
  const x = await open({ a: ['Une tâche', D(1), D(1) + 'T09:00', D(1) + 'T10:00'] }), { page } = x;
  await chapter(page, 'Calendrier'); await page.waitForSelector('text="Voir un jour, une semaine ou un mois"');
  await settings(page, 'Fonctionnalités'); await page.click('[role=switch][aria-label="Calendrier"]'); await until(async () => !(await page.locator('nav .ni:has-text("Calendrier")').count()), 'menu sans calendrier'); assert.deepEqual(await one(page, 'Une tâche'), [D(1), D(1) + 'T09:00', D(1) + 'T10:00']);
  await page.click('[role=switch][aria-label="Calendrier"]'); await page.waitForSelector('nav .ni:has-text("Calendrier")'); assert.deepEqual(x.errors, []); await x.stop();
  for (const [LANGUAGE, name, view] of [['en', 'Calendar', 'Week'], ['es', 'Calendario', 'Semana']]) {
    const y = await open({ a: ['Tidy', D(1), D(1) + 'T09:00', D(1) + 'T10:00'] }, { env: { LANGUAGE } }); assert.equal(await y.page.locator('.caln h1').innerText(), name); assert.equal(await y.page.locator('.seg [aria-pressed=true]').innerText(), view); assert.match(await y.page.locator('[data-ev=a]').getAttribute('data-tip'), LANGUAGE === 'en' ? /9:00.* – .*10:00.* · 1 hour/ : /9:00 – 10:00 · 1 hora/); assert.deepEqual(y.errors, []); await y.stop();
  }
});
