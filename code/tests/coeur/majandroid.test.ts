import { afterEach, expect, it } from 'vitest';
import { androidKeyPage, newestAndroid, newestTrial, releaseItems } from '../../src/coeur/majandroid';
import { setLocale } from '../../src/langues/langue';

afterEach(() => setLocale(undefined));
const digest = 'sha256:' + 'ab'.repeat(32), body = '**Français** : le calendrier.\r\n- « Calendrier » montre **vos** tâches.\r\n- Deux.\r\n\r\n**English**: the calendar.\r\n- “Calendar” shows your tasks.\r\n\r\n**Español**: el calendario.\r\n- «Calendario» muestra tus tareas.';
const release = (tag: string, x: object = {}) => ({ tag_name: tag, draft: false, prerelease: true, published_at: '2027-02-03T01:00:00Z', body, assets: [{ name: 'Todo-Mana.apk', size: 12, digest, browser_download_url: `https://github.com/KasupNC/todo-mana-download/releases/download/${tag}/Todo-Mana.apk` }], ...x });

it('propose la plus récente version d’Android, sans se tromper avec celles de Windows', () => {
  const list = [release('v0.9.0'), release('android-v0.5.2'), release('android-v0.10'), release('android-v0.5'), release('android-v0.11', { draft: true })], x = newestAndroid(list, '0.5')!;
  expect([x.version, x.size, x.sha256, x.url]).toEqual(['0.10', 12, 'ab'.repeat(32), 'https://github.com/KasupNC/todo-mana-download/releases/download/android-v0.10/Todo-Mana.apk']);
  expect(x.notes.map((n) => [n.version, n.date, n.parts[0]!.items[0]])).toEqual([['0.10', '2027-02-03', '« Calendrier » montre vos tâches.'], ['0.5.2', '2027-02-03', '« Calendrier » montre vos tâches.']]);
  expect(newestAndroid(list, '0.10')).toBe(null);
});
it('ignore un fichier d’ailleurs, incomplet ou sans empreinte, et une réponse inattendue', () => {
  const file = release('android-v0.6').assets[0]!;
  for (const a of [{ ...file, digest: null }, { ...file, digest: 'md5:12' }, { ...file, browser_download_url: 'https://exemple.fr/Todo-Mana.apk' }, { ...file, name: 'autre.apk' }]) expect(newestAndroid([release('android-v0.6', { assets: [a] })], '0.5')).toBe(null);
  for (const v of [null, {}, 'x', [null], [{}], [release('android-v0.6.0.1')], [release('android-vieux')]]) expect(newestAndroid(v, '0.5')).toBe(null);
});
it('lit les nouveautés dans la langue de l’application', () => {
  expect([releaseItems(body, 'fr').length, releaseItems(body, 'en'), releaseItems(body, 'es')]).toEqual([2, ['“Calendar” shows your tasks.'], ['«Calendario» muestra tus tareas.']]);
  expect(releaseItems('- Une ligne.', 'en')).toEqual(['Une ligne.']); setLocale('es-ES'); expect(newestAndroid([release('android-v0.6')], '0.5')!.notes[0]!.parts[0]!.items).toEqual(['«Calendario» muestra tus tareas.']);
});

it('propose la version d’essai déposée la plus récente, même refaite sous le même numéro', () => {
  const note = (version: string, item: string) => ({ version, date: '2027-01-02', parts: [{ title: 'Nouveautés', items: [item] }] });
  const file = (version: string, code: number, x: object = {}) => ({ version, code, size: 12, sha256: 'cd'.repeat(32), notes: { fr: [note(version, 'Neuf'), note('0.5', 'Ancien')], en: [note(version, 'New')], es: [note(version, 'Nuevo')] }, ...x });
  const list = [{ ref: 0, file: file('0.5.1.5', 5105001) }, { ref: 1, file: file('0.5.1.6', 5106001) }], x = newestTrial(list, '0.5.1.5', 5105001)!;
  expect([x.version, x.ref, x.url, x.size, x.notes.map((n) => n.parts[0]!.items[0])]).toEqual(['0.5.1.6', 1, '', 12, ['Neuf']]);
  expect(newestTrial(list, '0.5.1.6', 5106001)).toBe(null); expect(newestTrial(list, '0.5.1.6', 5106000)!.notes).toEqual([]);
  setLocale('en-US'); expect(newestTrial(list, '0.5.1.5', 5105001)!.notes[0]!.parts[0]!.items).toEqual(['New']);
  for (const v of [null, {}, [null], [{}], [{ ref: 0 }], [{ ref: 0, file: null }], [{ ref: 'x', file: file('0.6', 9e6) }], ...[{ sha256: 'x' }, { size: 0 }, { size: '12' }, { code: '9000000' }, { version: '<b>' }].map((y) => [{ ref: 0, file: file('0.6', 9e6, y) }])]) expect(newestTrial(v, '0.5', 1)).toBe(null);
  for (const notes of [null, 'x', { en: [null, {}, { version: '0.6', date: 1, parts: [] }, { version: '0.6', date: '', parts: [{ title: '', items: [1] }] }] }]) expect(newestTrial([{ ref: 0, file: file('0.6', 9e6, { notes }) }], '0.5', 1)!.notes).toEqual([]);
});
it('ouvre la page de la clé déjà remplie, en lecture seule', () => {
  const u = new URL(androidKeyPage('moi/depot')); expect([u.host, u.searchParams.get('target_name'), u.searchParams.get('contents'), u.searchParams.get('description')]).toEqual(['github.com', 'moi', 'read', 'Lecture seule de depot']);
});
