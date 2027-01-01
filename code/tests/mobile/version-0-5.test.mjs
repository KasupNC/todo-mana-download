/** Les nouveautés de Windows jusqu'à la 0.5, et les mises à jour de la version publique : calendrier, début et fin, plusieurs tâches, langue, note en HTML, captcha du Support technique. */
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { addDays } from '../../src/coeur/dates.ts';
import { sorted } from '../../src/coeur/schema.ts';
import { exemples, start, stop, Telephone, VERSION } from './outils.mjs';

// Samedi 26 décembre 2026, 15:00 à Nouméa.
const now = '2026-12-26T04:00:00.000Z', day = '2026-12-26';
const plein = (x = {}) => new Telephone({ state: exemples(day, addDays(day, 1), addDays(day, 6), addDays(day, -1)), marks: { device: 'moi' }, ...x });
const until = async (f, why = 'attendu') => { for (let i = 0; i < 80; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 25)); } assert.fail(why); };
const sheet = (p) => p.locator('.sheet').last(), gone = (p) => p.locator('.sheet').waitFor({ state: 'hidden' }), pick = (p, name) => sheet(p).getByRole('button', { name, exact: true }).click();
const row = (p, name) => p.locator('.fact button', { hasText: name }).first(), settings = async (t, p, part) => { await t.tab('Options'); await p.locator('main button.row', { hasText: 'Paramètres' }).click(); if (part) await p.locator('main button.row', { hasText: part }).click(); };
before(start); after(stop);

test('début, durée et fin d’une tâche, liés à l’échéance', async () => {
  const t = plein(), p = await t.open({ now }), v = () => t.state.tasks.c2; await t.tab('Listes'); await p.getByText('Courses').first().click(); await p.getByText('Citrons').click();
  await row(p, 'Début et fin').click(); await until(() => v().start_at && v().end_at, 'proposés'); await row(p, 'Début').click(); await sheet(p).getByLabel('Jour').fill('2026-12-28'); await sheet(p).getByLabel('Heure').fill('09:30'); await pick(p, 'Enregistrer');
  await until(() => v().start_at === '2026-12-28T09:30' && v().due === '2026-12-28', 'début : ' + JSON.stringify(v())); await gone(p); await row(p, 'Durée').click(); await sheet(p).getByRole('button', { name: /^1 heure 30/ }).click(); await until(() => v().end_at === '2026-12-28T11:00', 'durée : ' + v().end_at); await gone(p);
  await row(p, 'Fin').click(); await sheet(p).getByLabel('Heure').fill('08:00'); await sheet(p).getByText('La fin est avant le début.').waitFor(); assert.ok(await sheet(p).getByRole('button', { name: 'Enregistrer' }).isDisabled()); await sheet(p).getByLabel('Heure').fill('12:15'); await pick(p, 'Enregistrer'); await until(() => v().end_at === '2026-12-28T12:15', 'fin');
  await gone(p); await t.tap('Retirer le début et la fin'); await until(() => !v().start_at && !v().end_at); assert.equal(v().due, '2026-12-28', 'l’échéance reste');
  assert.deepEqual(t.errors, []);
});

test('calendrier : jour, semaine et mois, ajouter à une heure, déplacer avec le doigt', async () => {
  const t = plein(); Object.assign(t.state.tasks.c2, { start_at: day + 'T14:00', end_at: day + 'T15:00', due: day }); const p = await t.open({ now }), block = p.locator('.ev', { hasText: 'Citrons' });
  await t.tab('Listes'); await p.locator('main').getByText('Calendrier', { exact: true }).click(); await block.waitFor(); assert.match(await p.locator('h1.per').textContent(), /Samedi 26 décembre/); await p.locator('.nowl').waitFor();
  const b = await block.boundingBox(), c = await block.locator('.t').boundingBox(); await t.finger(block.locator('.t'), [[c.x + 120, c.y + c.height / 2 + 62]], { hold: 520 }); await until(() => t.state.tasks.c2.start_at === day + 'T15:00', 'déplacée d’une heure : ' + t.state.tasks.c2.start_at); assert.equal(t.state.tasks.c2.end_at, day + 'T16:00'); await p.waitForTimeout(400); await t.tap('Annuler'); await until(() => t.state.tasks.c2.start_at === day + 'T14:00', 'annulé');
  // Toucher un vide propose cette heure ; glisser change de jour.
  const free = await p.locator('.hours').boundingBox(); await p.touchscreen.tap(free.x + 200, b.y + 200); await p.getByRole('textbox', { name: 'Nouvelle tâche' }).fill('Appeler Nora'); await p.getByRole('textbox', { name: 'Nouvelle tâche' }).press('Enter'); const made = () => Object.values(t.state.tasks).find((x) => x.title === 'Appeler Nora');
  await until(() => made()?.start_at?.startsWith(day + 'T17:'), 'à l’heure touchée : ' + made()?.start_at); await gone(p); await t.finger([330, 500], [[90, 505]]); await until(async () => /Dimanche 27/.test(await p.locator('h1.per').textContent()), 'jour suivant'); await p.getByText('Réserver le refuge').waitFor();
  await t.tap('Semaine'); await p.getByRole('region', { name: 'Samedi 26 décembre' }).getByText('Citrons').waitFor(); assert.equal(await p.locator('.agenda').count(), 7);
  await t.tap('Mois'); await p.getByRole('button', { name: /^Samedi 26 décembre, \d+ tâches$/ }).click(); await p.locator('.agenda').getByText('Citrons').click(); await p.getByText('Marquer comme terminée').waitFor(); await t.back(); await p.locator('.mon').waitFor();
  await t.tap('Revenir à aujourd’hui'); await p.getByRole('checkbox', { name: 'Terminer : Citrons' }).click(); await until(() => t.state.tasks.c2.done);
  // Sans le Calendrier, son entrée disparaît.
  await t.back(); await settings(t, p, 'Fonctionnalités'); await p.getByRole('switch', { name: /^Calendrier/ }).click(); await until(() => t.state.settings.useCalendar?.value === 'false'); await t.back(); await t.back(); await t.tab('Listes'); await p.getByText('Courses').first().waitFor(); assert.equal(await p.locator('main').getByText('Calendrier', { exact: true }).count(), 0);
  assert.deepEqual(t.errors, []);
});

