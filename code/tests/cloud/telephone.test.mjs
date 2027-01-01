/** Le compte et la synchronisation vus du téléphone : le vrai écran, un faux module « Natif », et les vrais Supabase et PowerSync de ce poste. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test, { after, before } from 'node:test';
import { addTask, until, wait } from '../app/outils.mjs';
import { start, stop, Telephone } from '../mobile/outils.mjs';
import { attach, CONFIG, join, open, page, prepare, titles, userOf } from './appareils.mjs';
import { admin, call, member, PASSWORD, phone as totpOn, sql, totp, visitor } from './outils.mjs';

/** Un faux Resend garde les e-mails. Rien ne part tant que « mail_from » n'est pas réglé. */
const got = [], resend = http.createServer((q, r) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => { got.push(JSON.parse(b)); r.writeHead(200, { 'content-type': 'application/json' }); r.end('{"id":"e"}'); }); });
let online;
before(async () => { await new Promise((ok) => resend.listen(54396, '127.0.0.1', ok)); online = await prepare(undefined, { RESEND_API_KEY: 're_essai', RESEND_API_URL: 'http://127.0.0.1:54396' }); await start(); });
after(async () => { sql("delete from app_config where key = 'mail_from'"); await stop(); await online.close(); resend.closeAllConnections(); resend.close(); });

const mail = () => `tel-${crypto.randomUUID().slice(0, 8)}@exemple.fr`, MORE = 25000;
const task = (id, title, more = {}) => ({ table: 'tasks', id, set: { list_id: 'tasks', title, position: 50, ...more } });
const names = (t) => Object.values(t.state.tasks).map((x) => x.title).sort().join();
const inCloud = async (user) => (await admin.from('tasks').select('title').eq('user_id', user)).data.map((x) => x.title).sort().join();
const is = (t, sync, ms = MORE) => until(async () => (await t.etat()).sync === sync, sync, ms).catch(async (e) => { throw new Error(`${e.message} ${JSON.stringify(await t.etat())} ${t.errors.join(' | ')}`); });
const phone = async (x = {}) => { const t = new Telephone({ cloud: CONFIG, ...x }); await t.open(); await t.tap('Commencer sans compte'); await t.tap('Non'); await t.tap('Non'); await until(async () => (await t.etat()).open, 'compte prêt'); return t; };
/** Revient à un onglet, là où la barre du bas se voit. */
const options = async (t) => { for (let i = 0; i < 6 && !(await t.page.locator('nav.nav').count()); i++) { await t.back(); await wait(100); } await t.tab('Options'); };
/** Le code suivant : Supabase refuse deux fois le même. */
const next = async (secret) => { await wait(30000 - (Date.now() % 30000) + 200); return totp(secret); };
const login = async (t, email, create = false, word = PASSWORD, whole = word === PASSWORD) => {
  const p = t.page; await options(t); await p.getByText('Gestion du compte', { exact: true }).first().click();
  await p.getByRole('button', { name: create ? 'Créer un compte gratuit' : /^(J’ai déjà un compte|Se connecter)$/ }).first().click(); // « Se connecter » quand une session vient de se fermer
  await p.getByLabel('Adresse e-mail').fill(email); await p.getByLabel('Mot de passe').fill(word); await p.locator('form button.btn').first().click(); if (whole) await until(async () => (await t.etat()).email === email, 'connecté');
};
const ONLINE = 'Sauvegarde en ligne', FILES = 'Fonds d’écran et pièces jointes en ligne', lever = (t, name) => t.page.getByRole('switch', { name: new RegExp('^' + name) });
/** Active ou désactive un des deux choix, dans « Gestion du compte ». */
const choice = async (t, name, on) => { const l = lever(t, name); await l.waitFor(); await until(async () => !(await l.isDisabled()), 'choix possible'); if ((await l.getAttribute('aria-checked')) === String(on)) return; await l.click(); if (!on) await t.page.locator('.ask').getByRole('button', { name: 'Désactiver' }).click(); await until(async () => (await l.getAttribute('aria-checked')) === String(on), `${name} : ${on}`, 20000); };
/** Un nouveau compte, avec les deux choix. Rend l'identifiant du compte. */
const begin = async (t, email) => { await login(t, email, true); await choice(t, ONLINE, true); await choice(t, FILES, true); await is(t, 'ok'); return userOf(email); };
/** Ouvre une ligne de « Votre compte », dans « Gestion du compte ». */
const security = async (t, row) => { await options(t); await t.page.getByText('Gestion du compte', { exact: true }).first().click(); await t.page.locator('main button', { hasText: row }).click(); };
/** La clé donnée par « Double authentification », puis son premier code. */
const secretOf = async (t) => { const more = t.page.getByRole('button', { name: /^Elle ne s’ouvre pas/ }); if ((await more.getAttribute('aria-expanded')) === 'false') await more.click(); return (await t.page.locator('.key').first().textContent()).replaceAll(' ', ''); };
const enable = async (t, code) => { await t.page.getByLabel('Code à six chiffres').fill(code); await t.page.getByRole('button', { name: 'Activer' }).click(); };
/** Le code de secours affiché, noté, puis retapé. */
const noted = async (t) => { const p = t.page, text = (await p.locator('.key.code').textContent()).trim(); await t.tap('C’est noté'); await p.getByLabel('Code de secours').fill(text.toLowerCase().replaceAll('-', ' ')); await t.tap('Terminer'); return text; };
const failed = async (e, ...all) => { e.message += '\n' + online.logs.slice(-6).join(''); for (const [i, t] of all.entries()) if (t?.page) await t.page.screenshot({ path: `/tmp/tel${i}.png` }).catch(() => {}); throw e; };

