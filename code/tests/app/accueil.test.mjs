/** Première ouverture (tutoriel, questions, exemples), Paramètres « Simple » ou « Expert », et sauvegarde protégée par un mot de passe. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { addTask, chapter, folder, launch, option, publique, settings, until, wait } from './outils.mjs';

const title = (page) => page.locator('#dlgh').innerText();
const press = (page, name) => page.click(`.dlg button:text-is("${name}")`);
const loaded = (page) => page.locator('.tour img').evaluateAll((e) => e.length === 3 && e.every((i) => i.complete && i.naturalWidth === 528));

test('première ouverture : le tutoriel, les deux questions, puis les exemples', async () => {
  const dir = folder(); let x = await launch(dir, { ...publique(false), welcome: true }), { page } = x;
  await page.waitForSelector('.dlg'); assert.equal(await title(page), 'Voulez-vous voir le tutoriel ?');
  // Le clavier est sur « Oui » ; la page derrière ne répond pas.
  await page.keyboard.press('Enter'); assert.equal(await title(page), 'Créer une tâche'); assert.equal(await page.locator('.body').evaluate((e) => e.inert), true);
  const seen = [];
  for (let i = 1; i <= 6; i++) { seen.push(await title(page)); await until(() => loaded(page), 'trois images'); await page.waitForSelector(`text="Étape ${i} sur 6"`); if (i < 6) await page.keyboard.press('Enter'); }
  assert.deepEqual(seen, ['Créer une tâche', 'Créer une liste', 'Ranger vos listes dans un groupe', 'Écrire une note', 'Créer un pense-bête', 'Sauvegarder vos données']);
  await press(page, 'Précédent'); assert.equal(await title(page), 'Créer un pense-bête'); await press(page, 'Suivant');
  // Fermée avant la fin : on reprend au tutoriel, pas à une application vide.
  await x.stop(); x = await launch(dir, { ...publique(false), welcome: true }); page = x.page; await page.waitForSelector('.dlg'); assert.equal(await title(page), 'Voulez-vous voir le tutoriel ?');
  await page.keyboard.press('Escape'); assert.equal(await title(page), 'Voulez-vous voir le tutoriel ?');
  await press(page, 'Non'); assert.equal(await title(page), 'Est-ce votre première utilisation ?');
  await page.keyboard.press('Escape'); assert.equal(await title(page), 'Est-ce votre première utilisation ?');
  await press(page, 'Oui'); assert.equal(await title(page), 'Souhaitez-vous gérer votre vie quotidienne ?');
  await press(page, 'Oui, ajouter les exemples'); await page.waitForSelector('h1:text-is("Tableau de bord")');
  assert.deepEqual(await page.locator('.nav .gh button:first-child').allInnerTexts(), ['Personnel', 'Professionnel']);
  for (const n of ['Courses', 'Rendez-vous', 'Paiement', 'Hobbies', 'Enfants', 'Réunions', 'Projets', 'Administratif']) assert.equal(await page.locator(`.nav .own .ni:has-text("${n}")`).count(), 1, n);
  await page.click('.nav .own .ni:has-text("Rendez-vous")'); await page.waitForSelector('.task:has-text("Aller chez le dentiste")');
  await page.click('.nav .ni:has-text("Pense-bêtes")'); await page.waitForSelector('.pc'); assert.equal(await page.locator('.pc').count(), 2); assert.equal(await page.locator('[aria-label="Poser sur le bureau"]').count(), 2);
  await wait(300); assert.equal(x.pins().length, 0);
  // Rien ne revient au lancement suivant.
  await x.stop(); x = await launch(dir, { ...publique(false), welcome: true }); await wait(300); assert.equal(await x.page.locator('.dlg').count(), 0); assert.equal(await x.page.locator('.nav .gh').count(), 2);
  assert.deepEqual(x.errors, []); await x.stop();
});

test('un « non » laisse l’application vide, et « Annuler » retire les exemples', async () => {
  let x = await launch(undefined, { welcome: true }), { page } = x; await page.waitForSelector('.dlg');
  await press(page, 'Oui'); await press(page, 'Passer le tutoriel'); await press(page, 'Non'); await wait(150);
  assert.equal(await page.locator('.dlg').count(), 0); assert.equal(await page.locator('.nav .gh').count(), 0); await addTask(page, 'Première tâche'); await page.waitForSelector('.task:has-text("Première tâche")');
  // Version d'essai : le manuel permet de revoir la première ouverture.
  await option(page, 'Manuel d’utilisation'); await page.click('text="Revoir la première ouverture (version d’essai)"'); await page.waitForSelector('text="Voulez-vous voir le tutoriel ?"');
  await press(page, 'Non'); await press(page, 'Oui'); await press(page, 'Non'); assert.equal(await page.locator('.nav .gh').count(), 0);
  await page.click('text="Revoir la première ouverture (version d’essai)"'); await press(page, 'Non'); await press(page, 'Oui'); await press(page, 'Oui, ajouter les exemples'); await until(async () => (await page.locator('.nav .gh').count()) === 2, 'les groupes');
  await page.click('.toast button:has-text("Annuler")'); await until(async () => (await page.locator('.nav .gh').count()) === 0, 'plus rien'); await page.click('.nav .ni:has-text("Ma journée")'); await page.waitForSelector('.task:has-text("Première tâche")');
  assert.deepEqual(x.errors, []); await x.stop();
});

test('le tutoriel dans le manuel suit les fonctions allumées et le thème', async () => {
  const x = await launch(), { page } = x;
  await settings(page, 'Fonctionnalités'); await page.click('[aria-label="Notes"][role=switch]'); await settings(page, 'Apparence'); await page.click('.th:has-text("Sombre")');
  await chapter(page, 'Premiers pas'); await page.click('text="Ouvrir le tutoriel"'); await page.waitForSelector('text="Étape 1 sur 5"'); await until(() => loaded(page), 'trois images'); assert.match(await page.locator('.tour img').first().getAttribute('src'), /sombre/);
  await page.keyboard.press('Escape'); assert.equal(await page.locator('.dlg').count(), 0);
  await until(() => page.evaluate(() => document.activeElement?.textContent === 'Ouvrir le tutoriel'), 'clavier rendu au bouton');
  await page.fill('#manq', 'tutoriel'); await page.waitForSelector('.topics h3:text-is("Tutoriel en images")');
  assert.deepEqual(x.errors, []); await x.stop();
});

test('Paramètres : « Simple » au départ, « Expert » pour qui avait déjà Todo Mana', async () => {
  const dir = folder(); let x = await launch(dir), { page } = x;
  await option(page, 'Paramètres'); await page.waitForSelector('text="Afficher toutes les options"');
  assert.deepEqual(await page.locator('.simple section>h2').allInnerTexts(), ['Apparence', 'Langues', 'Rappels', 'Sécurité', 'Mises à jour', 'À propos de Kasup']); assert.equal(await page.locator('nav[aria-label="Parties des paramètres"]').count(), 0);
  assert.equal(await page.locator('.simple [role=switch]').count(), 1); assert.equal(await page.locator('text="Rechercher une mise à jour" >> visible=true').count(), 0);
  // Un réglage caché ne change pas.
  await settings(page, 'Suppressions'); await page.click('[aria-label="Demander avant de supprimer une note"]'); await page.click('[aria-label="Options affichées"] >> text="Simple"'); await page.waitForSelector('text="Afficher toutes les options"');
  await x.app.evaluate(({ shell }) => { shell.openExternal = async (u) => { globalThis.gone = u; }; }); await page.click('.kasup >> text="Découvrir le site"'); await until(() => x.app.evaluate(() => globalThis.gone === 'https://todomana.kasup.nc/'), 'le site');
  await page.click('text="Afficher toutes les options"'); await page.click('nav[aria-label="Parties des paramètres"] >> text="Suppressions"'); assert.equal(await page.locator('[aria-label="Demander avant de supprimer une note"]').getAttribute('aria-checked'), 'false');
  await page.click('[aria-label="Options affichées"] >> text="Simple"'); await wait(200); await x.stop();
  x = await launch(dir); await option(x.page, 'Paramètres'); await x.page.waitForSelector('text="Afficher toutes les options"'); await wait(100); await x.stop();
  // Mise à jour depuis une version qui ne connaissait pas ce choix.
  const { DatabaseSync } = await import('node:sqlite'), db = new DatabaseSync(path.join(dir, 'donnees/todomana.db')); db.exec("DELETE FROM settings WHERE id IN ('optionsView', 'welcome')"); db.close();
  x = await launch(dir, { welcome: true }); await wait(200); assert.equal(await x.page.locator('.dlg').count(), 0); await option(x.page, 'Paramètres'); await x.page.waitForSelector('nav[aria-label="Parties des paramètres"]');
  assert.deepEqual(x.errors, []); await x.stop();
});

test('sauvegarde protégée par un mot de passe', async () => {
  const x = await launch(), { page, dir } = x, file = path.join(dir, 'Protégée.todomana'), clear = path.join(dir, 'Libre.todomana');
  const files = (save, open) => x.app.evaluate(({ dialog }, [s, o]) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: s }); dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [o] }); }, [save, open]);
  await page.click('.nav .ni:has-text("Tâches")'); await addTask(page, 'Préparer le vide-grenier'); await option(page, 'Sauvegarder');
  await files(clear, clear); await page.click('text="Sauvegarder maintenant"'); await page.waitForSelector('.toast:has-text("Sauvegarde enregistrée")'); assert.equal(fs.readFileSync(clear).subarray(0, 2).toString(), 'PK');
  await page.click('text="Protéger par un mot de passe"'); await files(file, file); await page.click('text="Sauvegarder maintenant"'); await page.waitForSelector('text="Protéger cette sauvegarde"');
  await page.keyboard.type('court'); await page.fill('#vagain', 'court'); await press(page, 'Continuer'); await page.waitForSelector('[role=alert]:has-text("8 caractères")'); assert.equal(fs.existsSync(file), false);
  await page.fill('#vword', 'phare de Noël'); await page.fill('#vagain', 'phare de noël'); await press(page, 'Continuer'); await page.waitForSelector('[role=alert]:has-text("différentes")');
  await page.fill('#vagain', 'phare de Noël'); await page.press('#vagain', 'Enter'); await page.waitForSelector('.toast:has-text("Sauvegarde protégée enregistrée")');
  assert.equal(fs.readFileSync(file).subarray(0, 8).toString(), 'TODOMANA'); assert.equal(fs.readdirSync(dir).filter((f) => f.startsWith('Protégée')).length, 1);
  // Les autres formats servent à être lus ailleurs : pas de mot de passe.
  await page.click('.pick:has-text("Tableau CSV")'); assert.equal(await page.locator('text="Protéger par un mot de passe"').count(), 0);
  await page.click('.nav .ni:has-text("Tâches")'); await page.click('.task .t', { button: 'right' }); await page.click('.ctx >> text=/^Supprimer/'); await page.click('.ask button:has-text("Supprimer")'); await until(async () => (await page.locator('.task').count()) === 0, 'tâche supprimée');
  await option(page, 'Sauvegarder'); await page.click('text="Choisir un fichier"'); await page.waitForSelector('text="Sauvegarde protégée"'); assert.equal(await page.locator('button:text-is("Restaurer")').count(), 0);
  await page.keyboard.type('phare de noel'); await page.keyboard.press('Enter'); await page.waitForSelector('[role=alert]:has-text("pas le bon mot de passe")');
  // Fermée, la fenêtre se rouvre sans choisir à nouveau le fichier.
  await page.keyboard.press('Escape'); await page.click('text="Saisir le mot de passe"'); await page.keyboard.type('phare de Noël'); await press(page, 'Ouvrir'); await page.waitForSelector('text=/Sauvegarde complète reconnue : 1 tâche/');
  await page.click('button:text-is("Restaurer")'); await page.waitForSelector('.toast:has-text("Restauration terminée")'); await page.click('.nav .ni:has-text("Tâches")'); await page.waitForSelector('.task:has-text("Préparer le vide-grenier")');
  assert.deepEqual(x.errors, []); await x.stop();
});
