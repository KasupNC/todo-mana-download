/** La sauvegarde automatique du téléphone : mêmes règles que sur Windows (tests/app/copies.test.mjs). */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { addDays } from '../../src/coeur/dates.ts';
import { exemples, start, stop, Telephone } from './outils.mjs';

const now = '2026-12-26T04:00:00.000Z', day = '2026-12-26', HERE = 'Download/Todo Mana Essai/Sauvegardes automatiques', HEAD = 'Todo Mana Essai Téléphone d’essai';
const plein = (x = {}) => new Telephone({ state: exemples(day, addDays(day, 1), addDays(day, 6), addDays(day, -1)), marks: { device: 'moi' }, ...x });
const until = async (f, why = 'attendu', n = 120) => { for (let i = 0; i < n; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 25)); } assert.fail(why); };
const names = (t, folder = HERE) => [...(t.folders.get(folder)?.keys() ?? [])].sort(), opt = (t, k) => JSON.parse(t.state.settings[k]?.value ?? 'null'), put = (t, o) => t.change(Object.entries(o).map(([id, x]) => ({ table: 'settings', id, set: { value: JSON.stringify(x) } })));
const shut = (b) => Buffer.from(b).subarray(0, 8).toString() === 'TODOMANA', toast = (p, text) => p.locator('.toast', { hasText: text }).waitFor();
const go = async (t, p) => { await t.tab('Options'); await p.getByText('Sauvegarder').first().click(); await p.getByRole('heading', { name: 'Sauvegarde automatique' }).waitFor(); };
const line = (p, name) => p.getByRole('button', { name: new RegExp('^' + name) }), pick = async (p, name, choice) => { await line(p, name).click(); await p.locator('.sheet').getByText(choice, { exact: true }).click(); };
const word = async (p, w, again = w) => { await p.getByLabel('Mot de passe des copies').fill(w); await p.getByLabel('Retapez ce mot de passe').fill(again); };
before(start); after(stop);

test('allumée : une copie tout de suite dans « Téléchargements » ; anciennes retirées, copie manquée rattrapée quand la personne est calme', async () => {
  const t = plein(), p = await t.open({ now }); await go(t, p); assert.equal(await p.getByText('Copies gardées').count(), 0);
  await pick(p, 'Fréquence', 'Tous les jours'); await until(() => names(t).length === 1, 'première copie'); assert.deepEqual(names(t), [`${HEAD} 2026-12-26 15h00.todomana`]); await p.getByText('Aujourd’hui à 15:00').waitFor();
  await p.getByText('Téléchargements/Todo Mana Essai/Sauvegardes automatiques').waitFor(); assert.equal(opt(t, 'autoBackup'), 'jour'); assert.ok(!shut(t.folders.get(HERE).get(names(t)[0])));
  // Dix autres copies, une coupée au milieu, et un fichier qui n'est pas à nous.
  const d = t.folders.get(HERE); for (let i = 10; i < 20; i++) d.set(`${HEAD} 2026-12-${i} 08h00.todomana`, Buffer.from('x')); d.set(`${HEAD} 2026-12-25 08h00.todomana.partiel`, Buffer.from('x')); d.set('photo.todomana', Buffer.from('x'));
  await pick(p, 'Copies gardées', '5 copies'); await p.clock.setFixedTime(new Date('2026-12-26T04:01:00Z')); await t.tap('Faire une copie maintenant'); await until(() => names(t).length === 6, 'rangé'); assert.deepEqual(names(t).filter((x) => x.startsWith(HEAD)).map((x) => x.slice(HEAD.length + 1, HEAD.length + 11)), ['2026-12-17', '2026-12-18', '2026-12-19', day, day]); assert.ok(d.has('photo.todomana'));
  // Le lendemain : rien pendant que la personne touche l'écran, puis la copie se fait seule.
  await p.clock.setFixedTime(new Date('2026-12-27T04:00:00Z')); await p.locator('h1').click(); await p.waitForTimeout(1500); assert.ok(!names(t).some((x) => x.includes('2026-12-27')), 'pas pendant qu’elle se sert de Todo Mana');
  await p.clock.setFixedTime(new Date('2026-12-27T04:00:06Z')); await until(() => names(t).some((x) => x.includes('2026-12-27')), 'rattrapée'); assert.equal(await p.locator('.toast').count(), 0);
  await pick(p, 'Fréquence', 'Jamais'); await p.getByText('la copie se fait à sa prochaine ouverture').waitFor(); assert.equal(opt(t, 'autoBackup'), 'non');
  // Une copie s'ouvre comme une sauvegarde.
  t.picks.push([{ name: 'a.todomana', bytes: d.get(names(t).at(-2)) }]); await t.tap('Choisir un fichier'); await p.getByText('Sauvegarde complète reconnue').waitFor(); assert.deepEqual(t.errors, []);
});

