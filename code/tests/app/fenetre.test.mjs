import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { addList, addTask, cloud, context, launch, noteText, option, settings, until, wait } from './outils.mjs';

const rows = (page) => page.$$eval('.task .tt', (l) => l.map((e) => e.textContent));

test('tâches : ajout, étapes, répétition, annulation, recherche, tout est gardé après redémarrage', async () => {
  let x = await launch(), { page, dir } = x;
  await addList(page, 'Jardin'); for (const t of ['Arroser', 'Tailler la haie', 'Semer les radis']) await addTask(page, t);
  await page.click('[aria-label="Marquer comme importante : Semer les radis"]'); assert.deepEqual(await rows(page), ['Semer les radis', 'Arroser', 'Tailler la haie']);
  await page.click('.tt:text("Arroser")'); await page.click('[aria-label="Échéance : ouvrir le calendrier"]'); await page.click('.cal button:text-is("Aujourd’hui")'); await page.selectOption('.opts select >> nth=0', 'jour');
  await page.fill('[aria-label="Nouvelle étape"]', 'Remplir l’arrosoir'); await page.press('[aria-label="Nouvelle étape"]', 'Enter'); await page.fill('[aria-label="Note de la tâche"]', 'Le soir seulement');
  await page.click('[aria-label="Terminer : Arroser"]'); await page.waitForSelector('text=La prochaine est prévue'); assert.equal((await rows(page)).filter((t) => t === 'Arroser').length, 2); await page.waitForSelector('.m:has-text("Demain")');
  await page.click('.toast button'); assert.equal((await rows(page)).length, 3);
  await page.click('[aria-label="Supprimer la tâche"]'); await page.click('.ask .btn.red'); assert.equal((await rows(page)).length, 2); await page.click('.toast button'); await page.waitForSelector('.tt:text("Arroser")');
  await page.keyboard.press('Control+f'); await page.keyboard.type('arrosoir'); await page.waitForSelector('h1:has-text("Résultats")'); assert.deepEqual(await rows(page), ['Arroser']);
  await page.fill('#find', ''); await page.click('nav .ni:has-text("Jardin")'); await page.click('.tt:text("Tailler")'); await page.fill('[aria-label="Titre de la tâche"]', '   '); await page.press('[aria-label="Titre de la tâche"]', 'Enter'); assert.ok((await rows(page)).includes('Tailler la haie'), 'un titre vide est refusé');
  await page.selectOption('.opts select >> nth=1', 'tasks'); await until(async () => (await rows(page)).length === 2, 'tâche déplacée');
  await page.click('nav .ni:has-text("Notes")'); await page.click('[aria-label="Nouvelle note"]'); await page.keyboard.type('Compost'); await page.fill('[aria-label="Texte de la note"]', 'Une part de brun,\ndeux parts de vert.');
  assert.deepEqual(x.errors, []); await x.stop();
  x = await launch(dir); page = x.page;
  await page.click('nav .ni:has-text("Jardin")'); assert.deepEqual(await rows(page), ['Semer les radis', 'Arroser']); await page.click('.tt:text("Arroser")'); assert.equal(await page.inputValue('[aria-label="Note de la tâche"]'), 'Le soir seulement'); assert.equal(await page.inputValue('[aria-label="Texte de l’étape"]'), 'Remplir l’arrosoir');
  await page.click('nav .ni:has-text("Notes")'); assert.equal(await page.inputValue('[aria-label="Titre de la note"]'), 'Compost'); assert.equal(await noteText(page), 'Une part de brun,\ndeux parts de vert.');
  await x.stop();
});

