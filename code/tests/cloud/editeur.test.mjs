/** Mise en forme, fichiers d'une note, catégories et criticité, entre deux vraies applications reliées au même compte. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test, { after, before } from 'node:test';
import { addTask, context, noteText, until } from '../app/outils.mjs';
import { choose, join, line, open, page, prepare, sign } from './appareils.mjs';
import { admin } from './outils.mjs';

let online;
before(async () => { online = await prepare(); });
after(async () => { await online.close(); });

const TEXT = '[aria-label="Texte de la note"]', state = (x) => x.page.evaluate(async () => (await window.mana.load()).state), one = async (x, t) => Object.values((await state(x))[t]).find((v) => t !== 'tasks' || v.title === 'Affiches');

test('une note mise en forme, son fichier, une catégorie et une criticité arrivent sur l’autre appareil, et survivent à une version d’avant', async () => {
  const email = `app-${crypto.randomUUID().slice(0, 8)}@exemple.fr`, a = await open(); let b;
  try {
    // Fait avant le compte : tout part à la première liaison, sauf le fichier, gardé sur ce PC.
    await page(a, 'Tâches'); await addTask(a.page, 'Affiches'); await context(a.page, '.task:has-text("Affiches")'); await a.page.click('.ctx [aria-label="Criticité : Haute"]');
    await context(a.page, '.task:has-text("Affiches")'); await a.page.click('.ctx >> text="Catégories"'); await a.page.fill('[aria-label="Nouvelle catégorie"]', 'Mairie'); await a.page.keyboard.press('Enter'); await a.page.click('.dlg >> text="Terminé"');
    await page(a, 'Notes'); await a.page.click('[aria-label="Nouvelle note"]'); await a.page.keyboard.type('Vide-grenier'); await a.page.keyboard.press('Enter'); await a.page.keyboard.type('Stands '); await a.page.click('.fmt [aria-label="Gras"]'); await a.page.keyboard.type('quarante');
    await until(async () => (await one(a, 'notes')).rich.includes('"b":1'), 'gras');
    const plan = { due: '2027-01-14', start_at: '2027-01-14T09:00', end_at: '2027-01-14T11:00' }; await a.page.evaluate(([id, set]) => window.mana.apply([{ table: 'tasks', id, set }]), [(await one(a, 'tasks')).id, plan]);
    const user = await join(a, email);
    b = await open(); await sign(b, email, false); await line(b, 'Synchronisé');
    await page(b, 'Tâches'); await b.page.waitForSelector('.task:has-text("Affiches") .lv.haute', { timeout: 15000 }); await b.page.waitForSelector('.task:has-text("Affiches") .cat >> text="Mairie"', { timeout: 15000 }); const got = await one(b, 'tasks'); assert.deepEqual({ due: got.due, start_at: got.start_at, end_at: got.end_at }, plan, 'le début et la fin arrivent aussi');
    await page(b, 'Notes'); await until(async () => (await noteText(b.page)) === 'Stands quarante', 'note reçue', 15000); assert.equal(await b.page.textContent(TEXT + ' strong'), 'quarante');

    // Écrit sur B pendant que la note est ouverte sur A.
    await b.page.click(TEXT + ' >> text="quarante"'); await b.page.keyboard.press('Control+End'); await b.page.keyboard.press('Enter'); await b.page.click('.fmt [aria-label="Italique"]'); await b.page.keyboard.type('prévoir la pluie');
    await page(a, 'Notes'); await until(async () => (await a.page.textContent(TEXT)).includes('prévoir la pluie'), 'suite reçue sur A', 15000); assert.equal(await a.page.locator(TEXT + ' em').count(), 1);

    // Fichier joint à la note, en ligne ; puis retiré avec elle partout.
    fs.writeFileSync(path.join(a.dir, 'plan.txt'), 'allée nord'); await choose(a, path.join(a.dir, 'plan.txt')); await a.page.click('.fmt [aria-label="Joindre un fichier"]'); await a.page.click('.where button:has-text("En ligne")'); await a.page.waitForSelector('.file >> text="plan.txt"');
    await b.page.waitForSelector('.file >> text="plan.txt"', { timeout: 15000 }); const f = await one(b, 'files'); assert.equal(f.kind, 'note'); await until(() => fs.existsSync(path.join(b.dir, 'donnees', 'fichiers', f.id, 'plan.txt')), 'fichier reçu', 20000);

    // Un rythme de la 0.4.6.1 passe par le serveur tel quel. Cochée sur B, la tâche suivante arrive sur A.
    const due = '2027-01-04', rent = async (x) => Object.values((await state(x)).tasks).filter((t) => t.title === 'Loyer').map((t) => [t.done, t.due, t.repeat].join(' ')).sort().join(); await page(a, 'Tâches'); await addTask(a.page, 'Loyer'); await a.page.click('.tt:text("Loyer")'); await a.page.fill('#due', due);
    await a.page.selectOption('#rep', 'perso'); await a.page.fill('.dlg [aria-label="Nombre"]', '2'); await a.page.selectOption('[aria-label="Fin de la répétition"]', 'fois'); await a.page.fill('[aria-label="Nombre de fois"]', '3'); await a.page.click('.dlg >> text="Enregistrer"');
    await until(async () => (await rent(b)) === `false ${due} semaine;n=2;jours=1;fois=3`, 'rythme reçu', 15000); await page(b, 'Tâches'); await b.page.click('[aria-label="Terminer : Loyer"]'); await until(async () => (await rent(a)) === `false 2027-01-18 semaine;n=2;jours=1;fois=2,true ${due} `, 'suivante reçue', 15000); await page(a, 'Notes'); await page(b, 'Notes');

    // Une version d'avant ne connaît que le texte seul : ce qu'elle écrit arrive, et le reste garde sa mise en forme.
    const n = await one(a, 'notes'), id = Object.keys((await state(a)).notes)[0]; const { error } = await admin.from('notes').update({ body: n.body + '\ndepuis le téléphone', updated_at: new Date().toISOString() }).eq('user_id', user).eq('id', id); assert.equal(error, null);
    for (const x of [a, b]) { await until(async () => (await noteText(x.page)).endsWith('\ndepuis le téléphone'), 'texte de l’ancienne version', 15000); assert.equal(await x.page.textContent(TEXT + ' strong'), 'quarante'); }

    // Catégorie renommée sur B, puis supprimée.
    const c = Object.keys((await state(b)).categories)[0]; await b.page.evaluate((i) => window.mana.apply([{ table: 'categories', id: i, set: { name: 'Ville' } }]), c); await page(a, 'Tâches'); await a.page.waitForSelector('.cat >> text="Ville"', { timeout: 15000 });
    await context(a.page, '.task:has-text("Affiches")'); await a.page.click('.ctx >> text="Catégories"'); await a.page.click('[aria-label="Modifier « Ville »"]'); await a.page.click('text="Supprimer cette catégorie"'); await a.page.click('[role=alertdialog] .btn.red'); await a.page.click('.dlg >> text="Terminé"');
    await page(b, 'Tâches'); await until(async () => !Object.keys((await state(b)).categories).length && !(await one(b, 'tasks')).categories, 'catégorie retirée sur B', 15000); assert.equal((await admin.from('categories').select('id').eq('user_id', user)).data.length, 0);
    await page(a, 'Notes'); await a.page.click('.ne .foot >> text="Supprimer"'); await a.page.click('.ask >> text="Supprimer"', { timeout: 1500 }).catch(() => {}); await until(async () => !(await one(b, 'notes')) && !(await one(b, 'files')), 'note et fichier retirés sur B', 15000);
    await until(async () => !(await admin.storage.from('fichiers').list(user)).data.length, 'fichier effacé en ligne', 15000);
    assert.deepEqual([...a.errors, ...b.errors], []);
  } catch (e) { e.message += '\n' + online.logs.slice(-8).join(''); await a.page.screenshot({ path: '/tmp/ea.png' }).catch(() => {}); await b?.page.screenshot({ path: '/tmp/eb.png' }).catch(() => {}); throw e; } finally { await a.stop(); await b?.stop(); }
});
