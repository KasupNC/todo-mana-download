/** 0.4.5.4 : l'éditeur d'une note, sa fenêtre à part, ses fichiers joints ; catégories et criticité. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { addTask, context, launch, until, wait } from './outils.mjs';

const TEXT = '[aria-label="Texte de la note"]', load = (p) => p.evaluate(async () => (await window.mana.load()).state);
const note = async (p) => Object.values((await load(p)).notes)[0], rich = async (p) => { const n = await note(p); return n.rich ? JSON.parse(n.rich) : null; };
const newNote = async (page, title) => { await page.click('.nav .ni:has-text("Notes")'); await page.click('[aria-label="Nouvelle note"]'); await page.keyboard.type(title); await page.keyboard.press('Enter'); };
const tool = (p, name) => p.click(`.fmt [aria-label="${name}"]`), body = (p, t) => until(async () => (await note(p)).body === t, `texte « ${t} »`);
const paste = (p, data) => p.evaluate(([sel, d]) => { const t = new DataTransfer(); for (const [k, v] of Object.entries(d)) t.setData(k, v); document.querySelector(sel).dispatchEvent(new ClipboardEvent('paste', { clipboardData: t, bubbles: true, cancelable: true })); }, [TEXT, data]);
const windowOf = (x) => until(() => x.app.windows().find((w) => !w.isClosed() && w.url().includes('role=note')), 'fenêtre de la note');

test('éditeur : mise en forme gardée, texte seul à côté, annuler, et le pense-bête ne la perd pas', async () => {
  const x = await launch(), { page, dir } = x, k = page.keyboard; await newNote(page, 'Recette');
  assert.equal(await page.locator('.text.void').count(), 1); await k.type('Simple'); await body(page, 'Simple'); assert.equal((await note(page)).rich, ''); assert.equal(await page.locator('.text.void').count(), 0);
  await k.press('Enter'); await tool(page, 'Gras'); await k.type('gras'); await k.press('Control+b'); await k.type(' puis '); await tool(page, 'Surlignage'); await page.click('.ctx >> text="Vert"'); await k.type('vu'); await tool(page, 'Surlignage'); await page.click('.ctx >> text="Aucun"');
  await k.press('Enter'); await k.type('- un'); await k.press('Enter'); await k.type('deux'); await k.press('Enter'); await k.press('Enter'); await k.type('fin'); await body(page, 'Simple\ngras puis vu\n• un\n• deux\nfin');
  assert.deepEqual(await rich(page), [{ k: 'p', r: [['Simple']] }, { k: 'p', r: [['gras', { b: 1 }], [' puis '], ['vu', { h: 'vert' }]] }, { k: 'ul', r: [['un']] }, { k: 'ul', r: [['deux']] }, { k: 'p', r: [['fin']] }]);
  assert.match(await page.textContent('.count'), /^27 caractères$/);
  // Le pense-bête ne montre que le texte. Une ligne ajoutée là-bas laisse le reste en forme.
  await page.click('text="Épingler en pense-bête"'); const pin = await until(() => x.pins()[0], 'pense-bête'), box = pin.locator('textarea'); await until(async () => (await box.inputValue()).startsWith('Simple'), 'texte du pense-bête');
  await box.press('Control+End'); await box.press('Enter'); await box.pressSequentially('ajout'); await body(page, 'Simple\ngras puis vu\n• un\n• deux\nfin\najout'); assert.equal(await page.textContent(TEXT + ' strong'), 'gras'); assert.equal(await page.locator(TEXT + ' li').count(), 2); assert.equal(await page.textContent(TEXT + ' > p:last-child'), 'ajout');
  // Annuler du clic droit passe par l'historique de l'éditeur.
  await wait(600); await page.click(TEXT + ' >> text="fin"'); await k.press('End'); await k.type('ale'); await until(async () => (await note(page)).body.includes('finale'), 'finale'); await page.click(TEXT + ' >> text="finale"', { button: 'right' }); await page.click('.ctx.edit >> text="Annuler"'); await until(async () => !(await note(page)).body.includes('finale'), 'annulé'); assert.match((await note(page)).body, /fin\najout$/);
  await page.click(TEXT + ' >> text="Simple"'); await page.selectOption('.fmt select', 'h1'); await until(async () => (await rich(page))[0].k === 'h1', 'titre');
  assert.deepEqual(x.errors, []); await x.stop();
  const y = await launch(dir); await y.page.click('.nav .ni:has-text("Notes")'); assert.equal(await y.page.textContent(TEXT + ' h1'), 'Simple'); assert.equal(await y.page.textContent(TEXT + ' mark'), 'vu'); assert.deepEqual(y.errors, []); await y.stop();
});

test('éditeur : coller garde les lignes vides, et une page Internet n’apporte ni couleur ni programme', async () => {
  const x = await launch(), { page } = x; await newNote(page, 'Collé');
  await paste(page, { 'text/plain': 'un\r\n\r\ndeux\r\n• trois' }); await body(page, 'un\n\ndeux\n• trois');
  await page.fill(TEXT, ''); await body(page, '');
  await paste(page, { 'text/html': '<h1>Titre</h1><p><b>gras</b> <span style="color:red">rouge</span> <a href="javascript:alert(1)">piège</a> <a href="https://exemple.fr/a">lien</a></p><ul><li>un<ul><li>dessous</li></ul></li></ul><img src="https://exemple.fr/x.png" onerror="alert(1)"><script>alert(1)</script><table><tr><td>case</td></tr></table>', 'text/plain': 'x' });
  const r = await until(async () => { const l = await rich(page); return l?.length > 3 && l; }, 'collé'); assert.deepEqual(r[0], { k: 'h1', r: [['Titre']] }); assert.deepEqual(r[1], { k: 'p', r: [['gras', { b: 1 }], [' rouge piège '], ['lien', { a: 'https://exemple.fr/a' }]] });
  const all = r.map((l) => l.k + ' ' + l.r.map((t) => t[0]).join('')); assert.ok(all.includes('ul un') && all.some((t) => t.endsWith('dessous')) && all.some((t) => t.endsWith('case')), all.join(' | ')); assert.equal(await page.locator(TEXT + ' :is(img:not(.ProseMirror-separator), script, table)').count(), 0);
  // Le programme caché dans l'image a été refusé : c'est le seul message attendu.
  assert.deepEqual(x.errors.filter((e) => !/^Executing inline event handler violates/.test(e)), []); await x.stop();
});

test('listes : Retour arrière ramène à la ligne précédente, et Suppr y ramène la suivante', async () => {
  const x = await launch(), { page } = x, k = page.keyboard, at = async (text) => { await page.click(TEXT + ` >> text="${text}"`); await k.press('Home'); }; await newNote(page, 'Courses');
  for (const [name, one, two] of [['Liste à puces', '• ', '• '], ['Liste numérotée', '1. ', '2. ']]) {
    await page.fill(TEXT, ''); await body(page, ''); await k.type('avant'); await k.press('Enter'); await tool(page, name); await k.type('pain'); await k.press('Enter'); await k.type('lait'); await k.press('Enter'); await k.press('Enter'); await k.type('fin'); await body(page, `avant\n${one}pain\n${two}lait\nfin`);
    // Le curseur reste entre les deux textes réunis.
    await at('lait'); await k.press('Backspace'); await body(page, `avant\n${one}painlait\nfin`); await k.type(' et '); await body(page, `avant\n${one}pain et lait\nfin`);
    await at('fin'); await k.press('Backspace'); await body(page, `avant\n${one}pain et laitfin`);
    // La première ligne sort de la liste, puis rejoint le paragraphe du dessus.
    await at('pain et laitfin'); await k.press('Backspace'); await body(page, 'avant\npain et laitfin'); await k.press('Backspace'); await body(page, 'avantpain et laitfin');
    // Une ligne vide disparaît, et Suppr à la fin d'une ligne ramène la suivante.
    await k.press('End'); await k.press('Enter'); await tool(page, name); await k.type('un'); await k.press('Enter'); await k.type('deux'); await k.press('Enter'); await k.press('Backspace'); await k.type('!'); await body(page, `avantpain et laitfin\n${one}un\n${two}deux!`);
    await at('un'); await k.press('End'); await k.press('Delete'); await body(page, `avantpain et laitfin\n${one}undeux!`); await at('avantpain et laitfin'); await k.press('End'); await k.press('Delete'); await body(page, 'avantpain et laitfinundeux!');
  }
  await k.press('Control+z'); await until(async () => (await note(page)).body.endsWith('1. undeux!'), 'annulé'); assert.deepEqual(x.errors, []); await x.stop();
});

test('HTML : éteint d’avance, relu et enregistré, sans programme ni balise coupée', async () => {
  const x = await launch(), { page } = x, k = page.keyboard, CODE = '[aria-label="Note en HTML"]', button = '.fmt [aria-label="Modifier en HTML"]', type = (v) => page.fill(CODE, v); await newNote(page, 'Code');
  assert.equal(await page.locator(CODE).count(), 0); assert.equal(await page.getAttribute(button, 'aria-pressed'), 'false'); await k.press('Control+b'); await k.type('gras'); await k.press('Control+b'); await k.type(' a < b  &'); await k.press('Enter'); await k.press('Enter'); await tool(page, 'Liste à puces'); await k.type('un'); await k.press('Enter'); await k.type('deux'); await body(page, 'gras a < b  &\n\n• un\n• deux'); const before = await note(page);
  await page.click(button); assert.equal(await page.inputValue(CODE), '<p><strong>gras</strong> a &lt; b  &amp;</p>\n<p></p>\n<ul>\n  <li>un</li>\n  <li>deux</li>\n</ul>'); assert.equal(await page.isVisible(TEXT), false); assert.equal(await page.isDisabled('.fmt [aria-label="Gras"]'), true);
  // Ajouter puis retirer un espace ne change rien à la note.
  await page.press(CODE, 'Control+End'); await k.type(' '); await wait(150); assert.deepEqual([(await note(page)).body, (await note(page)).rich], [before.body, before.rich]);
  await type('<h1>Titre</h1>\n<p>\n  <em>un</em>\n  <a href="https://exemple.fr/a">lien</a> <span data-ink="rouge">rouge</span>\n</p>\n<ol><li>a</li><li>b</li></ol>'); await body(page, 'Titre\nun lien rouge\n1. a\n2. b'); assert.deepEqual((await rich(page))[1], { k: 'p', r: [['un', { i: 1 }], [' '], ['lien', { a: 'https://exemple.fr/a' }], [' '], ['rouge', { c: 'rouge' }]] });
  // Rien de ce qui agit n'entre dans la note.
  await type('<p onclick="alert(1)">Bon<script>window.bad = 1</script><img src="x" onerror="window.bad = 1"> <a href="javascript:alert(1)">piège</a></p><iframe src="https://exemple.fr"></iframe><style>p{color:red}</style>'); await body(page, 'Bon piège'); assert.equal((await note(page)).rich, ''); assert.equal(await page.evaluate(() => window.bad), undefined);
  // Une balise en cours d'écriture ne coupe pas la note.
  await type('<p>Bon <b>vu</p>\n<p>suite</p>'); await page.waitForSelector('.htmlbar >> text=/<b> doit être fermée avant <.p>/'); await type('<p>Bon <a href="https</p>\n<p>suite</p>'); await page.waitForSelector('.htmlbar >> text=/<a> n’est pas terminée/'); await wait(100); assert.equal((await note(page)).body, 'Bon piège');
  await page.click(button); await page.click('.ask >> text="Annuler"'); await type('<p>Bon <b>vu</b></p>\n<p>suite</p>'); await body(page, 'Bon vu\nsuite'); await page.click(button); assert.equal(await page.locator(CODE).count(), 0); assert.equal(await page.textContent(TEXT + ' strong'), 'vu'); await page.click(TEXT + ' >> text="suite"'); await k.press('End'); await k.type('!'); await body(page, 'Bon vu\nsuite!');
  // En passant à une autre note, le HTML se referme.
  await page.click(button); await page.click('[aria-label="Nouvelle note"]'); await until(async () => !await page.locator(CODE).count(), 'éditeur simple'); assert.deepEqual(x.errors.filter((e) => !/^Executing inline event handler violates/.test(e)), []); await x.stop();
});

test('lien : adresse vérifiée, ouverte hors de l’application, modifiée puis retirée', async () => {
  const x = await launch(), { page } = x, k = page.keyboard; await x.app.evaluate(({ shell }) => { globalThis.gone = []; shell.openExternal = async (u) => { globalThis.gone.push(u); }; }); const gone = () => x.app.evaluate(() => globalThis.gone);
  await newNote(page, 'Liens'); await k.press('Control+k'); await page.fill('#lkurl', 'javascript:alert(1)'); await k.press('Enter'); await page.waitForSelector('#lkbad'); await page.fill('#lkurl', 'exemple.fr'); await page.fill('#lktext', 'Le site'); await k.press('Enter');
  await body(page, 'Le site '); assert.deepEqual((await rich(page))[0].r[0], ['Le site', { a: 'https://exemple.fr/' }]);
  await page.click(TEXT + ' a'); await page.click('.lkbar >> text="Ouvrir"'); await page.click(TEXT + ' a', { modifiers: ['Control'] }); await until(async () => (await gone()).length === 2, 'deux ouvertures'); assert.deepEqual(await gone(), ['https://exemple.fr/', 'https://exemple.fr/']);
  await page.evaluate(() => { for (const u of ['file:///c:/windows', 'ms-settings:', 'javascript:1', 3]) window.mana.openLink(u); }); await wait(150); assert.equal((await gone()).length, 2);
  await page.click('.lkbar >> text="Modifier"'); assert.equal(await page.inputValue('#lkurl'), 'https://exemple.fr/'); await page.fill('#lkurl', 'camille@exemple.fr'); await k.press('Enter'); await until(async () => (await rich(page))[0].r[0][1].a === 'mailto:camille@exemple.fr', 'adresse e-mail');
  await page.click(TEXT + ' a'); await page.click('.lkbar >> text="Retirer"'); await until(async () => (await note(page)).rich === '', 'sans lien'); assert.equal((await note(page)).body, 'Le site ');
  // Une adresse tapée devient un lien toute seule.
  await k.press('Control+End'); await k.type('www.exemple.fr '); await until(async () => (await rich(page))?.[0].r.some((t) => t[1]?.a?.includes('www.exemple.fr')), 'lien automatique');
  assert.deepEqual(x.errors, []); await x.stop();
});

test('une note dans sa propre fenêtre : les deux se suivent, elle reste ouverte sans la principale, et se ferme avec la note', async () => {
  const x = await launch(), { page } = x; await page.evaluate(() => window.mana.apply([{ table: 'settings', id: 'keepOpen', set: { value: 'false' } }])); await newNote(page, 'Voyage'); await page.keyboard.type('Billets'); await page.click('[aria-label="Ouvrir dans une nouvelle fenêtre"]');
  const w = await windowOf(x); await w.waitForSelector(TEXT + ' >> text="Billets"'); await until(async () => (await w.title()) === 'Voyage', 'titre de la fenêtre'); assert.equal(await w.locator('[aria-label="Ouvrir dans une nouvelle fenêtre"]').count(), 0);
  // On écrit là-bas pendant que le curseur attend ici, au milieu d'un mot : il ne bouge pas.
  await page.click(TEXT + ' p', { position: { x: 22, y: 12 } }); await w.click(TEXT); await w.keyboard.press('Control+End'); await w.keyboard.press('Enter'); await w.keyboard.press('Control+b'); await w.keyboard.type('Passeport'); await page.waitForSelector(TEXT + ' strong >> text="Passeport"');
  await page.keyboard.type('X'); await until(async () => /^B\w*X\w*ts\nPasseport$/.test((await note(page)).body), 'X au milieu du mot'); await until(async () => /X.*ts/.test(await w.textContent(TEXT + ' p')), 'X dans l’autre fenêtre'); await w.fill('[aria-label="Titre de la note"]', 'Valise'); await until(async () => (await w.title()) === 'Valise', 'nouveau titre');
  // Rouvrir montre la même fenêtre.
  await page.evaluate(async () => { const n = Object.keys((await window.mana.load()).state.notes)[0]; window.mana.openNote(n); window.mana.openNote('rien'); }); await wait(200); assert.equal(x.app.windows().filter((v) => v.url().includes('role=note')).length, 1);
  // Sans icône près de l'horloge, fermer la principale garderait la note ouverte ; la fermer ensuite quitte.
  const main = await x.app.browserWindow(page); await main.evaluate((b) => b.close()); await wait(300); assert.equal(await main.evaluate((b) => b.isVisible()), false); assert.equal(await w.textContent(TEXT + ' strong'), 'Passeport');
  await w.evaluate(() => window.mana.openMain('notes')); await until(() => main.evaluate((b) => b.isVisible()), 'fenêtre principale revenue');
  await page.click('.nl', { button: 'right' }); await page.click('.ctx >> text="Supprimer la note"'); await page.click('.ask >> text="Supprimer"').catch(() => {}); await until(() => w.isClosed(), 'fenêtre fermée avec la note');
  await page.click('.toast >> text="Annuler"'); await page.waitForSelector(TEXT + ' strong >> text="Passeport"'); assert.deepEqual(x.errors, []); await x.stop();
});

test('fichiers joints à une note : gardés après un redémarrage, retirés avec elle', async () => {
  const x = await launch(), { page, dir } = x, src = path.join(dir, 'plan.pdf'), big = path.join(dir, 'film.mp4'); fs.writeFileSync(src, 'plan'); fs.writeFileSync(big, ''); fs.truncateSync(big, 26 * 1024 * 1024);
  await x.app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: p }); }, [src, big]); await newNote(page, 'Travaux'); await tool(page, 'Joindre un fichier'); await page.waitForSelector('.file >> text="plan.pdf"');
  assert.match(await page.textContent('.heavy'), /film\.mp4 pèse 26 Mo\..*25 Mo par fichier/); const f = Object.values((await load(page)).files)[0]; assert.equal(f.kind, 'note'); assert.ok(f.place); await page.click('.heavy >> text="Fermer"'); await page.click('.file', { button: 'right' }); assert.equal(await page.locator('.ctx >> text="Retirer de la note"').count(), 1); await page.keyboard.press('Escape'); await x.stop();
  const y = await launch(dir); assert.equal(Object.values((await load(y.page)).files).length, 1); await y.page.click('.nav .ni:has-text("Notes")'); await y.page.waitForSelector('.file >> text="plan.pdf"'); await y.page.click('.ne .foot >> text="Supprimer"'); await y.page.click('.ask >> text="Supprimer"').catch(() => {}); await until(async () => !Object.keys((await load(y.page)).files).length, 'fichier retiré'); await y.page.click('.toast >> text="Annuler"'); await y.page.waitForSelector('.file >> text="plan.pdf"'); assert.deepEqual(y.errors, []); await y.stop();
});

test('catégories et criticité : clic droit et détail d’une tâche, clic droit seulement pour une étape', async () => {
  const x = await launch(), { page } = x, k = page.keyboard, task = async (t) => Object.values((await load(page)).tasks).find((v) => v.title === t); await page.click('.nav .ni:has-text("Tâches")'); await addTask(page, 'Affiches'); await addTask(page, 'Salle');
  await context(page, '.task:has-text("Affiches")'); await page.click('.ctx [aria-label="Criticité : Haute"]'); await page.waitForSelector('.task:has-text("Affiches") .lv.haute >> text="Haute"');
  await context(page, '.task:has-text("Affiches")'); assert.equal(await page.getAttribute('.ctx [aria-label="Criticité : Haute"]', 'aria-checked'), 'true'); await page.click('.ctx >> text="Catégories"'); await page.fill('[aria-label="Nouvelle catégorie"]', 'Mairie'); await k.press('Enter'); await page.fill('[aria-label="Nouvelle catégorie"]', 'mairie'); assert.equal(await page.locator('.dlg .btn:text-is("Choisir")').count(), 1); await k.press('Enter'); assert.equal(Object.keys((await load(page)).categories).length, 1);
  await page.click('[aria-label="Modifier « Mairie »"]'); await page.fill('[aria-label="Nom de la catégorie"]', 'Ville'); await page.click('[aria-label="Couleur de la catégorie"] .sw >> nth=6'); await page.click('.dlg >> text="Terminé"'); await page.waitForSelector('.task:has-text("Affiches") .cat >> text="Ville"'); assert.equal(Object.values((await load(page)).categories)[0].color, '#2F6FDE');
  await page.click('.task:has-text("Salle") .t'); await page.selectOption('.det label:has-text("Criticité") select', 'basse'); assert.equal((await task('Salle')).level, 'basse'); await page.click('.det .catr button'); await page.click('.catl [role=checkbox]'); await page.click('.dlg >> text="Terminé"'); await page.waitForSelector('.det .catr .cat >> text="Ville"');
  await page.fill('[aria-label="Nouvelle étape"]', 'Visiter'); await k.press('Enter'); assert.equal(await page.locator('.det .step :is(button, a)[aria-label*="atégorie"]').count(), 0); await page.click('[aria-label="Texte de l’étape"]', { button: 'right' }); await page.click('.ctx >> text="Catégories"'); await page.click('.catl [role=checkbox]'); await page.click('.dlg >> text="Terminé"'); await page.waitForSelector('.step .cat >> text="Ville"');
  // Un mot sélectionné garde Couper et Copier.
  await page.dblclick('[aria-label="Texte de l’étape"]'); await page.click('[aria-label="Texte de l’étape"]', { button: 'right', position: { x: 12, y: 12 } }); await page.waitForSelector('.ctx.edit >> text="Couper"'); await k.press('Escape');
  await page.fill('#find', 'ville'); await until(async () => (await page.locator('.task').count()) === 2, 'recherche par catégorie'); await page.fill('#find', '');
  await context(page, '.task:has-text("Affiches")'); await page.click('.ctx >> text="Catégories"'); await page.click('[aria-label="Modifier « Ville »"]'); await page.click('text="Supprimer cette catégorie"'); assert.match(await page.textContent('[role=alertdialog]'), /3 tâches ou étapes/); await page.click('[role=alertdialog] .btn.red'); await until(async () => (await task('Salle')).categories === '', 'retirée partout'); await page.click('.dlg >> text="Terminé"'); await page.click('.toast >> text="Annuler"'); await page.waitForSelector('.task:has-text("Affiches") .cat >> text="Ville"'); assert.ok(Object.values((await load(page)).steps)[0].categories);
  assert.deepEqual(x.errors, []); await x.stop();
});