test('listes et groupes : glisser, émoji, couleur, suppression annulable', async () => {
  const x = await launch(), { page } = x;
  await addList(page, 'Courses'); await addTask(page, 'Pain'); await addList(page, 'Travaux');
  await page.click('[aria-label="Nouveau groupe"]'); await page.fill('[aria-label="Nom du groupe"]', 'Maison'); await page.press('[aria-label="Nom du groupe"]', 'Enter');
  await wait(200); // le menu défile jusqu'au nouveau groupe
  await page.dragAndDrop('nav .ni:has-text("Courses")', '.gh:has-text("Maison")'); await page.waitForSelector('.ni.in:has-text("Courses")');
  await page.click('nav .ni:has-text("Courses")'); await page.click('[aria-label="Personnaliser la liste"]'); await page.click('.cz [aria-label="Menthe"]'); await page.click('.chip:has-text("Émoji")'); await page.click('[aria-label="Émoji 🛒"]'); await page.waitForSelector('h1:has-text("🛒")');
  assert.equal(await page.$('.cz >> text=Supprimer'), null);
  await context(page, '.own:has-text("Courses") .ni'); assert.deepEqual(await page.$$eval('.ctx [role=menuitem]', (l) => l.map((e) => e.textContent)), ['Renommer', 'Personnalisation', 'Retirer du tableau de bord', 'Supprimer la liste']); await page.click('text=Supprimer la liste'); assert.equal(await page.textContent('#askh'), 'Supprimer cette liste ?'); assert.match(await page.textContent('.ask'), /Sa tâche sera supprimée aussi\./); await page.click('.ask .btn.red'); await until(async () => !(await page.$('nav .ni:has-text("Courses")')), 'liste supprimée'); await page.click('.toast button'); await page.click('nav .ni:has-text("Courses")'); assert.deepEqual(await rows(page), ['Pain']);
  await page.click('[aria-label="Fermer"]').catch(() => {}); await page.hover('.own:has-text("Travaux")'); await page.click('[aria-label="Renommer la liste Travaux"]'); assert.equal(await page.evaluate(() => getSelection().toString()), 'Travaux', 'nom déjà sélectionné'); await page.keyboard.type('Chantier'); await page.keyboard.press('Enter'); await page.waitForSelector('.own:has-text("Chantier")');
  await page.click('[aria-label="Renommer la liste Chantier"]'); await page.keyboard.type('Raté'); await page.keyboard.press('Escape'); await page.waitForSelector('.own:has-text("Chantier")'); await page.click('[aria-label="Renommer le groupe Maison"]'); await page.fill('.ren', 'Foyer'); await page.click('h1'); await page.waitForSelector('.gh:has-text("Foyer")');
  await context(page, '.own:has-text("Chantier") .ni'); await page.click('text=Personnalisation'); await page.waitForSelector('h1:has-text("Chantier")'); await page.waitForSelector('.cz');
  await context(page, '.gh'); await page.click('text=Dissoudre le groupe'); await until(async () => !(await page.$('.gh')), 'groupe dissous'); assert.ok(await page.$('nav .ni:has-text("Courses")'));
  assert.deepEqual(x.errors, []); await x.stop();
});

test('réglages : thème sombre, couleur, compteur ; fenêtre étroite ; message au support gardé ici sans Internet', async () => {
  const x = await launch(), { page } = x;
  await option(page, 'Paramètres'); await page.click('.th:has-text("Sombre")'); await until(() => page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches), 'thème sombre'); await page.click('[aria-label="Violet"]');
  await page.click('.me'); await page.fill('[aria-labelledby="nameh"]', 'Camille Durand'); assert.equal(await page.textContent('.av'), 'CD');
  await page.click('nav .ni:has-text("Tâches")'); await addTask(page, 'Un'); await page.click('[aria-label="Terminer : Un"]'); assert.equal(await page.textContent('nav .ni:has-text("Effectuées") .n'), ''); await settings(page, 'Tâches et rappels'); await page.click('[aria-label="Afficher le nombre de tâches effectuées dans le menu"]'); assert.equal(await page.textContent('nav .ni:has-text("Effectuées") .n'), '1');
  await option(page, 'Support technique'); await page.click('.sec button:text-is("Envoyer")'); await page.waitForSelector('text=Écrivez votre message avant'); await page.fill('#fbmsg', 'Trier par couleur'); await page.click('.sec button:text-is("Envoyer")'); await page.waitForSelector('.talk:has-text("En attente") article:has-text("Trier par couleur")');
  await x.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(520, 700)); await page.waitForSelector('[aria-label="Ouvrir le menu"]'); await page.click('[aria-label="Ouvrir le menu"]'); await page.click('nav .ni:has-text("Ma journée")'); await until(async () => !(await page.$('nav')), 'menu refermé'); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(x.errors, []); await x.stop();
});

