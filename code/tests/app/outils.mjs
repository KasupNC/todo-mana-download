/** Lance la vraie application Electron avec un dossier de données vide, et la pilote avec Playwright. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach } from 'node:test';
import { _electron } from 'playwright-core';

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(f, what, ms = 8000) { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await f(); if (last) return last; } catch (e) { last = e; } await wait(60); } throw new Error(`Attendu : ${what} (dernier résultat : ${last})`); }
export function folder() { return fs.mkdtempSync(path.join(os.tmpdir(), 'todomana-')); }
/** Ces essais ne joignent jamais le vrai cloud : l'offre est ouverte, comme dans la version d'essai, mais rien ne répond à cette adresse. tests/cloud donne celle du Supabase de ce poste. */
const ESSAI = JSON.stringify({ url: 'http://127.0.0.1:9', key: 'cle', powersync: '' });
/** L'application sans compte en ligne ni synchronisation. « feedback » : les messages peuvent partir. */
export const publique = (feedback) => ({ env: { TODO_MANA_CLOUD: JSON.stringify({ url: feedback ? 'http://127.0.0.1:9' : '', key: 'cle', powersync: '', open: false }) } });
/** La question de la première ouverture. */
const TOUR = '.dlg:has(h2:text-matches("tutoriel|tutorial"))';
/** Applications encore ouvertes : un essai raté ne doit pas en laisser une derrière lui. */
const running = new Set();
afterEach(async () => { for (const stop of [...running]) await stop(); });
export async function launch(dir = folder(), { args = [], main = true, before = [], env: more = {}, /** Garder le tutoriel de la première ouverture, au lieu de le passer. */ welcome = false } = {}) {
  const env = { ...process.env, XDG_CONFIG_HOME: dir, XDG_CACHE_HOME: path.join(dir, 'cache'), NODE_OPTIONS: '', LANGUAGE: 'fr', TODO_MANA_CLOUD: ESSAI, ...more };
  const app = await _electron.launch({ colorScheme: null, args: [...before, '--no-sandbox', `--user-data-dir=${dir}/donnees`, path.resolve('.'), ...args], env });
  const errors = [];
  app.on('window', (w) => { w.on('pageerror', (e) => errors.push(String(e))); w.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); });
  const page = main ? await until(() => app.windows().find((w) => w.url().includes('role=main')), 'fenêtre principale') : null;
  if (page) await page.waitForSelector('nav');
  if (page && !welcome) { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)))); if (await page.locator(TOUR).count()) { await page.click('.dlg .acts button >> nth=0'); await page.waitForSelector(TOUR, { state: 'detached' }); await page.click('.dlg .acts button >> nth=0'); await page.waitForSelector('.dlg', { state: 'detached' }); } }
  const pins = () => app.windows().filter((w) => !w.isClosed() && w.url().includes('role=pin'));
  const stop = async () => { running.delete(stop); await app.evaluate(({ app: a }) => a.quit()).catch(() => {}); await app.close().catch(() => {}); };
  running.add(stop); app.on('close', () => running.delete(stop));
  return { app, page, dir, errors, pins, stop };
}
export async function addTask(page, title) { await page.fill('#add', title); await page.press('#add', 'Enter'); }
/** Texte de la note ouverte, une ligne par paragraphe. */
export const noteText = (page) => page.$$eval('[aria-label="Texte de la note"] > *', (l) => l.map((e) => e.textContent).join('\n'));
export async function addList(page, name) { await page.click('[aria-label="Nouvelle liste"]'); await page.fill('[aria-label="Nom de la liste"]', name); await page.press('[aria-label="Nom de la liste"]', 'Enter'); await page.waitForSelector(`h1:has-text("${name}")`); }
/** Clic droit, comme pour ouvrir le menu d'une liste. */
export const context = (page, target) => page.click(target, { button: 'right' });
/** État du cloud donné à la fenêtre, comme s'il venait du compte de la personne. */
export const cloud = (x, more = {}) => x.app.evaluate(({ BrowserWindow }, v) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('role=main')).webContents.send('cloud', v), {
  open: true, email: 'camille@exemple.fr', don: '', code: '', service: { signup: true, data: true, files: true, paused: false, space: 5 * 1024 * 1024, file_max: 1024 * 1024, devices: 3 }, online: { data: true, files: true }, access: { active: true }, sync: 'ok', last: '2026-12-24T04:46', problem: '', device: 'a', space: { files: 0, text: 0, total: 5 * 1024 * 1024, text_total: 5 * 1024 * 1024 }, sending: [], fileMax: 1024 * 1024,
  devices: [{ id: 'a', name: 'PC de Camille', system: 'windows', version: '0.4.1.2', last: '2026-12-24T04:46', here: true }, { id: 'b', name: 'Téléphone', system: 'android', version: '0.4.1.2', last: '', here: false }], ...more });
/** Remplace des réponses du programme, et garde les demandes reçues dans « asked ». */
export const answers = (x, list) => x.app.evaluate(({ ipcMain }, l) => { globalThis.asked = []; for (const [n, r] of l) { ipcMain.removeHandler(n); ipcMain.handle(n, (_e, ...a) => { globalThis.asked.push([n, ...a]); return r; }); } }, list);
export const asked = (x) => x.app.evaluate(() => globalThis.asked);
/** Ouvre une des options, en bas à gauche : celle qu'on voit, ou celle qui est derrière la flèche. */
export async function option(page, name) {
  const seen = page.locator(`.tiles button:has-text("${name}"), .lines button:has-text("${name}")`);
  if (await seen.count()) { await seen.click(); return; }
  await page.click('.low > .ni'); await page.click(`.more [role="menuitem"]:has-text("${name}")`);
}
/** Ouvre une partie des Paramètres, dans le sommaire de « Expert ». */
export async function settings(page, part) { await option(page, 'Paramètres'); await page.click('[aria-label="Options affichées"] button:text-is("Expert")'); await page.click(`nav[aria-label="Parties des paramètres"] button:text-is("${part}")`); }
/** Ouvre un chapitre du manuel d'utilisation. */
export async function chapter(page, name) { await option(page, 'Manuel d’utilisation'); await page.click(`nav[aria-label="Sommaire du manuel"] button:has-text("${name}")`); }
/** Modifications données à la fenêtre, comme si elles venaient du serveur. Le programme, lui, ne les garde pas. */
export const change = (x, ops) => x.app.evaluate(({ BrowserWindow }, v) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('role=main')).webContents.send('change', v), ops);
/** Note le code de secours affiché, le retape, et le rend. */
export async function noteRescue(page, yes) {
  const code = await page.textContent('[aria-label="Code de secours"]'); await page.click('text="C’est noté"'); await page.fill('#lkrescue', code.toLowerCase()); await page.click(`.sform button:text-is("${yes}")`); return code;
}
