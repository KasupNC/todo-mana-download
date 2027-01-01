/** Le compte gratuit sur le téléphone, avec un serveur imité : création, connexion, mot de passe oublié, les deux activations, « Données », effacement et suppression. Le vrai parcours est dans tests/cloud. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { E, NOW, PERSONNE } from './etats.mjs';
import { exemples, start, stop, Telephone } from './outils.mjs';

const MAIL = 'camille@exemple.fr', WORD = 'mot de passe';
const neuf = (compte = {}, x = {}) => { const t = new Telephone({ state: exemples('2027-02-03', '2027-02-04', '2027-02-20', '2027-02-01'), marks: { device: 'ici' }, compte, ...x }); return t; };
const until = async (f, why = 'attendu') => { for (let i = 0; i < 120; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 25)); } assert.fail(why); };
const asked = (t, ...names) => t.demandes.filter((d) => names.includes(d[0])), opt = (t, k) => JSON.parse(t.state.settings[k]?.value ?? 'null');
const h1 = (p, text) => p.locator('h1', { hasText: text }).waitFor(), h2 = (p, text) => p.locator('.accbox h2', { hasText: text }).waitFor(), box = (p) => p.locator('.accbox').first(), ask = (p) => p.locator('.ask').last(), toast = (p, text) => p.locator('.toast', { hasText: text }).waitFor();
const btn = (at, name) => at.getByRole('button', { name, exact: true }), line = (p, text) => p.locator('main.scr').getByText(text, { exact: true }).first().click();
const as = (t, x) => t.montre({ ...PERSONNE, ...x }), compte = async (t, p) => { await t.tab('Options'); await line(p, 'Gestion du compte'); await h1(p, 'Gestion du compte'); }, data = async (t, p) => { await t.tab('Options'); await line(p, 'Paramètres'); await line(p, 'Données'); await h1(p, 'Données'); };
const choix = (p, name) => p.getByRole('switch', { name: new RegExp('^' + name) }), ONLINE = 'Sauvegarde en ligne', FILES = 'Fonds d’écran et pièces jointes en ligne', allume = async (p, name) => (await choix(p, name).getAttribute('aria-checked')) === 'true';
before(start); after(stop);

test('créer un compte gratuit : l’adresse à confirmer, l’e-mail renvoyé, puis les deux choix, éteints', async () => {
  const t = neuf(E.ferme), p = await t.open({ now: NOW }); await compte(t, p); await p.getByText('Les inscriptions sont fermées pour le moment.').waitFor(); assert.equal(await btn(p, 'Créer un compte gratuit').count(), 0); await t.tap('Se connecter'); await h1(p, 'Se connecter'); assert.equal(await btn(p, 'Créer un compte').count(), 0); await t.back();
  await as(t, {}); await h2(p, 'Gardez vos données en ligne, gratuitement'); await box(p).getByText('Le compte est gratuit et facultatif.').waitFor(); await t.tap('Créer un compte gratuit'); await p.getByText('rien ne part avant').waitFor(); await p.getByText('vous acceptez les').waitFor();
  await h1(p, 'Créer un compte'); await p.getByLabel('Adresse e-mail').fill(MAIL); await p.getByLabel('Mot de passe').fill('court'); await t.tap('Créer le compte'); await p.locator('[role=alert]').waitFor(); assert.equal(asked(t, 'signIn').length, 0, 'rien n’est envoyé');
  t.reponses.signIn = { ok: false, confirm: true, problem: 'À confirmer' }; await p.getByLabel('Mot de passe').fill(WORD); await t.tap('Créer le compte'); await h1(p, 'Confirmez votre adresse'); assert.deepEqual(asked(t, 'signIn'), [['signIn', MAIL, WORD, true]]);
  await t.tap('J’ai confirmé mon adresse'); await p.getByText('Votre adresse n’est pas encore confirmée.').waitFor(); await t.tap('Renvoyer l’e-mail'); await toast(p, 'E-mail envoyé de nouveau.'); assert.deepEqual(asked(t, 'signIn').map((d) => d[3]), [true, false, true]);
  // Confirmée : « Gestion du compte », où rien n'est encore activé.
  t.reponses.signIn = async () => { await as(t, E.compte); return { ok: true }; }; await t.tap('J’ai confirmé mon adresse'); await h1(p, 'Gestion du compte'); await h2(p, 'Sauvegarde en ligne désactivée'); assert.equal(await allume(p, ONLINE), false); assert.ok(await choix(p, FILES).isDisabled(), 'le second demande le premier'); assert.equal(asked(t, 'setOnline').length, 0, 'rien n’est activé tout seul');
  await t.back(); await until(() => p.locator('h1', { hasText: 'Options' }).count(), '« Retour » ne revient pas aux formulaires'); assert.deepEqual(t.errors, []);
});

test('les deux activations : allumer, éteindre après une question, refus du serveur, service fermé ou en pause', async () => {
  const t = neuf(E.compte), p = await t.open({ now: NOW }); await compte(t, p); t.reponses.setOnline = async () => { await as(t, E.donnees); return { ok: true }; }; await choix(p, ONLINE).click(); await toast(p, 'La sauvegarde en ligne est activée.'); assert.deepEqual(asked(t, 'setOnline'), [['setOnline', 'data', true]]); await h2(p, 'Tout est à jour'); await p.getByText('Appareils synchronisés : 2 sur 3').waitFor();
  t.reponses.setOnline = async () => { await as(t, E.tout); return { ok: true }; }; await choix(p, FILES).click(); await toast(p, 'Les fonds d’écran et les pièces jointes en ligne sont activés.'); assert.deepEqual(asked(t, 'setOnline').at(-1), ['setOnline', 'files', true]); assert.ok(await allume(p, FILES));
  // Éteindre : la question d'abord, et « Annuler » ne change rien.
  t.demandes.length = 0; await choix(p, ONLINE).click(); await ask(p).getByText('Désactiver la sauvegarde en ligne ?').waitFor(); await ask(p).getByText('Ce qui est en ligne sera effacé dans 30 jours.').waitFor(); await btn(ask(p), 'Annuler').click(); assert.equal(asked(t, 'setOnline').length, 0);
  await choix(p, FILES).click(); await ask(p).getByText('Vos tâches et vos notes restent synchronisées.').waitFor(); t.reponses.setOnline = async () => { await as(t, E.sansFichiers); return { ok: true }; }; await btn(ask(p), 'Désactiver').click(); await toast(p, 'en ligne sont désactivés.'); await p.getByText('Vos fichiers en ligne seront effacés le 5 mars 2027.').waitFor();
  t.reponses.setOnline = { ok: false, problem: 'Internet ne répond pas.' }; await choix(p, ONLINE).click(); await btn(ask(p), 'Désactiver').click(); await toast(p, 'Internet ne répond pas.'); assert.ok(await allume(p, ONLINE), 'un refus ne change rien');
  t.reponses.setOnline = async () => { await as(t, E.eteint); return { ok: true }; }; await choix(p, ONLINE).click(); await btn(ask(p), 'Désactiver').click(); await h2(p, 'Sauvegarde en ligne désactivée'); await box(p).getByText('Ce qui est en ligne sera effacé le 5 mars 2027. Réactivez la sauvegarde avant').waitFor(); assert.equal(await p.getByText('Appareils synchronisés').count(), 0);
  await as(t, { ...E.compte, ...E.ferme }); await p.getByText('Les nouvelles activations sont fermées pour le moment.').first().waitFor(); await p.getByText('Pas encore ouvert. Vos images de fond et vos fichiers joints restent sur vos appareils.').waitFor(); assert.ok(await choix(p, ONLINE).isDisabled()); await as(t, { ...E.donnees, ...E.ferme }); assert.ok(!(await choix(p, ONLINE).isDisabled()), 'on peut toujours éteindre');
  // Éteinte puis fermée ou complète : on la rallume tant que rien n'est effacé, le serveur l'accepte.
  await as(t, { ...E.eteint, ...E.ferme }); await box(p).getByText('Réactivez la sauvegarde avant').waitFor(); assert.ok(!(await choix(p, ONLINE).isDisabled()), 'on peut toujours la rallumer avant l’effacement'); assert.equal(await p.getByText('Les nouvelles activations sont fermées').count(), 0);
 
  await as(t, E.pause); await h2(p, 'Service en pause'); await box(p).getByText('Rien n’est effacé').waitFor(); assert.ok(await choix(p, ONLINE).isDisabled()); await as(t, E.suspendu); await h2(p, 'Compte suspendu'); assert.equal(await p.getByText('Clé de licence').count(), 0); assert.deepEqual(t.errors, []);
});

test('espace en ligne : deux jauges, pleines chacune de leur côté ; clé de licence refusée, puis acceptée', async () => {
  const t = neuf(E.tout), p = await t.open({ now: NOW }); await compte(t, p); const jauge = (name) => p.getByRole('progressbar', { name }); await jauge('Fonds d’écran et pièces jointes').waitFor(); assert.equal(await jauge('Fonds d’écran et pièces jointes').getAttribute('aria-valuetext'), '2 Mo sur 5 Mo'); assert.equal(await jauge('Tâches, listes, notes et pense-bêtes').getAttribute('aria-valuetext'), '391 Ko sur 5 Mo');
  await as(t, E.rempli); await p.getByText('La place des fichiers est pleine.').waitFor(); await as(t, E.textes); await p.getByText('La place des textes est pleine.').waitFor(); assert.equal(await jauge('Fonds d’écran et pièces jointes').count(), 0, 'rien à compter quand ce choix est éteint');
  await as(t, E.tout); t.reponses.redeem = { ok: false, problem: 'Cette clé est incomplète.' }; await p.getByLabel('Clé de licence').fill('tm-1'); await t.tap('Activer'); await p.getByText('Cette clé est incomplète.').waitFor(); t.reponses.redeem = async () => { await as(t, E.cle); return { ok: true }; }; await t.tap('Activer'); await toast(p, 'Votre clé est activée.');
  await p.getByText('Valable jusqu’au 31 décembre 2027. Votre compte a 50 Mo en ligne.').waitFor(); await p.getByText('Clé qui finit par K7Q2M.').waitFor(); await p.getByText('Une autre clé peut prolonger la vôtre.').waitFor(); assert.equal(await jauge('Fonds d’écran et pièces jointes').getAttribute('aria-valuetext'), '2 Mo sur 50 Mo');
  await as(t, E.cleAVie); await p.getByText('Valable à vie.').waitFor(); assert.equal(await p.getByLabel('Clé de licence').count(), 0, 'rien à ajouter'); assert.deepEqual(t.errors, []);
});

test('Android ferme Todo Mana pendant la lecture de l’e-mail : l’étape et l’adresse reviennent, jamais le mot de passe', async () => {
  const t = neuf(); let p = await t.open({ now: NOW }); await compte(t, p); await t.tap('Créer un compte gratuit');
  t.reponses.signIn = { ok: false, confirm: true, problem: 'À confirmer' }; await p.getByLabel('Adresse e-mail').fill(MAIL); await p.getByLabel('Mot de passe').fill(WORD); await t.tap('Créer le compte'); await h1(p, 'Confirmez votre adresse');
  const kept = await p.evaluate(() => JSON.stringify({ ...localStorage })); assert.match(kept, /camille@exemple\.fr/); assert.ok(!kept.includes(WORD), 'le mot de passe n’est pas gardé');
  p = await t.again(); await h1(p, 'Confirmez votre adresse'); await p.getByText(MAIL).waitFor(); assert.equal(await btn(p, 'Renvoyer l’e-mail').count(), 0, 'impossible sans le mot de passe');
  await t.tap('J’ai confirmé mon adresse'); await h1(p, 'Se connecter'); await p.getByText('Retapez votre mot de passe').waitFor(); assert.equal(await p.getByLabel('Adresse e-mail').inputValue(), MAIL);
  t.reponses.signIn = async () => { await as(t, E.compte); return { ok: true }; }; await p.getByLabel('Mot de passe').fill(WORD); await t.tap('Se connecter'); await h1(p, 'Gestion du compte'); await h2(p, 'Sauvegarde en ligne désactivée');
  assert.equal(await p.evaluate(() => localStorage.getItem('etape')), null); p = await t.again(); await p.locator('h1', { hasText: 'Ma journée' }).waitFor(); assert.deepEqual(t.errors, []);
});

test('mot de passe oublié : le code, la double authentification, puis la page de départ ; l’étape est oubliée après une heure', async () => {
  const t = neuf(); let p = await t.open({ now: NOW }); await compte(t, p); await t.tap('J’ai déjà un compte'); await h1(p, 'Se connecter'); await t.tap('Mot de passe oublié ?'); await p.getByLabel('Adresse e-mail').fill('camille'); await t.tap('Recevoir un code'); await p.locator('[role=alert]').waitFor(); assert.equal(asked(t, 'forgot').length, 0);
  await p.getByLabel('Adresse e-mail').fill(MAIL); await t.tap('Recevoir un code'); await h1(p, 'Nouveau mot de passe'); assert.deepEqual(asked(t, 'forgot'), [['forgot', MAIL]]); p = await t.again(); await h1(p, 'Nouveau mot de passe');
  await p.getByLabel('Code reçu par e-mail').fill('48291357'); await p.getByLabel('Nouveau mot de passe').fill(WORD); t.reponses.resetPassword = { ok: false, code: true, problem: '' }; await t.tap('Changer le mot de passe');
  await p.getByLabel('Code de la double authentification').waitFor(); assert.ok(await btn(p, 'Changer le mot de passe').isDisabled()); await t.tap('J’ai perdu mon téléphone'); await p.getByText('nous retirerons la double authentification').waitFor();
  t.reponses.resetPassword = async () => { await as(t, E.donnees); return { ok: true }; }; await p.getByLabel('Code de la double authentification').fill('654321'); await t.tap('Changer le mot de passe'); await toast(p, 'Votre mot de passe est changé'); await h1(p, 'Gestion du compte');
  assert.deepEqual(asked(t, 'resetPassword').at(-1), ['resetPassword', MAIL, '48291357', WORD, '654321']); assert.deepEqual(t.errors, []);
  const u = neuf(); p = await u.open({ now: NOW }); await compte(u, p); await u.tap('J’ai déjà un compte'); await u.tap('Mot de passe oublié ?'); await p.getByLabel('Adresse e-mail').fill(MAIL); await u.tap('Recevoir un code'); await h1(p, 'Nouveau mot de passe');
  await p.evaluate(() => { const k = JSON.parse(localStorage.etape); localStorage.etape = JSON.stringify({ ...k, at: k.at - 3_600_001 }); }); p = await u.again(); await p.locator('h1', { hasText: 'Ma journée' }).waitFor();
});

test('service en panne, session expirée, compte qui a déjà trois appareils', async () => {
  const t = neuf(E.panne), p = await t.open({ now: NOW }); await compte(t, p); await h2(p, 'Hors connexion'); await p.clock.setFixedTime(new Date('2027-02-03T10:22:00+11:00')); await p.getByText('Synchronisation indisponible').waitFor({ timeout: 10_000 }); await box(p).getByText('Vos changements restent sur cet appareil').waitFor(); await as(t, E.donnees); await h2(p, 'Tout est à jour');
  await as(t, E.plein); await h2(p, 'Votre compte a déjà 3 appareils'); await box(p).getByText('Déconnectez-en un autre').waitFor(); await p.getByRole('button', { name: 'Déconnecter PC portable' }).click(); await btn(ask(p), 'Déconnecter').click(); await until(() => asked(t, 'removeDevice').length === 1); assert.equal(asked(t, 'removeDevice')[0][1], 'p2');
  await as(t, E.arretee); await box(p).getByText('La synchronisation s’est arrêtée par sécurité.').waitFor(); await as(t, E.expire); await box(p).getByText('Votre session a expiré').waitFor(); assert.equal(await btn(p, 'Créer un compte gratuit').count(), 0); await t.tap('Se connecter'); await h1(p, 'Se connecter'); assert.deepEqual(t.errors, []);
});

test('sans compte : tout est ouvert, le fond d’écran personnel aussi ; « En ligne » explique où l’activer', async () => {
  const t = neuf(), p = await t.open({ now: NOW }); await t.tab('Listes'); await p.getByText('Sans compte', { exact: true }).waitFor(); assert.equal(await p.getByText(/abonn/i).count(), 0); await p.getByRole('button', { name: /^Actions pour / }).first().click(); await p.locator('.sheet').getByText('Personnaliser').click(); await h1(p, 'Personnaliser');
  await p.getByRole('button', { name: 'Ma photo' }).click(); await until(() => t.calls.some(([n, x]) => n === 'pickFiles' && x.images), 'le choix d’une image s’ouvre');
  // Une pièce jointe : « En ligne » mène à « Gestion du compte ».
  await t.back(); await t.tab('Ma journée'); await p.getByText('Préparer l’affiche').click(); await p.getByText('Joindre un fichier').click(); await p.locator('.sheet').getByText('Gratuit, à activer').click(); await p.locator('.sheet').getByText('À activer dans votre compte').waitFor(); await btn(p.locator('.sheet'), 'Ouvrir « Gestion du compte »').click(); await h1(p, 'Gestion du compte'); await h2(p, 'Gardez vos données en ligne, gratuitement'); assert.deepEqual(t.errors, []);
});

test('fichiers en ligne fermés, ou service pas encore lu : rien ne les annonce, et une pièce jointe reste sur le téléphone sans question', async () => {
  const t = neuf(E.sansFichiersEnLigne), p = await t.open({ now: NOW }), joint = async () => { const avant = t.calls.filter(([n]) => n === 'pickFiles').length; await p.getByText('Joindre un fichier').click(); await until(() => t.calls.filter(([n]) => n === 'pickFiles').length > avant, 'le choix du fichier s’ouvre tout de suite'); assert.equal(await p.locator('.sheet').count(), 0, 'aucune question'); };
  await compte(t, p); await box(p).getByText('Vous les retrouvez sur 3 appareils').waitFor(); assert.equal(await p.getByText(/pièces jointes/).count(), 0); assert.equal(await p.getByText(/5 Mo/).count(), 0);
  await as(t, E.attente); await box(p).getByText('Vous les retrouvez sur 3 appareils').waitFor(); assert.equal(await p.getByText(/pièces jointes/).count(), 0, 'rien de sûr, rien d’annoncé'); await t.back(); await t.tab('Ma journée'); await p.getByText('Préparer l’affiche').click(); await joint(); assert.equal(asked(t, 'refreshCloud').length, 1, 'sans compte, joindre un fichier ne demande rien au serveur');
  await as(t, { ...E.sansFichiersEnLigne }); await joint();
  // Avec la sauvegarde en ligne : toujours sans question, et le serveur dira si ce choix vient d'ouvrir.
  await as(t, { ...E.donnees, ...E.sansFichiersEnLigne }); t.demandes.length = 0; await joint(); assert.equal(asked(t, 'refreshCloud').length, 1); await as(t, E.donnees); await p.getByText('Joindre un fichier').click(); await p.locator('.sheet').getByText('Gratuit, à activer').waitFor(); await t.back();
  await as(t, { ...E.donnees, ...E.sansFichiersEnLigne }); await t.back(); await t.tab('Options'); await line(p, 'Gestion du compte'); await p.getByText('Pas encore ouvert.').waitFor(); assert.ok(await choix(p, FILES).isDisabled()); assert.equal(await p.getByRole('progressbar', { name: 'Fonds d’écran et pièces jointes' }).count(), 0);
  // Hors connexion, ou avant la réponse du serveur : la même chose, avec un compte aussi.
  await as(t, E.donnees); await p.getByText('5 Mo en tout').waitFor(); await as(t, { ...E.donnees, ...E.attente }); await p.getByText('Pas encore ouvert.').waitFor(); assert.equal(await p.getByText('5 Mo en tout').count(), 0); assert.ok(await choix(p, FILES).isDisabled()); assert.ok(!(await choix(p, ONLINE).isDisabled())); assert.deepEqual(t.errors, []);
});

test('« Faire un don » : absent sans adresse, puis dans « Options », avec les mêmes fonctions pour tous', async () => {
  const t = neuf(), p = await t.open({ now: NOW }); await t.tab('Options'); await p.getByText('Release Notes').waitFor(); assert.equal(await p.getByText('Faire un don').count(), 0); await as(t, { don: 'https://kasup.nc/don' }); await line(p, 'Faire un don'); await h1(p, 'Soutenir Todo Mana'); await p.getByText('avec ou sans don, vous avez exactement les mêmes fonctions').waitFor(); assert.equal(await p.getByText('Un code ouvert à tous').count(), 0);
  await as(t, { don: 'https://kasup.nc/don', code: 'https://todomana.kasup.nc/code' }); await p.getByText('Un code ouvert à tous').waitFor(); await t.tap('Faire un don sur kasup.nc'); await until(() => t.calls.some(([n, x]) => n === 'openUrl' && x.url === 'https://kasup.nc/don'), 'la page s’ouvre dans le navigateur'); assert.deepEqual(t.errors, []);
});

test('« À propos de Kasup » : les licences des bibliothèques se lisent dans l’application', async () => {
  const t = neuf(), p = await t.open({ now: NOW }); await t.tab('Options'); await line(p, 'Paramètres'); await line(p, 'À propos de Kasup'); await btn(p, 'Bibliothèques utilisées').click(); await h1(p, 'Bibliothèques utilisées'); await p.getByText(/react/i).first().waitFor(); assert.match(await p.locator('pre.licences').innerText(), /MIT[^]*Apache/); await t.back(); await h1(p, 'À propos de Kasup'); assert.deepEqual(t.errors, []);
});

test('« Données » : seulement avec un compte ; garder ou non, effacer ce téléphone avec une deuxième question', async () => {
  const t = neuf(), p = await t.open({ now: NOW }); await t.tab('Options'); await line(p, 'Paramètres'); assert.equal(await p.locator('main.scr').getByText('Données', { exact: true }).count(), 0); await as(t, E.tout); await line(p, 'Données'); await h1(p, 'Données');
  await p.getByText('Dernière synchronisation : aujourd’hui à 09:12.').waitFor(); await p.getByText('2 appareils sur 3').waitFor(); await p.getByRole('progressbar', { name: FILES }).waitFor(); const keep = p.getByRole('switch', { name: /^Garder mes données/ }); assert.equal(await keep.getAttribute('aria-checked'), 'true', 'gardées au départ');
  t.reponses.signOut = { ok: false, alone: 2, problem: '2 éléments existent seulement sur cet appareil, et seraient perdus.' }; await line(p, 'Effacer mes données sur cet appareil'); await ask(p).getByText('sont dans votre compte. Elles seront effacées de cet appareil seulement.').waitFor(); await btn(ask(p), 'Effacer et se déconnecter').click();
  await ask(p).getByText('2 éléments existent seulement sur cet appareil').waitFor(); await btn(ask(p), 'Faire une sauvegarde').click(); await h1(p, 'Sauvegarder'); assert.deepEqual(asked(t, 'signOut'), [['signOut', true, false]]); await t.back();
  // « Se déconnecter », quand la personne ne garde rien, pose la même question.
  await keep.click(); await until(() => opt(t, 'keepData') === false, 'choix gardé'); await line(p, 'Gérer mes appareils'); await h1(p, 'Gestion du compte'); await line(p, 'Se déconnecter'); await btn(ask(p), 'Effacer et se déconnecter').click(); await ask(p).getByText('Effacer quand même ?').waitFor();
  t.reponses.signOut = async () => { await as(t, {}); return { ok: true }; }; await btn(ask(p), 'Effacer quand même').click(); await toast(p, 'Ce téléphone est déconnecté, et vos données y sont effacées.'); assert.deepEqual(asked(t, 'signOut').at(-1), ['signOut', true, true]); await until(async () => !(await p.locator('.ask').count())); await h2(p, 'Gardez vos données en ligne, gratuitement');
  // Hors connexion : le texte ne promet rien. « Se déconnecter sans effacer » reste possible.
  await as(t, E.panne); await line(p, 'Se déconnecter'); await ask(p).getByText('La synchronisation n’est pas à jour').waitFor(); await btn(ask(p), 'Se déconnecter sans effacer').click(); await toast(p, 'Vos données restent sur ce téléphone.'); assert.deepEqual(asked(t, 'signOut').at(-1), ['signOut', false, false]); assert.deepEqual(t.errors, []);
});

test('supprimer le compte : le mot de passe puis la question, tout de suite', async () => {
  const t = neuf(E.cle), p = await t.open({ now: NOW }); await data(t, p); await line(p, 'Supprimer mon compte en ligne'); assert.ok(await btn(ask(p), 'Continuer').isDisabled()); await ask(p).getByLabel('Mot de passe du compte').fill(WORD); await btn(ask(p), 'Continuer').click(); await ask(p).getByText('Votre clé de licence sera perdue.').waitFor(); assert.equal(asked(t, 'deleteAccount').length, 0, 'rien avant la question');
  // Un mot de passe refusé revient à la saisie.
  t.reponses.deleteAccount = { ok: false, problem: 'Mot de passe incorrect.' }; await btn(ask(p), 'Supprimer mon compte').click(); await ask(p).getByText('Mot de passe incorrect.').waitFor(); await btn(ask(p), 'Continuer').click();
  t.reponses.deleteAccount = async () => { await as(t, {}); return { ok: true }; }; await btn(ask(p), 'Supprimer mon compte').click(); await toast(p, 'Votre compte en ligne est supprimé. Vos données restent sur ce téléphone.'); assert.deepEqual(asked(t, 'deleteAccount').at(-1), ['deleteAccount', WORD, null]); await until(async () => !(await p.locator('h1', { hasText: 'Données' }).count()), 'la partie n’existe plus sans compte');
  await as(t, { ...E.donnees, twoStep: true }); await line(p, 'Données'); await h1(p, 'Données'); await line(p, 'Supprimer mon compte en ligne'); await ask(p).getByLabel('Mot de passe du compte').fill(WORD); await ask(p).getByLabel('Code de la double authentification').fill('123456'); await btn(ask(p), 'Continuer').click(); await ask(p).getByText('Ce compte ne pourra pas être récupéré.').waitFor(); assert.equal(await ask(p).getByText('clé de licence').count(), 0);
  await btn(ask(p), 'Supprimer mon compte').click(); await until(() => asked(t, 'deleteAccount').length === 3); assert.deepEqual(asked(t, 'deleteAccount').at(-1), ['deleteAccount', WORD, '123456']); assert.deepEqual(t.errors, []);
});

test('« Retour » pendant l’attente du serveur : la réponse n’ouvre plus de page ; un code demandé après la confirmation', async () => {
  const t = neuf(), p = await t.open({ now: NOW }); await compte(t, p); await t.tap('Créer un compte gratuit'); let answer; const wait = () => new Promise((ok) => { answer = ok; }), fill = async () => { await p.getByLabel('Adresse e-mail').fill(MAIL); await p.getByLabel('Mot de passe').fill(WORD); };
  t.reponses.signIn = wait; await fill(); await t.tap('Créer le compte'); await until(() => answer); await t.back(); await h1(p, 'Gestion du compte'); answer({ ok: false, confirm: true, problem: 'x' }); await p.waitForTimeout(200); assert.equal(await p.locator('h1').textContent(), 'Gestion du compte');
  await t.tap('Créer un compte gratuit'); await t.tap('J’ai déjà un compte'); answer = undefined; await fill(); await t.tap('Se connecter'); await until(() => answer); await t.back(); await h1(p, 'Créer un compte'); await as(t, E.compte); answer({ ok: true }); await toast(p, 'Vous êtes connecté.');
  // L'adresse est confirmée depuis le PC, qui a aussi activé la double authentification.
  const u = neuf(), q = await u.open({ now: NOW }); await compte(u, q); await u.tap('Créer un compte gratuit'); u.reponses.signIn = { ok: false, confirm: true, problem: 'x' }; await q.getByLabel('Adresse e-mail').fill(MAIL); await q.getByLabel('Mot de passe').fill(WORD); await u.tap('Créer le compte'); await h1(q, 'Confirmez votre adresse');
  u.reponses.signIn = { ok: false, code: true, problem: '' }; await u.tap('J’ai confirmé mon adresse'); await h1(q, 'Se connecter'); assert.equal(asked(u, 'signOut').length, 1, 'la moitié de connexion est oubliée'); await q.getByLabel('Mot de passe').fill(WORD); await u.tap('Se connecter'); await q.getByLabel('Code à six chiffres').waitFor(); assert.deepEqual([...t.errors, ...u.errors], []);
});

test('« Données » en vue « Simple », et ce que dit la question avant d’effacer : date de fin, échanges avec le support, compte complet', async () => {
  const t = neuf(E.eteint); t.state.settings.optionsView = { id: 'optionsView', value: '"simple"' }; t.state.feedback.f1 = { ...Object.fromEntries(Object.keys({ kind: 0, part: 0, device: 0, importance: 0, message: 0, at: 0, sent_at: 0, problem: 0, removed: 0, key: 0 }).map((k) => [k, ''])), id: 'f1', message: 'Trier par couleur', sent_at: '2027-02-01T00:00:00Z' };
  const p = await t.open({ now: NOW }); await t.tab('Options'); await line(p, 'Paramètres'); await p.getByRole('heading', { name: 'Données' }).waitFor(); assert.equal(await p.getByText('Place utilisée').count(), 0); await line(p, 'Effacer mes données sur cet appareil');
  await ask(p).getByText('La sauvegarde en ligne est désactivée').waitFor(); await ask(p).getByText('Ce qui est dans votre compte y reste jusqu’au 5 mars 2027.').waitFor(); await ask(p).getByText('Vos échanges avec le Support technique seront aussi effacés d’ici.').waitFor(); await ask(p).getByText('restent sur ce téléphone').waitFor(); await btn(ask(p), 'Annuler').click();
  await as(t, E.donnees); await line(p, 'Effacer mes données sur cet appareil'); await ask(p).getByText('sont dans votre compte').waitFor(); assert.equal(await ask(p).getByText('y reste jusqu’au').count(), 0, 'rien n’est prévu'); await btn(ask(p), 'Annuler').click();
  // Rien de ce téléphone n'est en ligne : le choix ne promet pas le contraire.
  await as(t, E.plein); await p.getByRole('switch', { name: /^Garder mes données/ }).click(); await p.getByText('ce qui n’est pas dans votre compte sera perdu').waitFor(); await as(t, {}); await until(async () => !(await p.getByRole('heading', { name: 'Données' }).count()), 'sans compte, plus rien'); await h1(p, 'Paramètres'); assert.deepEqual(t.errors, []);
});

test('une question suivante est annoncée au lecteur d’écran, avec son propre nom', async () => {
  const t = neuf(E.donnees), p = await t.open({ now: NOW }); await data(t, p); await line(p, 'Supprimer mon compte en ligne'); await p.getByRole('alertdialog', { name: 'Supprimer mon compte en ligne' }).getByLabel('Mot de passe du compte').fill(WORD); await btn(ask(p), 'Continuer').click();
  await p.getByRole('alertdialog', { name: 'Supprimer définitivement votre compte en ligne ?' }).waitFor(); assert.match(await p.evaluate(() => document.activeElement.textContent), /^Supprimer définitivement/); assert.deepEqual(t.errors, []);
});

test('téléphone vidé : aucune copie automatique vide ne chasse les bonnes', async () => {
  const t = neuf(), at = { autoBackup: '"jour"', autoFolder: '"Download/Todo Mana Essai/Sauvegardes automatiques"' }; for (const [id, value] of Object.entries(at)) t.state.settings[id] = { id, value };
  for (const k of ['tasks', 'steps', 'notes', 'pins', 'pin_windows', 'lists', 'list_groups', 'files', 'bin']) t.state[k] = {};
  const p = await t.open({ now: NOW }); await t.back(); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(700); assert.equal(t.calls.filter(([n]) => n === 'copyWrite').length, 0); assert.deepEqual(t.errors, []);
});

test('après un effacement, les copies automatiques d’avant ne sont plus retirées par les nouvelles', async () => {
  const dir = 'Download/Todo Mana Essai/Sauvegardes automatiques', head = 'Todo Mana Essai Téléphone d’essai', t = neuf(E.donnees), set = (id, x) => { t.state.settings[id] = { id, value: JSON.stringify(x) }; }; set('autoBackup', 'jour'); set('autoFolder', dir); set('autoKeep', 5); set('autoLast', { at: '2027-02-03T08:00', file: '', problem: '' });
  t.folders.set(dir, new Map(['01-29', '01-30', '01-31', '02-01', '02-02'].map((d) => [`${head} 2027-${d} 08h00.todomana`, Buffer.from('x')]))); const p = await t.open({ now: NOW }); await data(t, p); t.reponses.signOut = { ok: true };
  // Le cœur est imité : « signOut » est celui du téléphone, d'où la marque posée ici comme il la pose.
  t.marks.wiped = '2027-02-03T09:00'; await t.again(); await p.evaluate(() => window.mana.runAuto()); await until(() => t.folders.get(dir).size === 6, 'aucune copie retirée'); assert.deepEqual(t.errors, []);
  const u = neuf(E.donnees); Object.assign(u.state.settings, t.state.settings); u.folders.set(dir, new Map([...t.folders.get(dir)].slice(0, 5))); const q = await u.open({ now: NOW }); await q.evaluate(() => window.mana.runAuto()); await until(() => u.folders.get(dir).has(`${head} 2027-02-03 10h20.todomana`) && u.folders.get(dir).size === 5, 'sans effacement, la plus ancienne s’en va');
});