test('créer un compte, activer la sauvegarde, puis réunir deux téléphones', async () => {
  const email = mail(), a = await phone(); let b;
  try {
    await a.apply([task('a1', 'Pain'), task('a2', 'Beurre'), { table: 'pins', id: 'pp', set: { kind: 'text', title: 'Clé', text: 'Chez Nora', color: '#FFD94A', position: 1 } }]);
    // Le compte seul n'envoie rien : les deux choix sont éteints, et le second demande le premier.
    await login(a, email, true); await lever(a, ONLINE).waitFor(); assert.ok(await lever(a, FILES).isDisabled()); const user = await userOf(email); await wait(1500); assert.equal(await inCloud(user), '', 'rien ne part avant le choix'); assert.equal((await a.etat()).sync, 'off');
    await choice(a, ONLINE, true); await is(a, 'ok');
    await until(async () => (await inCloud(user)) === 'Beurre,Pain', 'tâches envoyées'); assert.equal(a.queue.length, 0); assert.ok(a.secrets.session); assert.equal((await admin.from('devices').select('system,name').eq('user_id', user)).data[0].system, 'android');

    // Le deuxième téléphone a déjà ses données : tout est réuni des deux côtés. Un widget posé sur l'un ne l'est pas sur l'autre.
    a.change([{ table: 'pin_windows', id: 'pp', set: { shown: true } }]);
    b = await phone(); await b.apply([task('b1', 'Lessive')]); await login(b, email); await is(b, 'ok');
    await until(() => names(b) === 'Beurre,Lessive,Pain', 'réunies sur B', MORE); await until(() => names(a) === 'Beurre,Lessive,Pain', 'réunies sur A', MORE); assert.equal(b.state.pins.pp.text, 'Chez Nora'); assert.ok(!b.state.pin_windows.pp?.shown);

    // Un widget change une tâche, page ouverte puis page endormie : cela part au retour, et rien n'est pris pour une suppression.
    a.change([{ table: 'tasks', id: 'a1', set: { done: true, done_at: new Date().toISOString() } }]); await until(() => b.state.tasks.a1.done, 'terminée depuis un widget', MORE);
    a.change([task('w1', 'Ajoutée du widget')], false); await a.emit('resume', a.status()); await until(() => names(b) === 'Ajoutée du widget,Beurre,Lessive,Pain', 'ajoutée depuis un widget', MORE); assert.equal(names(a), names(b));

    // Pièces jointes, avec le second choix. B, encore ouvert, l'apprend en recevant la première.
    await options(a); await a.page.getByText('Gestion du compte', { exact: true }).first().click(); await choice(a, FILES, true); const big = crypto.randomBytes(1024 * 1024 - 7);
    a.picks.push([{ name: 'recette.txt', bytes: Buffer.from('du sel') }], [{ name: 'plan.bin', bytes: big }]); await a.page.evaluate(() => window.mana.attach('a2', true)); await a.page.evaluate(() => window.mana.attach('a2', true));
    const has = (t, name) => [...t.files].find(([p]) => p.startsWith('/data/fichiers/') && p.endsWith(name))?.[1];
    await until(() => has(b, 'recette.txt')?.toString() === 'du sel', 'petit fichier reçu', MORE); await until(() => has(b, 'plan.bin')?.equals(big), 'gros fichier reçu', 40000);

    // Rouvrir : la session et la copie du cloud sont gardées, rien ne se réunit deux fois.
    const merges = a.calls.filter((c) => c[0] === 'merged').length; await a.again(); await is(a, 'ok'); await b.apply([{ table: 'tasks', id: 'b1', set: null }]); await until(() => names(a) === 'Ajoutée du widget,Beurre,Pain', 'suppression reçue', MORE); assert.equal(a.calls.filter((c) => c[0] === 'merged').length, merges);
    // La copie du cloud a disparu avec le cache : elle se refait, sans rien effacer d'ici ni en ligne.
    await a.open(); await is(a, 'ok'); await wait(1500); assert.equal(names(a), 'Ajoutée du widget,Beurre,Pain'); assert.equal(await inCloud(user), 'Ajoutée du widget,Beurre,Pain');

    // Éteinte sur A : B s'arrête aussi, et rien n'est perdu. Rallumée, les deux repartent.
    await options(a); await a.page.getByText('Gestion du compte', { exact: true }).first().click(); await choice(a, ONLINE, false); await a.page.getByText(/^Ce qui est en ligne sera effacé le/).first().waitFor(); await b.page.evaluate(() => window.mana.refreshCloud()); await is(b, 'off'); assert.match((await b.etat()).problem, /^La sauvegarde en ligne est désactivée\./);
    await b.apply([task('b2', 'Pendant l’arrêt')]); await wait(1500); assert.equal(await inCloud(user), 'Ajoutée du widget,Beurre,Pain'); await choice(a, ONLINE, true); await choice(a, FILES, true); await is(a, 'ok'); await b.page.evaluate(() => window.mana.refreshCloud()); await is(b, 'ok'); await until(() => names(a) === 'Ajoutée du widget,Beurre,Pain,Pendant l’arrêt', 'reprise', MORE); await b.apply([{ table: 'tasks', id: 'b2', set: null }]); await until(() => names(a) === 'Ajoutée du widget,Beurre,Pain', 'supprimée', MORE);

    // Se déconnecter : les données restent, la session et la copie du cloud s'en vont.
    await options(a); await a.page.getByText('Gestion du compte', { exact: true }).first().click(); await a.tap('Se déconnecter'); await a.page.locator('.ask').getByRole('button', { name: 'Se déconnecter' }).click();
    await until(async () => (await a.etat()).email === '', 'déconnecté'); assert.equal(names(a), 'Ajoutée du widget,Beurre,Pain'); assert.ok(!a.secrets.session); assert.ok(!a.marks.user);
    await until(async () => !(await a.page.evaluate(async () => { const out = []; for await (const n of (await navigator.storage.getDirectory()).keys()) out.push(n); for (const d of await indexedDB.databases()) out.push(d.name); return out.join(); })).includes('cloud.db'), 'copie du cloud effacée');
    assert.deepEqual([...a.errors, ...b.errors], []);
  } catch (e) { await failed(e, a, b); } finally { await a.context.close(); await b?.context.close(); }
});