test('plusieurs tâches à la fois : choisir, dater, ranger, terminer, supprimer, et annuler d’un coup', async () => {
  const t = plein(), p = await t.open({ now }), of = (f) => ['c1', 'c2', 'c3'].map((id) => t.state.tasks[id] && f(t.state.tasks[id])).join(), line = (id) => p.locator(`[data-task=${id}] .t`);
  await t.tab('Listes'); await p.getByText('Courses').first().click(); const begin = async () => { await line('c1').waitFor(); await t.finger(line('c1'), [], { hold: 520 }); await sheet(p).getByText('Choisir plusieurs tâches').click(); await p.locator('.many').waitFor(); await gone(p); await line('c2').click(); await line('c3').click(); await p.getByRole('heading', { name: '3 tâches' }).waitFor(); };
  await begin(); assert.equal(await p.locator('nav.nav').count(), 0, 'la barre du bas laisse la place'); await p.locator('.many').getByText('Échéance').click(); await pick(p, 'Demain'); await until(() => of((x) => x.due) === [1, 1, 1].map((n) => addDays(day, n)).join(), 'échéances'); await p.locator('.toast').getByText('Annuler').click(); await until(() => of((x) => x.due ?? '-') === '-,-,-', 'annulées ensemble');
  await p.locator('.many').getByText('Plus').click(); await sheet(p).getByText('Criticité').click(); await sheet(p).getByText('Haute').click(); await until(() => of((x) => x.level) === 'haute,haute,haute'); await gone(p);
  await p.locator('.many').getByText('Déplacer').click(); await sheet(p).getByText('Appartement').click(); await until(() => of((x) => x.list_id) === 'appart,appart,appart', 'déplacées'); await p.locator('nav.nav').waitFor(); await p.locator('.toast').getByText('Annuler').click(); await until(() => of((x) => x.list_id) === 'courses,courses,courses');
  await begin(); await t.back(); await p.locator('.many').waitFor({ state: 'hidden' }); await line('c1').waitFor(); // « Retour » quitte le mode, pas la page
  await begin(); await p.locator('.many').getByText('Plus').click(); await sheet(p).getByText('Supprimer 3 tâches').click(); await p.locator('.ask').getByRole('button', { name: 'Supprimer', exact: true }).click(); await until(() => !t.state.tasks.c1 && !t.state.tasks.c2 && !t.state.tasks.c3, 'supprimées'); await p.locator('.toast').getByText('Annuler').click(); await until(() => t.state.tasks.c1 && t.state.tasks.c3, 'revenues');
  await begin(); await p.locator('.many').getByText('Terminer').click(); await until(() => of((x) => x.done) === 'true,true,true'); assert.equal(sorted(t.state.tasks).filter((x) => x.list_id === 'courses' && !x.done).length, 0);
  assert.deepEqual(t.errors, []);
});

