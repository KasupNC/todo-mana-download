import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { repeatFrom, repeatLabel } from '../../src/coeur/repetition';
import { readBackup, writeBackup } from '../../src/coeur/formats';
import { applyOps, emptyState } from '../../src/coeur/schema';
import { clock, dateText, langOf, LANGS, localeFor, low, setLocale } from '../../src/langues/langue';
import { t } from '../../src/langues/texte';
// @ts-expect-error : un script, sans types
import { catalog, files, human, list, ownKey, phoneCatalog, phoneFiles, walk } from '../../scripts/langues.mjs';

const en = catalog('en') as Record<string, string>, es = catalog('es') as Record<string, string>;
const holes = (s: string) => [...s.matchAll(/\{\d+\}/g)].map((m) => m[0]).sort().join(), edges = (s: string) => [/^\s*/.exec(s)![0], /\s*$/.exec(s)![0]];
afterEach(() => setLocale(undefined));

describe('catalogue', () => {
  it('traduit tout ce qu’une personne peut lire', () => {
    const all = [...(list() as Map<string, string[]>)];
    expect(all.filter(([k]) => !en[k] || !es[k]).map(([k, where]) => `${where[0]} ${k}`)).toEqual([]);
  });
  it('ne garde aucun texte disparu du code, et les deux langues ont les mêmes', () => {
    const used = new Set<string>();
    for (const f of files() as string[]) walk(f, fs.readFileSync(f, 'utf8'), (k: string) => { const own = `${path.basename(f)}|${k}`; for (const x of [own, k]) if (x in en) { used.add(x); return x; } return null; });
    expect(Object.keys(en).filter((k) => !used.has(k))).toEqual([]);
    expect(Object.keys(es).sort()).toEqual(Object.keys(en).sort());
  });
  it('garde les valeurs, les espaces du bord et les majuscules des noms propres', () => {
    for (const [k, v] of [...Object.entries(en), ...Object.entries(es)]) {
      const key = k.replace(/^[\w.]+\.tsx?\|/, '');
      expect(holes(v), k).toBe(holes(key)); expect(edges(v), k).toEqual(edges(key.replace(/^ (?=[:;?!])/, ''))); expect(v, k).not.toMatch(/ [?!:;](?!\))/);
      expect(v.includes('Todo Mana'), k).toBe(key.includes('Todo Mana'));
    }
  });
  it('n’a pas d’espace avant la ponctuation ni de guillemets français en anglais', () => { for (const [k, v] of Object.entries(en)) expect(v, k).not.toMatch(/[«»]|[ \u00a0\u202f][?!:;](?!\))/); for (const [k, v] of Object.entries(es)) expect(v, k).not.toMatch(/« | »|[“”]/); });
  it('sait lire un texte de personne', () => { expect(human('Ma journée')).toBe(true); expect(human('app://todomana')).toBe(false); });
  it('remplace les valeurs dans l’ordre de la langue', () => { setLocale('en-GB'); expect(t('Rappel prévu {0} à {1}', 'tomorrow', '09:00')).toBe('Reminder due tomorrow at 09:00'); setLocale('fr-FR'); expect(t('Rappel prévu {0} à {1}', 'demain', '09:00')).toBe('Rappel prévu demain à 09:00'); });
});

