/** Données chiffrées avec le code à l'ouverture : rien de lisible sur le disque, code oublié, ancien code, coupure, rappels avant le code. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { addTask, folder, launch, noteRescue, option, publique, settings, until, wait } from './outils.mjs';

const mode = publique(false), before = ['-r', path.resolve('tests/app/faux-rappels.cjs')];
const main = (x) => until(() => x.app.windows().find((w) => !w.isClosed() && w.url().includes('role=main')), 'fenêtre principale');
const locked = async (dir, more = {}) => { const x = await launch(dir, { ...mode, ...more, main: false }); if (more.args) return x; x.page = await main(x); x.page.setDefaultTimeout(9000); await x.page.waitForSelector('h1:text-is("Todo Mana est verrouillé")'); return x; };
const open = async (x, code) => { await x.page.fill('#lock', code); await x.page.press('#lock', 'Enter'); await x.page.waitForSelector('nav'); };
const choose = async (page, code) => { await settings(page, 'Sécurité'); await page.click('text="Choisir un code"'); await page.fill('#lknew', code); await page.fill('#lkagain', code); await page.press('#lkagain', 'Enter'); return noteRescue(page, 'Activer'); };
const all = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name));
/** Fichiers où ce texte se lit, dans les deux façons d'écrire de Chromium et de SQLite. */
const readable = (dir, ...words) => all(dir).filter((f) => { const b = fs.readFileSync(f); return words.some((w) => b.includes(w) || b.includes(Buffer.from(w, 'utf16le'))); }).map((f) => path.relative(dir, f));
const pick = (x, file) => x.app.evaluate(({ dialog, app }, [f, d]) => { app.setPath('documents', d); dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, [file, path.dirname(file)]);
const WORDS = ['Vide-grenier', 'billet-de-camille', 'contenu du billet'];
const fill = async (dir) => {
  const x = await launch(dir, mode), { page } = x, out = folder(); page.setDefaultTimeout(9000); const file = path.join(out, 'billet-de-camille.txt'); fs.writeFileSync(file, 'contenu du billet'); await pick(x, file);
  await addTask(page, 'Vide-grenier de Camille'); await page.click('text=Vide-grenier de Camille'); await page.click('[aria-label="Joindre un fichier"]'); await page.waitForSelector('.file:has-text("billet-de-camille.txt")'); return { x, out };
};

test('choisir un code chiffre tout ce qui est déjà là, et tout ce qui suit ; le retirer remet en clair', async () => {
  const dir = folder(), data = path.join(dir, 'donnees'); let { x, out } = await fill(dir), { page } = x; assert.ok(readable(data, ...WORDS).length >= 2, 'lisible au départ');
  await choose(page, '4829'); await page.waitForSelector('.toast:has-text("vos données sont chiffrées sur ce PC.")'); await page.waitForSelector('text=Vos données sont chiffrées sur ce PC.'); assert.deepEqual(readable(data, ...WORDS), []);
  await addTask(await tasks(page), 'Passeport de Lou'); await page.waitForSelector('.tt:text("Passeport de Lou")'); await wait(300); assert.deepEqual(readable(data, 'Passeport', '4829'), []);
  // Ouvrir le fichier joint : une copie en clair le temps de s'en servir, et le changement est repris.
  await x.app.evaluate(({ shell }) => { shell.openPath = async (p) => { globalThis.opened = p; return ''; }; }); await page.click('.tt:text("Vide-grenier de Camille")'); await page.click('text=billet-de-camille.txt'); const copy = await until(() => x.app.evaluate(() => globalThis.opened), 'fichier ouvert'); assert.equal(fs.readFileSync(copy, 'utf8'), 'contenu du billet'); fs.writeFileSync(copy, 'contenu du billet, corrigé'); fs.utimesSync(copy, new Date(), new Date(Date.now() + 5000));
  await x.stop(); assert.equal(fs.existsSync(copy), false); assert.deepEqual(readable(data, ...WORDS), []);

  x = await locked(dir); ({ page } = x); assert.deepEqual(readable(data, ...WORDS), []); await open(x, '4829'); await page.click('nav .ni:has-text("Tâches")'); await page.waitForSelector('.tt:text("Passeport de Lou")');
  // Remplacer ses données : la copie de sécurité dans Documents est chiffrée aussi, et se rouvre ici sans rien demander.
  await pick(x, path.join(out, 'x')); await x.app.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }); }, path.join(out, 'claire.todomana')); await option(page, 'Sauvegarder'); await page.waitForSelector('text=cette sauvegarde ne le sera pas si la case est décochée'); await page.click('text="Sauvegarder maintenant"'); await page.waitForSelector('.toast:has-text("Sauvegarde enregistrée")');
  await pick(x, path.join(out, 'claire.todomana')); await page.click('text="Choisir un fichier"'); await page.click('text="Remplacer mes données"'); await page.waitForSelector('text=protégée par votre code de secours'); await page.click('.btn:text-is("Restaurer")'); await page.waitForSelector('.toast:has-text("Données remplacées.")');
  const safe = all(out).find((f) => f.includes('Avant restauration')); assert.equal(fs.readFileSync(safe).subarray(0, 8).toString(), 'TODOMANA'); await pick(x, safe); await page.click('text="Choisir un fichier"'); await page.waitForSelector('text=/Sauvegarde complète/'); assert.equal(await page.locator('.dlg').count(), 0);

  // Retirer.
  await settings(page, 'Sécurité'); await page.click('text="Retirer"'); await page.waitForSelector('.dlg >> text=Vos données ne seront plus chiffrées'); await page.fill('#lkold', '4829'); await page.click('.dlg button:text-is("Retirer le code")'); await page.waitForSelector('.toast:has-text("sans code")'); assert.deepEqual(x.errors, []); await x.stop();
  assert.equal(all(data).some((f) => /cle-des-donnees|avant-le-code|contenu\.scelle/.test(f)), false); const file = all(path.join(data, 'fichiers')).find((f) => f.endsWith('billet-de-camille.txt')); assert.equal(fs.readFileSync(file, 'utf8'), 'contenu du billet, corrigé');
  x = await launch(dir, mode); await x.page.click('nav .ni:has-text("Tâches")'); await x.page.waitForSelector('.tt:text("Passeport de Lou")'); await x.stop();
});
const tasks = async (page) => { await page.click('nav .ni:has-text("Tâches")'); return page; };