/** Des données sans un mot de français, pour que tout ce qui en reste vienne de l'application. */
const neutres = () => { const s = exemples(day, addDays(day, 1), addDays(day, 6), addDays(day, -1)); let n = 0; for (const rows of Object.values(s)) for (const r of Object.values(rows)) for (const k of ['title', 'name', 'text', 'body', 'note']) if (r[k]) r[k] = 'ZZ' + ++n; s.settings.name.value = '"ZZ"'; Object.assign(s.tasks.c2, { start_at: day + 'T14:00', end_at: day + 'T15:30', due: day, my_day: day, level: 'haute', repeat: 'n=2;u=semaine;j=6' }); return s; };
const FRENCH = { en: /[àâçèéêëîïôœùûÀÇÈÉÊÔ«»]|’(?!s\b|t\b|re\b|ll\b|ve\b|d\b|\s|$)|(?<!\p{L})(le|la|les|des|une|un|et|ou|du|de|dans|sur|avec|pour|vos|votre|vous|est|pas|jour|semaine|mois|heure|aucun|aucune|tâche|tâches|liste|note vide)(?!\p{L})/iu, es: /[àâçèêëîïôœùûÀÇÈÊÔ“”]|’|(?<!\p{L})(le|des|une|et|du|dans|sur|avec|pour|vos|votre|vous|est|pas|jour|semaine|mois|heure|aucun|aucune|tâche|liste|notes?)(?!\p{L})/iu };
/** Tout ce qui se lit ou s'entend à l'écran. */
const words = (p) => p.evaluate(() => { const out = []; for (const e of document.querySelectorAll('.tm *')) { if (e.closest('[lang]') && e.closest('[lang]') !== document.documentElement) continue; for (const a of ['aria-label', 'placeholder', 'alt', 'title', 'aria-valuetext']) if (e.getAttribute(a)) out.push(e.getAttribute(a)); for (const c of e.childNodes) if (c.nodeType === 3 && c.nodeValue.trim()) out.push(c.nodeValue.trim()); } return out; });
test('à propos de Kasup : en dernier dans Paramètres, avec le lien du site', async () => {
  const t = publique([]), p = await t.open({ now }); await settings(t, p, 'À propos de Kasup'); const rows = p.locator('main button.row');
  await p.getByText('Kasup.nc est une petite équipe de Nouvelle-Calédonie.').waitFor(); await p.getByText('et vos données restent chez vous').waitFor(); await p.getByText('Merci, du fond du cœur').waitFor(); await t.tap('Découvrir le site'); await until(() => t.calls.some(([n, x]) => n === 'openUrl' && x.url === 'https://todomana.kasup.nc/'), 'site');
  await t.back(); assert.match(await rows.last().innerText(), /^À propos de Kasup/); await p.getByRole('button', { name: 'Simple', exact: true }).click(); await p.getByText('Afficher toutes les options').waitFor(); assert.deepEqual(await p.locator('main .bloc > h2').allInnerTexts(), ['Apparence', 'Langues', 'Rappels', 'Mises à jour', 'À propos de Kasup'], 'l’ordre de Windows'); await p.getByText('Merci, du fond du cœur').waitFor(); assert.deepEqual(t.errors, []);
});
test('langue : anglais et espagnol dans tout l’écran, Android en est averti', async () => {
  const t = plein(), p = await t.open({ now }); // « Langues » a sa propre page, aussi en « Simple » (2027-01-01).
  await settings(t, p, 'Apparence'); assert.equal(await p.locator('main .lng').count(), 0); await t.back(); const line = p.locator('main button.row', { hasText: 'Langues' }); assert.match(await line.innerText(), /Français$/); await p.getByRole('button', { name: 'Simple', exact: true }).click(); await p.getByText('Afficher toutes les options').waitFor(); assert.equal(await line.count(), 0); assert.equal(await p.locator('main .lng').count(), 3); await p.getByRole('button', { name: 'Expert', exact: true }).click(); await line.click();
  assert.equal(await p.locator('header h1, header h2').first().innerText(), 'Langues'); assert.deepEqual(await p.locator('main .lng').allInnerTexts(), ['Français', 'English', 'Español']); assert.equal(await p.locator('main .lng svg').count(), 4); assert.equal(await p.locator('main .lng[aria-pressed=true]').innerText(), 'Français');
  await t.tap('English'); await until(() => t.lang === 'en', 'demandé à Android'); assert.deepEqual(t.errors, []);
  // Android refait la page : on retrouve « Langues », dans la nouvelle langue, une seule fois.
  const url = new URL(p.url()); url.search = '?lang=en-US'; await p.goto(url.href); await p.locator('main .lng[aria-pressed=true]', { hasText: 'English' }).waitFor(); await t.back(); await p.getByText('Settings', { exact: true }).first().waitFor(); await p.reload(); await p.getByText('My Day', { exact: true }).first().waitFor(); assert.equal(await p.locator('main .lng').count(), 0);
  // Dans « Simple », on revient à la même hauteur de la page.
  await p.locator('nav.nav button').nth(4).click(); await p.locator('main button.row', { hasText: 'Settings' }).click(); await p.getByRole('button', { name: 'Simple', exact: true }).click(); await p.locator('main').evaluate((e) => { e.scrollTop = 260; }); await p.waitForTimeout(150); const y = await p.locator('main').evaluate((e) => e.scrollTop); assert.ok(y > 100, 'plus bas que l’écran'); await p.locator('main .lng').nth(2).click(); await until(() => t.lang === 'es'); url.search = '?lang=es-ES'; await p.goto(url.href); await p.locator('main .lng[aria-pressed=true]', { hasText: 'Español' }).waitFor(); assert.ok(Math.abs((await p.locator('main').evaluate((e) => e.scrollTop)) - y) < 60, 'même hauteur'); assert.deepEqual(t.errors, []);
  for (const [lang, tabs] of [['en-US', ['My Day', 'Lists', 'Notes', 'Sticky notes', 'Options']], ['es-ES', ['Mi día', 'Listas', 'Notas', 'Adhesivas', 'Opciones']]]) {
    const u = plein({ state: neutres() }), l = lang.slice(0, 2), found = new Set(); u.fail = false; const q = await u.open({ now, lang }); assert.deepEqual(await q.locator('nav.nav button').allTextContents(), tabs); assert.equal(await q.locator('html').getAttribute('lang'), l);
    const look = async (where) => { await q.waitForTimeout(60); for (const w of await words(q)) if (FRENCH[l].test(w)) found.add(`${where} : ${w}`); }, tab = (i) => q.locator('nav.nav button').nth(i).click(), shut = async () => { await u.back(); await q.locator('.sheet').waitFor({ state: 'hidden' }); };
    await look('jour'); await tab(1); await look('listes');
    for (const i of [0, 1, 2, 3, 4, 5, 6]) { await q.locator('main .li > button:first-child').nth(i).click(); await look('liste ' + i); if (i === 3) for (const v of [1, 2]) { await q.locator('.calbar .seg button').nth(v).click(); await look('calendrier ' + v); } await u.back(); await q.locator('nav.nav button').nth(1).waitFor(); }
    // Une tâche, avec chacun de ses panneaux, puis son menu.
    await tab(0); await q.locator('[data-task=c2] .t').click(); await look('tâche'); const facts = q.locator('main .fact > button:first-child'); for (let i = 0; i < (await facts.count()); i++) { await facts.nth(i).click(); await q.locator('.sheet').waitFor({ timeout: 1500 }).then(async () => { await look('tâche, panneau ' + i); await shut(); }, () => {}); }
    await u.back(); await u.finger(q.locator('[data-task=c1] .t'), [], { hold: 520 }); await q.locator('.sheet').waitFor(); await look('menu d’une tâche'); await shut();
    await tab(2); await look('notes'); await q.locator('main .note').first().click(); await look('note'); await u.back(); await q.locator('main button.ib, header button').last().click(); await q.locator('.nt.void').waitFor(); const hint = await q.locator('.nt.void').evaluate((e) => getComputedStyle(e, '::before').content); if (FRENCH[l].test(hint)) found.add('note vide : ' + hint); await u.back(); await tab(3); await look('pense-bêtes'); await q.locator('main .pin button').first().click(); await look('pense-bête'); await u.back(); await tab(4); await look('options');
    const rows = q.locator('main button.row'), n = await rows.count(); for (let i = 0; i < n; i++) { await rows.nth(i).click(); await look('options ' + i); if (i !== 1) { const all = q.locator('main .chap button[aria-expanded]'); for (let k = 0, m = await all.count(); k < m; k++) { await all.nth(k).click(); await look('manuel ' + k); } } else for (let k = 0; k < 8; k++) { await rows.nth(k).click(); await look('paramètres ' + k); await u.back(); await q.waitForTimeout(80); } await u.back(); await q.locator('nav.nav').waitFor(); }
    assert.deepEqual([...found], []); assert.deepEqual(u.errors, []);
    // Sur un petit écran, les noms de la barre du bas et les boutons gardent leur place.
    const small = await u.open({ now, lang, width: 320, height: 560 }), wide = async (where) => assert.deepEqual(await small.evaluate(() => { const out = document.documentElement.scrollWidth > innerWidth ? ['page trop large'] : []; for (const b of document.querySelectorAll('nav.nav button, .many button, .btn, .seg button')) if (b.scrollWidth > b.clientWidth + 1) out.push(b.textContent); return out; }), [], `${lang}, ${where}`);
    for (let i = 0; i < 5; i++) { await small.locator('nav.nav button').nth(i).click(); await wide('page ' + i); } const list = small.locator('main button.row'); for (let i = 0; i < n; i++) { await list.nth(i).click(); await wide('options ' + i); await u.back(); await small.locator('nav.nav').waitFor(); }
    await small.locator('nav.nav button').first().click(); await u.finger(small.locator('[data-task=c1] .t'), [], { hold: 520 }); await small.locator('.menu button').filter({ hasText: /several|varias/ }).click(); await small.locator('.many').waitFor(); await wide('plusieurs tâches'); assert.deepEqual(u.errors, []);
  }
});

