/** Tâches au quotidien : envoyer, renommer, répéter certains jours ou sans échéance ; écrire dans la page « Pense-bêtes » et dans une note. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { addList, addTask, context, folder, launch, noteText, until, wait } from './outils.mjs';

const load = (page) => page.evaluate(() => window.mana.load()).then((s) => s.state);
const named = async (page, title) => Object.values((await load(page)).tasks).filter((t) => t.title === title);
const day = (n, from = new Date()) => { const d = new Date(from); d.setHours(12); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
const weekday = (iso) => new Date(iso + 'T12:00').getDay() || 7;

test('l’icône d’envoi ajoute la tâche et rend le clavier au champ', async () => {
  const x = await launch(), { page } = x, send = '[aria-label="Ajouter la tâche"]'; await addList(page, 'Jardin');
  assert.ok(await page.isDisabled(send)); await page.fill('#add', '   '); assert.ok(await page.isDisabled(send), 'rien à envoyer');
  await page.fill('#add', 'Tailler la haie'); const [a, b] = [await page.locator('#add').boundingBox(), await page.locator(send).boundingBox()]; assert.ok(b.x >= a.x + a.width - 1, 'à droite du champ');
  await page.click(send); await page.waitForSelector('.tt:text-is("Tailler la haie")'); assert.equal(await page.inputValue('#add'), ''); assert.equal(await page.evaluate(() => document.activeElement.id), 'add');
  await page.keyboard.type('Semer les radis'); await page.keyboard.press('Enter'); await page.waitForSelector('.tt:text-is("Semer les radis")');
  assert.deepEqual(x.errors, []); await x.stop();
});

test('renommer une tâche : double-clic, clic droit, F2, crayon ; Échap annule', async () => {
  const x = await launch(), { page } = x, box = '.task .ren'; await addList(page, 'Jardin'); await addTask(page, 'Tailer la haie');
  await page.dblclick('.tt'); await page.waitForSelector(box); assert.equal(await page.inputValue(box), 'Tailer la haie'); await page.fill(box, 'Tailler la haie'); await page.press(box, 'Enter'); await until(async () => (await named(page, 'Tailler la haie')).length === 1, 'nom changé au double-clic');
  await context(page, '.tt'); assert.deepEqual(await page.locator('.ctx [role=menuitem]').allInnerTexts(), ['Renommer', 'Ajouter à Ma journée', 'Catégories', 'Supprimer la tâche']); await page.click('.ctx button:has-text("Renommer")'); await page.fill(box, 'Autre'); await page.press(box, 'Escape'); await page.waitForSelector('.tt:text-is("Tailler la haie")'); assert.equal((await named(page, 'Autre')).length, 0);
  await page.focus('.task .t'); await page.keyboard.press('F2'); await page.fill(box, '  '); await page.press(box, 'Enter'); await page.waitForSelector('.tt:text-is("Tailler la haie")', { timeout: 2000 });
  if (!(await page.$('.det'))) await page.click('.tt'); await page.click('.det [aria-label="Renommer la tâche"]'); await page.keyboard.type('Tailler les rosiers'); await page.keyboard.press('Enter'); await until(async () => (await named(page, 'Tailler les rosiers')).length === 1, 'nom changé au crayon');
  await context(page, '.tt'); await page.click('.ctx button:has-text("Ajouter à Ma journée")'); await until(async () => (await named(page, 'Tailler les rosiers'))[0].my_day === day(0), 'dans Ma journée');
  await context(page, '.tt'); await page.click('.ctx button:has-text("Supprimer la tâche")'); if (await page.$('.ask')) await page.click('.ask button:has-text("Supprimer")'); await until(async () => !Object.keys((await load(page)).tasks).length, 'tâche supprimée'); await page.click('.toast button'); await until(async () => Object.keys((await load(page)).tasks).length === 1, 'suppression annulée');
  assert.deepEqual(x.errors, []); await x.stop();
});

test('répéter : toujours une date, un résumé avec trois dates, et la suivante au bon jour', async () => {
  const x = await launch(), { page } = x, t = async () => (await named(page, 'Arroser')).find((k) => !k.done), sum = () => page.textContent('.rep .sum'), chip = (n) => `.dlg .wk button >> nth=${n - 1}`, say = (d) => new Date(d + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }); await addList(page, 'Jardin'); await addTask(page, 'Arroser'); await page.click('.tt');
  await page.selectOption('#rep', 'semaine'); const now = weekday(day(0)); await until(async () => (await t()).repeat === 'jours:' + now, 'le jour d’aujourd’hui au départ'); assert.equal((await t()).due, day(0)); assert.equal(await page.locator('.rep .next li').count(), 3); assert.match(await sum(), /Aujourd’hui/); assert.ok((await sum()).includes(say(day(7))));
  // Tant que le détail est ouvert, le rythme se règle sur la date choisie.
  await page.click('[aria-label="Échéance : ouvrir le calendrier"]'); await page.click('.cal button:text-is("Demain")'); await until(async () => (await t()).due === day(1) && (await t()).repeat === 'jours:' + (now % 7 + 1), 'le jour suit');
  // Rouvert, une date changée ne vaut que pour cette fois.
  await page.click('[aria-label="Fermer le détail"]'); await page.click('.tt'); await page.fill('#due', day(3)); await until(async () => (await t()).due === day(3), 'déplacée'); assert.equal((await t()).repeat, `semaine;jours=${now % 7 + 1};prevu=${day(1)}`); assert.ok((await sum()).includes(say(day(8)))); await page.waitForSelector('.moved:has-text("prévue demain")');
  await page.click('text="Garder ce jour ensuite"'); await until(async () => (await t()).repeat === 'jours:' + weekday(day(3)), 'le rythme suit'); assert.equal(await page.locator('.moved').count(), 0);
  // La fenêtre : toutes les 2 semaines, deux jours, trois fois.
  await page.selectOption('#rep', 'perso'); await page.fill('.dlg [aria-label="Nombre"]', '0'); await page.waitForSelector('.dlg .sum:has-text("nombre de 1 à 99")'); assert.equal(await page.isDisabled('.dlg button:text-is("Enregistrer")'), true); await page.fill('.dlg [aria-label="Nombre"]', '2');
  const a = weekday(day(3)), b = a % 7 + 1; await page.click(chip(b)); await page.click(chip(a)); await page.click(chip(b)); assert.equal(await page.getAttribute(chip(b), 'aria-pressed'), 'true', 'un jour reste choisi'); await page.selectOption('[aria-label="Fin de la répétition"]', 'fois'); await page.fill('[aria-label="Nombre de fois"]', '2');
  assert.match(await page.textContent('.dlg .sum'), /^Toutes les 2 semaines, le [a-z]+, encore 2 fois/); assert.equal(await page.locator('.dlg .next li').count(), 2); await page.click('.dlg button:text-is("Enregistrer")'); await until(async () => (await t()).repeat === `semaine;n=2;jours=${b};fois=2` && (await t()).due === day(4), 'rythme précis'); assert.equal(await page.inputValue('#rep'), 'perso');
  // Passer cette fois ne termine rien, et ne compte pas.
  await page.click('text="Passer cette fois"'); await until(async () => (await t()).due === day(18), 'date suivante'); assert.equal((await t()).repeat, `semaine;n=2;jours=${b};fois=2`); assert.equal((await named(page, 'Arroser')).length, 1); await page.click('.toast >> text="Annuler"'); await until(async () => (await t()).due === day(4), 'annulé');
  await page.click('[aria-label="Fermer le détail"]'); await page.click('[aria-label="Terminer : Arroser"]'); await page.waitForSelector('.toast:has-text("La prochaine est prévue le")'); await until(async () => (await t())?.due === day(18), 'la suivante'); assert.equal((await t()).repeat, `semaine;n=2;jours=${b};fois=1`); await page.click('.task:not(:has(.struck)) .c >> nth=0'); await page.waitForSelector('.toast:has-text("C’était la dernière fois")'); assert.equal(await t(), undefined);
  assert.deepEqual(x.errors, []); await x.stop();
});

test('répéter : premier lundi, compté depuis la fin, date de fin, et retirer la date', async () => {
  const x = await launch(), { page } = x, t = async () => (await named(page, 'Facture'))[0], save = () => page.click('.dlg button:text-is("Enregistrer")'); await page.click('.nav .ni:has-text("Tâches")'); await addTask(page, 'Facture'); await page.click('.tt:text("Facture")'); await page.fill('#due', '2027-03-02'); await until(async () => (await t()).due === '2027-03-02', 'échéance');
  await page.selectOption('#rep', 'mois'); await page.waitForSelector('.rep .sum:has-text("Chaque mois, le 2")'); await page.click('[aria-label="Régler le rythme"]'); await page.selectOption('[aria-label="Jour du mois"]', 'n1'); await page.selectOption('[aria-label="Jour de la semaine"]', '1'); await page.waitForSelector('.dlg .sum:has-text("Chaque mois, le premier lundi")'); assert.deepEqual((await page.locator('.dlg .next li').allTextContents()).map((v) => /\d+ \S+/.exec(v)[0]), ['5 avril', '3 mai', '7 juin']); await save(); await until(async () => (await t()).due === '2027-04-05' && (await t()).repeat === 'mois;le=1,1', 'premier lundi');
  // Changer seulement la fin ne bouge pas la date.
  await page.click('[aria-label="Régler le rythme"]'); await page.selectOption('[aria-label="Fin de la répétition"]', 'date'); assert.equal(await page.isDisabled('.dlg button:text-is("Enregistrer")'), true); await page.fill('[aria-label="Date de fin"]', '2027-04-01'); await page.waitForSelector('.dlg .sum:has-text("avant la première date")'); await page.fill('[aria-label="Date de fin"]', '2027-05-10'); await save(); await until(async () => (await t()).repeat === 'mois;le=1,1;fin=2027-05-10', 'fin'); assert.equal((await t()).due, '2027-04-05'); assert.equal(await page.locator('.rep .next li').count(), 2);
  await page.click('[aria-label="Régler le rythme"]'); await page.fill('.dlg [aria-label="Nombre"]', '10'); await page.selectOption('[aria-label="Unité"]', 'jour'); await page.click('text="Du jour où je la termine"'); await page.selectOption('[aria-label="Fin de la répétition"]', ''); await save(); await page.waitForSelector('.rep .sum:has-text("10 jours après l’avoir terminée")'); await page.click('.task [aria-label="Terminer : Facture"]'); await until(async () => (await named(page, 'Facture')).some((k) => !k.done && k.due === day(10)), 'comptée depuis aujourd’hui');
  // Échap ferme la fenêtre, pas le détail. Sans date, plus de répétition ; « Annuler » rend les deux.
  await page.click('.task:not(:has(.struck)) .t'); await page.click('[aria-label="Régler le rythme"]'); await page.keyboard.press('Escape'); assert.equal(await page.locator('.dlg').count(), 0); assert.equal(await page.locator('.det').count(), 1); await page.click('[aria-label="Retirer l’échéance"]'); const last = async () => (await named(page, 'Facture')).find((k) => !k.done); await until(async () => !(await last()).due && !(await last()).repeat, 'plus de répétition'); await page.click('.toast:has-text("ne se répète plus") >> text="Annuler"'); await until(async () => (await last()).repeat === 'jour;n=10;fini' && (await last()).due === day(10), 'les deux reviennent');
  assert.deepEqual(x.errors, []); await x.stop();
});

test('une tâche répétée d’avant, sans échéance, garde son rythme et reçoit une date', async () => {
  const dir = folder(); let x = await launch(dir), { page } = x; await addTask(page, 'Arroser'); await addTask(page, 'Revue'); const id = async (n) => (await named(page, n))[0].id, b = day(2);
  await page.evaluate(([a, c, at]) => window.mana.apply([{ table: 'steps', id: 'e1', set: { task_id: c, text: 'Lire', done: true, position: 1 } }, { table: 'tasks', id: a, set: { repeat: 'jours:' + at[0] } }, { table: 'tasks', id: c, set: { repeat: 'jour', done: true, done_at: at[1] } }]), [await id('Arroser'), await id('Revue'), [weekday(b), new Date(day(-1) + 'T12:00').toISOString()]]); await wait(300); await x.stop();
  x = await launch(dir); page = x.page; await until(async () => (await named(page, 'Arroser'))[0].due === b, 'une date'); assert.equal((await named(page, 'Arroser'))[0].repeat, 'jours:' + weekday(b)); await until(async () => { const t = (await named(page, 'Revue'))[0]; return !t.done && t.due === day(0); }, 'terminée hier, revenue aujourd’hui'); const s = await load(page); assert.ok(Object.values(s.steps).every((e) => !e.done)); assert.equal(Object.keys(s.tasks).length, 2);
  assert.deepEqual(x.errors, []); await x.stop();
});

test('plusieurs tâches : Ctrl et Maj + clic, clic droit sur toutes, touche Suppr', async () => {
  const x = await launch(), { page } = x, k = page.keyboard, row = (n) => `.task:has-text("${n}")`, ctrl = (n) => page.click(row(n) + ' .t', { modifiers: ['Control'] }), many = async () => (await page.locator('.task.many .tt').allTextContents()).sort().join(), one = async (n) => (await named(page, n))[0], menu = (n, item) => page.click(row(n), { button: 'right' }).then(() => page.click(`.ctx >> text="${item}"`));
  await addList(page, 'Jardin'); for (const n of ['Un', 'Deux', 'Trois', 'Quatre', 'Cinq']) await addTask(page, n); await until(async () => (await page.locator('.task').count()) === 5, 'cinq tâches');
  const order = await page.locator('.task .tt').allTextContents(); await page.click(row('Un') + ' .t'); await page.waitForSelector('.det'); await ctrl('Trois'); assert.equal(await many(), 'Trois,Un', 'la tâche ouverte compte'); assert.equal(await page.locator('.det').count(), 0); assert.equal(await page.locator('.ctx, .toast, .dlg').count(), 0, 'rien d’autre ne s’affiche');
  await ctrl('Trois'); assert.equal(await many(), 'Un'); await k.press('Escape'); assert.equal(await many(), ''); await ctrl(order[1]); await page.click(row(order[3]) + ' .t', { modifiers: ['Shift'] }); assert.equal(await many(), order.slice(1, 4).sort().join());
  // Le clic droit vaut pour toutes. Sur une autre tâche, il ne concerne qu'elle.
  await k.press('Escape'); await ctrl('Un'); await ctrl('Deux'); await page.click(row('Un'), { button: 'right' }); await page.waitForSelector('.ctx .name >> text="2 tâches"'); await page.click('.ctx [aria-label="Criticité : Haute"]'); await until(async () => (await one('Un')).level === 'haute' && (await one('Deux')).level === 'haute', 'criticité'); assert.equal((await one('Trois')).level, null); assert.equal(await many(), 'Deux,Un');
  await menu('Un', 'Échéance'); await page.fill('.dlg [aria-label="Échéance"]', '2027-03-01'); await page.click('.dlg >> text="Appliquer"'); await until(async () => (await one('Un')).due === '2027-03-01' && (await one('Deux')).due === '2027-03-01', 'échéance');
  await menu('Deux', 'Catégories'); await page.fill('[aria-label="Nouvelle catégorie"]', 'Mairie'); await k.press('Enter'); await page.click('.dlg >> text="Terminé"'); await until(async () => (await one('Un')).categories && (await one('Un')).categories === (await one('Deux')).categories, 'catégorie'); await ctrl('Trois'); await menu('Trois', 'Catégories'); await page.waitForSelector('.catl [aria-checked=mixed]:has-text("sur 2")'); await page.click('.catl [role=checkbox]'); assert.equal(await page.getAttribute('.catl [role=checkbox]', 'aria-checked'), 'true'); await page.click('.catl [role=checkbox]'); await until(async () => !(await one('Un')).categories && !(await one('Trois')).categories, 'retirée des trois'); await page.click('.dlg >> text="Terminé"');
  await menu('Un', 'Ajouter à Ma journée'); await until(async () => (await one('Trois')).my_day === day(0), 'Ma journée'); await page.click(row('Quatre'), { button: 'right' }); await page.waitForSelector('.ctx .name >> text="Quatre"'); assert.equal(await many(), ''); await k.press('Escape');
  await ctrl('Un'); await ctrl('Deux'); await menu('Un', 'Déplacer vers une liste'); await page.click('.pickl >> text="Tâches"'); await until(async () => (await page.locator('.task').count()) === 3, 'déplacées'); await page.click('.toast >> text="Annuler"'); await until(async () => (await page.locator('.task').count()) === 5, 'revenues');
  await ctrl('Un'); await ctrl('Deux'); await menu('Un', 'Terminer'); await until(async () => (await one('Un')).done && (await one('Deux')).done, 'terminées'); await page.click('.toast >> text="Annuler"'); await until(async () => !(await one('Un')).done && !(await one('Deux')).done, 'rouvertes');
  await page.click(row('Un') + ' .t'); await ctrl('Deux'); await ctrl('Trois'); await k.press('Delete'); await page.waitForSelector('.ask >> text="Supprimer ces tâches ?"'); await page.click('.ask .btn.red'); await until(async () => (await page.locator('.task').count()) === 2, 'supprimées'); await page.click('.toast:has-text("3 tâches supprimées") >> text="Annuler"'); await until(async () => (await page.locator('.task').count()) === 5, 'toutes revenues'); assert.equal((await one('Un')).level, 'haute');
  // Dans la case à écrire, Suppr efface une lettre et rien d'autre.
  await ctrl('Un'); await page.fill('#add', 'ab'); await k.press('Home'); await k.press('Delete'); assert.equal(await page.inputValue('#add'), 'b'); assert.equal(await page.locator('.ask').count(), 0); await page.click(row('Cinq') + ' .t'); assert.equal(await many(), ''); await page.waitForSelector('.det');
  assert.deepEqual(x.errors, []); await x.stop();
});

test('plusieurs étapes : cocher ou supprimer ensemble', async () => {
  const x = await launch(), { page } = x, k = page.keyboard, step = (n) => page.locator('.step textarea').nth(n), ctrl = (n) => step(n).click({ modifiers: ['Control'] }), all = async () => Object.values((await load(page)).steps).sort((a, b) => a.position - b.position).map((e) => (e.done ? 'x' : '') + e.text).join(); await addTask(page, 'Valise'); await page.click('.tt:text("Valise")');
  for (const n of ['un', 'deux', 'trois', 'quatre']) { await page.fill('[aria-label="Nouvelle étape"]', n); await k.press('Enter'); } await step(3).waitFor(); await ctrl(0); await ctrl(2); assert.equal(await page.locator('.step.many').count(), 2); assert.equal(await page.evaluate(() => document.activeElement.tagName), 'BODY');
  await step(2).click({ button: 'right' }); await page.waitForSelector('.ctx .name >> text="2 étapes"'); await page.click('.ctx >> text="Cocher"'); await until(async () => (await all()) === 'xun,deux,xtrois,quatre', 'cochées'); await step(0).click({ button: 'right' }); await page.click('.ctx >> text="Décocher"'); await until(async () => (await all()) === 'un,deux,trois,quatre', 'décochées');
  await k.press('Escape'); assert.equal(await page.locator('.step.many').count(), 0); assert.equal(await page.locator('.det').count(), 1); await ctrl(1); await step(3).click({ modifiers: ['Shift'] }); assert.equal(await page.locator('.step.many').count(), 3); await k.press('Delete'); await until(async () => (await all()) === 'un', 'supprimées'); await page.click('.toast:has-text("3 étapes supprimées") >> text="Annuler"'); await until(async () => (await all()) === 'un,deux,trois,quatre', 'revenues');
  // Écrire dans une étape met fin au choix.
  await ctrl(0); await step(1).click(); assert.equal(await page.locator('.step.many').count(), 0); await k.press('End'); await k.type('!'); await k.press('Enter'); await until(async () => (await all()) === 'un,deux!,trois,quatre', 'écrite'); assert.deepEqual(x.errors, []); await x.stop();
});

test('page « Pense-bêtes » : texte, note, liste et tâche s’écrivent sur place', async () => {
  const x = await launch(), { page } = x, paper = (n) => page.locator('.pc').nth(n); await addList(page, 'Courses'); await addTask(page, 'Pain'); await page.click('[data-tip="Afficher le pense-bête de cette liste"]');
  await page.click('.tt'); await page.click('text="Épingler en pense-bête"'); await page.click('nav .ni:has-text("Notes")'); await page.click('[aria-label="Nouvelle note"]'); await page.waitForFunction(() => document.activeElement.getAttribute('aria-label') === 'Titre de la note');
  await page.keyboard.type('Confiture'); await page.keyboard.press('Enter'); await page.keyboard.type('Mangues'); assert.equal(await page.inputValue('[aria-label="Titre de la note"]'), 'Confiture'); assert.equal(await noteText(page), 'Mangues', 'Entrée passe au texte'); await page.click('text="Épingler en pense-bête"');
  await page.click('nav .ni:has-text("Pense-bêtes")'); await page.click('[aria-label="Nouveau pense-bête"]'); await until(async () => (await page.locator('.pc').count()) === 4, 'quatre papiers');
  const list = paper(0); await list.locator('input[aria-label="Ajouter une tâche"]').fill('Lait'); await page.keyboard.press('Enter'); await until(async () => (await named(page, 'Lait')).length === 1, 'tâche ajoutée'); assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Ajouter une tâche');
  const line = list.locator('textarea').first(); await line.fill('Pain complet'); await line.press('Enter'); await until(async () => (await named(page, 'Pain complet')).length === 1, 'tâche renommée'); await line.fill(''); await line.blur(); assert.equal(await line.inputValue(), 'Pain complet', 'une tâche ne perd pas son nom');
  await list.locator('[aria-label="Terminer : Lait"]').click(); await until(async () => (await named(page, 'Lait'))[0].done, 'tâche cochée');
  await paper(1).locator('input[aria-label="Ajouter une étape"]').fill('Au levain'); await page.keyboard.press('Enter'); const step = paper(1).locator('textarea[aria-label="Texte de l’étape"]'); await step.waitFor(); await step.fill('Bien cuit'); await step.press('Enter'); await until(async () => Object.values((await load(page)).steps)[0]?.text === 'Bien cuit', 'étape changée'); await step.fill(''); await step.blur(); await until(async () => !Object.keys((await load(page)).steps).length, 'étape vidée, étape retirée');
  await paper(2).locator('textarea').fill('Mangues et citron'); await paper(2).locator('.pt').fill('Confiture de mangue'); await until(async () => { const [n] = Object.values((await load(page)).notes); return n.title === 'Confiture de mangue' && n.body === 'Mangues et citron'; }, 'note changée');
  await paper(3).locator('textarea').fill('Appeler Sami'); const free = await until(async () => { for (const w of x.pins()) if (await w.locator('textarea').count() && (await w.inputValue('textarea')) === 'Appeler Sami') return w; }, 'le papier du bureau suit'); await free.fill('textarea', 'Appeler Sami demain'); await until(async () => (await paper(3).locator('textarea').inputValue()) === 'Appeler Sami demain', 'et la page suit le bureau');
  assert.deepEqual(x.errors, []); await x.stop();
});

const shown = (page, sel = '.task .tt') => page.locator(sel).allInnerTexts().then((x) => x.join());
/** Glisser une ligne au-dessus (haut) ou au-dessous (bas) d'une autre. */
const slide = async (page, from, to, low) => { const b = await page.locator(to).boundingBox(); await page.dragAndDrop(from, to, { targetPosition: { x: 80, y: low ? b.height - 5 : 5 } }); };
const line = (t) => `.task:has(.tt:text-is("${t}"))`;

