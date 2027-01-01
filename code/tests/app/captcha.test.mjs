/** Captcha du « Support technique » : la vraie page du site, avec un faux Turnstile, car le vrai refuse les navigateurs pilotés. Un petit serveur tient le rôle du site et de la fonction « support ». */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import test, { after, before, beforeEach } from 'node:test';
import { folder, launch, option, until, wait } from './outils.mjs';

let server, url, rows, calls, mode, need, down;
/** mode : « seul » répond sans rien demander, « case » demande de cocher, « erreur » échoue. */
const turnstile = () => `window.turnstile = { render: function (w, o) {
  var good = function () { o.callback('jeton-' + o.sitekey + '-' + o.action + '-' + Math.random()); };
  if (${JSON.stringify(mode)} === 'seul') setTimeout(good, 50);
  else if (${JSON.stringify(mode)} === 'case') { var b = document.createElement('button'); b.textContent = 'Je suis une personne'; b.onclick = good; document.querySelector(w).append(b); o['before-interactive-callback'](); }
  else o['error-callback']('600010');
} }; ready();`;
before(async () => {
  const page = fs.readFileSync('cloud/verification/index.html', 'utf8');
  server = http.createServer(async (req, res) => {
    const at = new URL(req.url, url);
    if (at.pathname === '/verification/') { calls.push('page'); if (down) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(page.replace('https://challenges.cloudflare.com/turnstile/v0/api.js', '/api.js')); }
    if (at.pathname === '/api.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(turnstile()); }
    let body = ''; for await (const c of req) body += c;
    const b = JSON.parse(body || '{}'), say = (code, v) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); };
    if (at.pathname !== '/functions/v1/support') { res.writeHead(404); return res.end(); }
    if (b.action === 'lire') return say(200, { account: false, messages: [...rows.values()].filter((r) => b.keys.includes(r.key)).map(({ id, sent_at, kind, part, device, importance, message, replies }) => ({ id, sent_at, kind, part, device, importance, message, replies })), removed: [] });
    calls.push([b.action, b.captcha]);
    if (need && !/^jeton-0x4AAAessai-support-/.test(b.captcha)) return say(403, { error: 'captcha', site: '0x4AAAessai' });
    if (b.action === 'envoyer') rows.set(b.id, { ...b, sent_at: new Date().toISOString(), replies: [] });
    else rows.get(b.id).replies.push({ id: b.reply, author: 'moi', text: b.text, at: new Date().toISOString() });
    say(200, { ok: true });
  }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r)); url = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.closeAllConnections(); server.close(); });
beforeEach(() => { rows = new Map(); calls = []; mode = 'seul'; need = true; down = false; });

const env = () => ({ TODO_MANA_CLOUD: JSON.stringify({ url, key: 'cle', powersync: '', captcha: `${url}/verification/`, open: false }) });
const send = '.sec button:text-is("Envoyer")', write = async (page, text) => { await option(page, 'Support technique'); if (await page.locator('button:text-is("Nouveau message")').count()) await page.click('button:text-is("Nouveau message")'); await page.fill('#fbmsg', text); await page.click(send); };
const asked = (x) => x.app.windows().find((w) => !w.isClosed() && w.url().includes('/verification/'));
/** Fenêtres de vérification montrées depuis le début. */
const watch = (x) => x.app.evaluate(({ app }) => { globalThis.shown = 0; app.on('browser-window-created', (_e, w) => w.on('show', () => { globalThis.shown++; })); });
const shown = (x) => x.app.evaluate(() => globalThis.shown);
const real = (x) => x.errors.filter((e) => !/status of 40[34]/.test(e));

test('le plus souvent, rien ne se voit : le message part avec son jeton, et la suite aussi', async () => {
  const x = await launch(folder(), { env: env() }), { page } = x; await watch(x);
  await option(page, 'Support technique'); await page.waitForSelector('.sec .infos:has-text("Informations"):has-text("un captcha est validé automatiquement en arrière-plan") svg'); if (process.env.VUE) await page.screenshot({ path: process.env.VUE + '-1.png', fullPage: true });
  await write(page, 'Trier mes listes par couleur'); await page.waitForSelector('.talk:has-text("Envoyé")');
  assert.deepEqual([calls[0], calls[1], calls[2][0]], [['envoyer', ''], 'page', 'envoyer']); assert.equal(calls.length, 3); assert.equal(await shown(x), 0); await until(() => !asked(x), 'fenêtre fermée');
  [...rows.values()][0].replies.push({ id: 'r1', author: 'equipe', text: 'Bonne idée.', at: new Date().toISOString() }); await page.evaluate(() => window.mana.lookSupport()); await page.waitForSelector('article.team');
  mode = 'case'; await page.click('text="Écrire à nouveau"'); await page.waitForSelector('.talk .infos'); await page.fill('.talk textarea', 'Merci !'); if (process.env.VUE) await page.screenshot({ path: process.env.VUE + '-2.png' }); await page.click('.talk button:text-is("Envoyer")');
  const w = await until(() => asked(x), 'fenêtre de vérification'); await w.waitForSelector('text=Cochez la case pour envoyer votre message.'); assert.equal(await until(() => shown(x), 'fenêtre montrée'), 1); await w.click('text="Je suis une personne"').catch(() => {}); /* la fenêtre peut se fermer pendant le clic */
  await until(() => rows.values().next().value.replies.length === 2, 'suite reçue'); await page.waitForSelector('.talk .state:text-is("Envoyé")');
  assert.deepEqual(real(x), []); await x.stop();
});