test('un PC et un téléphone reliés au même compte', async () => {
  const email = mail(), a = await open(), b = await phone();
  try {
    await addTask(a.page, 'Du PC'); const user = await join(a, email);
    await b.apply([task('t1', 'Du téléphone')]); await login(b, email); await is(b, 'ok'); await until(() => names(b) === 'Du PC,Du téléphone', 'réunies sur le téléphone', MORE);
    await page(a, 'Toutes'); await until(async () => (await titles(a)).join() === 'Du PC,Du téléphone', 'réunies sur le PC', MORE);
    await a.page.click('.tt:text("Du PC")'); await attach(a, 'liste.txt', 'depuis le PC'); await until(() => [...b.files].some(([p, x]) => p.endsWith('/liste.txt') && x.toString() === 'depuis le PC'), 'fichier du PC reçu', MORE);
    await b.apply([{ table: 'tasks', id: 't1', set: { title: 'Changée au téléphone' } }]); await until(async () => (await titles(a)).includes('Changée au téléphone'), 'titre reçu', MORE);
    await b.page.getByText(/^Appareils synchronisés : 2 sur \d$/).waitFor(); assert.deepEqual((await admin.from('devices').select('system').eq('user_id', user)).data.map((d) => d.system).sort(), ['android', 'windows']);
    assert.deepEqual([...a.errors, ...b.errors], []);
  } catch (e) { await failed(e, b); } finally { await a.stop(); await b.context.close(); }
});