test('copie lisible d’un fichier joint : effacée au verrouillage, à l’extinction de Windows, et au lancement après un arrêt net', async () => {
  const dir = folder(), data = path.join(dir, 'donnees'); let { x } = await fill(dir), { page } = x; await choose(page, '4829'); await page.waitForSelector('text=Vos données sont chiffrées sur ce PC.');
  const show = async () => { await x.app.evaluate(({ shell }) => { globalThis.opened = ''; shell.openPath = async (p) => { globalThis.opened = p; return ''; }; }); await tasks(x.page); await x.page.click('.tt:text("Vide-grenier de Camille")'); await x.page.click('text=billet-de-camille.txt'); return until(() => x.app.evaluate(() => globalThis.opened), 'fichier ouvert'); };
  // Une demi-minute est laissée à l'autre programme pour démarrer : l'horloge avance.
  const later = () => x.app.evaluate(() => { const n = Date.now; Date.now = () => n() + 31_000; });
  let copy = await show(); fs.writeFileSync(copy, 'contenu du billet, corrigé'); fs.utimesSync(copy, new Date(), new Date(Date.now() - 60_000));
  await later(); await page.evaluate(() => window.mana.lockNow()); await until(() => !fs.existsSync(copy), 'copie effacée au verrouillage'); await page.waitForSelector('#lock'); assert.deepEqual(readable(data, ...WORDS), []);
  await open(x, '4829'); copy = await show(); assert.equal(fs.readFileSync(copy, 'utf8'), 'contenu du billet, corrigé');
  // Fermer la fenêtre verrouille aussi, par défaut.
  await later(); await x.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()); await until(() => !fs.existsSync(copy), 'copie effacée à la fermeture'); await x.app.evaluate(({ app }) => app.emit('second-instance', {}, [])); await open(x, '4829');
  copy = await show(); await x.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].emit('session-end', { reasons: ['shutdown'] })); assert.equal(fs.existsSync(copy), false, 'extinction'); await x.stop();
  x = await locked(dir); await open(x, '4829'); copy = await show(); const child = x.app.process(), dead = new Promise((ok) => child.once('exit', ok)); child.kill('SIGKILL'); await dead; await x.stop(); assert.equal(fs.existsSync(copy), true);
  x = await locked(dir); assert.equal(fs.existsSync(copy), false, 'avant le code'); await open(x, '4829'); copy = await show(); assert.equal(fs.readFileSync(copy, 'utf8'), 'contenu du billet, corrigé'); assert.deepEqual(x.errors, []); await x.stop(); assert.equal(fs.existsSync(copy), false);
});

