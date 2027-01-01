/** Les nouveautés de Windows reprises sur le téléphone (0.4.9.6) : ordre avec le doigt, catégories, criticité, éditeur de notes, première ouverture, réglages, sauvegarde protégée et import. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { addDays } from '../../src/coeur/dates.ts';
import { sorted } from '../../src/coeur/schema.ts';
import { exemples, start, stop, Telephone, VERSION } from './outils.mjs';

const now = '2026-12-26T04:00:00.000Z', day = '2026-12-26';
const plein = (x = {}) => new Telephone({ state: exemples(day, addDays(day, 1), addDays(day, 6), addDays(day, -1)), marks: { device: 'moi' }, ...x });
const until = async (f, why = 'attendu') => { for (let i = 0; i < 80; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 25)); } assert.fail(why); };
before(start); after(stop);

test('ordre des tâches : un appui long soulève la ligne, le doigt la range ; sans bouger, il ouvre le menu', async () => {
  const t = plein(), p = await t.open({ now }), order = () => sorted(t.state.tasks).filter((x) => x.list_id === 'courses' && !x.done).map((x) => x.id).join(), row = (id) => p.locator(`[data-task=${id}] .t`);
  await t.tab('Listes'); await p.getByText('Courses').first().click(); await row('c1').waitFor(); assert.equal(order(), 'c1,c2,c3');
  const low = await row('c3').boundingBox();
  await t.finger(row('c1'), [[low.x + 60, low.y + low.height - 4]], { hold: 500, stay: true }); await p.locator('.lifted').waitFor(); assert.equal(await p.locator('.below').count(), 1, 'la place est montrée'); assert.equal(order(), 'c1,c2,c3', 'rien ne change avant de relâcher');
  await t.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await until(() => order() === 'c2,c3,c1', 'rangée en dernier'); assert.equal(await p.locator('.lifted, .sheet').count(), 0);
  await t.finger(row('c3'), [], { hold: 500 }); await p.locator('.sheet').getByText('Monter').click(); await until(() => order() === 'c3,c2,c1', 'montée par le menu');
  await p.locator('.sheet').waitFor({ state: 'hidden' }); await row('c2').click(); await p.getByText('Marquer comme terminée').waitFor(); await t.back(); // un simple appui ouvre encore la tâche
  await t.finger(row('c1'), [], { hold: 500 }); assert.equal(await p.locator('.sheet').getByText('Descendre').count(), 0, 'déjà en bas'); await p.locator('.sheet').getByText('Renommer').click(); await p.locator('.sheet input').fill('Pain de seigle'); await p.locator('.sheet').getByRole('button', { name: 'Renommer' }).click(); await until(() => t.state.tasks.c1.title === 'Pain de seigle');
  // Une tâche terminée a un menu, mais ne se range pas.
  await t.finger(p.locator('[data-task=c5] .t'), [], { hold: 700 }); await p.locator('.sheet').getByText('Supprimer la tâche').waitFor(); assert.equal(await p.locator('.sheet').getByText('Monter').count(), 0);
  assert.deepEqual(t.errors, []);
});

test('faire défiler la page ne déplace rien, et la page avance quand on tient une tâche près du bord', async () => {
  const t = plein(); t.state.lists.long = { ...t.state.lists.courses, id: 'long', name: 'Longue', position: 9 }; for (let i = 0; i < 20; i++) t.state.tasks['l' + i] = { ...t.state.tasks.c2, id: 'l' + i, list_id: 'long', title: 'Tâche ' + i, position: 100 + i };
  const p = await t.open({ now }), order = () => sorted(t.state.tasks).filter((x) => x.list_id === 'long').map((x) => x.id.slice(1)).join(), top = () => p.locator('main').evaluate((e) => e.scrollTop);
  await t.tab('Listes'); await p.getByText('Longue').first().click(); await p.locator('[data-task=l0]').waitFor(); const before = order();
  await t.finger([200, 600], [[200, 300]]); await until(async () => (await top()) > 100, 'la page défile'); assert.equal(order(), before); assert.equal(await p.locator('.lifted').count(), 0);
  for (let old = -1; old !== (await top()); await p.waitForTimeout(120)) old = await top(); // l'élan du doigt retombe
  await p.locator('main').evaluate((e) => { e.scrollTop = 0; }); const nav = await p.locator('.addbar').boundingBox();
  await t.finger(p.locator('[data-task=l1] .t'), [[200, nav.y - 12]], { hold: 500, stay: true }); await until(async () => (await top()) > 500, 'la page avance'); await p.waitForTimeout(600); await t.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await until(() => order().endsWith(',1'), 'rangée à la fin : ' + order());
  assert.deepEqual(t.errors, []);
});

test('étapes : l’ordre avec les points, les catégories dans le menu', async () => {
  const t = plein(), p = await t.open({ now }), order = () => sorted(t.state.steps).filter((x) => x.task_id === 'v1').map((x) => x.id).join();
  await p.getByText('Préparer l’affiche').click(); const grip = (s) => p.getByRole('button', { name: 'Actions pour l’étape : ' + s }), to = await grip('Choisir la date').boundingBox();
  await t.finger(grip('Dessiner la maquette'), [[to.x + 20, to.y + 4]]); await until(() => order() === 'e2,e0,e1,e3', 'troisième étape en premier : ' + order());
  await grip('Écrire le texte').tap(); await p.locator('.sheet').getByText('Descendre').click(); await until(() => order() === 'e2,e0,e3,e1');
  await p.locator('.sheet').waitFor({ state: 'hidden' }); await grip('Écrire le texte').tap(); await p.locator('.sheet').getByText('Catégories').click(); await p.getByLabel('Nouvelle catégorie').fill('Atelier'); await p.getByLabel('Nouvelle catégorie').press('Enter');
  await until(() => Object.values(t.state.categories).length === 1 && t.state.steps.e1.categories, 'catégorie créée et posée sur l’étape'); assert.equal(t.state.tasks.v1.categories, '', 'la tâche ne la reçoit pas');
  await t.tap('Terminé'); await p.locator('.step', { hasText: 'Écrire le texte' }).locator('.cat', { hasText: 'Atelier' }).waitFor();
  await grip('Imprimer vingt copies').tap(); await p.locator('.sheet').getByText('Supprimer l’étape').click(); await until(() => !t.state.steps.e3); await t.tap('Annuler'); await until(() => t.state.steps.e3);
  assert.deepEqual(t.errors, []);
});

test('catégories et criticité d’une tâche : choisir, créer, modifier, supprimer avec annulation', async () => {
  const t = plein(), p = await t.open({ now }), cats = () => Object.values(t.state.categories);
  await p.getByText('Préparer l’affiche').click(); await p.locator('.fact button', { hasText: 'Criticité' }).first().click(); await p.locator('.sheet').getByText('Haute').click(); await until(() => t.state.tasks.v1.level === 'haute');
  await p.locator('.sheet').waitFor({ state: 'hidden' }); await p.locator('.fact button', { hasText: 'Catégories' }).first().click(); const box = p.getByLabel('Nouvelle catégorie');
  await box.fill('Maison'); await t.tap('Créer'); await until(() => cats().length === 1 && t.state.tasks.v1.categories === cats()[0].id); assert.ok(await box.evaluate((e) => e === document.activeElement), 'le clavier reste');
  await p.getByRole('checkbox', { name: 'Maison' }).click(); await until(() => !t.state.tasks.v1.categories); await box.fill('maison'); await t.tap('Choisir'); await until(() => t.state.tasks.v1.categories); assert.equal(cats().length, 1, 'pas de doublon');
  await t.tap('Modifier « Maison »'); await p.getByLabel('Nom de la catégorie').fill('Chez nous'); await p.getByLabel('Nom de la catégorie').press('Enter'); await until(() => cats()[0].name === 'Chez nous'); const old = cats()[0].color;
  await t.tap('Couleur 3'); await until(() => cats()[0].color !== old, 'couleur');
  await t.back(); await p.locator('.fact .cat', { hasText: 'Chez nous' }).waitFor(); await t.back(); const card = p.locator('[data-task=v1]'); await card.locator('.cat', { hasText: 'Chez nous' }).waitFor(); await card.locator('.lv', { hasText: 'Haute' }).waitFor();
  await card.locator('.t').click(); await p.locator('.fact button', { hasText: 'Catégories' }).first().click(); await t.tap('Modifier « Chez nous »'); await t.tap('Supprimer cette catégorie'); await p.locator('.ask').getByText(/retirée de/).waitFor(); await p.locator('.ask').getByRole('button', { name: 'Supprimer', exact: true }).click(); await until(() => !cats().length && !t.state.tasks.v1.categories);
  assert.deepEqual(t.errors, []);
});

test('éditeur de notes : mise en forme, couleurs, listes, lien, fichier, et ce qui arrive d’ailleurs', async () => {
  const t = plein(), p = await t.open({ now }), text = p.getByLabel('Texte de la note'), rich = () => JSON.parse(note().rich || '[]'); let id = 'n1'; const note = () => t.state.notes[id];
  await t.tab('Notes'); await p.locator('header button').last().click(); await p.getByLabel('Titre de la note').waitFor(); await until(() => p.getByLabel('Titre de la note').evaluate((e) => e === document.activeElement), 'le titre attend'); await p.keyboard.type('Voyage'); await p.keyboard.press('Enter'); await until(() => text.evaluate((e) => e === document.activeElement), '« Entrée » mène au texte');
  await t.tap('Gras'); await p.keyboard.type('Billets'); await t.tap('Gras'); await p.keyboard.type(' de train'); await p.keyboard.press('Enter'); await t.tap('Liste à puces'); await p.keyboard.type('Sac'); await p.keyboard.press('Enter'); await p.keyboard.type('Carte');
  await until(() => { id = Object.values(t.state.notes).find((n) => n.title === 'Voyage')?.id ?? id; return note().body.includes('Carte'); }, 'texte enregistré'); assert.match(note().body, /Billets de train\n.*Sac\n.*Carte/); assert.ok(note().rich.length > 10, 'mise en forme gardée');
  assert.equal(await text.locator('strong').textContent(), 'Billets'); assert.equal(await text.locator('ul li').count(), 2);
  await t.tap('Couleur du texte'); await p.getByRole('toolbar').getByRole('button', { name: 'Rouge' }).click(); await p.keyboard.type(' au crayon'); await until(() => note().rich.includes('rouge'), 'couleur'); assert.ok(await text.evaluate((e) => e === document.activeElement), 'le clavier reste ouvert');
  await p.getByRole('button', { name: /^Style du paragraphe/ }).click(); await p.getByRole('toolbar').getByRole('button', { name: 'Sous-titre' }).click(); await text.locator('h2').waitFor(); assert.equal(await text.locator('li').count(), 1, 'un titre quitte la liste');
  await p.keyboard.press('Enter'); await t.tap('Lien'); await p.getByLabel('Adresse').fill('todomana.kasup.nc'); await p.getByLabel(/^Texte à afficher/).fill('le site'); await p.getByRole('button', { name: 'Ajouter', exact: true }).click(); await text.locator('.lk', { hasText: 'le site' }).waitFor();
  await until(() => note().rich.includes('https://todomana.kasup.nc')); await text.locator('.lk').click(); await p.locator('.lkbar').getByText('Ouvrir').click(); await until(() => t.url === 'https://todomana.kasup.nc/' || t.url === 'https://todomana.kasup.nc', 'ouvert par Android : ' + t.url);
  t.picks.push([{ name: 'billet.pdf', bytes: Buffer.from('Bonjour') }]); await p.getByText('Joindre un fichier').click(); await until(() => Object.values(t.state.files).some((f) => f.task_id === id && f.kind === 'note'), 'fichier sur la note'); await p.getByText('billet.pdf').waitFor();
  // Une lettre tapée juste avant de partir n'est pas perdue, et une note changée ailleurs s'affiche.
  await text.locator('h2').click(); await p.keyboard.press('End'); await p.keyboard.type('!'); await t.back(); await until(() => note().body.includes('!'), 'gardé en partant'); const { body } = note();
  await p.getByText('Voyage').click(); await until(async () => (await text.innerText()).includes('au crayon')); t.change([{ table: 'notes', id, set: { body: 'Écrit ailleurs', rich: '' } }]); await text.getByText('Écrit ailleurs').waitFor(); assert.ok(body.includes('Billets'));
  // Vidée, mais avec un fichier : elle reste.
  await p.getByLabel('Titre de la note').fill(''); await text.fill(''); await t.back(); await until(() => !note()?.body); await p.waitForTimeout(200); assert.ok(note(), 'le fichier la retient');
  assert.deepEqual(t.errors, []);
});

test('première ouverture : le tutoriel en images, « Retour », puis les exemples', async () => {
  const t = new Telephone(), p = await t.open({ now }), title = () => p.locator('.tour h1').textContent();
  await t.tap('Commencer sans compte'); await p.getByText('Voulez-vous voir le tutoriel ?').waitFor(); await t.tap('Oui'); assert.equal(await title(), 'Créer une tâche');
  await t.back(); await p.getByText('Voulez-vous voir le tutoriel ?').waitFor(); await t.tap('Oui'); await t.tap('Suivant'); assert.equal(await title(), 'Créer une liste'); await t.back(); await until(async () => (await title()) === 'Créer une tâche', 'étape précédente');
  for (let i = 0; i < 5; i++) { assert.equal(await p.locator('.tour img').count(), 3); assert.ok(await p.locator('.tour img').evaluateAll((all) => Promise.all(all.map((i) => i.decode().then(() => i.naturalWidth === 824))).then((x) => x.every(Boolean))), 'les trois images'); await t.tap('Suivant'); }
  assert.equal(await title(), 'Sauvegarder vos données'); await t.tap('Terminer'); await p.getByText('Est-ce votre première utilisation ?').waitFor(); await t.tap('Oui'); await p.getByText('Souhaitez-vous gérer votre vie quotidienne ?').waitFor(); assert.equal(Object.keys(t.state.tasks).length, 0);
  await t.tap('Oui, ajouter les exemples'); await p.getByText('Professionnel').waitFor(); await until(() => Object.keys(t.state.lists).length === 8 && Object.keys(t.state.notes).length === 2); assert.ok(Object.values(t.state.pin_windows).every((w) => !w.shown));
  await t.tap('Annuler'); await until(() => !Object.keys(t.state.tasks).length && !Object.keys(t.state.pins).length, 'tout repart'); assert.equal(t.state.settings.seenVersion.value, JSON.stringify(VERSION));
  // Le bouton « Retour » marche encore normalement, et le manuel rouvre le tutoriel.
  await t.tab('Options'); await p.locator('main button.row', { hasText: 'Manuel' }).click(); await t.tap('Revoir le tutoriel en images'); await t.tap('Suivant'); await t.back(); await until(async () => (await title()) === 'Créer une tâche'); await t.back(); await p.getByText('Premiers pas').waitFor(); await t.back(); await p.getByText('Release Notes').waitFor();
  assert.deepEqual(t.errors, []);
});

test('réglages Simple et Expert : un nouveau a l’essentiel, un ancien garde tout', async () => {
  const t = plein(), p = await t.open({ now }), open = async () => { await t.tab('Options'); await p.locator('main button.row', { hasText: 'Paramètres' }).click(); };
  await open(); await p.getByText('Tâches et rappels').waitFor(); await t.tap('Simple'); await until(() => t.state.settings.optionsView.value === '"simple"'); await p.getByRole('switch', { name: /^Afficher les rappels/ }).waitFor(); assert.equal(await p.getByText('Tâches et rappels').count(), 0);
  await t.tap('Sombre'); await until(() => t.state.settings.theme.value === '"sombre"'); await t.tap('Afficher toutes les options'); await p.locator('main button.row', { hasText: 'Suppressions' }).waitFor();
  assert.deepEqual(t.errors, []);
});

test('sauvegarde protégée : le mot de passe est demandé pour l’écrire, puis pour l’ouvrir', async () => {
  const t = plein(), p = await t.open({ now }), page = async (x, q) => { await x.tab('Options'); await q.locator('main button.row', { hasText: 'Sauvegarder' }).click(); }, WORD = 'renard bleu 42';
  await page(t, p); await p.getByRole('switch', { name: /^Protéger/ }).click(); await t.tap('Sauvegarder maintenant'); await p.getByLabel(/^Mot de passe de la sauvegarde/).fill('court'); await p.getByLabel('Retapez ce mot de passe').fill('court'); await t.tap('Continuer'); await p.getByText(/au moins 8/).first().waitFor(); assert.equal(t.saved.length, 0);
  await p.getByLabel(/^Mot de passe de la sauvegarde/).fill(WORD); await p.getByLabel('Retapez ce mot de passe').fill('autre chose'); await t.tap('Continuer'); await p.getByText('Les deux saisies sont différentes.').waitFor(); await p.getByLabel('Retapez ce mot de passe').fill(WORD); await t.tap('Continuer');
  await until(() => t.saved.length === 1, 'fichier écrit'); assert.ok(!t.saved[0].bytes.includes('vide-grenier') && t.saved[0].bytes.subarray(0, 2).toString() !== 'PK', 'illisible sans le mot de passe');
  const u = new Telephone({ marks: { device: 'autre' } }); u.change([{ table: 'settings', id: 'seenVersion', set: { value: JSON.stringify(VERSION) } }]); const q = await u.open({ now }); u.picks.push([{ name: t.saved[0].name, bytes: t.saved[0].bytes }]);
  await page(u, q); await u.tap('Choisir un fichier'); await q.getByLabel('Mot de passe de la sauvegarde').fill('renard bleu 43'); await u.tap('Ouvrir'); await q.getByText(/pas le bon mot de passe/).waitFor(); await u.back(); await u.tap('Saisir le mot de passe'); await q.getByLabel('Mot de passe de la sauvegarde').fill(WORD); await u.tap('Ouvrir');
  await q.getByText(/Sauvegarde complète/).last().waitFor(); await u.tap('Restaurer'); await until(() => u.state.tasks.v1 && u.state.notes.n1, 'données revenues');
  assert.deepEqual([...t.errors, ...u.errors], []);
});

test('importer depuis une autre application : colonnes, ajout et annulation', async () => {
  const t = plein(), p = await t.open({ now }), n = Object.keys(t.state.tasks).length; await t.tab('Options'); await p.locator('main button.row', { hasText: 'Sauvegarder' }).click();
  await p.getByRole('button', { name: /^Où trouver l’export/ }).click(); await p.getByText('Google Tasks, Google Keep').waitFor();
  t.picks.push([{ name: 'taches.csv', bytes: Buffer.from('Quoi;Dossier;Pour le\nChanger l’ampoule;Bricolage;2027-01-04\nVernir la porte;Bricolage;\n') }]); await t.tap('Choisir un ou plusieurs fichiers'); await p.getByText('Vérifiez à quoi correspond chaque colonne du tableau.').waitFor();
  const col = async (label, name) => { await p.locator('.card.pad .row', { hasText: label }).first().click(); await p.locator('.sheet').getByRole('button', { name, exact: true }).click(); await p.locator('.sheet').waitFor({ state: 'hidden' }); };
  const labels = await p.locator('.card.pad .row b').allTextContents(); await col(labels[0], 'Quoi'); await col(labels.find((x) => /Liste/.test(x)), 'Dossier'); await col(labels.find((x) => /[ÉE]chéance/.test(x)), 'Pour le');
  await t.tap('Importer'); await until(() => Object.keys(t.state.tasks).length === n + 2, 'deux tâches ajoutées'); const x = Object.values(t.state.tasks).find((k) => k.title === 'Changer l’ampoule'); assert.equal(x.due, '2027-01-04'); assert.equal(t.state.lists[x.list_id].name, 'Bricolage');
  await t.tap('Annuler'); await until(() => Object.keys(t.state.tasks).length === n, 'annulé');
  t.picks.push([{ name: 'photo.png', bytes: Buffer.from('rien') }]); await t.tap('Choisir un ou plusieurs fichiers'); await p.locator('.card.pad .late').waitFor();
  assert.deepEqual(t.errors, []);
});