test('note en HTML : écrite, relue, et une balise ouverte garde la dernière version', async () => {
  const t = plein(), p = await t.open({ now }), code = p.getByLabel('Note en HTML'), n = () => t.state.notes.n1; await t.tab('Notes'); await p.getByText('Idées pour le stand').click(); await p.getByLabel('Texte de la note').click(); await t.tap('Modifier en HTML'); assert.match(await code.inputValue(), /Une table à prix unique/);
  await code.fill('<h1>Stand</h1><p>Une <b>grande</b> table</p><ul><li>Monnaie</li></ul><script>alert(1)</script>'); await until(() => /Une grande table/.test(n().body), 'enregistrée : ' + n().body); assert.ok(!n().body.includes('alert') && n().rich.includes('h1'));
  await code.fill('<p>Une <b>petite'); await p.getByText('La note garde sa dernière version entière.').waitFor(); await t.tap('Revenir à l’éditeur'); await p.locator('.ask').getByText('Quitter le HTML ?').waitFor(); await p.locator('.ask').getByRole('button', { name: 'Quitter', exact: true }).click();
  await p.getByLabel('Texte de la note').locator('strong', { hasText: 'grande' }).waitFor(); assert.equal(await p.getByLabel('Texte de la note').locator('li').count(), 1);
  // « Retour » pose la même question : sinon, une note neuve dont le HTML n'est pas fini serait effacée avec son texte.
  await t.back(); await t.tap('Nouvelle note'); await t.tap('Modifier en HTML'); await code.fill('<p>Recette'); await p.getByText('La note garde sa dernière version entière.').waitFor(); await t.back(); await p.locator('.ask').getByText('Quitter le HTML ?').waitFor(); await t.back(); await p.locator('.ask').waitFor({ state: 'hidden' }); assert.equal(await code.inputValue(), '<p>Recette');
  await code.fill('<p>Recette</p>'); const mine = () => Object.values(t.state.notes).filter((x) => x.body === 'Recette').length; await until(() => mine() === 1, 'enregistrée'); await t.back(); await p.getByText('Recette').waitFor(); assert.equal(await p.locator('.ask').count(), 0);
  assert.deepEqual(t.errors, []);
});