test('code choisi avant le chiffrement : il ouvre encore, puis Todo Mana propose de chiffrer', async () => {
  const dir = folder(), data = path.join(dir, 'donnees'), salt = 'ab'.repeat(16), p = (t) => crypto.scryptSync(t, Buffer.from(salt, 'hex'), 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 2 ** 26 }).toString('hex'); let { x } = await fill(dir); await x.stop();
  const db = new DatabaseSync(path.join(data, 'todomana.db')); db.prepare("INSERT INTO cloud VALUES ('verrou', ?)").run(JSON.stringify({ kind: 'pin', salt, code: p('1234'), rescue: p('ABCDEFGHJKMNPQRS'), show: true, fails: 0, until: 0 })); db.close();
  x = await locked(dir); await open(x, '1234'); await x.page.waitForSelector('h2:text-is("Chiffrer vos données")'); await x.page.click('.dlg >> text="Plus tard"'); await settings(x.page, 'Sécurité'); await x.page.waitForSelector('text="Vos données ne sont pas encore chiffrées"'); assert.ok(readable(data, ...WORDS).length); await x.stop();
  x = await locked(dir); await open(x, '1234'); await x.page.waitForSelector('h2:text-is("Chiffrer vos données")'); await x.page.click('.dlg >> text="Continuer"'); const rescue = await noteRescue(x.page, 'Chiffrer mes données'); await x.page.waitForSelector('.toast:has-text("maintenant chiffrées")'); assert.deepEqual(readable(data, ...WORDS), []); assert.deepEqual(x.errors, []); await x.stop();
  // Windows réinstallé : le code ne suffit plus, l'écran demande tout de suite le code de secours.
  x = await locked(dir, { env: { ...mode.env, TODOMANA_COFFRE: 'perdu' } }); await x.page.fill('#lock', '1234'); await x.page.press('#lock', 'Enter'); await x.page.waitForSelector('text=Windows a été réinstallé'); await x.page.waitForSelector('h1:text-is("Code oublié")'); await x.page.fill('#lock', rescue); await x.page.press('#lock', 'Enter');
  await x.page.fill('#lknew', '1234'); await x.page.fill('#lkagain', '1234'); await x.page.press('#lkagain', 'Enter'); await noteRescue(x.page, 'Enregistrer et ouvrir'); await tasks(x.page); await x.page.waitForSelector('.tt:text("Vide-grenier de Camille")'); await x.stop();
  x = await locked(dir, { env: { ...mode.env, TODOMANA_COFFRE: 'perdu' } }); await open(x, '1234'); assert.equal(await x.page.locator('.dlg').count(), 0); await x.stop();
});

test('programme arrêté net pendant le chiffrement ou son retrait : tout est là au lancement suivant', async () => {
  for (const late of [0, 15, 60, 150]) {
    const dir = folder(), data = path.join(dir, 'donnees'); let { x } = await fill(dir), { page } = x; await settings(page, 'Sécurité'); await page.click('text="Choisir un code"'); await page.fill('#lknew', '4829'); await page.fill('#lkagain', '4829'); await page.press('#lkagain', 'Enter');
    const code = await page.textContent('[aria-label="Code de secours"]'); await page.click('text="C’est noté"'); await page.fill('#lkrescue', code); const child = x.app.process(), dead = new Promise((ok) => child.once('exit', ok)); void page.evaluate((c) => void window.mana.confirmLock(c), code).catch(() => {}); await wait(late); child.kill('SIGKILL'); await dead; await x.stop();
    const sealed = fs.existsSync(path.join(data, 'cle-des-donnees.json')); x = sealed ? await locked(dir) : await launch(dir, mode); if (sealed) await open(x, '4829'); await tasks(x.page); await x.page.click('.tt:text("Vide-grenier de Camille")'); await x.page.waitForSelector('text=billet-de-camille.txt'); if (sealed) await until(() => !readable(data, ...WORDS).length, 'tout est chiffré');
    if (!sealed) { await x.stop(); continue; }
    const gone = x.app.process(), end = new Promise((ok) => gone.once('exit', ok)); void x.page.evaluate(() => void window.mana.removeLock('4829')).catch(() => {}); await wait(300 + late * 2); gone.kill('SIGKILL'); await end; await x.stop();
    const still = fs.existsSync(path.join(data, 'cle-des-donnees.json')); x = still ? await locked(dir) : await launch(dir, mode); if (still) await open(x, '4829'); await tasks(x.page); await x.page.click('.tt:text("Vide-grenier de Camille")'); await x.page.waitForSelector('text=billet-de-camille.txt'); console.log(`arrêt après ${late} ms : code gardé ${sealed}, puis ${still}`); await x.stop();
  }
});

test('avant le code, au démarrage du PC : les rappels sonnent sans leur texte, puis en entier', async () => {
  const dir = folder(), data = path.join(dir, 'donnees'); let x = await launch(dir, mode); const { page } = x, day = new Date(Date.now() + 86400000 * 3), iso = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  await addTask(page, 'Dentiste de Lou'); await page.click('text=Dentiste de Lou'); await page.fill('[aria-label="Jour du rappel"]', iso); await choose(page, '4829'); await page.waitForSelector('text=Vos données sont chiffrées sur ce PC.'); await x.stop(); assert.deepEqual(readable(data, 'Dentiste', iso), []);
  // Quatre jours plus tard, sans ouvrir la fenêtre.
  const later = { before: [...before, '-r', path.resolve('tests/app/plus-tard.cjs')], args: ['--demarrage'] }, seen = (a) => a.evaluate(() => globalThis.seen.map((n) => [n.title, n.body]));
  x = await locked(dir, later); const first = await until(async () => { const l = await seen(x.app); return l.length && l; }, 'rappel sans texte'); assert.deepEqual(first, [['Rappel', 'Ouvrez Todo Mana et donnez votre code pour le lire.']]); assert.equal(x.app.windows().filter((w) => w.url().includes('role=main')).length, 0);
  await x.app.evaluate(() => globalThis.seen[0].emit('click')); x.page = await main(x); await open(x, '4829'); await until(async () => (await seen(x.app)).some(([t]) => t === 'Dentiste de Lou'), 'rappel complet'); await x.stop();
});