test('glisser une tâche change seulement son ordre', async () => {
  const x = await launch(), { page } = x; await addList(page, 'Jardin'); for (const t of ['Un', 'Deux', 'Trois', 'Quatre']) await addTask(page, t);
  await until(async () => (await shown(page)).split(',').length === 4, 'quatre tâches'); const first = await shown(page), [a, b, c, d] = first.split(','), before = await load(page);
  await slide(page, line(d), line(a), false); await until(async () => (await shown(page)) === [d, a, b, c].join(), 'en premier');
  await slide(page, line(d), line(b), true); await until(async () => (await shown(page)) === [a, b, d, c].join(), 'sous la deuxième');
  await slide(page, line(a), line(c), true); await until(async () => (await shown(page)) === [b, d, c, a].join(), 'en dernier');
  assert.equal(await page.locator('.det').count(), 0, 'glisser n’ouvre pas la tâche'); assert.equal(await page.locator('.above,.below,.lifted').count(), 0);
  // Au clavier : Alt et les flèches.
  await page.focus(line(a) + ' .t'); await page.keyboard.press('Alt+ArrowUp'); await until(async () => (await shown(page)) === [b, d, a, c].join(), 'Alt + flèche');
  const after = await load(page); for (const t of Object.values(before.tasks)) assert.deepEqual({ ...after.tasks[t.id], position: 0, updated_at: '' }, { ...t, position: 0, updated_at: '' });
  // Lâchée dans le champ d'ajout, la ligne n'y écrit rien.
  await page.dragAndDrop(line(b), '#add'); assert.equal(await page.inputValue('#add'), ''); assert.equal(await shown(page), [b, d, a, c].join());
  // Une tâche importante reste avant les autres, une tâche terminée ne se glisse pas.
  await page.click(`[aria-label="Marquer comme importante : ${c}"]`); await until(async () => (await shown(page)) === [c, b, d, a].join(), 'importante en premier');
  await slide(page, line(c), line(a), true); await page.waitForTimeout(100); assert.equal(await shown(page), [c, b, d, a].join());
  await page.click(`[aria-label="Terminer : ${b}"]`); await page.waitForSelector('.gt:has-text("Terminées")'); assert.equal(await page.getAttribute(line(b), 'draggable'), null); assert.equal(await page.getAttribute(line(a), 'draggable'), 'true');
  assert.deepEqual(x.errors, []); await x.stop();
});