describe('catalogue du téléphone', () => {
  const pen = phoneCatalog('en') as Record<string, string>, pes = phoneCatalog('es') as Record<string, string>, all = { ...en, ...pen };
  it('traduit tout ce qu’une personne peut lire sur le téléphone, sans répéter les textes de Windows', () => {
    const missing = [...(list(phoneFiles()) as Map<string, string[]>)].filter(([k, where]) => !(k in all) && !where.every((w) => ownKey(w.replace(/:\d+$/, '')) + k in all));
    expect(missing.map(([k, where]) => `${where[0]} ${k}`)).toEqual([]); expect(Object.keys(pen).filter((k) => k in en)).toEqual([]);
  });
  it('donne aux copies de secours des noms que le ménage de Fichiers.kt reconnaît', () => {
    const kt = fs.readFileSync(path.join(__dirname, '../../android/app/src/main/kotlin/com/todomana/app/Fichiers.kt'), 'utf8'), rule = new RegExp(`^${/SAFETY = Regex\("([^\n]+)"\)/.exec(kt)![1]!.replace(/\\\\/g, '\\')}$`);
    for (const k of ['Avant synchronisation {0}.todomana', 'Avant restauration {0}.todomana']) for (const name of [k, pen[k]!, pes[k]!]) expect(name.replace('{0}', '2027-01-02 06h05')).toMatch(rule);
    expect('Avant voyage.todomana').not.toMatch(rule);
  });
  it('ne garde aucun texte disparu du code, et les deux langues ont les mêmes', () => {
    const used = new Set<string>();
    for (const f of phoneFiles() as string[]) walk(f, fs.readFileSync(f, 'utf8'), (k: string) => { for (const x of [ownKey(f) + k, k]) if (x in all) { used.add(x); return x; } return null; });
    expect(Object.keys(pen).filter((k) => !used.has(k))).toEqual([]); expect(Object.keys(pes).sort()).toEqual(Object.keys(pen).sort());
  });
  it('garde les valeurs, les bords, les noms propres et la ponctuation de chaque langue', () => {
    for (const [k, v] of [...Object.entries(pen), ...Object.entries(pes)]) { const key = k.replace(/^[\w./]+\.tsx?\|/, ''); expect(holes(v), k).toBe(holes(key)); expect(edges(v), k).toEqual(edges(key.replace(/^ (?=[:;?!])/, ''))); expect(v.includes('Todo Mana'), k).toBe(key.includes('Todo Mana')); }
    for (const [k, v] of Object.entries(pen)) expect(v, k).not.toMatch(/[«»]|[ \u00a0\u202f][?!:;](?!\))/); for (const [k, v] of Object.entries(pes)) expect(v, k).not.toMatch(/« | »|[“”]| [?!:;](?!\))/);
  });
});

describe('langue', () => {
  it('se reconnaît au début du nom', () => { expect(langOf('es-MX')).toBe('es'); expect(langOf('en')).toBe('en'); expect(langOf('est')).toBe(null); expect(langOf('de-DE')).toBe(null); });
  it('suit le pays réglé dans Windows', () => { expect(localeFor('en', ['fr-FR', 'en-GB'])).toBe('en-GB'); expect(localeFor('es', ['fr-FR'])).toBe('es-ES'); expect(localeFor('fr', ['fr-CA'])).toBe('fr-FR'); });
  it('écrit l’heure sur douze heures aux États-Unis seulement', () => { setLocale('en-US'); expect(['00:05', '12:00', '14:30'].map(clock)).toEqual(['12:05 AM', '12:00 PM', '2:30 PM']); setLocale('en-GB'); expect(clock('14:30')).toBe('14:30'); setLocale('fr-FR'); expect(clock('14:30')).toBe('14:30'); });
  it('écrit les dates comme chaque pays', () => {
    const d = new Date(2027, 0, 1);
    setLocale('fr-FR'); expect(dateText(d)).toBe('1er janvier 2027'); setLocale('en-US'); expect(dateText(d)).toBe('January 1, 2027'); setLocale('en-GB'); expect(dateText(d)).toBe('1 January 2027'); setLocale('es-ES'); expect(dateText(d)).toBe('1 de enero de 2027');
    setLocale('en-US'); expect(low('Tomorrow')).toBe('tomorrow'); expect(low('Monday')).toBe('Monday');
  });
});

describe('répétition et fichiers', () => {
  const rules = ['jour', 'semaine', 'mois', 'an', 'ouvres'];
  it('relit dans une langue une répétition écrite dans une autre', () => {
    for (const [a] of LANGS) for (const [b] of LANGS) for (const r of rules) { setLocale(localeFor(a)); const said = repeatLabel(r as never, null as never); setLocale(localeFor(b)); expect(repeatFrom(said), `${a} vers ${b} : ${said}`).toBe(r); }
  });
  it('relit dans une langue un tableau CSV écrit dans une autre', () => {
    const s = applyOps(emptyState(), [{ table: 'lists', id: 'l1', set: { name: 'Garden', position: 1 } }, { table: 'tasks', id: 't1', set: { title: 'Bread; milk', list_id: 'l1', star: true, due: '2027-02-03', repeat: 'semaine', level: 'haute', position: 1 } }] as never);
    for (const [a] of LANGS) for (const [b] of LANGS) {
      setLocale(localeFor(a)); const bytes = writeBackup(s, 'csv', {});
      setLocale(localeFor(b)); const back = readBackup('csv', bytes), got = Object.values(back.state.tasks)[0]!;
      expect([got.title, got.star, got.due, got.level, got.repeat], `${a} vers ${b}`).toEqual(['Bread; milk', true, '2027-02-03', 'haute', 'semaine']);
    }
  });
});
