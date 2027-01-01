import fs from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { compareVersions, isPublic, isVersion, newerThan, nextLook, planned, publicNotes, readVersions, shownVersion, technicalVersion, timeToLook } from '../../src/coeur/versions';

/** La bibliothèque d'electron-updater, qui décide si une version est plus récente. */
const semver = createRequire(import.meta.url)('semver') as { gt(a: string, b: string): boolean };

describe('notes de version', () => {
  const all = readVersions(fs.readFileSync('NOTES-DE-VERSION.md', 'utf8')), pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')) as { version: string };
  it('la version de l’application est décrite, datée, et la plus récente', () => {
    expect(all[0]?.version).toBe(shownVersion(pkg.version));
    for (const v of all) { expect(v.date).toMatch(/^\d{4}-\d{2}-\d{2}$/); expect(v.parts.flatMap((p) => p.items).length).toBeGreaterThan(0); }
    expect(new Set(all.map((v) => v.version)).size).toBe(all.length);
    expect(JSON.stringify(all)).not.toContain('À compléter');
  });
  it('chaque ligne d’une version publique, et des versions depuis la 0.4.7.1, est traduite', () => {
    const md = fs.readFileSync('NOTES-DE-VERSION.md', 'utf8'), kept = (v: string) => isPublic(v) || compareVersions(v, '0.4.7.1') >= 0;
    for (const l of ['en', 'es'] as const) {
      const there = readVersions(md, l);
      for (const v of all.filter((x) => kept(x.version))) expect(there.find((x) => x.version === v.version)?.parts.map((p) => p.items.length), `${l} ${v.version}`).toEqual(v.parts.map((p) => p.items.length));
      expect(JSON.stringify(there)).not.toMatch(/À compléter|« /);
    }
    expect(readVersions('## 0.5 (2027-01-01)\n### Corrections\n- une\n  en: one\n- deux\n', 'en')[0]!.parts[0]!.items).toEqual(['one']);
  });
  it('les versions se comparent par nombre, pas par texte', () => {
    expect(['0.10.0', '0.9.1', '1.0.0', '0.9.0'].sort(compareVersions)).toEqual(['0.9.0', '0.9.1', '0.10.0', '1.0.0']);
    expect(compareVersions('1.2.3', '1.2.3')).toBe(0); expect(compareVersions('n’importe quoi', '0.0.1')).toBeLessThan(0); expect(isVersion('1.2.')).toBe(false); expect(compareVersions('0.5', '0.5.0')).toBe(0);
  });
  it('les numéros montent lentement à l’écran, et l’outil de mise à jour les range dans le même ordre', () => {
    const order = ['0.4.0', '0.4.1.1', '0.4.1.2', '0.4.1.11', '0.4.1.12', '0.4.2', '0.4.2.1', '0.4.10', '0.5', '0.5.1.1', '1.0'];
    expect([...order].reverse().sort(compareVersions)).toEqual(order);
    const tech = order.map((v) => (v === '0.4.0' ? v : technicalVersion(v)));
    expect(tech).toEqual(['0.4.0', '0.4.1001', '0.4.1002', '0.4.1011', '0.4.1012', '0.4.2000', '0.4.2001', '0.4.10000', '0.5.0', '0.5.1001', '1.0.0']);
    for (let i = 1; i < tech.length; i++) expect(semver.gt(tech[i]!, tech[i - 1]!), tech[i]).toBe(true);
    expect(tech.slice(1).map(shownVersion)).toEqual(order.slice(1)); expect(shownVersion('0.2.1')).toBe('0.2.1');
    for (const bad of ['0.5.0.1', '0.4.1.1000', '1', 'x.y', '0.4.1.1.1']) expect(() => technicalVersion(bad), bad).toThrow();
  });
  it('cherche à nouveau quand la durée choisie est passée', () => {
    const now = new Date('2026-12-25T18:00');
    expect(timeToLook('', 6, now)).toBe(true); expect(timeToLook('2026-12-25T12:01', 6, now)).toBe(false); expect(timeToLook('2026-12-25T12:00', 6, now)).toBe(true); expect(timeToLook('2026-12-25T12:00', 24, now)).toBe(false);
    expect(timeToLook('2027-06-01T12:00', 6, now), 'horloge reculée').toBe(true); expect(timeToLook('n’importe quoi', 6, now)).toBe(true);
  });
  it('une fois par jour ou par semaine : à l’heure choisie, sans jamais tomber sur maintenant', () => {
    const at = (...a: Parameters<typeof nextLook>) => { const d = nextLook(...a); return `${d.getMonth() + 1}-${d.getDate()} ${d.getHours()}:${d.getMinutes()}`; }, now = new Date(2026, 11, 30, 10, 0); // un mercredi
    expect([6, 12, 24, 168].map(planned)).toEqual([false, false, true, true]);
    expect(at(24, '18:30', 1, now)).toBe('12-30 18:30'); expect(at(24, '09:00', 1, now)).toBe('12-31 9:0'); expect(at(24, '10:00', 1, now)).toBe('12-31 10:0');
    expect(at(168, '09:00', 1, now)).toBe('1-4 9:0'); expect(at(168, '11:00', 3, now)).toBe('12-30 11:0'); expect(at(168, '10:00', 3, now)).toBe('1-6 10:0'); expect(at(168, '09:00', 7, now)).toBe('1-3 9:0');
    expect(at(24, 'n’importe quoi', 1, now)).toBe('12-30 12:0');
  });
  it('lit un texte venu d’ailleurs sans se tromper', () => {
    const v = readVersions('intro\r\n- perdu\r\n## v0.3.0\r\n- sans titre\r\n### Vide\r\n## 0.10.0 (2027-02-01)\r\n### Corrections\r\n* une\r\ntexte\r\n- deux\r\n## Autre');
    expect(v).toEqual([{ version: '0.10.0', date: '2027-02-01', parts: [{ title: 'Corrections', items: ['une', 'deux'] }] }, { version: '0.3.0', date: '', parts: [{ title: '', items: ['sans titre'] }] }]);
    expect(newerThan(v, '0.3.0').map((x) => x.version)).toEqual(['0.10.0']);
  });
  it('la version publique ne raconte pas les versions d’essai', () => {
    const md = 'Intro\n\n## 0.5 (2027-03-01)\n- cinq\n\n## 0.4.3.1 (2027-01-02)\n- essai\n\n## 0.4.3 (2027-01-01)\n- première\n\n## 0.4.1.5 (2026-12-25)\n- essai\n\n## 0.4.0 (2026-12-25)\n- ancienne\n';
    expect(readVersions(publicNotes(md)).map((v) => v.version)).toEqual(['0.5', '0.4.3']); expect(publicNotes(md)).not.toMatch(/Intro|essai|ancienne/);
    expect(['0.4.3', '0.5', '1.0', '0.4.10'].every(isPublic)).toBe(true); expect(['0.4.1.5', '0.4.2.1', '0.4.2', '0.4.0', 'x', ''].some(isPublic)).toBe(false);
  });
});