test('glisser une étape par sa poignée, ou avec les flèches', async () => {
  const x = await launch(), { page } = x, steps = () => page.locator('.det .step textarea').evaluateAll((e) => e.map((t) => t.value).join()); await addList(page, 'Jardin'); await addTask(page, 'Potager'); await page.click('.tt');
  const add = async (t) => { await page.fill('[aria-label="Nouvelle étape"]', t); await page.press('[aria-label="Nouvelle étape"]', 'Enter'); };
  await add('Bêcher'); await until(async () => (await steps()) === 'Bêcher', 'une étape'); assert.equal(await page.locator('.step .grip').count(), 0, 'seule, rien à déplacer');
  await add('Semer'); await add('Arroser'); await until(async () => (await steps()) === 'Bêcher,Semer,Arroser', 'trois étapes');
  const step = (n) => `.det .step >> nth=${n}`; await slide(page, step(2) + ' >> .grip', step(0), false); await until(async () => (await steps()) === 'Arroser,Bêcher,Semer', 'glissée en premier');
  await page.focus('[aria-label="Déplacer « Arroser », flèches du clavier"]'); await page.keyboard.press('ArrowDown'); await until(async () => (await steps()) === 'Bêcher,Arroser,Semer', 'une ligne plus bas'); await page.keyboard.press('ArrowDown'); await until(async () => (await steps()) === 'Bêcher,Semer,Arroser', 'encore, sans reprendre la poignée');
  assert.deepEqual(x.errors, []); await x.stop();
});

test('une note montre le nombre de caractères pendant la saisie', async () => {
  const x = await launch(), { page } = x, n = () => page.locator('.ne .count').innerText().then((t) => t.replace(/\s/g, ' ')); await page.click('.nav .ni:has-text("Notes")'); await page.click('[aria-label="Nouvelle note"]');
  assert.equal(await n(), '0 caractère'); await page.click('[aria-label="Texte de la note"]'); await page.keyboard.type('Été'); await until(async () => (await n()) === '3 caractères', 'trois'); await page.keyboard.press('Enter'); await page.keyboard.type('ok 1'); await until(async () => (await n()) === '7 caractères', 'sans le retour');
  assert.deepEqual(x.errors, []); await x.stop();
});
