import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { addList, addTask, folder, launch, settings, until, wait } from './outils.mjs';

const before = ['-r', path.resolve('tests/app/faux-rappels.cjs')];
const list = (x) => x.app.evaluate(() => globalThis.seen.map((n) => ({ title: n.title, body: n.body })));

test('rappel manqué pendant que le PC était éteint : affiché une fois au lancement, le clic ouvre la tâche', async () => {
  let x = await launch(undefined, { before }); const { dir } = x;
  await addList(x.page, 'Animaux'); await addTask(x.page, 'Appeler le vétérinaire'); await x.page.click('text=Appeler le vétérinaire'); await x.page.fill('[aria-label="Jour du rappel"]', '2026-01-05');
  await x.stop();
  const sql = (q) => { const d = new DatabaseSync(path.join(dir, 'donnees', 'todomana.db')); const r = d.prepare(q).all(); d.close(); return r; };
  assert.equal(sql('SELECT at FROM reminded')[0].at, '2026-01-05T09:00', 'un rappel réglé dans le passé ne sonne pas');
  sql('DELETE FROM reminded');
  x = await launch(dir, { before });
  const got = await until(async () => { const l = await list(x); return l.length && l; }, 'rappel affiché');
  assert.equal(got[0].title, 'Appeler le vétérinaire'); assert.match(got[0].body, /09:00 {2}· {2}Animaux/);
  await x.app.evaluate(() => globalThis.seen[0].emit('click')); await x.page.waitForSelector('aside.det');
  await settings(x.page, 'Tâches et rappels'); await x.page.click('[aria-label="Afficher les rappels dans les notifications Windows"]'); await x.stop();
  x = await launch(dir, { before }); assert.equal((await list(x)).length, 0, 'une seule fois'); await x.stop();
  sql('DELETE FROM reminded'); x = await launch(dir, { before }); assert.equal((await list(x)).length, 0, 'rien quand le réglage est coupé'); await x.stop();
});

test('rappel à la minute prévue, fenêtre fermée', async () => {
  const x = await launch(undefined, { before }), at = new Date(Date.now() + 61000), two = (n) => String(n).padStart(2, '0');
  await addTask(x.page, 'Sortir le pain'); await x.page.click('text=Sortir le pain'); await x.page.fill('[aria-label="Heure du rappel"]', `${two(at.getHours())}:${two(at.getMinutes())}`); await x.page.waitForSelector('.m:has-text("Rappel")');
  await x.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await until(async () => (await list(x)).some((n) => n.title === 'Sortir le pain'), 'rappel', 75000); assert.ok((await list(x)).some((n) => n.title === 'Todo Mana reste ouvert')); await x.stop();
});

test('notification : « Rappeler » dans le délai choisi, « Arrêter », et retour sans réponse', async () => {
  const x = await launch(undefined, { before }), { page, dir } = x, now = new Date(), two = (n) => String(n).padStart(2, '0');
  const read = () => { const d = new DatabaseSync(path.join(dir, 'donnees', 'todomana.db')), r = d.prepare('SELECT every, next FROM alarms').all(); d.close(); return r[0] ?? {}; };
  const seen = () => x.app.evaluate(() => globalThis.seen.map((n) => ({ body: n.body, closed: !!n.closed, actions: n.actions }))), press = (i, a, s) => x.app.evaluate((_e, v) => globalThis.seen[v[0]].emit('action', { actionIndex: v[1], selectionIndex: v[2] }), [i, a, s]);
  const minutes = (next) => (new Date(next) - Date.now()) / 60000;
  await addTask(page, 'Sortir le pain'); await page.click('.tt:text("Sortir le pain")'); assert.equal(await page.$('#again'), null, 'rien à répéter sans rappel');
  const at = new Date(now.getTime() + 61000); await page.fill('[aria-label="Heure du rappel"]', `${two(at.getHours())}:${two(at.getMinutes())}`); await page.selectOption('#again', '2');
  await until(async () => (await seen()).length === 1, 'première notification', 80000);
  const [first] = await seen(); assert.match(first.body, /^Rappel de \d\d:\d\d {2}· {2}Tâches\nSans réponse, il revient toutes les 2 minutes\.$/); assert.deepEqual(first.actions.map((a) => [a.type, a.text]), [['selection', 'Rappeler'], ['button', 'Arrêter']]); assert.deepEqual(first.actions[0].items, ['Dans 2 minutes', 'Dans 5 minutes', 'Dans 10 minutes', 'Dans 30 minutes', 'Dans 1 heure']);
  await page.waitForSelector('.ringing'); assert.ok(minutes(read().next) > 1 && minutes(read().next) <= 2.01, read().next);
  // « Rappeler », dans 30 minutes : l'écran suit, et le rythme choisi ne change pas.
  await press(0, 0, 3); await until(() => minutes(read().next) > 28, 'reportée de 30 minutes'); assert.equal(read().every, 2); assert.equal((await seen())[0].closed, true); assert.match(await page.textContent('.ringing'), /Revient (demain )?à \d\d:\d\d/);
  // Aucun choix dans la liste : le rythme de la tâche sert.
  await press(0, 0, -1); await until(() => minutes(read().next) <= 2.01, 'reportée de 2 minutes'); 
  await until(async () => (await seen()).length === 2, 'elle revient', 150000); await press(1, 1, -1); await until(() => read().next === null, 'arrêtée'); await until(async () => !(await page.$('.ringing')), 'plus rien ne revient'); assert.equal((await seen())[1].closed, true);
  await page.selectOption('#again', 'autre'); await page.fill('.again input', '45'); await page.press('.again input', 'Enter'); await until(() => read().every === 45, 'durée libre');
  assert.deepEqual(x.errors, []); await x.stop();
});

