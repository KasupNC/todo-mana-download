/** La « Corbeille » du téléphone : mêmes règles que sur Windows (tests/app/corbeille.test.mjs). */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { addDays } from '../../src/coeur/dates.ts';
import { exemples, start, stop, Telephone } from './outils.mjs';

const now = '2026-12-26T04:00:00.000Z', day = '2026-12-26';
const plein = (x = {}) => new Telephone({ state: exemples(day, addDays(day, 1), addDays(day, 6), addDays(day, -1)), marks: { device: 'moi' }, ...x });
const until = async (f, why = 'attendu') => { for (let i = 0; i < 80; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 25)); } assert.fail(why); };
const plain = (s) => s.replace(/\u00a0/g, ' '), rows = async (p) => (await p.$$eval('.bin li', (l) => l.map((e) => e.querySelector('b').textContent + ' | ' + e.querySelector('small').textContent))).map(plain), count = (t) => Object.keys(t.state.bin).length;
const bin = async (t, p) => { await t.tab('Listes'); await p.locator('.tobin button').click(); await p.getByRole('heading', { name: 'Corbeille' }).waitFor(); };
const yes = (p) => p.locator('.ask .btn.red').click(), toast = (p, text) => p.locator('.toast', { hasText: text }).waitFor();
before(start); after(stop);

test('tâche, étape, liste, note, pense-bête et fichier passent par la Corbeille, puis reviennent un par un ou d’un coup', async () => {
  const t = plein(); t.state.files.f1 = { id: 'f1', kind: 'attachment', task_id: 'v1', name: 'plan.pdf', mime: '', size: 4, tone: '', position: 1, place: 'moi' }; t.files.set('/data/fichiers/f1/plan.pdf', Buffer.from('plan'));
  let n = 0; const p = await t.open({ now }), tick = () => p.clock.setFixedTime(new Date(Date.parse(now) + ++n * 1000)); // l'heure avance entre deux suppressions
  await p.getByText('Préparer l’affiche').click(); await p.getByRole('button', { name: 'Actions pour l’étape : Imprimer vingt copies' }).tap(); await p.locator('.sheet').getByText('Supprimer l’étape').click(); await toast(p, 'Étape supprimée');
  await tick(); await t.tap('Retirer le fichier plan.pdf'); await toast(p, 'Fichier retiré'); await tick(); await t.tap('Supprimer la tâche'); await p.locator('.ask').getByText('Vous pourrez le retrouver pendant 30 jours dans la « Corbeille ».').waitFor(); await yes(p); await toast(p, 'Tâche supprimée');
  await t.tab('Listes'); await t.tap('Actions pour la liste Courses'); await p.locator('.sheet').getByText('Supprimer la liste').click(); await p.locator('.ask').getByText('Ses 4 tâches seront supprimées aussi.').waitFor(); await yes(p);
  await t.tab('Notes'); await p.getByText('Idées pour le stand').click(); await t.tap('Supprimer la note'); await yes(p); await t.tab('Pense-bêtes'); await p.locator('[data-pin=p3]').getByRole('button', { name: 'Supprimer ce pense-bête' }).click(); await p.locator('.ask').getByText('Il quittera aussi l’écran d’accueil.').waitFor(); await yes(p);
  await bin(t, p); assert.deepEqual((await rows(p)).sort(), ['Idées pour le stand | Note', 'Imprimer vingt copies | Étape de « Préparer l’affiche du vide-grenier »', 'plan.pdf | Fichier joint à « Préparer l’affiche du vide-grenier »', 'Préparer l’affiche du vide-grenier | Tâche de « Vide-grenier », avec 3 étapes', 'À rappeler | Pense-bête', '🛒 Courses | Liste, avec 4 tâches'].sort());
  await p.getByText('Supprimé : aujourd’hui · Encore 30 jours').first().waitFor(); assert.equal(await p.locator('nav.nav [aria-current=page]').textContent(), 'Listes', 'la barre du bas reste');
  await p.getByRole('button', { name: 'Restaurer Imprimer vingt copies' }).click({ force: true }); await toast(p, 'Restaurez d’abord sa tâche.'); assert.equal(count(t), 6);
  await t.tap('Restaurer Préparer l’affiche du vide-grenier'); await toast(p, 'Tâche restaurée'); await until(() => t.state.tasks.v1 && count(t) === 5); await t.tap('Annuler'); await until(() => !t.state.tasks.v1 && count(t) === 6, 'annulé');
  // Le widget de ce pense-bête est parti entre-temps : il revient, mais pas « posé ».
  t.lost.add('p3'); await p.locator('.bin b', { hasText: 'À rappeler' }).click(); await p.locator('.sheet').getByText('Restaurer', { exact: true }).click(); await toast(p, 'Pense-bête restauré'); await until(() => t.state.pins.p3 && t.state.pin_windows.p3.shown === false, 'plus posé');
  await t.tap('Tout restaurer'); await p.getByText('La Corbeille est vide.').waitFor(); await toast(p, '5 éléments restaurés'); await until(() => !count(t) && t.state.steps.e3 && t.state.files.f1 && t.state.lists.courses && t.state.notes.n1);
  assert.equal(Object.values(t.state.tasks).filter((x) => x.list_id === 'courses').length, 4); assert.ok(t.files.has('/data/fichiers/f1/plan.pdf')); assert.deepEqual(t.errors, []);
});

