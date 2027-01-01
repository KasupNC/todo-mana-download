/** « Support technique » : écrire, lire la réponse, écrire à nouveau, avis de suppression. Un petit serveur tient ici le rôle de la fonction en ligne « support ». */
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import test, { after, before, beforeEach } from 'node:test';
import { folder, launch, option, publique, until, wait } from './outils.mjs';

const fake = ['-r', path.resolve('tests/app/faux-rappels.cjs')];
let server, url, rows, calls;
const now = () => new Date().toISOString();
before(async () => {
  server = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    const b = JSON.parse(body || '{}'), say = (code, v) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); }; calls.push(b.action);
    if (b.action === 'envoyer') { rows.set(b.id, { ...b, sent_at: now(), replies: [], removed: '' }); return say(200, { ok: true }); }
    if (b.action === 'repondre') { rows.get(b.id).replies.push({ id: b.reply, author: 'moi', text: b.text, at: now() }); return say(200, { ok: true }); }
    if (b.action === 'retirer_avis') { rows.delete(b.id); return say(200, { ok: true }); }
    const mine = [...rows.values()].filter((r) => b.keys.includes(r.key));
    say(200, { account: false, messages: mine.filter((r) => !r.removed).map(({ id, sent_at, kind, part, device, importance, message, replies }) => ({ id, sent_at, kind, part, device, importance, message, replies })), removed: mine.filter((r) => r.removed).map(({ id, sent_at, kind, part, removed }) => ({ id, sent_at, kind, part, at: removed })) });
  }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r)); url = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.closeAllConnections(); server.close(); });
beforeEach(() => { rows = new Map(); calls = []; });

const env = () => ({ TODO_MANA_CLOUD: JSON.stringify({ url, key: 'cle', powersync: '', open: false }) });
const team = (text, id = 'r' + Math.random()) => [...rows.values()][0].replies.push({ id, author: 'equipe', text, at: now() });
const seen = (x) => x.app.evaluate(() => globalThis.seen.map((n) => ({ title: n.title, body: n.body })));
const blur = (x) => x.app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.isFocused = () => false; });
const list = 'button:has-text("Vos messages")', send = '.sec button:text-is("Envoyer")';

