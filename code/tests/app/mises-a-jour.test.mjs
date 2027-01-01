import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { shownVersion, technicalVersion } from '../../src/coeur/versions.ts';
import { addTask, folder, launch, option, settings, until, wait } from './outils.mjs';

const now = shownVersion(JSON.parse(fs.readFileSync('package.json', 'utf8')).version), next = '0.99.1.11';
/** La plus ancienne version décrite. Le code publié ne garde que les notes des versions publiques. */
const oldest = [...fs.readFileSync('NOTES-DE-VERSION.md', 'utf8').matchAll(/^## (\S+)/gm)].at(-1)[1];
const lines = (d, f) => (fs.existsSync(path.join(d, f)) ? fs.readFileSync(path.join(d, f), 'utf8').trim().split('\n') : []);
function site(version = next, { broken = false } = {}) {
  const dir = folder(), exe = crypto.randomBytes(400_000), name = `Todo-Mana-Installation-${version}.exe`, sha = crypto.createHash('sha512').update(exe).digest('base64');
  if (broken) exe[1000] ^= 1;
  fs.writeFileSync(path.join(dir, name), exe); fs.writeFileSync(path.join(dir, 'tag'), 'v' + technicalVersion(version));
  fs.writeFileSync(path.join(dir, 'latest.yml'), `version: ${technicalVersion(version)}\nfiles:\n  - url: ${name}\n    sha512: ${sha}\n    size: ${exe.length}\npath: ${name}\nsha512: ${sha}\nreleaseDate: '2027-01-15T00:00:00.000Z'\nreleaseNotes: |\n  ## ${version} (2027-01-15)\n  ### Nouveautés\n  - Un tri <b>par</b> couleur.\n  ## ${now} (2026-12-24)\n  ### Nouveautés\n  - Déjà installé.\n`);
  fs.writeFileSync(path.join(dir, 'adresse.yml'), 'provider: github\nowner: exemple\nrepo: telechargements\nupdaterCacheDirName: todo-mana-updater\n');
  return { dir, open: (data) => launch(data, { before: ['-r', path.resolve('tests/app/faux-github.cjs')], env: { FAUX_GITHUB: dir, TODOMANA_MISES_A_JOUR: path.join(dir, 'adresse.yml') } }) };
}
const manual = async (page) => { await settings(page, 'Mises à jour'); await page.click('.pick:has-text("Manuelle")'); await page.waitForSelector('[role=note]:has-text("synchronisation")'); };

test('automatique : téléchargée seule, annoncée avec ses nouveautés, installée sur demande ; un échec est signalé', async () => {
  const s = site(); let x = await s.open(folder()); const { page, dir } = x;
  await page.waitForSelector(`.upd:has-text("Todo Mana ${next} est prête à s’installer")`); assert.match(await page.textContent('.upd'), /puis revient tout seul/); assert.equal(await page.textContent('.tag'), 'Nouveau');
  await page.click('text=Voir les nouveautés'); await page.waitForSelector('li:has-text("Un tri <b>par</b> couleur.")'); assert.equal(await page.$('.sec.acc li:has-text("Déjà installé")'), null); assert.equal(await page.$('.upd'), null);
  assert.ok(lines(s.dir, 'demandes.txt').every((l) => /^\S+( 0{8}(-0{4}){3}-0{12})?$/.test(l.trim())), 'aucun identifiant du PC');
  assert.deepEqual(lines(s.dir, 'installations.txt'), []); assert.deepEqual(x.errors, []);
  const closed = new Promise((r) => x.app.on('close', r)); await page.click('button:text-is("Installer maintenant")'); await closed;
  assert.deepEqual(lines(s.dir, 'installations.txt'), [`Todo-Mana-Installation-${next}.exe --updated /S --force-run`]);
  x = await s.open(dir); await option(x.page, 'Release Notes'); await x.page.waitForSelector('text=n’a pas pu s’installer la dernière fois'); await x.page.waitForSelector('text=Télécharger à la main');
  await x.stop();
});

test('automatique : installée à la fermeture, sauf si c’est un installateur qui ferme l’application', async () => {
  const s = site(), ready = (x) => x.page.waitForSelector('.upd:has-text("prête")'); let x = await s.open(folder()); const { dir } = x;
  await ready(x); const { default: exe } = await import('electron'), closed = new Promise((r) => x.app.on('close', r));
  spawnSync(exe, ['--no-sandbox', `--user-data-dir=${dir}/donnees`, '.', '--quitter'], { env: { ...process.env, NODE_OPTIONS: '' }, timeout: 15000 }); await closed;
  assert.deepEqual(lines(s.dir, 'installations.txt'), []);
  x = await s.open(dir); await ready(x); assert.equal(lines(s.dir, 'demandes.txt').filter((l) => /\.exe( |$)/.test(l)).length, 1, 'pas téléchargée deux fois');
  await x.stop(); assert.deepEqual(lines(s.dir, 'installations.txt'), [`Todo-Mana-Installation-${next}.exe --updated /S`]);
});

test('installée pour tous : jamais à la fermeture, seulement sur demande, et l’accord d’un administrateur est annoncé', async () => {
  const s = site(); fs.writeFileSync(path.join(s.dir, 'pour-tous'), ''); let x = await s.open(folder()); const { dir } = x, ready = () => x.page.waitForSelector('.upd:has-text("prête")');
  await ready(); await settings(x.page, 'Mises à jour'); await x.page.waitForSelector('.pick:has-text("Automatique"):has-text("avec l’accord d’un administrateur")'); await x.page.waitForSelector('text=Windows demande l’accord d’un administrateur, puis');
  await x.stop(); assert.deepEqual(lines(s.dir, 'installations.txt'), [], 'rien à la fermeture');
  x = await s.open(dir); await ready(); const closed = new Promise((r) => x.app.on('close', r)); await x.page.click('button:text-is("Installer maintenant")'); await closed;
  assert.deepEqual(lines(s.dir, 'installations.txt'), [`Todo-Mana-Installation-${next}.exe --updated /S --force-run`]);
  x = await s.open(dir); await option(x.page, 'Release Notes'); await x.page.waitForSelector('text=L’accord d’un administrateur est nécessaire'); assert.deepEqual(x.errors, []); await x.stop();
});

test('manuelle : prévient sans rien télécharger, « Plus tard », puis téléchargement et installation seulement sur demande', async () => {
  const s = site(), d = folder(); fs.renameSync(path.join(s.dir, 'tag'), path.join(s.dir, 'tag-')); const x = await s.open(d), { page } = x;
  await manual(page); await page.click('button:text-is("Rechercher une mise à jour")'); await page.waitForSelector('text=Aucune mise à jour n’est publiée'); fs.renameSync(path.join(s.dir, 'tag-'), path.join(s.dir, 'tag'));
  await page.click('button:text-is("Rechercher une mise à jour")'); await page.waitForSelector(`.upd:has-text("Todo Mana ${next} est disponible")`); assert.match(await page.textContent('.upd'), /synchronisation/);
  await wait(500); assert.equal(lines(s.dir, 'demandes.txt').some((l) => /\.exe( |$)/.test(l)), false, 'rien de téléchargé');
  await page.click('.upd >> text=Plus tard'); await until(async () => !(await page.$('.upd')), 'bandeau caché');
  await option(page, 'Release Notes'); await page.click('text=Télécharger la mise à jour'); await page.waitForSelector('button:text-is("Installer maintenant")');
  await x.stop(); assert.deepEqual(lines(s.dir, 'installations.txt'), []);
});

test('rythme des recherches : à chaque ouverture, ou seulement quand la durée est passée', async () => {
  const s = site(now), dir = folder(), count = () => lines(s.dir, 'demandes.txt').length, { DatabaseSync } = await import('node:sqlite'); let x = await s.open(dir), n;
  const late = () => { const db = new DatabaseSync(path.join(dir, 'donnees/todomana.db')); assert.equal(db.prepare("UPDATE settings SET value = '\"2026-01-01T08:00\"' WHERE id = 'updateChecked'").run().changes, 1); db.close(); }, look = async (what) => { n = count(); x = await s.open(dir); await until(() => count() > n, what); await wait(400); };
  await until(count, 'première recherche'); await settings(x.page, 'Mises à jour'); await x.page.waitForSelector('.good:has-text("Vous avez la dernière version.") svg'); await x.page.waitForSelector(`.box:has-text("Version installée"):has-text("${now}")`); await x.page.waitForSelector('.looks:has-text("Dernière recherche :Aujourd’hui à"):has-text("Prochaine recherche :")'); assert.match(await x.page.getAttribute('.pick:has-text("Automatique")', 'class'), /on ok/); assert.equal(await x.page.inputValue('label:has-text("Rechercher une mise à jour") select'), '6'); await x.stop();
  await look('recherche à l’ouverture'); await settings(x.page, 'Mises à jour'); await x.page.click('text=Rechercher aussi à chaque ouverture'); await x.page.selectOption('label:has-text("Rechercher une mise à jour") select', '12'); await x.stop();
  n = count(); x = await s.open(dir); await wait(2500); assert.equal(count(), n, 'cherchée il y a peu'); await x.stop();
  late(); await look('durée passée'); await settings(x.page, 'Mises à jour'); await x.page.click('.pick:has-text("Manuelle")'); assert.equal(await x.page.$('text=Rechercher aussi à chaque ouverture'), null); assert.deepEqual(x.errors, []); await x.stop();
});

test('tous les jours ou une fois par semaine : à l’heure choisie seulement, sans rattraper une heure manquée', async () => {
  const s = site(now), dir = folder(), count = () => lines(s.dir, 'demandes.txt').length, { DatabaseSync } = await import('node:sqlite'), every = 'label:has-text("Rechercher une mise à jour") select', next = '.looks div:has-text("Prochaine recherche") dd'; let x = await s.open(dir);
  await until(count, 'première recherche'); await settings(x.page, 'Mises à jour'); const { page } = x; await page.selectOption(every, '24'); await page.waitForSelector('.plan-at:has-text("la recherche attend la fois suivante")'); assert.equal(await page.locator('[aria-label="Jour de la recherche"]').count(), 0); assert.equal(await page.$('text=Rechercher aussi à chaque ouverture'), null); assert.match(await page.textContent(next), /à 12:00$/);
  await page.selectOption(every, '168'); assert.equal(await page.inputValue('[aria-label="Jour de la recherche"]'), '1'); await page.selectOption('[aria-label="Jour de la recherche"]', '7'); await until(async () => /à 12:00$/.test(await page.textContent(next)), 'prochain dimanche');
  await wait(400); const kept = Object.fromEntries(Object.entries((await page.evaluate(() => window.mana.load())).state.settings).map(([k, v]) => [k, v.value])); assert.deepEqual([kept.updateEvery, kept.updateDay], ['168', '7']); await x.stop();
  // La dernière recherche est très ancienne : ouvrir Todo Mana ne rattrape rien.
  const db = new DatabaseSync(path.join(dir, 'donnees/todomana.db')); db.prepare("UPDATE settings SET value = '\"2026-01-01T08:00\"' WHERE id = 'updateChecked'").run(); db.close(); const n = count();
  x = await s.open(dir); await wait(2500); assert.equal(count(), n, 'rien à l’ouverture'); await settings(x.page, 'Mises à jour'); await x.page.click('button:text-is("Rechercher une mise à jour")'); await until(() => count() > n, 'le bouton cherche tout de suite'); assert.deepEqual(x.errors, []); await x.stop();
});

test('fichier abîmé : refusé et effacé ; hors ligne : muet sauf si on cherche soi-même', async () => {
  const s = site(next, { broken: true }), x = await s.open(folder()), { page, dir } = x;
  await option(page, 'Release Notes'); await page.waitForSelector('text=Le fichier téléchargé est abîmé'); assert.equal(await page.$('button:text-is("Installer maintenant")'), null);
  assert.equal(fs.readdirSync(path.join(dir, 'cache'), { recursive: true }).some((f) => String(f).endsWith('.exe')), false); await x.stop(); assert.deepEqual(lines(s.dir, 'installations.txt'), []);
  const t = site(); fs.writeFileSync(path.join(t.dir, 'hors-ligne'), ''); const y = await t.open(folder());
  await until(() => lines(t.dir, 'demandes.txt').length, 'recherche faite'); await settings(y.page, 'Mises à jour'); await wait(300); assert.equal(await y.page.$('.late'), null);
  await y.page.click('button:text-is("Rechercher une mise à jour")'); await y.page.waitForSelector('text=Vérifiez votre connexion'); await y.stop();
});

test('version d’essai : la clé est saisie une fois, chiffrée hors de la base, et ne part que vers l’API de GitHub', async () => {
  const s = site(), key = 'github_pat_' + 'a1B2_'.repeat(12), d = folder(), set = (repo) => fs.writeFileSync(path.join(s.dir, 'adresse.yml'), `provider: github\nowner: exemple\nrepo: ${repo}\nprivate: true\nupdaterCacheDirName: todo-mana-updater\n`);
  set('essais'); fs.writeFileSync(path.join(s.dir, 'cle'), key + 'x');
  let x = await s.open(d), { page } = x; const field = '[aria-label="Clé GitHub"]', save = async (k) => { await page.fill(field, k); await page.click('text=Enregistrer la clé'); };
  await option(page, 'Release Notes'); await page.waitForSelector('text=enregistrez votre clé GitHub dans Paramètres'); await settings(page, 'Mises à jour'); await page.click('.pick:has-text("Manuelle")'); await wait(400);
  assert.equal(await page.$('text=Rechercher une mise à jour'), null); assert.deepEqual(lines(s.dir, 'demandes.txt'), [], 'rien ne part sans clé'); assert.equal(await page.getAttribute(field, 'type'), 'password');
  await save('ghp_' + 'a'.repeat(36)); await page.waitForSelector('text=Cette clé ouvre tous vos dépôts'); await save('bonjour'); await page.waitForSelector('text=n’est pas une clé GitHub'); assert.deepEqual(lines(s.dir, 'demandes.txt'), []);
  await save(` ${key}\n`); await page.waitForSelector('text=GitHub refuse votre clé'); fs.writeFileSync(path.join(s.dir, 'cle'), key);
  await page.click('button:text-is("Rechercher une mise à jour")'); await page.waitForSelector(`.upd:has-text("Todo Mana ${next} est disponible")`); assert.equal((await page.content()).includes(key), false, 'jamais réaffichée');
  await page.click('.upd >> text=Voir les nouveautés'); await page.waitForSelector('h2:has-text("Version d’essai")'); await page.waitForSelector('li:has-text("Un tri <b>par</b> couleur.")');
  await page.click('text=Télécharger la mise à jour'); await page.waitForSelector('button:text-is("Installer maintenant")');
  assert.deepEqual([...new Set(lines(s.dir, 'cles.txt'))].sort(), ['api.github.com avec clé', 'media.githubusercontent.com sans clé']);
  assert.ok(await x.app.evaluate(({ app: a }) => a.isReady())); assert.deepEqual(x.errors, []); await x.stop();
  const log = fs.readFileSync(path.join(d, 'donnees/mises-a-jour.log'), 'utf8'); assert.equal(log.includes(key), false); assert.doesNotMatch(log, /token=lien/);
  const { DatabaseSync } = await import('node:sqlite'), db = new DatabaseSync(path.join(d, 'donnees/todomana.db')); assert.equal(JSON.stringify(db.prepare('SELECT * FROM settings').all()).includes('github_pat_'), false); db.close();
  set('ailleurs'); x = await s.open(d); page = x.page; await settings(page, 'Mises à jour'); await page.waitForSelector('text=Votre clé GitHub est enregistrée'); await page.click('button:text-is("Rechercher une mise à jour")'); await page.waitForSelector('text=ne permet pas de lire ce dépôt');
  await page.click('text=Retirer la clé'); await page.waitForSelector(field); assert.equal(fs.existsSync(path.join(d, 'donnees/cle-mises-a-jour.bin')), false); await x.stop();
});

test('version publique : elle ne demande aucune clé', async () => {
  const s = site(), x = await s.open(folder()); await x.page.waitForSelector('.upd:has-text("prête")'); await settings(x.page, 'Mises à jour'); await x.page.waitForSelector('.chap h2:text-is("Mises à jour")');
  assert.equal(await x.page.$('text=/clé GitHub|Version d’essai/i'), null); assert.equal(fs.existsSync(path.join(s.dir, 'cles.txt')), false); await x.stop();
});

test('notes de version : signalées après une mise à jour, pas à une nouvelle personne ; sans adresse, rien ne part', async () => {
  let x = await launch(); const { dir } = x; assert.equal(await x.page.$('.tag'), null);
  await addTask(x.page, 'Pain'); await settings(x.page, 'Mises à jour'); await x.page.waitForSelector('text=Les mises à jour en ligne ne sont pas encore ouvertes.'); assert.equal(await x.page.$('text=Rechercher une mise à jour'), null); await x.stop();
  const { DatabaseSync } = await import('node:sqlite'), db = new DatabaseSync(path.join(dir, 'donnees/todomana.db')); db.exec(`UPDATE settings SET value = '"0.1.0"' WHERE id = 'seenVersion'`); db.close();
  x = await launch(dir, { args: ['--updated'] }); await x.page.waitForSelector(`.toast:has-text("vous avez la version ${now}")`); assert.equal(await x.page.textContent('.tag'), 'Nouveau');
  await option(x.page, 'Release Notes'); await x.page.waitForSelector(`.ver h2:has-text("Version ${now}"):has-text("Installée")`); await x.page.waitForSelector(`.ver h2:has-text("Version ${oldest}")`); await until(async () => !(await x.page.$('.tag')), 'lu');
  assert.deepEqual(x.errors, []); await x.stop(); x = await launch(dir); assert.equal(await x.page.$('.tag'), null); await x.stop();
});

test('sans adresse de mise à jour, l’application ne contacte aucun site', async () => {
  const dir = folder(), log = path.join(dir, 'reseau.json'), x = await launch(dir, { before: [`--log-net-log=${log}`, '--net-log-capture-mode=Everything'] });
  await addTask(x.page, 'Pain'); await wait(1500); await x.stop();
  const seen = (fs.readFileSync(log, 'utf8').match(/https?:\/\/[\w.-]+/g) ?? []).filter((u) => !/www\.(chromium|w3)\.org/.test(u)); assert.deepEqual(seen, []);
});