test('sauvegarde, restauration, fichier joint et image de fond', async () => {
  const x = await launch(), { page, dir } = x, out = path.join(dir, 'sortie'); fs.mkdirSync(out);
  await x.app.evaluate(({ dialog, app }, o) => { app.setPath('documents', o); globalThis.next = []; dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [globalThis.next.shift()] }); dialog.showSaveDialog = async (_w, v) => ({ canceled: false, filePath: v.defaultPath }); }, out);
  const choose = (f) => x.app.evaluate((_e, v) => { globalThis.next.push(v); }, f);
  await addList(page, 'Voyage'); await addTask(page, 'Réserver le train'); await page.click('text=Réserver le train');
  fs.writeFileSync(path.join(dir, 'billet été.txt'), 'voie 3'); await choose(path.join(dir, 'billet été.txt')); await page.click('[aria-label="Joindre un fichier"]'); await page.waitForSelector('.file:has-text("billet été.txt"):has-text("sur ce PC")'); await page.click('[aria-label="Fermer le détail"]');
  await page.click('[aria-label="Personnaliser la liste"]'); await page.click('.chip:has-text("Fond d’écran")');
  await choose(path.resolve('images/logo-256.png')); await page.click('text=Choisir une image sur ce PC'); await page.waitForSelector('.wl.on:has-text("Mon image")'); assert.match(await page.getAttribute('main', 'style'), /app:\/\/todomana\/image\//);
  assert.ok(await page.evaluate(async () => { const u = /url\("?(app:[^")]+)/.exec(document.querySelector('main').getAttribute('style').replaceAll('&quot;', '"'))[1]; const i = new Image(); i.src = u; await i.decode(); return i.width > 0; }), 'image affichée'); await page.click('.cz [aria-label="Fermer"]');
  await option(page, 'Sauvegarder');
  for (const f of ['todomana', 'json', 'csv', 'md']) { await page.click(`.pick:has(.ext:text-is(".${f}"))`); await page.click('text=Sauvegarder maintenant'); await until(() => fs.readdirSync(out).some((n) => n.endsWith('.' + f)), 'fichier .' + f); await page.waitForSelector(`text=/Dernière sauvegarde : aujourd’hui.*${f}/`); }
  const full = path.join(out, fs.readdirSync(out).find((n) => n.endsWith('.todomana')));
  await page.click('nav .ni:has-text("Tâches")'); await addTask(page, 'Ajoutée après'); await option(page, 'Sauvegarder');
  await choose(full); await page.click('text=Choisir un fichier'); await page.waitForSelector('text=Sauvegarde complète reconnue : 1 tâche, 1 liste, 2 images et fichiers.'); await page.click('text=Remplacer mes données'); await page.click('button:text-is("Restaurer")'); await page.waitForSelector('text=Données remplacées');
  assert.ok(fs.readdirSync(path.join(out, 'Todo Mana Essai')).some((n) => n.startsWith('Avant restauration')), 'copie de sécurité');
  await page.click('nav .ni:has-text("Toutes")'); assert.deepEqual(await rows(page), ['Réserver le train']); await page.click('text=Réserver le train'); await page.waitForSelector('.file:has-text("billet été.txt")');
  await option(page, 'Sauvegarder'); fs.writeFileSync(path.join(dir, 'x.todomana'), 'nul'); await choose(path.join(dir, 'x.todomana')); await page.click('text=Choisir un fichier'); await page.waitForSelector('text=abîmé ou incomplet'); assert.equal(await page.$('button:text-is("Restaurer")'), null);
  assert.deepEqual(x.errors, []); await x.stop();
});

test('ouvrir l’application deux fois ne crée pas de deuxième fenêtre ; --nouveau-pense-bete en pose un', async () => {
  const x = await launch(); const { spawnSync } = await import('node:child_process'), { default: exe } = await import('electron');
  const env = { ...process.env, NODE_OPTIONS: '' }, run = (...a) => spawnSync(exe, ['--no-sandbox', `--user-data-dir=${x.dir}/donnees`, path.resolve('.'), ...a], { env, timeout: 15000 });
  assert.equal(run().status, 0); assert.equal(x.app.windows().length, 1); run('--nouveau-pense-bete'); await until(() => x.pins().length === 1, 'pense-bête posé'); await x.stop();
});