test('les fichiers restent tant que la Corbeille les garde, et s’effacent avec elle ; après trente jours, tout part seul', async () => {
  const t = plein(); t.state.files.f1 = { id: 'f1', kind: 'attachment', task_id: 'c2', name: 'plan.pdf', mime: '', size: 4, tone: '', position: 1, place: 'moi' }; t.files.set('/data/fichiers/f1/plan.pdf', Buffer.from('plan'));
  let p = await t.open({ now }); await t.tab('Listes'); await p.getByText('Courses').first().click();
  for (const id of ['c2', 'c3']) { await t.finger(p.locator(`[data-task=${id}] .t`), [], { hold: 500 }); await p.locator('.sheet').getByText('Supprimer la tâche').click(); await yes(p); await p.locator('.ask').waitFor({ state: 'hidden' }); }
  p = await t.again(); await t.tab('Listes'); await until(() => t.calls.some(([n]) => n === 'clean')); assert.ok(t.files.has('/data/fichiers/f1/plan.pdf'), 'le fichier attend dans la Corbeille');
  await t.finger(p.locator('.tobin button'), [], { hold: 700 }); assert.deepEqual(await p.locator('.sheet .menu button').allInnerTexts(), ['Ouvrir la Corbeille', 'Tout restaurer', 'Vider la Corbeille']); await p.locator('.sheet').getByText('Vider la Corbeille').click();
  assert.match(plain(await p.locator('.ask').textContent()), /Vider la « Corbeille » \?.*2 éléments.*revenir en arrière/s); await yes(p); await toast(p, 'Corbeille vidée'); assert.equal(await p.locator('.toast button').count(), 0); await until(() => !t.files.has('/data/fichiers/f1/plan.pdf'), 'effacé tout de suite'); assert.equal(count(t), 0);
  await p.locator('.tobin button').click(); await p.getByText('La Corbeille est vide.').waitFor(); assert.equal(await p.getByRole('button', { name: 'Vider' }).count(), 0);
  t.state.bin.vieux = { id: 'vieux', kind: 'task', name: 'Ancienne', source: '', at: new Date(Date.parse(now) - 30.1 * 864e5).toISOString(), ops: '[]' }; p = await t.again(); await t.emit('resume', t.status()); await until(() => !count(t), 'trente jours passés'); assert.deepEqual(t.errors, []);
});

test('vider la Corbeille avec sa phrase, même sans les autres questions', async () => {
  const t = plein(), p = await t.open({ now }); await t.tab('Options'); await p.getByText('Paramètres').click(); await p.getByText('Suppressions').click();
  const sw = p.getByRole('switch', { name: 'Demander ma phrase avant de vider la « Corbeille »' }); assert.equal(await sw.getAttribute('aria-checked'), 'false'); await sw.click(); await p.getByLabel('Votre phrase de confirmation').last().fill('Je vide tout'); await p.getByText('Elle s’affichera avant de vider la « Corbeille »').waitFor();
  await until(() => t.state.settings.askText?.value === '"Je vide tout"'); for (let i = 0; i < 2; i++) await t.back(); await t.tab('Ma journée'); await t.finger(p.locator('[data-task=t1] .t'), [], { hold: 500 }); await p.locator('.sheet').getByText('Supprimer la tâche').click(); assert.equal(await p.locator('.ask input').count(), 0, 'les autres suppressions gardent leur question'); await yes(p);
  await bin(t, p); await t.tap('Vider'); await p.locator('.ask').getByText('Je vide tout').waitFor(); assert.ok(await p.locator('.ask .btn.red').isDisabled()); await p.locator('.ask input').fill('Je vide tout'); await yes(p); await p.getByText('La Corbeille est vide.').waitFor(); assert.deepEqual(t.errors, []);
});