test('fenêtre fermée : le message attend, puis part avec « Vérifier et envoyer » ; au démarrage, aucune fenêtre ne surgit', async () => {
  const dir = folder(); let x = await launch(dir, { env: env() }), { page } = x; mode = 'case';
  await write(page, 'Le rappel ne sonne pas'); let w = await until(() => asked(x), 'fenêtre'); await w.waitForSelector('text="Je suis une personne"'); assert.equal(rows.size, 0);
  // La page n'a accès à rien de l'application.
  assert.deepEqual(await w.evaluate(() => [typeof window.mana, typeof window.require, typeof window.process]), ['undefined', 'undefined', 'undefined']);
  // WebRTC, que Turnstile essaie, ne doit pas ouvrir le port 5353 : le pare-feu de Windows demanderait un administrateur (vu sur un vrai PC avec la 0.4.6.2).
  assert.ok(await w.evaluate(() => new Promise((ok) => { const p = new RTCPeerConnection(); let n = 0; p.onicecandidate = (e) => { if (e.candidate) n++; }; p.createDataChannel('x'); void p.createOffer().then((o) => p.setLocalDescription(o)); setTimeout(() => ok(n || 'aucune'), 1500); })));
  if (process.platform === 'linux') assert.doesNotMatch(fs.readFileSync('/proc/net/udp', 'utf8'), /:14E9 /, 'port mDNS fermé');
  await w.close().catch(() => {}); await page.waitForSelector('.talk:has-text("En attente"):has-text("Ce message attend une vérification avant de partir.")'); assert.deepEqual(real(x), []); await x.stop();
  x = await launch(dir, { env: env() }); page = x.page; await watch(x); const n = calls.length; await until(() => calls.slice(n).includes('page'), 'essai au démarrage', 12000); await wait(600); assert.equal(await shown(x), 0); assert.equal(rows.size, 0);
  await option(page, 'Support technique'); await page.click('button:has-text("Vos messages")'); await page.click('.talk h2 button'); await page.click('text="Vérifier et envoyer"');
  w = await until(() => asked(x), 'fenêtre'); await w.click('text="Je suis une personne"').catch(() => {}); /* la fenêtre peut se fermer pendant le clic */ await page.waitForSelector('.talk:has-text("Envoyé")'); assert.equal(rows.size, 1); assert.equal(await page.locator('text="Vérifier et envoyer"').count(), 0);
  assert.deepEqual(real(x), []); await x.stop();
});

test('le serveur ne demande rien : aucune page ; la page du site ne répond pas : le message attend', async () => {
  const x = await launch(folder(), { env: env() }), { page } = x; need = false;
  await write(page, 'Sans captcha'); await page.waitForSelector('.talk:has-text("Envoyé")'); assert.deepEqual(calls, [['envoyer', '']]);
  need = true; down = true; await write(page, 'Site en panne'); await page.waitForSelector('.talk:has-text("Site en panne"):has-text("Ce message partira dès que la connexion à Internet le permettra.")'); assert.ok(calls.includes('page')); assert.equal(rows.size, 1);
  // Turnstile échoue : la fenêtre se montre, avec une explication.
  down = false; mode = 'erreur'; await write(page, 'Turnstile refuse'); const w = await until(() => asked(x), 'fenêtre'); await w.waitForSelector('text=La vérification n’a pas abouti.'); await until(() => x.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((b) => b.webContents.getURL().includes('/verification/') && b.isVisible())), 'montrée');
  assert.deepEqual(real(x), []); await x.stop();
});

for (const [windows, menu, box] of [['es', 'Soporte técnico', 'Marca la casilla para enviar tu mensaje.'], ['en_US', 'Technical support', 'Check the box to send your message.']])
  test(`la vérification est dans la langue de Todo Mana (${windows})`, async () => {
    const x = await launch(folder(), { env: { ...env(), LANGUAGE: windows } }), { page } = x; mode = 'case';
    await option(page, menu); await page.fill('#fbmsg', 'Hola'); await page.locator('.sec form button[type=submit], .sec .btn:not(.line)').last().click();
    const w = await until(() => asked(x), 'fenêtre'); await w.waitForSelector(`text=${box}`); assert.equal(await w.evaluate(() => document.documentElement.lang), windows.slice(0, 2)); assert.doesNotMatch(await w.locator('body').innerText(), /vérif|votre/i);
    if (process.env.VUE) await w.screenshot({ path: `${process.env.VUE}-${windows}.png` });
    await w.click('text="Je suis une personne"').catch(() => {}); /* la fenêtre peut se fermer pendant le clic */ await until(() => rows.size === 1, 'message reçu'); await x.stop();
  });