test('sécurité : nouveau mot de passe, application d’authentification reliée puis retirée, et rien n’est perdu', async () => {
  const email = mail(), fresh = 'un-nouveau-mot-de-passe', a = await phone(); let b;
  try {
    await a.apply([task('a1', 'Pain')]); const user = await begin(a, email);
    b = await phone(); await login(b, email); await is(b, 'ok'); await until(() => names(b) === 'Pain', 'reçue sur B', MORE);

    // L'ancien mot de passe est vérifié. La session de ce téléphone continue, celle de l'autre s'arrête sans rien effacer.
    await security(a, 'Mot de passe du compte'); const word = async (old) => { await a.page.getByLabel('Mot de passe actuel').fill(old); await a.page.getByLabel('Nouveau mot de passe', { exact: false }).first().fill(fresh); await a.page.getByLabel('Retapez le nouveau mot de passe').fill(fresh); await a.page.getByRole('button', { name: 'Changer le mot de passe' }).click(); };
    await word('pas-le-bon'); await a.page.getByText('Votre mot de passe actuel n’est pas celui-ci.').waitFor(); await word(PASSWORD); await a.page.getByText('Mot de passe modifié.').waitFor();
    await b.apply([task('b1', 'Venue de B')]); await until(async () => !(await b.etat()).email, 'B déconnecté', 30000); assert.equal(names(b), 'Pain,Venue de B'); assert.equal((await b.etat()).problem, 'Votre session a expiré. Reconnectez-vous pour reprendre la synchronisation.');
    await login(b, email, false, fresh); await is(b, 'ok'); await until(() => names(a) === 'Pain,Venue de B', 'A reçoit la tâche de B', MORE);

    // A relie son application d'authentification : la clé lui est donnée par une adresse, sans rien recopier. B doit donner le code.
    await security(a, 'Double authentification'); await a.page.getByRole('button', { name: 'Ajouter à mon application' }).click(); await until(() => a.url?.startsWith('otpauth:'), 'clé donnée'); const url = new URL(a.url), secret = url.searchParams.get('secret');
    assert.match(secret, /^[A-Z2-7]{32}$/); assert.equal(decodeURIComponent(url.pathname).replace(/^\/+(totp\/)?/, ''), 'Todo Mana:' + email); assert.equal(url.searchParams.get('issuer'), 'Todo Mana'); assert.equal(await secretOf(a), secret);
    await until(() => a.page.evaluate(() => { const i = document.querySelector('main img'); return i.complete && i.naturalWidth > 0; }), 'le QR code s’affiche');
    await enable(a, totp(secret) === '000000' ? '111111' : '000000'); await a.page.getByText('Ce code n’est pas le bon.').waitFor(); assert.equal(sql(`select count(*) from auth.mfa_factors where user_id = '${user}' and status = 'verified'`), '0', 'rien n’est actif avant le bon code'); await enable(a, totp(secret));
    // Le code de secours est montré une seule fois : on ne quitte pas la page par mégarde, et il faut le retaper.
    await a.page.getByText('Notez votre code de secours').waitFor(); await a.back(); await a.page.getByText('Quitter sans avoir noté le code ?').waitFor(); await a.back(); assert.match((await a.page.locator('.key.code').textContent()).trim(), /^[A-Z0-9]{4}(-[A-Z0-9]{4}){3}$/);
    await a.tap('C’est noté'); await a.page.getByLabel('Code de secours').fill('ABCD'); await a.tap('Terminer'); await a.page.getByText('Ce n’est pas le même code.').waitFor(); await a.back(); await noted(a);
    await a.page.getByText('Double authentification activée.').waitFor(); await until(async () => (await a.etat()).twoStep === true, 'A protégé'); await is(a, 'ok');
    await b.page.evaluate(() => window.mana.refreshCloud()); await until(async () => /code de votre téléphone/.test((await b.etat()).problem), 'B doit donner le code', 30000); assert.equal(names(b), 'Pain,Venue de B'); assert.equal(await inCloud(user), 'Pain,Venue de B');
    await a.apply([task('a2', 'Farine')]); await until(async () => (await inCloud(user)) === 'Farine,Pain,Venue de B', 'A envoie encore', MORE);

    // B : le mot de passe ne suffit plus. Page quittée ou application fermée à cette étape, rien n'est ouvert ; avec le code, tout revient.
    await login(b, email, false, fresh); await b.page.getByLabel('Code à six chiffres').waitFor(); assert.equal((await b.etat()).email, ''); await b.back(); await until(() => !b.secrets.session, 'moitié de connexion oubliée');
    await login(b, email, false, fresh); await b.page.getByLabel('Code à six chiffres').waitFor(); await b.again(); await wait(1500); assert.equal((await b.etat()).email, '');
    await login(b, email, false, fresh); await b.page.getByLabel('Code à six chiffres').fill(await next(secret)); await b.page.getByRole('button', { name: 'Se connecter' }).click(); await is(b, 'ok'); await until(() => names(b) === 'Farine,Pain,Venue de B', 'B retrouve la farine', MORE); await b.again(); await is(b, 'ok');

    // Retirer la protection demande un code. Le mot de passe suffit ensuite.
    await security(a, 'Double authentification'); await a.page.getByLabel('Code à six chiffres').fill(await next(secret)); await a.page.getByRole('button', { name: 'Désactiver' }).click(); await a.page.getByText('Double authentification désactivée').waitFor(); assert.equal(sql(`select count(*) from auth.mfa_factors where user_id = '${user}'`), '0');
    await a.apply([task('a3', 'Sucre')]); await until(() => names(b) === 'Farine,Pain,Sucre,Venue de B', 'les deux échangent encore', MORE);
    // Sans le code, le serveur refuse tout à B, et la liste de ses fichiers en ligne répond par une erreur 500.
    assert.deepEqual([a.errors.filter((e) => !/40[0-3]|422/.test(e)), b.errors.filter((e) => !/40[0-3]|500/.test(e))], [[], []]);
  } catch (e) { await failed(e, a, b); } finally { await a.context.close(); await b?.context.close(); }
});

