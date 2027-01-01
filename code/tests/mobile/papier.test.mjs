/** Imprimer ou enregistrer en PDF, et échanger avec Outlook et Google Agenda, depuis le téléphone (tests/app/imprimer.test.mjs et agenda.test.mjs pour Windows). */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { addDays } from '../../src/coeur/dates.ts';
import { exemples, start, stop, Telephone } from './outils.mjs';

const now = '2026-12-26T04:00:00.000Z', day = '2026-12-26', bare = (n) => addDays(day, n).replaceAll('-', '');
const plein = (x = {}) => new Telephone({ state: exemples(day, addDays(day, 1), addDays(day, 6), addDays(day, -1)), marks: { device: 'moi' }, ...x });
const until = async (f, why = 'attendu') => { for (let i = 0; i < 120; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 25)); } assert.fail(why); };
const has = (() => { try { execFileSync('pdftotext', ['-v'], { stdio: 'ignore' }); return true; } catch { return false; } })(), toast = (p, text) => p.locator('.toast', { hasText: text }).waitFor();
before(start); after(stop);

/** Appuie, lit la feuille comme Android la reçoit, puis ferme l'écran d'impression. */
async function paper(t, p, name, tap) {
  let end; t.sheet = undefined; t.printing = new Promise((ok) => { end = ok; }); await tap(); await until(() => t.sheet, 'impression demandée'); const s = t.sheet, pdf = await p.pdf({ format: 'A4', landscape: s.wide });
  if (process.env.IMAGES) fs.writeFileSync(path.join(process.env.IMAGES, `${name}.pdf`), pdf);
  end(); await until(async () => !(await p.locator('.feuille').count()), 'feuille retirée'); const f = path.join(os.tmpdir(), `papier-${process.pid}.pdf`); fs.writeFileSync(f, pdf);
  try { return { ...s, text: has ? execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' }) : s.html, pages: Number(/\/Count (\d+)/.exec(pdf.toString('latin1'))?.[1]) }; } finally { fs.rmSync(f); }
}
const calendar = async (t, p) => { await t.tab('Listes'); await p.locator('main').getByText('Calendrier', { exact: true }).click(); await p.locator('h1.per').waitFor(); };
const menu = async (t, p, label = 'Plus d’actions') => { await t.tap(label); await p.locator('.sheet').getByText('Imprimer ou enregistrer en PDF').click(); };

test('une liste, une vue, une note et le calendrier sur le papier ; renoncer ne dit rien, un téléphone sans impression le dit', async () => {
  const t = plein(); for (let i = 0; i < 45; i++) t.state.tasks['x' + i] = { ...t.state.tasks.c2, id: 'x' + i, title: `Article ${i + 1}`, position: 50 + i }; const p = await t.open({ now });
  const a = await paper(t, p, 'journee', () => menu(t, p)); assert.equal(a.name, 'Ma journée'); assert.equal(a.title, 'Ma journée'); assert.equal(a.wide, false); assert.match(a.text, /Prendre rendez-vous chez le vétérinaire/); assert.ok(!/Calendrier|Pense-bêtes/.test(a.text), 'la barre du bas ne s’imprime pas'); assert.equal(a.pages, 1);
  await t.tab('Listes'); await p.getByText('Courses').first().click(); const b = await paper(t, p, 'liste', () => menu(t, p)); assert.equal(b.name, 'Courses'); assert.match(b.text, /Article 45/); assert.match(b.text, /Riz/); assert.ok(b.pages > 1, 'toutes les pages, pas seulement l’écran');
  await t.back(); await t.tab('Notes'); await p.getByText('Idées pour le stand').click(); const c = await paper(t, p, 'note', () => t.tap('Imprimer ou enregistrer en PDF')); assert.equal(c.name, 'Idées pour le stand'); assert.match(c.text, /Une table à prix unique/); await t.back();
  await calendar(t, p); const d = await paper(t, p, 'calendrier', () => menu(t, p)); assert.match(d.text, /vétérinaire|affiche/); assert.equal(d.wide, d.wide2 > 0); assert.equal(await p.title(), 'Todo Mana'); assert.equal(await p.locator('.toast').count(), 0);
  t.printing = undefined; t.noPrinter = true; await menu(t, p); await toast(p, 'Ce téléphone ne sait pas imprimer.'); assert.deepEqual(t.errors, []);
});

test('du calendrier : exporter et envoyer ses tâches, puis importer un agenda, avec ou sans le passé', async () => {
  const t = plein(), p = await t.open({ now }); const from = async (label) => { await calendar(t, p); await t.tap('Plus d’actions'); await p.locator('.sheet').getByText(label).click(); };
  await from('Exporter vers Outlook ou Google Agenda'); await p.getByText('5 tâches à faire ont une date.').waitFor(); assert.ok((await p.locator('#agenda').boundingBox()).y < 300, 'la bonne partie est à l’écran');
  await t.tap('Exporter mes tâches planifiées'); await until(() => t.saved.length === 1); assert.equal(t.saved[0].name, 'Todo Mana Essai 2026-12-26.ics'); const v = t.saved[0].bytes.toString(); assert.match(v, /^BEGIN:VCALENDAR\r\n/); assert.match(v, /SUMMARY:Réserver le refuge\r\n/); assert.ok(!v.includes('Citrons')); await toast(p, '5 tâches exportées');
  await t.tap('Envoyer le calendrier'); await until(() => t.calls.some(([n]) => n === 'shareFile')); assert.match(t.staged.get(t.calls.find(([n]) => n === 'shareFile')[1].token), /Todo Mana Essai 2026-12-26\.ics$/);
  await t.back(); await from('Importer un calendrier'); { const y = (await p.locator('#importer').boundingBox()).y; assert.ok(y > 0 && y < 600, String(y)); }
  const event = (id, title, n) => `BEGIN:VEVENT\nUID:${id}@google.com\nSUMMARY:${title}\nDTSTART;VALUE=DATE:${bare(n)}\nDTEND;VALUE=DATE:${bare(n + 1)}\nEND:VEVENT\n`, ics = (...e) => Buffer.from(`BEGIN:VCALENDAR\nPRODID:-//Google Inc//Google Calendar 70.9054//EN\nX-WR-CALNAME:Famille\n${e.join('')}END:VCALENDAR\n`);
  t.picks.push([{ name: 'famille.ics', bytes: ics(event(2, 'Déjà passé', -9)) }]); await t.tap('Choisir un ou plusieurs fichiers'); await p.getByText('Google Agenda : aucun événement à venir.').waitFor(); assert.equal(await p.getByRole('button', { name: 'Importer', exact: true }).count(), 0);
  t.picks.push([{ name: 'famille.ics', bytes: ics(event(1, 'Pique-nique', 3), event(2, 'Déjà passé', -9)) }]); await t.tap('Choisir d’autres fichiers'); await p.getByText('Google Agenda : 1 tâche, 1 liste.').waitFor(); await p.getByText('Un événement déjà passé n’est pas repris.').waitFor();
  const past = p.getByRole('switch', { name: 'Reprendre aussi les événements passés, en tâches effectuées' }); await past.click(); await p.getByText('Google Agenda : 2 tâches, 1 liste.').waitFor(); await past.click(); await p.getByText('Google Agenda : 1 tâche, 1 liste.').waitFor();
  await t.tap('Importer'); await toast(p, 'Import terminé'); const k = Object.values(t.state.tasks).find((x) => x.title === 'Pique-nique'); assert.equal(k.due, addDays(day, 3)); assert.equal(t.state.lists[k.list_id].name, 'Famille'); assert.ok(!Object.values(t.state.tasks).some((x) => x.title === 'Déjà passé')); assert.deepEqual(t.errors, []);
});
