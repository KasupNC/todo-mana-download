/** Gestion du compte : le mot de passe et la double authentification, avec deux vraies applications et un vrai serveur. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test, { after, before } from 'node:test';
import { addTask, noteRescue, option, until } from '../app/outils.mjs';
import { join, line, open, page, prepare, sign, status, titles } from './appareils.mjs';
import { admin, member, PASSWORD, phone, sql, totp } from './outils.mjs';

let online;
before(async () => { online = await prepare(); });
after(async () => { await online.close(); });
const row = (name, button) => `.srow:has-text("${name}") >> text="${button}"`;
/** Le code suivant : Supabase refuse deux fois le même. */
const next = async (secret) => { await new Promise((ok) => setTimeout(ok, 30000 - (Date.now() % 30000) + 200)); return totp(secret); };

test('mot de passe changé, téléphone relié, puis retiré : rien n’est perdu sur aucun appareil', async () => {
  const email = `cle-${crypto.randomUUID().slice(0, 8)}@exemple.fr`, fresh = 'un-nouveau-mot-de-passe'; let a = await open(), b = await open();
  try {
    await addTask(a.page, 'Pain'); const user = await join(a, email); await sign(b, email, false); await line(b, 'Synchronisé'); await page(b, 'Toutes'); await until(async () => (await titles(b)).length === 1, 'tâche sur B', 15000);

    // L'ancien mot de passe est vérifié ; la session de cet appareil continue, celle de l'autre s'arrête sans rien effacer.
    await page(a, 'Gestion du compte'); await a.page.click(row('Mot de passe du compte', 'Modifier')); await a.page.fill('#pwold', 'pas-le-bon'); await a.page.fill('#pwnew', fresh); await a.page.fill('#pwagain', fresh); await a.page.click('.dlg button:text-is("Changer le mot de passe")'); await a.page.waitForSelector('text=Votre mot de passe actuel n’est pas celui-ci.');
    await a.page.fill('#pwold', PASSWORD); await a.page.click('.dlg button:text-is("Changer le mot de passe")'); await a.page.waitForSelector('.toast:has-text("Mot de passe modifié.")'); assert.equal(sql(`select count(*) from auth.sessions where user_id = '${user}'`), '1');
    await page(a, 'Tâches'); await addTask(a.page, 'Beurre'); await until(async () => (await admin.from('tasks').select('id').eq('user_id', user)).data.length === 2, 'A envoie encore', 15000);
    await page(b, 'Tâches'); await addTask(b.page, 'Venue de B'); await until(async () => !(await status(b)).email, 'B déconnecté', 30000); await b.page.waitForSelector('.me [aria-label="Non synchronisé"]'); assert.deepEqual((await titles(b)).filter((t) => t !== 'Beurre'), ['Pain', 'Venue de B'], 'B garde ses données');
    await sign(b, email, false, fresh); await line(b, 'Synchronisé'); await page(b, 'Toutes'); await until(async () => (await titles(b)).length === 3, 'B retrouve tout', 15000);

    // A relie un téléphone : sa synchronisation continue, B doit donner le code.
    await page(a, 'Gestion du compte'); await a.page.click(row('Double authentification', 'Activer')); await a.page.waitForSelector('.once', { state: 'attached' }); assert.equal(sql(`select count(*) from auth.mfa_factors where user_id = '${user}' and status = 'verified'`), '0', 'rien n’est actif avant le code'); const secret = (await a.page.textContent('.once')).replaceAll(' ', ''); assert.match(secret, /^[A-Z2-7]{32}$/); assert.ok(await a.page.evaluate(() => { const i = document.querySelector('.steps img'); return i.complete && i.naturalWidth > 0; }), 'le vrai QR code s’affiche');
    await a.page.fill('#mfcode', totp(secret) === '000000' ? '111111' : '000000'); await a.page.click('.sform >> text="Activer"'); await a.page.waitForSelector('text=Ce code n’est pas le bon.'); await a.page.fill('#mfcode', totp(secret)); await a.page.click('.sform >> text="Activer"'); assert.match(await noteRescue(a.page, 'Terminer'), /^([A-HJKMNP-Z2-9]{4}-){3}[A-HJKMNP-Z2-9]{4}$/); await a.page.waitForSelector('.toast:has-text("Double authentification activée.")'); await a.page.waitForSelector(row('Double authentification', 'Désactiver')); await a.page.waitForSelector(row('Code de secours', 'Faire un nouveau code de secours')); assert.equal((await status(a)).access.rescue, true); await line(a, 'Synchronisé');
    await b.page.evaluate(() => window.mana.refreshCloud()); await until(async () => /code de votre téléphone/.test((await status(b)).problem), 'B doit donner le code', 30000); assert.equal((await titles(b)).length, 3, 'rien n’est effacé sur B'); assert.equal((await admin.from('tasks').select('id').eq('user_id', user)).data.length, 3);
    await page(a, 'Tâches'); await addTask(a.page, 'Farine'); await until(async () => (await admin.from('tasks').select('id').eq('user_id', user)).data.length === 4, 'A envoie avec le téléphone', 15000);

    // B : le mot de passe ne suffit plus. Fermée à cette étape, l'application n'est pas connectée ; avec le code, tout revient.
    const half = async () => { await sign(b, email, false, fresh); await b.page.waitForSelector('#accode'); };
    await half(); assert.equal((await status(b)).email, ''); const dir = b.dir; await b.stop(); b = await open(dir); await until(async () => !(await status(b)).email, 'toujours dehors'); await half(); await b.page.fill('#accode', await next(secret)); await b.page.press('#accode', 'Enter'); await line(b, 'Synchronisé'); await page(b, 'Toutes'); await until(async () => (await titles(b)).length === 4, 'B retrouve la farine', 15000); assert.equal((await status(b)).twoStep, true);
    // Relancée, elle reste connectée sans redemander le code.
    await b.stop(); b = await open(dir); await line(b, 'Synchronisé');

    // Retirer le téléphone demande un code. Le mot de passe suffit ensuite.
    await page(a, 'Gestion du compte'); await a.page.click(row('Double authentification', 'Désactiver')); await a.page.fill('#mfcode', await next(secret)); await a.page.click('.sform >> text="Désactiver"'); await a.page.waitForSelector('.toast:has-text("Double authentification désactivée")'); await a.page.waitForSelector(row('Double authentification', 'Activer')); assert.equal(sql(`select count(*) from auth.mfa_factors where user_id = '${user}'`), '0');
    await page(a, 'Tâches'); await addTask(a.page, 'Sucre'); await page(b, 'Toutes'); await until(async () => (await titles(b)).length === 5, 'les deux appareils échangent encore', 20000);
    assert.deepEqual(a.errors.concat(b.errors).filter((e) => !/40[13]/.test(e)), []);
  } catch (e) { e.message += '\n' + JSON.stringify([await status(a).catch(() => 0), await status(b).catch(() => 0)]); throw e; } finally { await a.stop(); await b.stop(); }
});