test('écrire, être prévenu de la réponse, la lire, écrire à nouveau, puis retirer l’avis de suppression', async () => {
  const dir = folder(); let x = await launch(dir, { env: env(), before: fake }), { page } = x;
  await option(page, 'Support technique'); await page.click(send); await page.waitForSelector('text=Écrivez votre message avant'); await page.fill('#fbmsg', 'Trier mes listes par couleur'); await page.fill('#fbmail', 'camille'); await page.click(send); await page.waitForSelector('text=Indiquez une adresse e-mail complète'); assert.equal(rows.size, 0); await page.fill('#fbmail', 'camille@exemple.fr'); await page.click(send);
  await page.waitForSelector('.talk:has-text("Envoyé") article.mine:has-text("Trier mes listes par couleur")'); const [m] = rows.values(); assert.deepEqual([m.message, m.email, m.kind, m.key.length], ['Trier mes listes par couleur', 'camille@exemple.fr', 'idee', 64]); assert.equal(await page.locator('.talk button:has-text("Supprimer"), .talk button:has-text("Écrire à nouveau")').count(), 0, 'seul l’administrateur supprime');
  // La réponse : une notification, une marque près de « Options », puis dans la page. Lue, la marque disparaît.
  await page.click('nav .ni:has-text("Ma journée")'); await blur(x); team('Bonne idée, c’est noté.'); const asked = () => calls.filter((c) => c === 'lire').length, n = asked(); await page.evaluate(() => window.mana.lookSupport()); await until(() => asked() > n, 'réponses demandées');
  await until(async () => (await seen(x)).length === 1, 'notification'); assert.deepEqual(await seen(x), [{ title: 'Le support vous a répondu', body: 'Bonne idée, c’est noté.' }]); await page.waitForSelector('.tiles button:has-text("Support technique") [aria-label="1 réponse"]'); await page.focus('.split'); await page.keyboard.press('Home'); await page.waitForSelector('.low > .ni:has-text("Réponse")'); await page.click('.low > .ni'); await page.waitForSelector('.more [role=menuitem]:has-text("Support technique"):has-text("1 réponse")'); await page.keyboard.press('Escape');
  await x.app.evaluate(() => globalThis.seen[0].emit('click')); await page.waitForSelector('.talk article.team:has-text("Bonne idée, c’est noté.")'); await until(async () => !(await page.locator('.low .tag').count()), 'marque retirée'); await page.waitForSelector('.talk .state:text-is("Répondu")');
  // La suite, dans le même échange.
  await page.click('text="Écrire à nouveau"'); assert.ok(await page.isDisabled('.talk button:text-is("Envoyer")')); await page.fill('.talk textarea', 'Merci ! Et par nom ?'); await page.click('.talk button:text-is("Envoyer")'); await page.waitForSelector('.talk .state:text-is("Envoyé")'); assert.equal([...rows.values()][0].replies.at(-1).text, 'Merci ! Et par nom ?'); assert.equal(await page.locator('text="Écrire à nouveau"').count(), 0);
  assert.deepEqual(x.errors, []); await x.stop();
  // Une réponse corrigée ne sonne pas une deuxième fois. À la réouverture, l'échange est toujours là, puis l'administrateur le supprime.
  [...rows.values()][0].replies[0].text = 'Bonne idée, c’est prévu.'; x = await launch(dir, { env: env(), before: fake }); page = x.page; await blur(x); await option(page, 'Support technique'); await page.click(list); await page.click('.talk h2 button'); await page.waitForSelector('article.team:has-text("c’est prévu")'); assert.deepEqual(await seen(x), []); assert.equal(await page.locator('.talk article').count(), 3);
  await page.click('nav .ni:has-text("Ma journée")'); [...rows.values()][0].removed = now(); await page.evaluate(() => window.mana.lookSupport()); await page.waitForSelector('.low > .ni:has-text("Support")'); await option(page, 'Support technique');
  await page.waitForSelector('.gone:has-text("a été supprimé par Todo Mana."):has-text("Vous pouvez encore lire votre copie ici, ou la supprimer.")'); await page.click('.talk h2 button'); assert.equal(await page.locator('.talk article').count(), 3); assert.equal(await page.locator('text="Écrire à nouveau"').count(), 0); await until(async () => !(await page.locator('.low .tag').count()), 'avis vu'); await page.click('text="Supprimer ma copie"'); await page.click('.ask >> text="Annuler"'); assert.equal(await page.locator('.talk article').count(), 3); assert.equal(rows.size, 1, 'rien n’est dit au serveur avant'); await page.click('text="Supprimer ma copie"'); await page.click('.ask >> text="Supprimer"'); await page.waitForSelector('text=Aucun message pour le moment.'); await until(() => rows.size === 0, 'serveur prévenu');
  assert.deepEqual(x.errors, []); await x.stop();
});

test('sans Internet, le message attend et part plus tard ; la sauvegarde complète garde l’échange', async () => {
  const dir = folder(); let x = await launch(dir, publique(true)), { page } = x;
  await option(page, 'Support technique'); await page.click('label:has-text("Un problème")'); assert.equal(await page.locator('label:has-text("Importance pour vous")').count(), 0); await page.fill('#fbmsg', 'Le rappel ne sonne pas'); await page.click(send); await page.waitForSelector('.talk:has-text("En attente"):has-text("Ce message partira dès que la connexion à Internet le permettra.")'); await wait(300); assert.deepEqual(x.errors, []); await x.stop();
  x = await launch(dir, { env: env() }); page = x.page; await until(() => rows.size === 1, 'message parti', 12000); await option(page, 'Support technique'); await page.click(list); await page.waitForSelector('.talk:has-text("Problème"):has-text("Envoyé")');
  assert.deepEqual(x.errors, []); await x.stop();
});