test('son des rappels : écouter, choisir, ajouter le sien, puis le supprimer', async () => {
  const wav = (s) => { const n = 8000 * s, b = Buffer.alloc(44 + n, 128); b.write('RIFF'); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); return b; };
  const dir = folder(), put = (n, b) => { const f = path.join(dir, n); fs.writeFileSync(f, b); return f; }; fs.mkdirSync(path.join(dir, 'Media')); put('Media/Alarm03.wav', wav(20));
  let x = await launch(dir, { before, env: { TODOMANA_SONS: path.join(dir, 'Media') } }), { page } = x; const row = (t) => `.snd:has-text("${t}")`, on = (t) => page.isChecked(`${row(t)} input`), value = async () => (await page.evaluate(() => window.mana.load())).state.settings.sound?.value;
  await settings(page, 'Tâches et rappels'); assert.ok(await on('Son habituel de Windows')); await page.click('summary:has-text("Alarmes")');
  await page.click('[aria-label="Écouter : Accords"]'); await wait(700); assert.equal(await page.locator('[aria-label="Arrêter : Accords"]').count(), 1, 'le son joue'); await page.click('[aria-label="Arrêter : Accords"]'); await page.waitForSelector('[aria-label="Écouter : Accords"]'); await page.click(row('Accords') + ' input'); await until(async () => (await value()) === '"alarme3"', 'choisi');
  await page.click('[aria-label="Écouter : Courrier"], [aria-label="Écouter : E-mail"]'); await page.waitForSelector('.toast:has-text("Ce son ne peut pas être lu sur ce PC.")'); assert.ok(x.errors.every((e) => /404|Failed to load/.test(e)), x.errors.join()); x.errors.length = 0;
  // Son propre fichier : le contenu compte, pas le nom ; 1 Mo au plus.
  const pick = async (f, said) => { await x.app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: !p, filePaths: p ? [p] : [] }); }, f); await page.click('button:text-is("Choisir un fichier")'); if (said) await page.waitForSelector(`.toast:has-text("${said}")`); };
  await pick(''); await pick(put('faux.mp3', Buffer.from('MZ rien de sonore')), 'n’est pas un son MP3 ou WAV'); await pick(put('long.wav', wav(140)), 'dépasse 1 Mo'); assert.equal(await page.locator('[aria-label^="Supprimer "]').count(), 0);
  await pick(put('Cloche.wav', wav(1)), 'Il sonnera pour tous vos rappels'); await page.waitForSelector(`${row('Cloche.wav')}:has-text("Ko, sur ce PC")`); assert.ok(await on('Cloche.wav')); assert.equal(fs.readdirSync(path.join(dir, 'donnees/fichiers')).length, 1); await x.stop();
  // Gardé au lancement suivant, et joué par Todo Mana quand un rappel arrive.
  x = await launch(dir, { before }); page = x.page; await settings(page, 'Tâches et rappels'); assert.ok(await on('Cloche.wav')); await addList(page, 'Animaux'); await addTask(page, 'Appeler le vétérinaire'); await x.stop();
  const d = new DatabaseSync(path.join(dir, 'donnees', 'todomana.db')); d.prepare("UPDATE tasks SET reminder = '2026-01-05T09:00'").run(); d.close();
  x = await launch(dir, { before, args: ['--demarrage'], main: false }); const heard = await until(() => x.app.windows().find((w) => w.url().includes('/son/fichier')), 'son joué sans fenêtre'); assert.equal((await list(x))[0].title, 'Appeler le vétérinaire'); await until(() => heard.isClosed(), 'fin du son'); assert.equal(await x.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w.isVisible()).length), 0); await x.stop();
  // Supprimé : la place est rendue, et le son habituel revient. « Annuler » le remet.
  x = await launch(dir, { before }); page = x.page; await settings(page, 'Tâches et rappels'); await page.click('[aria-label="Supprimer Cloche.wav"]'); await until(() => on('Son habituel de Windows'), 'son habituel'); await page.click('.toast >> text="Annuler"'); await until(() => on('Cloche.wav'), 'remis'); await page.click('[aria-label="Supprimer Cloche.wav"]'); await until(() => on('Son habituel de Windows'), 'son habituel'); assert.deepEqual(x.errors, []); await x.stop();
  x = await launch(dir, { before }); await until(() => fs.readdirSync(path.join(dir, 'donnees/fichiers')).length === 0, 'place rendue'); await x.stop();
});
