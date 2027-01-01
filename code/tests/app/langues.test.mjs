/** Langues : celle de Windows proposée au premier démarrage, le choix gardé, le changement dans Paramètres, et le français pour qui avait déjà Todo Mana. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { folder, launch, settings, until } from './outils.mjs';

const kept = (dir) => fs.readFileSync(`${dir}/donnees/langue`, 'utf8');
/** La vraie relance se ferait hors de portée de l'essai : on note qu'elle est demandée, puis on relance nous-mêmes. */
const relaunches = (x) => x.app.evaluate(({ app }) => { app.relaunch = (o) => { process.env.RELANCE = JSON.stringify(o); }; app.quit = () => { process.env.FIN = '1'; }; });
const asked = (x) => x.app.evaluate(() => process.env.RELANCE && process.env.FIN);

for (const [windows, locale, first, day] of [['es_MX:es', 'es-MX', 'bienvenida', 'Mi día'], ['en_GB', 'en-GB', 'Welcome', 'My Day'], ['de', 'en-US', 'Welcome', 'My Day'], ['fr_CA', 'fr-FR', 'Bienvenue', 'Ma journée']])
  test(`premier démarrage, Windows en « ${windows} »`, async () => {
    const x = await launch(folder(), { env: { LANGUAGE: windows }, welcome: true });
    await x.page.waitForSelector('.dlg');
    assert.equal(await x.page.evaluate(() => document.documentElement.lang), locale);
    assert.equal(kept(x.dir), locale.slice(0, 2));
    assert.ok((await x.page.textContent('.dlg')).includes(first)); assert.equal(await x.page.locator('.dlg button').count(), 2, 'la langue n’est pas redemandée');
    assert.ok(await x.page.locator(`nav button:has-text("${day}")`).count());
    await x.stop(); assert.deepEqual(x.errors, []);
  });

test('Paramètres : changer de langue ; les tâches restent', async () => {
  const x = await launch(); await x.page.fill('#add', 'Tâche en français'); await x.page.press('#add', 'Enter'); await x.page.waitForSelector('text="Tâche en français"'); await relaunches(x);
  await settings(x.page, 'Langues'); const rows = '[aria-label="Langue de Todo Mana"] button';
  assert.deepEqual(await x.page.$$eval(rows, (l) => l.map((b) => [b.textContent, b.ariaPressed, b.lang, !!b.querySelector('svg')])), [['Français', 'true', 'fr', true], ['English', 'false', 'en', true], ['Español', 'false', 'es', true]]);
  await x.page.click(`${rows} >> nth=0`); assert.equal(await x.page.locator('.dlg').count(), 0, 'déjà en français'); await x.page.click(`${rows}:has-text("Español")`); await x.page.click('.dlg button:text-is("Changer de langue")');
  await until(() => asked(x), 'relance demandée'); assert.equal(kept(x.dir), 'es');
  await x.app.evaluate(({ app }) => app.exit()).catch(() => {});
  const y = await launch(x.dir, { welcome: true });
  await y.page.waitForSelector('nav button:has-text("Mi día")'); await y.page.waitForSelector('text="Tâche en français"');
  assert.deepEqual(y.errors, []); await y.stop();
});

test('des données d’avant le choix de la langue : tout reste en français, même avec un Windows en anglais', async () => {
  const x = await launch(); await x.stop(); fs.rmSync(`${x.dir}/donnees/langue`);
  const y = await launch(x.dir, { env: { LANGUAGE: 'en_US' }, welcome: true });
  await y.page.waitForSelector('nav button:has-text("Ma journée")'); assert.equal(kept(y.dir), 'fr'); await y.stop();
});
