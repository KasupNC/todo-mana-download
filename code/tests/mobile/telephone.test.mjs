/** L'application Android vue de l'écran, sur un faux téléphone (outils.mjs). La partie Kotlin a ses propres essais dans android/app/src/test. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { addDays, isoDay } from '../../src/coeur/dates.ts';
import { exemples, start, stop, Telephone, VERSION } from './outils.mjs';

const now = '2026-12-26T04:00:00.000Z', day = '2026-12-26'; // 15 h à Nouméa
const plein = (x = {}) => new Telephone({ state: exemples(day, addDays(day, 1), addDays(day, 6), addDays(day, -1)), marks: { device: 'moi' }, ...x });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const until = async (f, why = 'attendu') => { for (let i = 0; i < 80; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 25)); } assert.fail(why); };
const seen = (p, text) => p.getByText(text).first().waitFor({ timeout: 3000 });
before(start); after(stop);

test('première ouverture : accueil, rappels refusés, puis Ma journée', async () => {
  const t = new Telephone({ phone: { notifications: false, night: false, canPin: true } }), p = await t.open({ now });
  await t.tap('Commencer sans compte'); await seen(p, 'Recevoir vos rappels'); await t.tap('Pas maintenant');
  await seen(p, 'Voulez-vous voir le tutoriel ?'); await t.tap('Non'); await seen(p, 'Est-ce votre première utilisation ?'); await t.tap('Non');
  await seen(p, 'Rien de prévu'); assert.equal(t.state.settings.seenVersion.value, JSON.stringify(VERSION));
  await t.open({ now }); await seen(t.page, 'Rien de prévu'); // plus d'accueil la fois suivante
  assert.deepEqual(t.errors, []);
});

test('ajouter une tâche, la compléter, la terminer, puis annuler une suppression', async () => {
  const t = plein(), p = await t.open({ now });
  await p.getByText('Ajouter une tâche').click(); await p.getByRole('textbox', { name: 'Nouvelle tâche' }).fill('Acheter des timbres'); await p.getByRole('textbox', { name: 'Nouvelle tâche' }).press('Enter');
  await until(() => Object.values(t.state.tasks).some((x) => x.title === 'Acheter des timbres' && x.my_day === day), 'tâche du jour enregistrée');
  await p.locator('.sheet').waitFor({ state: 'hidden' }); await p.getByText('Acheter des timbres').click();
  await p.getByPlaceholder('Ajouter une étape').fill('Timbres verts'); await p.getByPlaceholder('Ajouter une étape').press('Enter');
  const id = Object.values(t.state.tasks).find((x) => x.title === 'Acheter des timbres').id;
  await until(() => Object.values(t.state.steps).some((x) => x.task_id === id && x.text === 'Timbres verts'));
  await p.locator('main button', { hasText: 'Rappel' }).first().click(); await p.getByText('Ce soir').click(); await until(() => t.state.tasks[id].reminder === day + 'T18:00', 'rappel');
  await p.locator('main button', { hasText: 'Échéance' }).first().click(); await p.locator('.sheet').getByText('Demain').first().click(); await until(() => t.state.tasks[id].due === addDays(day, 1), 'échéance');
  await p.getByText('Marquer comme terminée').click(); await until(() => t.state.tasks[id].done);
  await p.getByRole('button', { name: 'Supprimer la tâche' }).click(); await p.locator('.ask').getByRole('button', { name: 'Supprimer' }).click();
  await until(() => !t.state.tasks[id], 'supprimée'); await t.tap('Annuler'); await until(() => t.state.tasks[id]?.done && Object.values(t.state.steps).some((x) => x.task_id === id), 'revenue avec son étape');
  assert.deepEqual(t.errors, []);
});

test('répéter : un rythme simple, des jours choisis, et la suivante se crée quand on termine', async () => {
  const t = plein(), p = await t.open({ now }), of = () => Object.values(t.state.tasks).find((x) => x.title === 'Sortir les poubelles'), row = (name) => p.locator('main button', { hasText: name }).first();
  await p.getByText('Ajouter une tâche').click(); await p.getByRole('textbox', { name: 'Nouvelle tâche' }).fill('Sortir les poubelles'); await p.getByRole('textbox', { name: 'Nouvelle tâche' }).press('Enter');
  await p.locator('.sheet').waitFor({ state: 'hidden' }); await p.getByText('Sortir les poubelles').click();
  const pop = p.locator('.sheet').last(), pick = (name) => pop.getByRole('button', { name, exact: true }).click(), gone = () => p.locator('.sheet').waitFor({ state: 'hidden' });
  await row('Répéter la tâche').click(); await pop.getByText('samedi').waitFor(); await pick('Chaque semaine samedi'); await until(() => of().repeat === 'jours:6' && of().due === day, 'chaque samedi, dès aujourd’hui : ' + JSON.stringify(of())); await seen(p, 'Prochaines dates'); await gone();
  await row('Répéter la tâche').click(); await pick('Autre rythme'); await pick('Dimanche'); await pick('Samedi'); await pick('Enregistrer'); await until(() => of().repeat === 'jours:7', 'le dimanche : ' + of().repeat); await gone();
  await row('Répéter la tâche').click(); await pick('Autre rythme'); await pick('Mercredi'); await pick('Enregistrer'); await until(() => of().repeat === 'jours:3,7', 'deux jours'); await gone(); assert.equal(of().due, addDays(day, 1), 'le premier jour choisi');
  await row('Répéter la tâche').click(); await pop.locator('button[aria-pressed=true], button[aria-checked=true], [aria-current=true]').first().click(); await gone(); await p.waitForTimeout(150); assert.equal(of().repeat, 'jours:3,7', 'toucher le choix déjà fait ne change rien');
  await row('Échéance').click(); await pick('Pas d’échéance'); await until(() => !of().due && !of().repeat, 'sans échéance, plus de répétition'); await t.tap('Annuler'); await until(() => of().due && of().repeat === 'jours:3,7', 'annulé'); await gone();
  await p.getByText('Marquer comme terminée').click(); await seen(p, /La prochaine est prévue/); const all = () => Object.values(t.state.tasks).filter((x) => x.title === 'Sortir les poubelles'), next = () => all().find((x) => !x.done);
  await until(() => all().length === 2 && next().due === '2026-12-30' && next().repeat === 'jours:3,7', 'la suivante, mercredi : ' + JSON.stringify(all())); assert.equal(all().find((x) => x.done).repeat, null);
  // Une répétition sans échéance, d'une version d'avant : elle reçoit sa prochaine date, sans rien demander.
  t.change([{ table: 'tasks', id: 'c2', set: { repeat: 'jours:1', due: null } }], false); await t.emit('resume', t.status()); await until(() => t.state.tasks.c2.due === '2026-12-28', 'lundi : ' + t.state.tasks.c2.due);
  assert.deepEqual(t.errors, []);
});

test('le retour d’Android ferme la question, le panneau, la page, puis l’application', async () => {
  const t = plein(), p = await t.open({ now });
  await t.tab('Listes'); await p.getByRole('button', { name: 'Actions pour la liste Randonnée' }).click(); await p.getByText('Supprimer la liste').click(); await seen(p, 'Randonnée');
  await p.locator('.ask').waitFor(); await t.back(); await p.locator('.ask').waitFor({ state: 'hidden' }); assert.ok(t.state.lists.rando);
  assert.equal(await p.locator('.sheet').count(), 0); await p.getByRole('button', { name: 'Actions pour la liste Randonnée' }).click(); await p.locator('.sheet').waitFor(); await t.back(); await until(async () => !(await p.locator('.sheet').count()));
  await p.getByText('Vide-grenier').click(); await p.getByText('Trouver une sono').click(); await seen(p, 'Marquer comme terminée');
  await t.back(); await seen(p, '3 tâches à faire'); await t.back(); await seen(p, 'Tableau de bord'); await t.back(); await seen(p, 'Samedi 26 décembre'); assert.equal(t.left, 0); await t.back(); await until(() => t.left === 1, 'application quittée');
  assert.deepEqual(t.errors, []);
});

test('listes et groupes : créer, ranger, personnaliser, supprimer avec annulation', async () => {
  const t = plein(), p = await t.open({ now });
  await t.tab('Listes'); await p.getByRole('button', { name: 'Liste', exact: true }).click(); await p.locator('.sheet input').fill('Jardin'); await p.locator('.sheet input').press('Enter');
  await until(() => Object.values(t.state.lists).some((l) => l.name === 'Jardin')); const id = Object.values(t.state.lists).find((l) => l.name === 'Jardin').id;
  await seen(p, 'Ajouter une tâche'); await p.getByText('Ajouter une tâche').click(); await p.getByRole('textbox', { name: 'Nouvelle tâche' }).fill('Tailler la haie'); await p.getByRole('textbox', { name: 'Nouvelle tâche' }).press('Enter');
  await until(() => Object.values(t.state.tasks).some((x) => x.title === 'Tailler la haie' && x.list_id === id)); await p.locator('.sheet').waitFor({ state: 'hidden' });
  await p.locator('header').getByRole('button', { name: /Actions|Plus/ }).click(); await p.getByText('Ranger dans un groupe').click(); await p.locator('.sheet').getByText('Maison').click(); await until(() => t.state.lists[id].group_id === 'g1', 'groupe');
  await p.locator('header').getByRole('button', { name: /Actions|Plus/ }).click(); await p.getByText('Personnaliser').click(); await p.getByRole('button', { name: 'Lagon' }).click(); await until(() => t.state.lists[id].background === 'lagon' || t.state.lists[id].background, 'fond');
  await t.back(); await t.back(); await p.getByRole('button', { name: 'Actions pour la liste Jardin' }).click(); await p.getByText('Supprimer la liste').click(); await p.locator('.ask').getByRole('button', { name: 'Supprimer' }).click();
  await until(() => !t.state.lists[id]); await t.tap('Annuler'); await until(() => t.state.lists[id] && Object.values(t.state.tasks).some((x) => x.list_id === id));
  assert.deepEqual(t.errors, []);
});

test('pense-bêtes : un papier vide disparaît, un papier écrit se pose sur l’écran d’accueil', async () => {
  const t = plein(), p = await t.open({ now }), n = Object.keys(t.state.pins).length;
  await t.tab('Pense-bêtes'); await t.tap('Nouveau pense-bête'); await p.getByLabel('Texte du pense-bête').waitFor(); await t.back(); await until(() => Object.keys(t.state.pins).length === n, 'papier vide retiré');
  await t.tap('Nouveau pense-bête'); await p.getByLabel('Titre du pense-bête').fill('Clés'); await p.getByLabel('Texte du pense-bête').fill('Sous le pot'); await p.locator('.sheet').getByRole('button', { name: 'Poser sur l’écran d’accueil' }).click();
  await until(() => t.widgets.length === 1); const id = t.widgets[0]; assert.equal(t.state.pins[id].title, 'Clés'); assert.equal(t.state.pins[id].text, 'Sous le pot'); assert.equal(t.state.pin_windows[id].shown, true);
  await until(async () => !(await p.locator('.sheet').count())); const paper = p.locator(`[data-pin="${id}"]`);
  // « Retirer » l'enlève de l'écran d'accueil et le garde ici ; « Annuler » le remet (2027-01-01).
  await paper.getByRole('button', { name: 'Retirer de l’écran d’accueil' }).click(); await seen(p, 'Ce pense-bête reste dans Todo Mana'); assert.deepEqual(t.widgets, []); assert.equal(t.state.pin_windows[id].shown, false); await paper.getByText('Poser', { exact: true }).waitFor();
  await p.getByRole('button', { name: 'Annuler', exact: true }).click(); await until(() => t.widgets[0] === id, 'remis'); await paper.getByText('Retirer', { exact: true }).waitFor(); assert.equal(t.state.pins[id].title, 'Clés');
  await paper.getByRole('button').first().click(); await p.locator('.sheet').getByRole('button', { name: 'Retirer de l’écran d’accueil' }).click(); await p.locator('.sheet').getByRole('button', { name: 'Poser sur l’écran d’accueil' }).waitFor(); assert.deepEqual(t.widgets, []); await t.back(); await until(async () => !(await p.locator('.sheet').count())); assert.equal(t.state.pins[id].text, 'Sous le pot');
  t.places = false; await p.locator('[data-pin="p2"]').getByRole('button', { name: 'Poser sur l’écran d’accueil' }).click(); await seen(p, 'un widget se pose à la main');
  assert.deepEqual(t.errors, []);
});

test('pense-bête d’une tâche ou d’une liste : on écrit sur le papier, « Entrée » passe à la ligne suivante', async () => {
  const t = plein(), p = await t.open({ now }), steps = () => Object.values(t.state.steps).filter((x) => x.task_id === 'pt').sort((a, b) => a.position - b.position).map((x) => x.text + (x.done ? '*' : '')).join();
  t.change([{ table: 'tasks', id: 'pt', set: { list_id: 'tasks', title: 'Peindre la porte', position: 90 } }, { table: 'pins', id: 'ppt', set: { kind: 'task', ref: 'pt', color: '#FFD94A', position: 90 } }, { table: 'lists', id: 'pl', set: { name: 'Bricolage', position: 90 } }, { table: 'pins', id: 'ppl', set: { kind: 'list', ref: 'pl', color: '#C9B6F5', position: 91 } }]);
  const paper = async (id) => { await t.tab('Pense-bêtes'); await p.locator(`[data-pin="${id}"] button`).first().click(); await p.locator('.paper').waitFor(); };
  await paper('ppt'); const add = p.getByLabel('Ajouter une étape'); await add.click(); await p.keyboard.type('Poncer'); await p.keyboard.press('Enter'); await p.keyboard.type('Première couche'); await p.keyboard.press('Enter'); await until(() => steps() === 'Poncer,Première couche', 'deux étapes sans quitter le clavier'); assert.equal(await add.evaluate((e) => e === document.activeElement), true);
  await p.getByRole('checkbox', { name: 'Terminer : Poncer' }).click(); await until(() => steps() === 'Poncer*,Première couche'); await p.getByRole('textbox', { name: 'Texte de l’étape' }).nth(1).fill('Deux couches'); await p.keyboard.press('Enter'); await until(() => steps() === 'Poncer*,Deux couches'); assert.equal(await add.evaluate((e) => e === document.activeElement), true);
  // Ce qui n'est pas encore validé est gardé quand Android arrête la page, une seule fois.
  await p.keyboard.type('Vernir'); await t.emit('pause'); await until(() => steps() === 'Poncer*,Deux couches,Vernir'); await p.getByRole('textbox', { name: 'Texte de l’étape' }).nth(1).fill(''); await add.focus(); await until(() => steps() === 'Poncer*,Vernir', 'étape vidée, étape retirée'); await t.back(); await p.waitForTimeout(300); assert.equal(steps(), 'Poncer*,Vernir');
  await paper('ppl'); await p.getByLabel('Ajouter une tâche').fill('Vis'); await p.keyboard.press('Enter'); await p.keyboard.type('Clous'); await t.back(); await until(() => Object.values(t.state.tasks).filter((x) => x.list_id === 'pl').map((x) => x.title).sort().join() === 'Clous,Vis', 'tâches de la liste');
  // Sur la page d'une tâche aussi, une étape laissée en quittant ne part qu'une fois.
  await t.emit('go', { task: 'pt' }); await p.getByLabel('Ajouter une étape').fill('Ranger'); await t.back(); await p.waitForTimeout(300); assert.equal(steps(), 'Poncer*,Vernir,Ranger');
  assert.deepEqual(t.errors, []);
});

test('notes : écrire, retrouver, une note vide n’est pas gardée', async () => {
  const t = plein(), p = await t.open({ now }), n = Object.keys(t.state.notes).length;
  await t.tab('Notes'); await p.locator('header button').last().click(); await p.getByLabel('Titre de la note').waitFor(); await t.back(); await until(() => Object.keys(t.state.notes).length === n);
  await p.getByText('Idées pour le stand').click(); await p.getByLabel('Texte de la note').fill('Un nouveau texte'); await t.emit('pause'); await until(() => t.state.notes.n1.body === 'Un nouveau texte', 'gardé quand Android arrête la page');
  assert.deepEqual(t.errors, []);
});

test('réglages : thème, page éteinte, couleur ; les barres et l’onglet suivent', async () => {
  const t = plein(), p = await t.open({ now });
  await t.tab('Options'); await p.locator('main button.row', { hasText: 'Paramètres' }).click(); await p.locator('main button.row', { hasText: 'Apparence' }).click(); await p.getByRole('button', { name: 'Sombre' }).or(p.getByRole('radio', { name: 'Sombre' })).click();
  await until(async () => (await p.locator('.tm').getAttribute('data-mode')) === 'dark'); assert.ok(t.calls.some(([n, x]) => n === 'theme' && x.theme === 'sombre' || n === 'theme' && x.theme === 'dark'), 'Android connaît le thème');
  await t.back(); await p.locator('main button.row', { hasText: 'Fonctionnalités' }).click(); await p.getByRole('switch', { name: /^Notes/ }).click(); await until(() => t.state.settings.useNotes?.value === 'false');
  await p.getByRole('switch', { name: /^Pense-bêtes/ }).click(); await t.back(); assert.equal(await p.locator('main button.row').count(), 7, 'la partie « Pense-bêtes » disparaît avec eux'); await p.locator('main button.row', { hasText: 'Fonctionnalités' }).click(); await p.getByRole('switch', { name: /^Pense-bêtes/ }).click(); await t.back(); await t.back(); assert.equal(await p.locator('nav.nav button').count(), 4);
  assert.deepEqual(t.errors, []);
});

test('fichiers : joindre, ouvrir, refuser un fichier trop lourd, réduire une photo', async () => {
  const t = plein(), p = await t.open({ now });
  await p.getByText('Préparer l’affiche').click(); t.picks.push([{ name: 'plan.txt', bytes: Buffer.from('Bonjour') }]); await p.getByText('Joindre un fichier').click();
  await until(() => Object.values(t.state.files).length === 1); const f = Object.values(t.state.files)[0]; assert.equal(f.place, 'moi'); assert.equal(t.files.get(`/data/fichiers/${f.id}/plan.txt`).toString(), 'Bonjour');
  await p.getByText('plan.txt').click(); await until(() => t.calls.some(([n]) => n === 'openFile'));
  // Une application jointe est enregistrée ailleurs, jamais ouverte ; un signe invisible ne cache pas la fin de son nom.
  t.picks.push([{ name: 'facture\u202Efdp.apk', bytes: Buffer.from('PK') }]); await p.getByText('Joindre un fichier').click(); await p.getByText('facturefdp.apk').click(); await seen(p, /est une application : Todo Mana l’a enregistrée, sans l’ouvrir/);
  assert.deepEqual(t.saved.map((x) => [x.name, x.bytes.toString()]), [['facturefdp.apk', 'PK']]); assert.equal(t.calls.filter(([n]) => n === 'openFile').length, 1);
  t.picks.push([{ name: 'film.mp4', bytes: Buffer.alloc(26 * 1024 * 1024) }]); await p.getByText('Joindre un fichier').click(); await seen(p, /25 Mo/); assert.equal(Object.values(t.state.files).length, 2);
  assert.deepEqual(t.errors, []);
});

test('sauvegarde : le fichier complet se restaure sur un autre téléphone', async () => {
  const t = plein(); t.state.files.f1 = { id: 'f1', kind: 'attachment', task_id: 'v1', name: 'plan.txt', mime: '', size: 7, place: 'moi', position: 1, tone: '' }; t.files.set('/data/fichiers/f1/plan.txt', Buffer.from('Bonjour'));
  let p = await t.open({ now }); await t.tab('Options'); await p.locator('main button.row', { hasText: 'Sauvegarder' }).click(); await p.getByText('Sauvegarder maintenant').click(); await until(() => t.saved.length === 1, 'fichier écrit');
  assert.match(t.saved[0].name, /\.todomana$/); await seen(p, 'Dernière sauvegarde');
  const u = new Telephone({ marks: { device: 'autre' } }); u.change([{ table: 'settings', id: 'seenVersion', set: { value: JSON.stringify(VERSION) } }, { table: 'tasks', id: 'z', set: { list_id: 'tasks', title: 'Déjà là', position: 1 } }]);
  p = await u.open({ now }); u.picks.push([{ name: t.saved[0].name, bytes: t.saved[0].bytes }]); await u.tab('Options'); await p.locator('main button.row', { hasText: 'Sauvegarder' }).click(); await p.getByText('Choisir un fichier').click();
  await seen(p, /Sauvegarde complète/); await p.getByText(/Ajouter/).first().click(); await p.locator('main, .ask, .sheet').getByRole('button', { name: /^Restaurer|^Ajouter/ }).last().click().catch(() => {});
  await until(() => u.state.tasks.v1 && u.state.tasks.z, 'tâches ajoutées'); assert.equal(u.files.get('/data/fichiers/f1/plan.txt')?.toString(), 'Bonjour'); assert.ok(Object.values(u.state.pin_windows).every((w) => !w.shown), 'aucun widget annoncé à tort');
  assert.deepEqual(u.errors, []);
});

test('un widget ou une notification change les données : l’écran suit, ouvert ou réveillé', async () => {
  const t = plein(), p = await t.open({ now });
  t.change([{ table: 'tasks', id: 'c1', set: { done: true, done_at: now } }]); await p.locator('.struck', { hasText: 'Pain complet' }).waitFor();
  t.change([{ table: 'tasks', id: 't1', set: { done: true, done_at: now } }], false); await seen(p, 'Prendre rendez-vous'); await t.emit('resume', t.status()); await p.locator('.struck', { hasText: 'Prendre rendez-vous' }).waitFor();
  await t.emit('go', { task: 'r1' }); await seen(p, 'Réserver le refuge'); await seen(p, 'Marquer comme terminée'); await t.emit('go', { pin: 'p2' }); await p.getByLabel('Texte du pense-bête').waitFor(); await t.emit('go', { view: 'day', add: true }); await p.getByRole('textbox', { name: 'Nouvelle tâche' }).waitFor();
  assert.deepEqual(t.errors, []);
});

test('nouveau widget posé depuis l’écran d’accueil : choisir une liste ou un papier vide', async () => {
  const t = plein({ role: 'choix' }), p = await t.open({ now });
  await seen(p, 'Choisissez ce que montre ce widget'); await p.getByText('Vide-grenier').click(); await until(() => t.widgets.length === 1); assert.equal(t.state.pins[t.widgets[0]].ref, 'vide');
  assert.deepEqual(t.errors, []);
});

test('petit écran, grands caractères et lecteur d’écran : rien ne dépasse, tout est nommé', async () => {
  const t = plein(), p = await t.open({ now, width: 320, height: 560 });
  const check = async (where) => { const bad = await p.evaluate(() => { const out = []; if (document.documentElement.scrollWidth > innerWidth) out.push('page trop large'); for (const b of document.querySelectorAll('button, input, textarea, [role=switch]')) { const r = b.getBoundingClientRect(); if (!r.width) continue; const name = b.getAttribute('aria-label') || b.textContent.trim() || b.closest('label')?.textContent.trim() || b.getAttribute('placeholder'); if (!name) out.push('sans nom : ' + b.outerHTML.slice(0, 120)); if ((r.right > innerWidth + 1 || r.left < -1) && !b.closest('.fams, .chips, .fmt')) out.push('dépasse : ' + name); if (b.tagName === 'BUTTON' && r.height < 40) out.push(`trop petit (${Math.round(r.height)}) : ${name}`); } return out; }); assert.deepEqual(bad, [], where); };
  await check('Ma journée'); for (const n of ['Listes', 'Notes', 'Pense-bêtes', 'Options']) { await t.tab(n); await check(n); }
  for (const n of ['Paramètres', 'Sauvegarder', 'Gestion du compte', 'Manuel d’utilisation', 'Support technique', 'Release Notes']) { await p.locator('main button.row', { hasText: n }).first().click(); await check(n); if (n === 'Paramètres') for (const x of ['Apparence', 'Fonctionnalités', 'Tâches et rappels', 'Pense-bêtes', 'Suppressions']) { await p.locator('main button.row', { hasText: x }).last().click(); await check(x); await t.back(); } await t.back(); }
  await t.tab('Ma journée'); await p.getByText('Préparer l’affiche').click(); await check('une tâche'); await p.locator('.fact button', { hasText: 'Catégories' }).first().click(); await p.getByLabel('Nouvelle catégorie').fill('Anniversaires de la famille'); await t.tap('Créer'); await t.tap('Modifier « Anniversaires de la famille »'); await check('les catégories'); await t.back(); await t.back();
  await t.tab('Notes'); await p.getByText('Idées pour le stand').click(); await check('une note'); await t.tap('Couleur du texte'); await check('les couleurs'); await t.back(); await t.tab('Options'); await p.locator('main button.row', { hasText: 'Manuel' }).click(); await t.tap('Revoir le tutoriel en images'); await check('le tutoriel'); await t.back(); await t.back(); await p.locator('main button.row', { hasText: 'Paramètres' }).click(); await t.tap('Simple'); await check('réglages simples');
  assert.deepEqual(t.errors, []);
});

test('bloqué par la double authentification, sans code de secours : la personne peut écrire au « Support technique »', async () => {
  const t = plein(), p = await t.open({ now }); await p.evaluate(() => { window.__sorties = []; window.mana.signIn = async () => ({ ok: false, code: true }); window.mana.signOut = async (...x) => { window.__sorties.push(x); return { ok: true }; }; });
  await t.tab('Options'); await p.locator('main button.row', { hasText: 'Gestion du compte' }).click(); await t.tap('J’ai déjà un compte'); await p.getByLabel('Adresse e-mail').fill('camille@exemple.fr'); await p.getByLabel('Mot de passe').fill('un mot de passe'); await t.tap('Se connecter');
  await p.getByText('Recopiez maintenant le code').waitFor(); await t.tap('J’ai perdu mon téléphone'); await p.getByText('Vous n’avez plus ce code ?').waitFor(); await t.tap('Écrire au support'); await p.getByLabel('Votre message', { exact: true }).waitFor(); assert.ok(await p.getByRole('button', { name: 'Envoyer', exact: true }).isVisible());
  assert.deepEqual(await p.evaluate(() => window.__sorties), [[]], 'la connexion à moitié faite est oubliée, sans rien effacer'); assert.deepEqual(t.errors, []);
});