test('téléphone perdu : la personne revient seule avec son code de secours, ou l’administrateur retire la protection, sans rien perdre', async () => {
  const email = mail(), a = await phone(); let b;
  try {
    await a.apply([task('a1', 'Pain')]); const user = await begin(a, email);
    await security(a, 'Double authentification'); const secret = await secretOf(a); await enable(a, totp(secret)); await a.page.getByText('Notez votre code de secours').waitFor(); const first = await noted(a); await a.page.getByText('Double authentification activée.').waitFor();
    // Un compte protégé sans code de secours : « Gestion du compte » le dit, et en donne un avec le code de l'application.
    sql(`update prive.two_step set rescue = null, rescue_at = null where user_id = '${user}'`); await a.page.evaluate(() => window.mana.refreshCloud()); await until(async () => (await a.etat()).access.rescue === false, 'code manquant'); await a.page.getByText('Il manque encore.').waitFor();
    await security(a, 'Code de secours'); await a.page.getByLabel('Code à six chiffres').fill(await next(secret)); await a.tap('Continuer'); const code = await noted(a); assert.notEqual(code, first); await a.page.getByText('Votre code de secours est noté.').waitFor(); await until(async () => (await a.etat()).access.rescue === true, 'code enregistré');

    // Un nouveau téléphone, sans l'application d'authentification : le mot de passe, puis le code de secours. L'ancien code ne vaut plus rien.
    b = await phone(); await login(b, email, false, PASSWORD, false); await b.page.getByLabel('Code à six chiffres').waitFor(); await b.tap('J’ai perdu mon téléphone'); await b.page.getByLabel('Code de secours').fill(first); await b.tap('Utiliser ce code'); await b.page.locator('main .late').waitFor(); assert.equal((await b.etat()).email, '');
    await b.page.getByLabel('Code de secours').fill(code.toLowerCase().replaceAll('-', ' ')); await b.tap('Utiliser ce code'); await is(b, 'ok'); await b.page.getByText('a été retirée le').waitFor(); await until(() => names(b) === 'Pain', 'tâches retrouvées', MORE); assert.equal(sql(`select count(*) from auth.mfa_factors where user_id = '${user}'`), '0');
    await b.tap('J’ai compris'); await until(async () => !(await b.page.getByText('a été retirée le').count()), 'avis retiré');
    // L'ancien téléphone est déconnecté, et garde ses données.
    await a.apply([task('a2', 'Beurre')]); await a.page.evaluate(() => window.mana.refreshCloud()); await until(async () => !(await a.etat()).email, 'session fermée', 30000); assert.equal(names(a), 'Beurre,Pain'); await login(a, email); await is(a, 'ok'); await until(() => names(b) === 'Beurre,Pain', 'reçue sur B', MORE);

    // Protection remise, puis retirée par l'administrateur avec son propre mot de passe : la personne est avertie.
    await security(a, 'Double authentification'); const again = await secretOf(a); await enable(a, totp(again)); await a.page.getByText('Notez votre code de secours').waitFor(); await noted(a);
    sql('delete from administrateur; delete from activation'); const boss = await member('patron'); await totpOn(boss.c); await boss.c.rpc('admin_code'); await boss.c.rpc('admin_claim', { p_code: sql('select code from activation') });
    assert.equal((await boss.c.rpc('admin_two_step_off', { p_user: user, p_password: PASSWORD })).data, null); assert.equal(sql(`select count(*) from auth.mfa_factors where user_id = '${user}'`), '0');
    await a.page.evaluate(() => window.mana.refreshCloud()); await a.apply([task('a3', 'Sucre')]); await until(async () => !(await a.etat()).email, 'session fermée', 75000); // une seule vérification par demi-minute, et il vient d'y en avoir une
    await login(a, email); await is(a, 'ok'); await a.page.getByText('a retiré votre double authentification').waitFor(); await a.tap('J’ai compris');
    await a.again(); await is(a, 'ok'); await options(a); await a.page.getByText('Gestion du compte', { exact: true }).first().click(); await wait(500); assert.equal(await a.page.getByText('a retiré votre double authentification').count(), 0); assert.equal(names(a), 'Beurre,Pain,Sucre'); await until(async () => (await inCloud(user)) === 'Beurre,Pain,Sucre', 'tout est parti', MORE);
    assert.deepEqual([a.errors.filter((e) => !/40[0-3]|422|500/.test(e)), b.errors.filter((e) => !/40[0-3]|422|500/.test(e))], [[], []]);
  } catch (e) { await failed(e, a, b); } finally { await a.context.close(); await b?.context.close(); sql('delete from administrateur'); }
});

