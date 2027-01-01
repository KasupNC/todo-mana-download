/** 0.5.1.1 : la sauvegarde automatique. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { addTask, launch, option, until, wait } from './outils.mjs';

const list = (d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.todomana')).sort() : []);
const set = (page, v) => page.evaluate((o) => window.mana.apply(Object.entries(o).map(([id, x]) => ({ table: 'settings', id, set: { value: JSON.stringify(x) } }))), v);
const read = (page, k) => page.evaluate(async (id) => JSON.parse((await window.mana.load()).state.settings[id]?.value ?? 'null'), k);
const go = async (x, docs, home = path.join(x.dir, 'moi')) => { fs.mkdirSync(home, { recursive: true }); await x.app.evaluate(({ app }, [d, h]) => { app.setPath('documents', d); app.setPath('home', h); }, [docs, home]); await option(x.page, 'Sauvegarder'); await x.page.waitForSelector('.auto'); };

test('allumée : une copie tout de suite, hors de Documents ; dossier changé, anciennes copies retirées, copie manquée rattrapée', async () => {
  let x = await launch(), { page, dir } = x; const docs = path.join(dir, 'Documents'), other = path.join(dir, 'cle-usb'); fs.mkdirSync(other); await page.click('.nav .ni:has-text("Tâches")'); await addTask(page, 'Pain'); await go(x, docs);
  assert.equal(await page.locator('.auto .box').count(), 0); await page.click('.auto >> text="Tous les jours"'); await page.waitForSelector('.auto >> text=/^Aujourd’hui à/');
  const first = await read(page, 'autoFolder'); assert.match(first, /moi.*Sauvegardes automatiques$/); assert.equal(list(first).length, 1); assert.match(list(first)[0], /^Todo Mana.* \d{4}-\d\d-\d\d \d\dh\d\d\.todomana$/);
  const head = list(first)[0].replace(/ \d{4}-\d\d-\d\d \d\dh\d\d\.todomana$/, ''); for (let i = 10; i < 20; i++) fs.writeFileSync(path.join(other, `${head} 2026-12-${i} 08h00.todomana`), 'x'); fs.writeFileSync(path.join(other, 'photo.todomana'), 'x');
  await x.app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async (_w, o) => { globalThis.asked = o; return { canceled: false, filePaths: [f] }; }; }, other);
  await page.click('.auto >> text="Changer"'); await until(() => list(other).length === 11 && !list(other).some((f) => f.includes('2026-12-10')), 'copie dans le nouveau dossier'); assert.ok(list(other).includes('photo.todomana')); assert.equal(list(first).length, 1);
  assert.deepEqual((await x.app.evaluate(() => globalThis.asked)).properties, ['openDirectory', 'createDirectory']);
  if (process.env.IMAGES) await page.screenshot({ path: path.join(process.env.IMAGES, 'copies.png') });
  // Le PC était éteint : la copie se fait après la réouverture, dès que la personne ne touche plus Todo Mana.
  await set(page, { autoLast: JSON.stringify({ at: '2026-12-20T08:00', file: '', problem: '' }), autoKeep: 5 }); await wait(200); await x.stop();
  x = await launch(dir, { env: { TODOMANA_CALME: '1000' } }); page = x.page; await until(async () => !(await read(page, 'autoLast')).includes('2026-12-20'), 'copie rattrapée', 25_000); assert.equal(list(other).length, 6); assert.deepEqual(x.errors, []);
});

test('dossier introuvable : l’application le dit, et réessaie', async () => {
  const x = await launch(), { page, dir } = x, bad = path.join(dir, 'fichier'); fs.writeFileSync(bad, 'pas un dossier'); await go(x, path.join(dir, 'Documents'));
  await set(page, { autoFolder: path.join(bad, 'copies') }); await page.click('.auto >> text="Toutes les semaines"'); await page.waitForSelector('.auto .late:has-text("Le dossier est introuvable")');
  fs.rmSync(bad); await page.click('.auto >> text="Réessayer"'); await until(() => list(path.join(bad, 'copies')).length === 1, 'copie après l’échec'); await until(async () => !(await page.locator('.auto .late').count()), 'plus d’erreur');
  // La copie se relit comme une sauvegarde complète.
  const file = path.join(bad, 'copies', list(path.join(bad, 'copies'))[0]); await x.app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, file);
  await page.click('text="Choisir un fichier"'); await page.waitForSelector('text=/Sauvegarde complète reconnue/'); await page.click('.auto >> text="Jamais"'); await until(async () => (await read(page, 'autoBackup')) === 'non', 'éteinte'); assert.equal(await page.locator('.auto .box').count(), 0); assert.deepEqual(x.errors, []);
});

// « protégé » : le dossier se lit, mais Windows y répond « introuvable » à toute écriture (« Accès contrôlé aux dossiers »).
for (const shut of [false, true]) test(`Documents ${shut ? 'protégé par Windows' : 'absent'} : un autre dossier est pris tout seul, sans erreur, partout`, async () => {
  const x = await launch(), { page, dir } = x, docs = path.join(dir, 'OneDrive', 'Documents'), home = path.join(dir, 'moi'); await go(x, docs, home);
  if (shut) { fs.mkdirSync(docs, { recursive: true }); await x.app.evaluate((_e, d) => { const f = process.getBuiltinModule('fs'); for (const k of ['mkdirSync', 'writeFileSync', 'openSync']) { const was = f[k]; f[k] = (p, ...r) => { if (String(p).startsWith(d)) { globalThis.hit = true; throw Object.assign(new Error('introuvable'), { code: 'ENOENT' }); } return was(p, ...r); }; } }, docs); }
  await page.click('.auto >> text="Tous les jours"'); await page.waitForSelector('.auto >> text=/^Aujourd’hui à/'); const there = await read(page, 'autoFolder'); assert.ok(there.startsWith(home), there); assert.match(there, /Sauvegardes automatiques$/); assert.equal(list(there).length, 1); assert.deepEqual(fs.existsSync(docs) ? fs.readdirSync(docs) : [], []); assert.equal(await x.app.evaluate(() => !!globalThis.hit), false); assert.equal(await page.locator('.auto .late').count(), 0);
  // Une personne déjà bloquée par la 0.5.1.1 : « Réessayer » suffit.
  fs.rmSync(there, { recursive: true }); await set(page, { autoFolder: path.join(docs, path.basename(path.dirname(there)), 'Sauvegardes automatiques'), autoLast: JSON.stringify({ at: '', file: '', problem: 'Le dossier est introuvable.' }) }); await page.reload(); await option(page, 'Sauvegarder'); await page.click('.auto >> text="Réessayer"'); await until(() => fs.existsSync(there) && list(there).length === 1, 'copie dans l’autre dossier'); await until(async () => !(await page.locator('.auto .late').count()), 'plus d’erreur'); assert.equal(await read(page, 'autoFolder'), there);
  // Pendant le choix d'un dossier, aucune copie n'est annoncée. Les autres fenêtres d'enregistrement s'ouvrent dans un dossier qui existe.
  await x.app.evaluate(({ dialog }) => { globalThis.asked = []; dialog.showOpenDialog = (_w, o) => { globalThis.asked.push(o.defaultPath); return new Promise((r) => { globalThis.end = () => r({ canceled: true, filePaths: [] }); }); }; dialog.showSaveDialog = async (_w, o) => { globalThis.asked.push(o.defaultPath); return { canceled: true }; }; });
  await page.click('.auto >> text="Changer"'); await until(() => x.app.evaluate(() => globalThis.asked.length === 1), 'choix du dossier'); assert.equal(await page.locator('.auto >> text="Un instant…"').count(), 0); await x.app.evaluate(() => globalThis.end());
  // Un dossier protégé choisi par la personne : l'ancien est gardé, le motif est dit. Déjà choisi avec la 0.5.1.1 : la copie se fait ailleurs.
  if (shut) {
    const mine = path.join(docs, 'à moi'); await x.app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, mine);
    await page.click('.auto >> text="Changer"'); await page.waitForSelector('text=/Windows empêche Todo Mana.*L’ancien dossier est gardé/'); assert.equal(await read(page, 'autoFolder'), there);
    await set(page, { autoFolder: mine }); await page.click('.auto >> text="Faire une copie"'); await until(async () => (await read(page, 'autoFolder')) === there, 'copie faite ailleurs'); assert.equal(await page.locator('.auto .late').count(), 0);
  }
  await page.click('text="Sauvegarder maintenant"'); await until(() => x.app.evaluate(() => globalThis.asked.length === 2), 'sauvegarde à la main'); const [a, b] = await x.app.evaluate(() => globalThis.asked); assert.equal(a, there); assert.equal(path.dirname(b), home); assert.deepEqual(x.errors, []);
});

test('mot de passe des copies : tout ce qui est déjà fait le prend, le change et le perd ; illisible, rien ne se fait en clair', async () => {
  const x = await launch(), { page, dir } = x; await go(x, path.join(dir, 'Documents')); await page.click('.auto >> text="Tous les jours"'); await page.waitForSelector('.auto >> text=/^Aujourd’hui à/');
  const there = await read(page, 'autoFolder'), one = path.join(there, list(there)[0]), two = one.replace(/\d{4}-\d\d-\d\d (?=\d\dh)/, '2026-12-20 '), shut = (f) => fs.readFileSync(f).subarray(0, 8).toString() === 'TODOMANA'; fs.copyFileSync(one, two); assert.ok(!shut(one));
  const choose = async (button, word) => { await page.click(`.auto [aria-label="${button}"]`); await page.fill('#vword', word); await page.fill('#vagain', word); await page.click('text="Continuer"'); await page.waitForSelector('text="Vos copies automatiques sont protégées."'); };
  const open = async (f, word) => { await x.app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, f); return page.evaluate(async (w) => { const p = await window.mana.pickBackup(); return p.locked ? !!(await window.mana.unlockBackup(p.token, w))?.known : 'clair'; }, word); };
  await page.click('.auto [aria-label="Choisir un mot de passe pour les copies"]'); await page.fill('#vword', 'court'); await page.fill('#vagain', 'court'); await page.click('text="Continuer"'); await page.waitForSelector('text=/au moins 8 caractères/'); if (process.env.IMAGES) await page.screenshot({ path: path.join(process.env.IMAGES, 'mot.png') }); await page.keyboard.press('Escape');
  await choose('Choisir un mot de passe pour les copies', 'Cocotier 2027'); for (const f of [one, two]) { assert.ok(shut(f)); assert.equal(await open(f, 'Cocotier 2027'), true); assert.equal(await open(f, 'autre mot'), false); }
  await wait(200); for (const f of fs.readdirSync(dir).filter((n) => /\.db/.test(n))) assert.ok(!fs.readFileSync(path.join(dir, f)).includes('Cocotier 2027'), f);
  // Une nouvelle copie le prend, sans rien demander. Changé, il change partout.
  fs.rmSync(one); await page.click('.auto >> text="Faire une copie"'); await until(() => list(there).length === 2, 'nouvelle copie'); const last = path.join(there, list(there)[1]); assert.equal(await open(last, 'Cocotier 2027'), true); await until(async () => (await page.locator('.auto button:disabled').count()) === 0, 'fini');
  if (process.env.IMAGES) await page.screenshot({ path: path.join(process.env.IMAGES, 'protege.png') });
  await page.waitForSelector('text="Vos copies automatiques sont protégées."', { state: 'detached', timeout: 15_000 }); await choose('Changer le mot de passe des copies', 'Flamboyant 88'); for (const f of [last, two]) { assert.equal(await open(f, 'Flamboyant 88'), true); assert.equal(await open(f, 'Cocotier 2027'), false); }
  await page.click('.auto [aria-label="Retirer le mot de passe des copies"]'); await page.click('.auto ~ * >> text="Retirer le mot de passe"').catch(() => page.click('button:text-is("Retirer le mot de passe")')); await page.waitForSelector('text="Mot de passe retiré."'); for (const f of [last, two]) assert.equal(await open(f, ''), 'clair');
  // Mot de passe perdu par Windows : la copie s'arrête et le dit, elle ne se fait pas en clair.
  fs.rmSync(last); await set(page, { autoLock: true }); await page.click('.auto >> text="Faire une copie"'); await page.waitForSelector('.auto .late:has-text("Choisissez-le à nouveau")'); assert.equal(list(there).length, 1); assert.deepEqual(x.errors, []);
});

test('après l’effacement de ce PC : ses fichiers partent tout de suite, rien de vide n’est copié, et les copies d’avant restent', async () => {
  const x = await launch(undefined, { env: { TODOMANA_CALME: '500' } }), { page, dir } = x; await page.click('.nav .ni:has-text("Tâches")'); await addTask(page, 'Pain'); await go(x, path.join(dir, 'Documents'));
  await page.click('.auto >> text="Tous les jours"'); await page.waitForSelector('.auto >> text=/^Aujourd’hui à/'); const there = await read(page, 'autoFolder'), one = path.join(there, list(there)[0]);
  for (let i = 10; i < 18; i++) fs.copyFileSync(one, one.replace(/\d{4}-\d\d-\d\d (?=\d\dh)/, `2026-12-${i} `)); const before = list(there);
  const sent = await page.evaluate(async () => { const t = Object.keys((await window.mana.load()).state.tasks)[0]; await window.mana.apply([{ table: 'files', id: 'f1', set: { kind: 'file', task_id: t, name: 'a.txt', mime: 'text/plain', size: 1, place: '', position: 1 } }]); return t; }); assert.ok(sent);
  const data = await x.app.evaluate(({ app }) => app.getPath('userData')), held = path.join(data, 'fichiers', 'f1'); fs.mkdirSync(held, { recursive: true }); fs.writeFileSync(path.join(held, 'a.txt'), 'x');
  await set(page, { autoKeep: 5, autoLast: JSON.stringify({ at: '2026-12-20T08:00', file: '', problem: '' }) });
  const left = (w) => fs.readdirSync(data).filter((f) => /^todo.*\.db/.test(f)).some((f) => fs.readFileSync(path.join(data, f)).includes(w)); await page.evaluate(() => window.mana.apply([{ table: 'notes', id: 'n1', set: { title: 'Rendez-vous dentiste' } }])); assert.ok(left('Rendez-vous dentiste'), 'le texte est bien dans la base');
  const r = await page.evaluate(() => window.mana.signOut(true, true)); assert.deepEqual(r, { ok: true }); assert.ok(!fs.existsSync(held), 'fichier encore là'); assert.ok(!left('Rendez-vous dentiste'), 'reste dans la base'); assert.match(await read(page, 'wipedAt'), /^\d{4}-\d\d-\d\dT\d\d:\d\d$/);
  const s = await page.evaluate(async () => (await window.mana.load()).state); assert.equal(Object.keys(s.tasks).length, 0); const now = list(there); await wait(11_500); assert.deepEqual(list(there), now); for (const f of before) assert.ok(now.includes(f), f); assert.deepEqual(x.errors, []);
});
