/** Données chiffrées sur un appareil et synchronisées : la copie du cloud et sa file d'attente le sont aussi, et l'autre appareil ne voit pas de différence. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test, { after, before } from 'node:test';
import { addTask, noteRescue, settings, until } from '../app/outils.mjs';
import { attach, join, line, open, page, prepare, sign, titles } from './appareils.mjs';
import { admin } from './outils.mjs';

let online;
before(async () => { online = await prepare(); });
after(async () => { await online.close(); });

/** Fichiers où l'un de ces textes se lit, dans les deux façons d'écrire de Chromium et de SQLite. */
const readable = (dir, ...words) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name)).filter((f) => { let b; try { b = fs.readFileSync(f); } catch { return false; } return words.some((w) => b.includes(w) || b.includes(Buffer.from(w, 'utf16le'))); }).map((f) => path.relative(dir, f));
const plain = (f) => fs.readFileSync(f).subarray(0, 15).toString() === 'SQLite format 3';
const content = async (user, name) => { const l = (await admin.storage.from('fichiers').list(user)).data; for (const f of l) { const t = await (await admin.storage.from('fichiers').download(`${user}/${f.name}`)).data.text(); if (t === name) return true; } return false; };

test('un code choisi sur un appareil synchronisé : rien de lisible ici, tout continue de passer, même après un redémarrage', async () => {
  const email = `app-${crypto.randomUUID().slice(0, 8)}@exemple.fr`; let a = await open(), b; const data = path.join(a.dir, 'donnees'), base = path.join(data, 'cloud.db');
  try {
    await addTask(a.page, 'Vide-grenier'); const user = await join(a, email);
    b = await open(); await sign(b, email, false); await line(b, 'Synchronisé'); await page(b, 'Tâches'); await until(async () => (await titles(b)).includes('Vide-grenier'), 'première tâche sur B');
    assert.ok(plain(base)); assert.ok(readable(data, 'Vide-grenier').length >= 2);
    await settings(a.page, 'Sécurité'); await a.page.click('text="Choisir un code"'); await a.page.fill('#lknew', '4829'); await a.page.fill('#lkagain', '4829'); await a.page.press('#lkagain', 'Enter'); await noteRescue(a.page, 'Activer'); await a.page.waitForSelector('text=Vos données sont chiffrées sur ce PC.');
    await line(a, 'Synchronisé'); assert.equal(plain(base), false); assert.deepEqual(readable(data, 'Vide-grenier', email), []);

    // Dans les deux sens, avec un fichier de chaque côté.
    await page(a, 'Tâches'); await addTask(a.page, 'Louer la salle'); await a.page.click('.tt:text("Louer la salle")'); await attach(a, 'devis.txt', 'devis de la salle');
    await until(async () => (await titles(b)).includes('Louer la salle'), 'A vers B', 20000); await until(() => content(user, 'devis de la salle'), 'fichier de A en ligne, lisible', 20000);
    await b.page.click('.tt:text("Vide-grenier")'); await attach(b, 'plan.txt', 'plan des tables'); await addTask(b.page, 'Imprimer le plan'); await until(async () => (await titles(a)).includes('Imprimer le plan'), 'B vers A', 20000);
    await a.page.click('.tt:text("Vide-grenier")'); await a.page.waitForSelector('.file:has-text("plan.txt")'); const held = async () => { const s = await a.page.evaluate(async () => (await window.mana.load()).state); const f = Object.values(s.files).find((x) => x.name === 'plan.txt'); return f && fs.existsSync(path.join(data, 'fichiers', f.id)) && fs.readdirSync(path.join(data, 'fichiers', f.id)).length > 0; };
    await until(held, 'fichier de B reçu sur A', 40000); assert.deepEqual(readable(data, 'Louer la salle', 'devis', 'plan', 'Imprimer le plan'), []);

    // Fermé, puis rouvert : avant le code, rien ne s'échange ; après, ce qui a changé ailleurs arrive et la file repart.
    await a.stop(); await addTask(b.page, 'Pendant la fermeture'); a = await open(a.dir, {}, { main: false }); a.page = await until(() => a.app.windows().find((w) => w.url().includes('role=main')), 'fenêtre'); await a.page.waitForSelector('#lock');
    assert.equal(await a.page.locator('text=Vide-grenier').count(), 0); await a.page.fill('#lock', '4829'); await a.page.press('#lock', 'Enter'); await a.page.waitForSelector('nav'); await line(a, 'Synchronisé'); await page(a, 'Tâches'); await until(async () => (await titles(a)).includes('Pendant la fermeture'), 'changement reçu après le code', 20000);
    await addTask(a.page, 'Après le code'); await until(async () => (await titles(b)).includes('Après le code'), 'A vers B, après le redémarrage', 20000); assert.deepEqual(readable(data, 'Pendant la fermeture', 'Après le code'), []);

    // Retirer le code : la copie du cloud redevient ordinaire, sans rien renvoyer deux fois.
    await settings(a.page, 'Sécurité'); await a.page.click('text="Retirer"'); await a.page.fill('#lkold', '4829'); await a.page.click('.dlg button:text-is("Retirer le code")'); await a.page.waitForSelector('.toast:has-text("sans code")'); await line(a, 'Synchronisé'); assert.ok(plain(base));
    await page(a, 'Tâches'); await addTask(a.page, 'Sans code'); await until(async () => (await titles(b)).includes('Sans code'), 'A vers B, sans code', 20000); const want = ['Après le code', 'Imprimer le plan', 'Louer la salle', 'Pendant la fermeture', 'Sans code', 'Vide-grenier'];
    assert.deepEqual((await admin.from('tasks').select('title').eq('user_id', user)).data.map((t) => t.title).sort((x, y) => x.localeCompare(y, 'fr')), want); assert.deepEqual([...a.errors, ...b.errors], []);
  } catch (e) { e.message += '\n' + online.logs.slice(-6).join(''); for (const [i, x] of [a, b].entries()) await x?.page?.screenshot({ path: `/tmp/k${i}.png` }).catch(() => {}); throw e; } finally { await a.stop(); await b?.stop(); }
});