test('notes mises en forme, catégories, criticité, ordre et fichier d’une note : le PC et le téléphone voient la même chose', async () => {
  const email = mail(), a = await open(), b = await phone();
  try {
    await addTask(a.page, 'Peindre'); const user = await join(a, email); await login(b, email); await is(b, 'ok'); await until(() => names(b) === 'Peindre', 'reçue', MORE);
    const id = Object.keys(b.state.tasks)[0], q = b.page; await options(b); await b.tab('Listes'); await q.getByText('Toutes').click(); await q.getByText('Peindre').click();
    await q.locator('.fact button', { hasText: 'Criticité' }).first().click(); await q.locator('.sheet').getByText('Haute').click(); await q.locator('.sheet').waitFor({ state: 'hidden' }); await q.locator('.fact button', { hasText: 'Catégories' }).first().click(); await q.getByLabel('Nouvelle catégorie').fill('Maison'); await b.tap('Créer'); await b.tap('Terminé');
    await page(a, 'Toutes'); await a.page.waitForSelector('.cat >> text="Maison"', { timeout: MORE }); await a.page.waitForSelector('.lv >> text="Haute"', { timeout: MORE });
    // Une note écrite au téléphone, avec du gras et un fichier en ligne.
    await options(b); await b.tab('Notes'); await q.getByRole('button', { name: 'Nouvelle note' }).click(); await q.getByLabel('Titre de la note').fill('Chantier'); await q.getByLabel('Texte de la note').click(); await b.tap('Gras'); await q.keyboard.type('Trois pots'); await until(() => Object.values(b.state.notes)[0]?.rich.includes('"b":1'), 'gras au téléphone'); const n = Object.keys(b.state.notes)[0];
    b.picks.push([{ name: 'devis.txt', bytes: Buffer.from('120 euros') }]); await q.getByText('Joindre un fichier').click(); await q.locator('.sheet').getByRole('button', { name: /^En ligne/ }).click(); await until(async () => (await admin.from('notes').select('rich').eq('user_id', user)).data[0]?.rich.includes('"b":1'), 'note en ligne', MORE);
    await page(a, 'Notes'); await a.page.waitForSelector('.rt strong >> text="Trois pots"', { timeout: MORE }); await a.page.waitForSelector('text="devis.txt"', { timeout: MORE });
    // Le PC change la note ouverte au téléphone : elle suit.
    await a.page.click('.rt'); await a.page.keyboard.press('Control+End'); await a.page.keyboard.type(' de peinture'); await q.locator('.rt', { hasText: 'Trois pots de peinture' }).waitFor({ timeout: MORE }); assert.equal(b.state.notes[n].body, 'Trois pots de peinture'); assert.equal(b.state.tasks[id].level, 'haute');
    assert.deepEqual([...a.errors, ...b.errors], []);
  } catch (e) { await failed(e, b); } finally { await a.stop(); await b.context.close(); }
});

