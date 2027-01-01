/** Un appareil revient après l'effacement des données en ligne, trente jours après l'arrêt de la sauvegarde : il ne doit rien perdre, et tout renvoyer. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test, { after, before } from 'node:test';
import { until, wait } from '../app/outils.mjs';
import { start, stop, Telephone } from '../mobile/outils.mjs';
import { CONFIG, open, prepare, sign, status, userOf } from './appareils.mjs';
import { admin, member, PASSWORD, sql, turnOff, turnOn } from './outils.mjs';

let online;
before(async () => { online = await prepare(); await start(); });
after(async () => { await stop(); await online.close(); });

const AWAY = { url: 'http://127.0.0.1:9', powersync: 'http://127.0.0.1:9' };
const task = (id, title, more = {}) => ({ table: 'tasks', id, set: { list_id: 'tasks', title, position: 50, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...more } });
const pc = { apply: (x, ops) => x.page.evaluate((o) => window.mana.apply(o), ops), names: (x) => x.page.evaluate(async () => Object.values((await window.mana.load()).state.tasks).map((t) => t.title).sort().join()), etat: (x) => status(x) };
const inCloud = async (user) => (await admin.from('tasks').select('title').eq('user_id', user)).data.map((x) => x.title).sort().join();
/** Rallumée, puis la page « Gestion du compte » ouverte : l'état est redemandé sans attendre le prochain contrôle. */
const seen = async (user, page) => { turnOn(user); await page.evaluate(() => window.mana.refreshCloud()); };
const ok = (get) => until(async () => (await get()).sync === 'ok', 'synchronisé', 25000).catch(async (e) => { throw new Error(e.message + JSON.stringify(await get())); });
const many = (n) => Array.from({ length: n }, (_, i) => task(`t${String(i).padStart(2, '0')}`, `Tâche ${String(i).padStart(2, '0')}`));
const titles = (n) => many(n).map((t) => t.set.title);
/** Sauvegarde éteinte il y a 31 jours, puis ce que fait la nuit : lignes, et fichiers. */
const erase = async (user) => {
  turnOff(user, 31); sql(`select prive.erase_online('${user}')`);
  const { data } = await admin.storage.from('fichiers').list(user); if (data.length) await admin.storage.from('fichiers').remove(data.map((f) => `${user}/${f.name}`));
  assert.equal(await inCloud(user), '');
};

// Cinq lignes : sous le seuil des grandes suppressions. Cinquante : au-dessus.
for (const n of [5, 50]) test(`deux PC et ${n} tâches : rien n’est perdu, changements hors ligne compris`, async () => {
  const email = `retour-${crypto.randomUUID().slice(0, 8)}@exemple.fr`; let a = await open(), b = await open();
  try {
    await pc.apply(a, many(n)); await sign(a, email, true); await until(() => userOf(email).catch(() => false), 'compte créé', 15000); const user = await userOf(email); await seen(user, a.page); await ok(() => status(a));
    await sign(b, email, false); await ok(() => status(b)); await until(async () => (await pc.names(b)) === titles(n).join(), 'reçues sur B', 20000);
    await b.app.close(); await a.app.close();
    // B travaille sans Internet, avant et après l'effacement.
    b = await open(b.dir, AWAY); await pc.apply(b, [{ table: 'tasks', id: 't00', set: { title: 'Changée hors ligne', updated_at: new Date().toISOString() } }]);
    await erase(user);
    await pc.apply(b, [task('neuve', 'Nouvelle hors ligne')]); const mine = await pc.names(b); await b.app.close();
    // A s'ouvre, sauvegarde éteinte : il garde tout. Puis la personne la rallume.
    a = await open(a.dir); await until(async () => (await status(a)).sync === 'off', 'arrêté', 15000); assert.equal(await pc.names(a), titles(n).join());
    await seen(user, a.page); await ok(() => status(a));
    assert.equal(await pc.names(a), titles(n).join()); await until(async () => (await inCloud(user)) === titles(n).join(), 'A a tout renvoyé', 20000);
    b = await open(b.dir); await ok(() => status(b)); await until(async () => (await inCloud(user)) === mine, 'B a renvoyé ses changements', 20000); await wait(2000);
    assert.equal(await pc.names(b), mine); await until(async () => (await pc.names(a)) === mine, 'A reçoit les changements de B', 20000);
    // La vie reprend : une vraie suppression passe d'un appareil à l'autre.
    await pc.apply(b, [{ table: 'tasks', id: 't01', set: null }]); await until(async () => !(await pc.names(a)).includes('Tâche 01'), 'suppression reçue', 20000);
  } finally { await a.app.close().catch(() => {}); await b.app.close().catch(() => {}); }
});

test('un téléphone seul revient quand la sauvegarde a déjà été rallumée ailleurs, et ses fichiers repartent', async () => {
  const m = await member('retour'), phone = async () => { const t = new Telephone({ cloud: CONFIG }); await t.open(); await t.tap('Commencer sans compte'); await t.tap('Non'); await t.tap('Non'); await until(async () => (await t.etat()).open, 'compte prêt'); return t; };
  const t = await phone(), names = () => Object.values(t.state.tasks).map((x) => x.title).sort().join();
  try {
    turnOn(m.id); await t.apply(many(5));
    await t.tab('Options'); await t.page.getByText('Gestion du compte', { exact: true }).first().click(); await t.page.getByText('J’ai déjà un compte').click(); await t.page.getByLabel('Adresse e-mail').fill(m.email); await t.page.getByLabel('Mot de passe').fill(PASSWORD); await t.page.locator('form button.btn').first().click();
    await ok(() => t.etat()); t.picks.push([{ name: 'recette.txt', bytes: Buffer.from('du sel') }]); await t.page.evaluate(() => window.mana.attach('t00', true)); await until(async () => (await admin.storage.from('fichiers').list(m.id)).data.length === 1, 'fichier en ligne', 20000);
    const url = t.page.url(); await wait(3000); await t.page.goto('about:blank'); await erase(m.id); turnOn(m.id);
    await t.page.goto(url); await t.page.waitForSelector('.tm'); await until(async () => (await inCloud(m.id)) === titles(5).join(), 'tout est renvoyé', 25000); await ok(() => t.etat()); await wait(2000);
    assert.equal(names(), titles(5).join()); await until(async () => (await admin.storage.from('fichiers').list(m.id)).data.length === 1, 'fichier renvoyé', 20000);
  } finally { await t.context.close(); }
});