test('réglage du son : il ouvre celui d’Android ; sans clé, la version d’essai ne cherche pas de mise à jour', async () => {
  const t = plein(), p = await t.open({ now }); await settings(t, p, 'Tâches et rappels'); await p.locator('main button.row', { hasText: 'Son des rappels' }).click(); await until(() => t.settings === 'son');
  await t.back(); await p.locator('main button.row', { hasText: 'Mises à jour' }).click(); await p.getByText('GitHub demande une clé pour le lire.').waitFor(); assert.ok(!t.calls.some(([n]) => n === 'updates'), 'sans clé, rien n’est demandé à GitHub');
  assert.deepEqual(t.errors, []);
});

const place = (v) => `https://github.com/KasupNC/todo-mana-download/releases/download/android-v${v}/Todo-Mana.apk`, sum = 'ab'.repeat(32);
const release = (v, items, x = {}) => ({ tag_name: 'android-v' + v, prerelease: true, draft: false, published_at: '2027-01-08T02:00:00Z', body: `**Français** :\n- ${items.join('\n- ')}\n\n**English**:\n- ${items.map((i) => 'EN ' + i).join('\n- ')}\n`, assets: [{ name: 'Todo-Mana.apk', size: 9_500_000, digest: 'sha256:' + sum, browser_download_url: place(v) }], ...x });
const publique = (list, x = {}) => plein({ trial: false, version: '0.5', releases: { status: 200, body: JSON.stringify(list) }, ...x });
/** Une version d'essai déposée dans le dépôt privé, comme Kotlin la rend. */
const depose = (v, code, ref = 0) => ({ ref, file: { version: v, code, size: 8_600_000, sha256: sum, notes: { fr: [{ version: v, date: '2027-01-08', parts: [{ title: 'Nouveautés', items: ['La Corbeille'] }] }], en: [], es: [] } } });
test('version d’essai : la clé GitHub collée une fois, puis les mises à jour comme dans la version publique', async () => {
  const t = plein({ version: '0.5.1.5', code: 5105001, releases: { status: 401, body: '{}' } }); t.state.settings.seenVersion.value = '"0.5.1.5"'; const p = await t.open({ now }), key = p.getByLabel('Clé GitHub'), good = 'github_pat_' + 'a1B2'.repeat(12), asked = () => t.calls.filter(([n]) => n === 'updates').length;
  await settings(t, p, 'Mises à jour'); await p.getByText('« depot-prive »').first().waitFor(); assert.equal(await p.getByRole('button', { name: 'Rechercher une mise à jour', exact: true }).count(), 0);
  await t.tap('Créer la clé sur GitHub'); await until(() => t.url?.startsWith('https://github.com/settings/personal-access-tokens/new?')); assert.equal(new URL(t.url).searchParams.get('contents'), 'read');
  await key.fill('ghp_' + 'x'.repeat(36)); await t.tap('Enregistrer la clé'); await p.getByText('Cette clé ouvre tous vos dépôts.').waitFor(); await key.fill('bonjour'); await t.tap('Enregistrer la clé'); await p.getByText('Ce texte n’est pas une clé GitHub.').waitFor(); assert.ok(!t.key && asked() === 0);
  t.locked = true; await key.fill(good); await t.tap('Enregistrer la clé'); await p.getByText('Ce téléphone n’a pas pu chiffrer la clé.').waitFor(); t.locked = false;
  // Refusée par GitHub, puis sans accès au dépôt, puis la bonne.
  await key.fill(` ${good}\n`); await t.tap('Enregistrer la clé'); await p.getByText('GitHub refuse votre clé').waitFor(); assert.equal(t.key, good); assert.equal(await p.locator('main').innerText().then((x) => x.includes('github_pat_a')), false);
  t.releases = { status: 404, body: '{}' }; await t.tap('Rechercher une mise à jour'); await p.getByText('Votre clé ne permet pas de lire ce dépôt').waitFor();
  t.releases = { status: 200, body: JSON.stringify([depose('0.5.1.5', 5105001)]) }; await t.tap('Rechercher une mise à jour'); await p.getByText('Vous avez la dernière version.').waitFor();
  t.releases = { status: 200, body: JSON.stringify([depose('0.5.1.5', 5105001), depose('0.5.1.6', 5106001, 1)]) }; await t.tap('Rechercher une mise à jour'); await p.getByText('Todo Mana 0.5.1.6 est disponible', { exact: true }).waitFor();
  await t.tap('Voir les nouveautés'); await p.getByText('La Corbeille', { exact: true }).waitFor(); await t.back();
  // Un essai plus récent a remplacé le fichier entre-temps : c'est lui qui se télécharge.
  t.releases = { status: 200, body: JSON.stringify([depose('0.5.1.7', 5107002)]) }; await p.getByRole('button', { name: /^Télécharger et installer/ }).click(); await until(() => t.calls.some(([n]) => n === 'installUpdate'));
  assert.deepEqual(t.calls.find(([n]) => n === 'downloadUpdate')[1], { url: '', ref: 0, size: 8_600_000, sha256: sum }); await p.getByText('Todo Mana 0.5.1.7 est disponible', { exact: true }).waitFor();
  // À la réouverture, la clé est toujours là ; retirée, plus rien n'est demandé.
  t.releases = { status: 401, body: '' }; t.state.settings.updateChecked = { value: '""' }; const r = await t.again(); await r.waitForTimeout(3600); await settings(t, r, 'Mises à jour'); await r.getByText('GitHub refuse votre clé').waitFor();
  await t.tap('Retirer la clé'); await r.getByText('GitHub demande une clé pour le lire.').waitFor(); assert.equal(t.key, ''); const n = asked(); await t.emit('resume', t.status()); await r.waitForTimeout(300); assert.equal(asked(), n); assert.deepEqual(t.errors, []);
});
test('mise à jour publique : trouvée une fois par jour, annoncée une fois, téléchargée puis installée', async () => {
  const t = publique([{ tag_name: 'v0.6', body: '- Windows', assets: [] }, release('0.5.1', ['Une correction'])], { state: Object.assign(exemples(day, addDays(day, 1), addDays(day, 6), addDays(day, -1))) }); t.state.settings.seenVersion.value = '"0.5"'; const p = await t.open({ now }), asked = () => t.calls.filter(([n]) => n === 'updates').length;
  await p.locator('.toast').getByText(/0\.5\.1/).waitFor({ timeout: 8000 }); assert.equal(asked(), 1); await p.locator('nav.nav em').waitFor(); await until(() => t.state.settings.updateChecked);
  await t.emit('resume', t.status()); await p.waitForTimeout(200); assert.equal(asked(), 1, 'pas deux fois le même jour');
  // Android a fermé l'application avant la mise à jour : elle n'est pas oubliée jusqu'au lendemain, ni annoncée deux fois.
  const r = await t.again(); await r.locator('nav.nav em').waitFor({ timeout: 8000 }); assert.equal(asked(), 2); assert.equal(await r.locator('.toast').count(), 0);
  await settings(t, p, 'Mises à jour'); await p.getByText('Todo Mana 0.5.1 est disponible', { exact: true }).waitFor(); await t.tap('Voir les nouveautés'); await p.getByText('Une correction').waitFor(); assert.equal(await p.getByText('EN Une correction').count(), 0); await t.back();
  let end; t.fetched = () => new Promise((r) => { end = r; }); await p.getByRole('button', { name: /^Télécharger et installer/ }).click(); await until(() => end); await t.emit('update', { percent: 42 }); await p.getByText('Téléchargement : 42 %').waitFor(); assert.deepEqual(t.calls.find(([n]) => n === 'downloadUpdate')[1], { url: place('0.5.1'), size: 9_500_000, sha256: sum });
  end({ why: '' }); await until(() => t.calls.some(([n]) => n === 'installUpdate'), 'installation demandée'); await t.emit('update', { why: 'annulee' }); await t.tap('Installer maintenant'); await until(() => t.calls.filter(([n]) => n === 'installUpdate').length === 2);
  assert.deepEqual(t.errors, []);
  // Au retour, sur la nouvelle version, l'annonce ne revient pas.
  const q = await t.again(); await q.waitForTimeout(3300); assert.equal(await q.locator('.toast').count(), 0); assert.deepEqual(t.errors, []);
});
test('mises à jour : le rythme choisi, une fois par jour si rien n’est choisi', async () => {
  const ago = (h) => new Date(Date.parse(now) + 11 * 3600_000 - h * 3600_000).toISOString().slice(0, 16), at = (h, x) => { const t = publique([]); t.state.settings.updateChecked = { value: JSON.stringify(ago(h)) }; if (x) t.state.settings.updateEvery = { value: String(x) }; return t; }, asked = (t) => t.calls.filter(([n]) => n === 'updates').length;
  for (const [h, every, looks] of [[7, 0, 0], [25, 0, 1], [7, 6, 1], [25, 168, 0], [169, 168, 1]]) { const t = at(h, every), p = await t.open({ now }); await p.waitForTimeout(3400); assert.equal(asked(t), looks, `${h} h après, rythme ${every}`); assert.deepEqual(t.errors, []); }
  const t = at(1), p = await t.open({ now }); await settings(t, p, 'Mises à jour'); const every = p.locator('main button.row', { hasText: 'Rechercher une mise à jour' }); assert.match(await every.innerText(), /Tous les jours$/); await every.click(); await p.locator('.sheet').getByRole('button', { name: 'Une fois par semaine' }).click(); await until(() => t.state.settings.updateEvery?.value === '168'); await p.getByRole('radio', { name: /^Manuelle/ }).click(); await until(() => t.state.settings.updates?.value === '"manuel"'); assert.equal(await every.count(), 0); await p.getByText('Vos données restent sur ce téléphone.').waitFor(); assert.deepEqual(t.errors, []);
});
test('« Options » et « Paramètres » : les noms et l’ordre de Windows', async () => {
  const t = publique([]), p = await t.open({ now }), names = () => p.locator('main button.row b.block').allInnerTexts(); await t.tab('Options'); assert.deepEqual(await names(), ['Gestion du compte', 'Paramètres', 'Sauvegarder', 'Support technique', 'Manuel d’utilisation', 'Release Notes']);
  await settings(t, p); await p.getByRole('button', { name: 'Expert', exact: true }).click(); await p.getByText('Suppressions').waitFor(); assert.deepEqual(await names(), ['Apparence', 'Langues', 'Fonctionnalités', 'Tâches et rappels', 'Pense-bêtes', 'Suppressions', 'Mises à jour', 'À propos de Kasup']);
  // La phrase reste gardée, mais grisée, quand plus aucune question ne se pose.
  await p.locator('main button.row', { hasText: 'Suppressions' }).click(); const own = p.getByRole('switch', { name: /^Écrire ma propre phrase/ }); await own.click(); await p.getByLabel('Votre phrase de confirmation').fill('je supprime'); await until(() => t.state.settings.askText?.value === '"je supprime"');
  for (const n of ['une tâche ou une liste', 'un pense-bête', 'une note']) await p.getByRole('switch', { name: 'Demander avant de supprimer ' + n }).click(); await p.getByText('Activez une des questions au-dessus pour l’utiliser.').waitFor(); assert.equal(await own.isDisabled(), true); assert.equal(await own.getAttribute('aria-checked'), 'false'); assert.equal(await p.getByLabel('Votre phrase de confirmation').count(), 0); assert.equal(t.state.settings.ownMsg.value, 'true');
  await p.getByRole('switch', { name: 'Demander avant de supprimer une note' }).click(); await until(async () => (await own.getAttribute('aria-checked')) === 'true'); assert.equal(await p.getByLabel('Votre phrase de confirmation').inputValue(), 'je supprime'); assert.deepEqual(t.errors, []);
});
test('mise à jour publique : réseau absent, fichier refusé, recherche arrêtée, aucune nouveauté', async () => {
  const t = publique([], { fetched: { why: 'fichier' } }); let p = await t.open({ now }); await settings(t, p, 'Mises à jour'); await p.getByText('Vous avez la dernière version.').waitFor({ timeout: 8000 }); await p.getByText('Fabrication 3, du 1er janvier 2027').waitFor();
  t.releases = () => { throw new Error('réseau'); }; await t.tap('Rechercher une mise à jour'); await p.locator('main .late').waitFor(); t.releases = { status: 200, body: JSON.stringify([release('0.5.1', ['Une correction'], { assets: [{ name: 'Todo-Mana.apk', size: 1, browser_download_url: place('0.5.1') }] })]) }; await t.tap('Rechercher une mise à jour'); await p.getByText('Vous avez la dernière version.').waitFor(); // sans empreinte, elle est ignorée
  t.releases = { status: 200, body: JSON.stringify([release('0.5.1', ['Une correction'])]) }; await t.tap('Rechercher une mise à jour'); await p.getByRole('button', { name: /^Télécharger et installer/ }).click(); await p.locator('.accbox [role=alert]').waitFor(); await t.tap('Télécharger à la main'); await until(() => t.url?.endsWith('/releases/tag/android-v0.5.1'), t.url);
  // À la toute première ouverture, rien ne s'écrit avant la première réponse, même si Android rend la main entre-temps.
  const w = new Telephone({ trial: false, version: '0.5', marks: { device: 'moi' } }); await w.open({ now }); await w.emit('resume', w.status()); await w.page.waitForTimeout(300); assert.ok(!w.calls.some(([n]) => n === 'updates')); assert.deepEqual(Object.keys(w.state.settings), []); assert.deepEqual(w.errors, []);
  const u = publique([release('0.5.1', ['Une correction'])]); u.state.settings.updates = { value: '"manuel"' }; u.state.settings.updateChecked = { value: '"2026-01-01T08:00"' }; p = await u.open({ now }); await p.waitForTimeout(3400); assert.ok(!u.calls.some(([n]) => n === 'updates'), 'rien sans demande'); await settings(u, p, 'Mises à jour'); await p.getByText('Attention : pensez à faire les mises à jour.').waitFor(); await u.tap('Rechercher une mise à jour'); await p.getByText('Todo Mana 0.5.1 est disponible', { exact: true }).waitFor();
  assert.deepEqual([...t.errors, ...u.errors], []);
});