test('téléphone perdu : le code de secours, puis l’administrateur, retirent la protection, et la personne revient sans rien perdre', async () => {
  const email = `perdu-${crypto.randomUUID().slice(0, 8)}@exemple.fr`; let a = await open(), b;
  try {
    await addTask(a.page, 'Pain'); const user = await join(a, email);
    const phones = () => sql(`select count(*) from auth.mfa_factors where user_id = '${user}'`), protect = async () => { await page(a, 'Gestion du compte'); await a.page.click(row('Double authentification', 'Activer')); const secret = (await a.page.textContent('.once')).replaceAll(' ', ''); await a.page.fill('#mfcode', totp(secret)); await a.page.click('.sform >> text="Activer"'); const code = await noteRescue(a.page, 'Terminer'); await a.page.waitForSelector(row('Code de secours', 'Faire un nouveau code de secours')); return { secret, code }; };
    const enter = (x) => sign(x, email, false);
    // Le code se refait avec un nouveau code du téléphone. L'ancien ne sert plus.
    const { secret, code: old } = await protect(); await a.page.click(row('Code de secours', 'Faire un nouveau code de secours')); await a.page.fill('#mfcode', await next(secret)); await a.page.click('.dlg >> text="Continuer"'); const code = await noteRescue(a.page, 'Terminer'); assert.notEqual(code, old);
    // Un nouvel appareil, sans le téléphone : le mot de passe, puis le code de secours. Il arrive avec les données, et l'autre appareil doit se reconnecter.
    b = await open(); await enter(b); await b.page.waitForSelector('#accode'); await b.page.click('text="J’ai perdu mon téléphone"'); await b.page.fill('#acrescue', 'trop court'); await b.page.press('#acrescue', 'Enter'); await b.page.waitForSelector('.lost >> text=incomplet'); await b.page.fill('#acrescue', old); await b.page.press('#acrescue', 'Enter'); await b.page.waitForSelector('.lost >> text=n’est pas le bon'); assert.equal(phones(), '1'); assert.equal((await status(b)).email, '');
    await b.page.fill('#acrescue', code.toLowerCase().replaceAll('-', ' ')); await b.page.press('#acrescue', 'Enter'); await b.page.waitForSelector('.alert:has-text("avec votre code de secours")', { timeout: 20000 }); await line(b, 'Synchronisé'); assert.equal(phones(), '0'); await page(b, 'Toutes'); await until(async () => (await titles(b)).join() === 'Pain', 'données sur B', 20000);
    await a.page.evaluate(() => window.mana.refreshCloud()); await page(a, 'Tâches'); await addTask(a.page, 'Beurre'); await until(async () => !(await status(a)).email, 'A déconnecté', 30000); assert.deepEqual((await titles(a)).sort(), ['Beurre', 'Pain'], 'A garde ses données'); await enter(a); await line(a, 'Synchronisé'); await until(async () => (await titles(b)).join() === 'Beurre,Pain', 'B reçoit la suite', 20000);

    // Sans le code de secours : l'administrateur retire la protection avec son mot de passe. Toutes les sessions sont fermées, et l'avis attend la personne.
    await protect(); sql('delete from administrateur; delete from activation'); const boss = await member('patron'); await phone(boss.c); await boss.c.rpc('admin_code'); await boss.c.rpc('admin_claim', { p_code: sql('select code from activation') });
    assert.equal((await boss.c.rpc('admin_two_step_off', { p_user: user, p_password: PASSWORD })).data, null); assert.equal(phones(), '0');
    // A vient déjà d'être refusé une fois : la demande suivante au serveur attend une demi-minute.
    await a.page.evaluate(() => window.mana.refreshCloud()); await page(a, 'Tâches'); await addTask(a.page, 'Farine'); await until(async () => !(await status(a)).email, 'session fermée', 60000);
    await enter(a); await a.page.waitForSelector('.alert:has-text("a retiré votre double authentification")', { timeout: 20000 }); await line(a, 'Synchronisé');
    await until(async () => (await admin.from('tasks').select('id').eq('user_id', user)).data.length === 3, 'tout est parti', 15000); await a.page.click('text="J’ai compris"'); await until(async () => !(await a.page.$('.alert')), 'avis retiré');
  } catch (e) { e.message += '\n' + JSON.stringify([await status(a).catch(() => 0), b && await status(b).catch(() => 0)]); throw e; } finally { await a.stop(); await b?.stop(); sql('delete from administrateur'); }
});