test('support : un message part sans compte, et la réponse prévient la personne', async () => {
  const id = `s-${crypto.randomUUID()}`, t = await phone();
  try {
    await t.apply([{ table: 'feedback', id, set: { kind: 'idee', part: 'Notes', device: 'Téléphone Android', importance: 'Utile', message: 'Trier par couleur' } }]); await until(() => t.state.feedback[id]?.sent_at, 'message parti', MORE);
    const { data } = await admin.from('feedback').select('message,user_id').eq('id', id); assert.deepEqual(data, [{ message: 'Trier par couleur', user_id: null }]);
    const { error } = await admin.from('support_replies').insert({ id: id + '-r', feedback_id: id, author: 'equipe', text: 'Bonne idée.' }); assert.equal(error, null);
    await t.again(); await until(() => Object.values(t.state.feedback_replies)[0]?.text === 'Bonne idée.', 'réponse reçue', MORE); assert.equal(t.calls.filter((c) => c[0] === 'supportReply').length, 0); // l'application est devant
    // Réponse suivante pendant que l'application est à l'arrière-plan : Android prévient, et le toucher mène à l'échange.
    await admin.from('support_replies').insert({ id: id + '-r2', feedback_id: id, author: 'equipe', text: 'C’est prévu.' }); await t.page.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => true }); });
    await until(async () => { await t.page.evaluate(() => window.mana.lookSupport()); return t.calls.some((c) => c[0] === 'supportReply'); }, 'notification', MORE); assert.deepEqual(t.calls.find((c) => c[0] === 'supportReply')[1], { talk: id, text: 'C’est prévu.' });
    // Supprimé par l'administrateur : la copie d'ici reste lisible, avec un avis, jusqu'à ce que la personne la supprime.
    sql(`delete from support_replies where feedback_id = '${id}'; update feedback set message = '', removed_at = now() where id = '${id}'`); await t.again(); await until(() => t.state.feedback[id]?.removed, 'avis reçu', MORE); assert.equal(t.state.feedback[id].message, 'Trier par couleur');
    await t.tab('Options'); await t.page.getByText('Support technique', { exact: true }).first().click(); await t.page.getByText('a été supprimé par Todo Mana.').waitFor(); await t.page.locator('[data-talk] button[aria-expanded]').click(); await t.page.getByText('Bonne idée.').waitFor(); assert.equal(await t.page.getByText('Écrire à nouveau').count(), 0);
    await t.page.getByRole('button', { name: 'Supprimer ma copie' }).click(); await t.page.locator('.ask').getByRole('button', { name: 'Supprimer' }).click(); await until(() => !t.state.feedback[id]?.message && !Object.keys(t.state.feedback_replies).length, 'copie supprimée'); await until(async () => !(await t.page.locator('[data-talk]').count()), 'plus rien à l’écran');
    assert.deepEqual(t.errors, []);
  } catch (e) { await failed(e, t); } finally { await t.context.close(); }
});