test('Support technique : le captcha part seul ; s’il manque quelqu’un, le message attend « Vérifier et envoyer »', async () => {
  const rows = new Map(), calls = []; const server = http.createServer(async (q, r) => { let body = ''; for await (const c of q) body += c; const b = JSON.parse(body || '{}'), say = (code, v) => { r.writeHead(code, { 'content-type': 'application/json' }); r.end(JSON.stringify(v)); };
    if (b.action === 'lire') return say(200, { account: false, messages: [...rows.values()].filter((x) => b.keys.includes(x.key)).map(({ id, sent_at, kind, part, device, importance, message }) => ({ id, sent_at, kind, part, device, importance, message, replies: [] })), removed: [] });
    calls.push(b.captcha); if (b.captcha !== 'jeton') return say(403, { error: 'captcha', site: '0x4AAAessai' }); rows.set(b.id, { ...b, sent_at: new Date().toISOString() }); say(200, { ok: true }); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${server.address().port}`, t = plein({ cloud: { url, key: 'cle', powersync: '', captcha: url + '/verification/', open: false } });
  try {
    const p = await t.open({ now }), write = async (text) => { await p.getByLabel('Votre message', { exact: true }).fill(text); await t.tap('Envoyer'); }; await t.tab('Options'); await p.locator('main button.row', { hasText: 'Support technique' }).click(); await p.getByText('un captcha est validé automatiquement en arrière-plan', { exact: false }).waitFor();
    t.proof = { token: 'jeton' }; await write('Trier mes listes par couleur'); await until(() => rows.size === 1, 'envoyé'); await p.locator('.talk .state', { hasText: 'Envoyé' }).waitFor(); const sent = [...rows.values()][0]; assert.equal(sent.device, 'Android'); assert.equal(sent.part, 'Toute l’application'); assert.match(t.calls.find(([n]) => n === 'verify')[1].url, /cle=0x4AAAessai&langue=fr$/);
    // Personne ne coche la case : le message attend, et repart quand on le demande.
    const checks = () => t.calls.filter(([n]) => n === 'verify').length; t.proof = { wait: 'personne' }; let n = checks(); await write('Le rappel ne sonne pas'); await p.getByRole('button', { name: 'Vérifier et envoyer' }).waitFor(); assert.equal(checks(), n + 1); assert.equal(rows.size, 1);
    await t.tap('Vérifier et envoyer'); await until(() => checks() === n + 2, 'redemandé'); assert.equal(t.calls.findLast(([n]) => n === 'verify')[1].asked, true); await p.waitForTimeout(200); assert.equal(rows.size, 1); t.proof = { token: 'jeton' }; await t.tap('Vérifier et envoyer'); await until(() => rows.size === 2, 'parti');
    assert.deepEqual(t.errors.filter((e) => !/40[34]/.test(e)), []);
  } finally { await t.context.close(); server.closeAllConnections(); server.close(); }
});