test('un autre dossier, un dossier refusé, un dossier disparu : dit une fois, réessayé, l’ancien reste', async () => {
  const t = plein(), SD = 'content://com.android.externalstorage.documents/tree/1A2B-3C4D%3ACopies%2FMana', p = await t.open({ now }); await go(t, p); await pick(p, 'Fréquence', 'Toutes les semaines'); await until(() => names(t).length === 1);
  const other = async () => { await line(p, 'Dossier').click(); await p.locator('.sheet').getByText('Choisir un autre dossier').click(); };
  t.folder = 'refus'; await other(); await toast(p, 'L’ancien dossier est gardé.'); assert.equal(opt(t, 'autoFolder'), HERE); t.folder = ''; await other(); await p.locator('.sheet').waitFor({ state: 'hidden' }); assert.equal(opt(t, 'autoFolder'), HERE);
  t.folder = SD; await other(); await p.getByText('Carte mémoire ou clé USB/Copies/Mana').waitFor(); await until(() => names(t, SD).length === 1 && t.calls.at(-1)[0] === 'copies', 'copie dans le nouveau dossier'); assert.equal(names(t).length, 1, 'l’ancienne reste');
  // Carte retirée : la copie échoue sans bruit, l'écran le dit une fois, puis « Réessayer » suffit quand elle revient.
  const kept = t.folders.get(SD); t.folders.delete(SD); await t.back(); await p.clock.setFixedTime(new Date('2027-01-05T04:00:00Z')); await p.waitForTimeout(1200); await p.clock.setFixedTime(new Date('2027-01-05T04:00:06Z')); await toast(p, 'La copie automatique n’a pas pu se faire.');
  await p.getByText('Sauvegarder').first().click(); await p.getByText('Le dossier est introuvable').waitFor(); const n = t.calls.filter(([x]) => x === 'copyWrite').length; await p.clock.setFixedTime(new Date('2027-01-05T04:10:00Z')); await p.waitForTimeout(1200); assert.equal(t.calls.filter(([x]) => x === 'copyWrite').length, n, 'une demi-heure entre deux essais');
  t.folders.set(SD, kept); await t.tap('Réessayer'); await until(() => names(t, SD).length === 2, 'copie après l’échec'); await p.getByText('Le dossier est introuvable').waitFor({ state: 'hidden' });
  t.full = 'place'; await p.clock.setFixedTime(new Date('2027-01-05T04:12:00Z')); await t.tap('Faire une copie maintenant'); await p.getByText('Libérez un peu d’espace sur ce téléphone.').waitFor(); assert.deepEqual(t.errors, []);
});

test('avant Android 10, la personne choisit le dossier ; sans dossier, rien ne s’allume', async () => {
  const t = plein({ android: 28 }), p = await t.open({ now }); await go(t, p); await pick(p, 'Fréquence', 'Tous les jours'); await until(() => t.calls.some(([n]) => n === 'pickFolder')); await p.waitForTimeout(200); assert.equal(opt(t, 'autoBackup'), null);
  t.folder = 'content://com.android.externalstorage.documents/tree/primary%3ACopies'; await pick(p, 'Fréquence', 'Tous les jours'); await p.getByText('Ce téléphone/Copies').waitFor(); await until(() => names(t, t.folder).length === 1); assert.deepEqual(t.errors, []);
});

test('mot de passe des copies : tout ce qui est déjà fait le prend, le change et le perd ; perdu par le téléphone, rien ne se fait en clair', async () => {
  const t = plein(), p = await t.open({ now }); await go(t, p); await pick(p, 'Fréquence', 'Tous les jours'); await until(() => names(t).length === 1); const d = t.folders.get(HERE), [one] = names(t), two = one.replace(day, '2026-12-20'); d.set(two, d.get(one));
  await line(p, 'Mot de passe').click(); await word(p, 'court'); await t.tap('Continuer'); await p.locator('.sheet .late').waitFor(); await word(p, 'renard bleu'); await t.tap('Continuer'); await toast(p, 'Vos copies automatiques sont protégées.'); assert.ok(shut(d.get(one)) && shut(d.get(two))); assert.ok(opt(t, 'autoLock'));
  const open = (name, w) => (t.picks.push([{ name: 'a.todomana', bytes: d.get(name) }]), p.evaluate(async (x) => { const f = await window.mana.pickBackup(); return f.locked ? !!(await window.mana.unlockBackup(f.token, x))?.known : 'clair'; }, w));
  assert.equal(await open(one, 'renard bleu'), true); await pick(p, 'Mot de passe', 'Changer le mot de passe'); await word(p, 'loutre verte'); await t.tap('Continuer'); await until(async () => (await open(one, 'loutre verte')) === true && (await open(two, 'loutre verte')) === true, 'changé'); assert.equal(await open(one, 'renard bleu'), false);
  // Le téléphone a perdu le mot de passe (réparation, données effacées) : la copie ne se fait pas, et le dit.
  const kept = t.secrets.copies; t.secrets.copies = ''; await p.clock.setFixedTime(new Date('2026-12-26T04:05:00Z')); await t.tap('Faire une copie maintenant'); await p.getByText('Ce téléphone ne peut plus lire le mot de passe').waitFor(); assert.equal(names(t).length, 2); t.secrets.copies = kept;
  await pick(p, 'Mot de passe', 'Retirer le mot de passe'); await p.locator('.ask').getByText('même celles déjà faites').waitFor(); await p.locator('.ask .btn.red').click(); await until(() => names(t).every((x) => !shut(d.get(x))), 'en clair'); await until(() => t.secrets.copies === '', 'mot de passe oublié'); assert.equal(opt(t, 'autoLock'), false); assert.deepEqual(t.errors, []);
});