test('données : téléphone vidé puis retrouvé, compte supprimé', async () => {
  const email = mail(), a = await phone(); let b;
  const data = async (t) => { await options(t); await t.page.getByText('Gestion du compte', { exact: true }).first().click(); await t.page.locator('main button', { hasText: 'Données' }).click(); }, files = (t) => [...t.files.keys()].filter((p) => p.startsWith('/data/fichiers/')).length;
  try {
    await a.apply([task('a1', 'Pain'), task('a2', 'Beurre'), { table: 'pins', id: 'pp', set: { kind: 'text', title: 'Clé', text: 'Chez Nora', color: '#FFD94A', position: 1 } }]);
    const user = await begin(a, email); a.picks.push([{ name: 'recette.txt', bytes: Buffer.from('du sel') }]); await a.page.evaluate(() => window.mana.attach('a2', true)); await until(async () => (await admin.storage.from('fichiers').list(user)).data.length === 1, 'fichier en ligne', MORE); await until(async () => (await inCloud(user)) === 'Beurre,Pain', 'tâches en ligne', MORE); await until(async () => (await a.etat()).sync === 'ok', 'à jour', MORE);

    // Vidé : plus rien ici, tout reste en ligne. Puis tout revient avec le mot de passe.
    await data(a); await a.page.getByText('Effacer mes données sur cet appareil').click(); await a.tap('Effacer et se déconnecter'); await until(async () => !(await a.etat()).email, 'déconnecté', MORE); assert.equal(names(a), ''); assert.deepEqual(Object.keys(a.state.pins), []); await until(() => files(a) === 0, 'fichiers effacés'); assert.ok(!a.secrets.session);
    await wait(2000); assert.equal(await inCloud(user), 'Beurre,Pain'); assert.equal((await admin.from('pins').select('id').eq('user_id', user)).data.length, 1); assert.equal((await admin.storage.from('fichiers').list(user)).data.length, 1);
    await login(a, email); await is(a, 'ok'); await until(() => names(a) === 'Beurre,Pain', 'tâches revenues', MORE); await until(() => a.state.pins.pp?.text === 'Chez Nora' && files(a) === 1, 'pense-bête et fichier revenus', MORE);

    // Le compte supprimé : ce téléphone et l'autre gardent leurs données.
    b = await phone(); await login(b, email); await is(b, 'ok'); await until(() => names(b) === 'Beurre,Pain', 'reçues sur B', MORE);
    await data(a); await a.page.getByText('Supprimer mon compte en ligne').click(); await a.page.getByLabel('Mot de passe du compte').fill('pas-le-bon-mot'); await a.tap('Continuer'); await a.tap('Supprimer mon compte'); await a.page.locator('[role=alertdialog] [role=alert]').waitFor(); await a.page.getByLabel('Mot de passe du compte').fill(PASSWORD); await a.tap('Continuer'); await a.page.getByText('Ce compte ne pourra pas être récupéré.').waitFor(); await a.tap('Supprimer mon compte');
    await until(async () => !(await a.etat()).email, 'compte fermé', MORE); assert.equal(sql(`select count(*) from auth.users where id = '${user}'`), '0'); assert.equal(names(a), 'Beurre,Pain'); // En ligne, la base appelle « menage » aussitôt ; ici, elle n'en connaît pas l'adresse.
    assert.equal((await call('menage', {}, { 'x-menage': sql("select value from app_config where key = 'menage_token'") })).status, 200); assert.equal((await admin.storage.from('fichiers').list(user)).data.length, 0);
    await options(b); await b.page.getByText('Gestion du compte', { exact: true }).first().click(); await until(async () => !(await b.etat()).email, 'B l’apprend', 65000); assert.equal(names(b), 'Beurre,Pain');
  } catch (e) { await failed(e, a, b); } finally { await a.context.close(); await b?.context.close(); }
});

test('mot de passe oublié au téléphone : le code reçu par e-mail a huit chiffres, et il est demandé en entier', async () => {
  const email = mail(), a = await phone(), word = 'un-autre-mot-de-passe';
  try {
    await login(a, email, true); await a.page.evaluate(() => window.mana.signOut()); await until(async () => !(await a.etat()).email, 'dehors'); await options(a); await a.page.getByText('Gestion du compte', { exact: true }).first().click(); await a.page.getByRole('button', { name: /^(J’ai déjà un compte|Se connecter)$/ }).first().click();
    await a.tap('Mot de passe oublié ?'); await a.page.getByLabel('Adresse e-mail').fill(email); await a.tap('Recevoir un code'); await a.page.getByText('L’envoi d’e-mails n’est pas encore ouvert.').waitFor();
    sql("insert into app_config values ('mail_from', 'Todo Mana <x@exemple.fr>') on conflict (key) do nothing"); await a.tap('Recevoir un code'); const field = a.page.getByLabel('Code reçu par e-mail'); await field.waitFor();
    const code = got.at(-1).text.match(/^\d{8}$/m)[0]; assert.deepEqual(got.at(-1).to, [email]);
    await field.fill(code); assert.equal(await field.inputValue(), `${code.slice(0, 4)} ${code.slice(4)}`); await a.page.getByLabel('Nouveau mot de passe').fill(word); await a.tap('Changer le mot de passe'); await until(async () => (await a.etat()).email === email, 'connecté', MORE); assert.ok((await visitor().auth.signInWithPassword({ email, password: word })).data.session);
  } catch (e) { await failed(e, a); } finally { await a.context.close(); }
});
