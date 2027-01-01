/** Vraies applications reliées à un même compte, avec Supabase et PowerSync sur ce poste. */
import fs from 'node:fs';
import path from 'node:path';
import { launch, option } from '../app/outils.mjs';
import { admin, env, functions, GATE, opening, PASSWORD } from './outils.mjs';

/** « rest » : ici, aucune fenêtre n'est vraiment devant ; sans cela, la connexion se fermerait au milieu d'un essai. */
export const CONFIG = { url: `http://127.0.0.1:${GATE}`, key: env.PUBLISHABLE_KEY, powersync: process.env.POWERSYNC ?? 'http://127.0.0.1:54390', rest: { after: 3_600_000, every: 3_600_000 } };
/** Fonctions en ligne lancées, inscriptions et activations ouvertes, aucun message au support. */
export async function prepare(more, env) { const online = await functions(env); await opening(more); await admin.from('feedback').delete().neq('id', ''); return online; }

/** « more » : réglages différents, par exemple { open: false } pour la version publique sans compte. */
export const open = async (dir, more = {}, start = {}) => {
  const x = await launch(dir, { ...start, env: { TODO_MANA_CLOUD: JSON.stringify({ ...CONFIG, ...more }) } });
  await x.app.evaluate(({ shell, dialog, app }, d) => { shell.openExternal = async (u) => { globalThis.opened = u; }; app.setPath('documents', d); globalThis.next = []; dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [globalThis.next.shift()] }); }, x.dir);
  return x;
};
export const choose = (x, f) => x.app.evaluate((_e, v) => { globalThis.next.push(v); }, f);
export const page = (x, name) => (name === 'Support technique' ? option(x.page, name) : name === 'Gestion du compte' ? x.page.click('.me') : x.page.click(`nav .ni:has-text("${name}")`));
export const titles = (x) => x.page.$$eval('.task .tt', (l) => l.map((e) => e.textContent).sort());
/** Sous le nom : un texte, ou l'état de l'échange dit par l'icône. */
export const line = (x, text, ms = 20000) => x.page.waitForSelector(`.me:has-text("${text}"), .me [aria-label="${text}"]`, { timeout: ms });
/** Joint un fichier depuis la tâche ouverte. « where » : « En ligne » ou « Sur ce PC ». */
export const pick = async (x, name, content, where) => { fs.writeFileSync(path.join(x.dir, name), content); await choose(x, path.join(x.dir, name)); await x.page.click('[aria-label="Joindre un fichier"]'); await x.page.click(`.where button:has-text("${where}")`); };
export const attach = async (x, name, content, where = 'En ligne') => { await pick(x, name, content, where); await x.page.waitForSelector(`.file:has-text("${name}")`); };
/** Un fichier sans lieu, comme ceux des versions d'avant la 0.4.1.3 : il part en ligne dès que c'est possible. */
export const attachOld = async (x, name, content) => {
  await attach(x, name, content, 'Sur ce PC');
  await x.page.evaluate(async (n) => { const f = Object.values((await window.mana.load()).state.files).find((v) => v.name === n); await window.mana.apply([{ table: 'files', id: f.id, set: { place: '' } }]); }, name);
};
/** « Se déconnecter », dans Gestion du compte, puis la question. */
export const leave = async (x) => { await page(x, 'Gestion du compte'); await x.page.click('#compte >> text="Se déconnecter"'); await x.page.click('.ask button:text-is("Se déconnecter")'); };
/** Par « Gestion du compte », qui s'ouvre sur « Créer votre compte », ou sur « Se connecter » quand la session vient de finir. */
export const sign = async (x, email, create, word = PASSWORD) => {
  await page(x, 'Gestion du compte'); await x.page.waitForSelector('#acmail'); const other = x.page.locator(`main button:text-is("${create ? 'Créer un compte' : 'J’ai déjà un compte'}")`); if (await other.count()) await other.click();
  await x.page.fill('#acmail', email); await x.page.fill('#acword', word); await x.page.click(`main button[type=submit]:text-is("${create ? 'Créer le compte' : 'Se connecter'}")`);
};
const NAMES = { data: 'Sauvegarde en ligne', files: 'Fonds d’écran et pièces jointes en ligne' };
export const lever = (what) => `[role=switch][aria-label="${NAMES[what]}"]`;
/** Active ou désactive un des deux choix, comme la personne le fait. */
export const choice = async (x, what, on) => {
  await page(x, 'Gestion du compte'); await x.page.waitForSelector(lever(what) + ':not([disabled])', { timeout: 20000 }); if ((await x.page.getAttribute(lever(what), 'aria-checked')) === String(on)) return;
  await x.page.click(lever(what)); if (!on) await x.page.click('.ask button:text-is("Désactiver")'); await x.page.waitForSelector(`${lever(what)}[aria-checked=${on}]`, { timeout: 20000 });
};
/** Un nouveau compte, avec la sauvegarde en ligne, et les fichiers sauf si « files » est faux. Rend l'identifiant du compte. */
export const join = async (x, email, files = true) => { await sign(x, email, true); await choice(x, 'data', true); if (files) await choice(x, 'files', true); await line(x, 'Synchronisé'); return userOf(email); };
export const userOf = async (email) => (await admin.auth.admin.listUsers({ perPage: 1000 })).data.users.find((u) => u.email === email).id;
/** État du cloud tel que l'application le donne à ses fenêtres. */
export const status = (x) => x.page.evaluate(async () => (await window.mana.load()).cloud);
/** Écrit au support comme le fait la page, sans passer par elle. */
export const write = (x, id, message) => x.page.evaluate(([i, m]) => window.mana.apply([{ table: 'feedback', id: i, set: { kind: 'idee', part: 'Notes', device: 'PC Windows', importance: 'Utile', message: m } }]), [id, message]);
