import { describe, expect, it } from 'vitest';
import { isLocked, lockBackup, openBackup, vaultProblem } from '../../src/coeur/coffre';
import { examples } from '../../src/coeur/exemples';
import { readBackup, summary, writeBackup } from '../../src/coeur/formats';
import { applyOps, checkOps, emptyState, sorted, stamp, type State } from '../../src/coeur/schema';
import { merge } from '../../src/coeur/sync';
import { counts } from '../../src/coeur/views';
import { readSettings } from '../../src/coeur/settings';

const T = '2026-12-27', NOW = '2026-12-27T02:00:00.000Z';
const install = (s: State, more = {}, today = T) => { const ops = stamp(s, examples(s, today, more), NOW); checkOps(ops); return applyOps(s, ops); };

describe('exemples de la première ouverture', () => {
  const s = install(emptyState());
  it('deux groupes, leurs listes, et des tâches dans chacune', () => {
    const lists = sorted(s.lists), of = (g: string) => lists.filter((l) => s.list_groups[l.group_id!]?.name === g).map((l) => l.name);
    expect(sorted(s.list_groups).map((g) => g.name)).toEqual(['Personnel', 'Professionnel']);
    expect(of('Personnel')).toEqual(['Courses', 'Rendez-vous', 'Paiement', 'Hobbies', 'Enfants']);
    expect(of('Professionnel')).toEqual(['Réunions', 'Projets', 'Administratif']);
    for (const l of lists) expect(Object.values(s.tasks).filter((t) => t.list_id === l.id).length).toBeGreaterThanOrEqual(2);
    expect(Object.values(s.tasks).find((t) => t.title === 'Aller chez le dentiste')?.list_id).toBe('exemple-rendez-vous');
    expect(Object.values(s.tasks).filter((t) => t.list_id === 'exemple-paiement')).toHaveLength(4);
  });
  it('des dates à venir, jamais de retard ni de rappel', () => {
    for (const t of Object.values(s.tasks)) { expect(t.reminder).toBeNull(); if (t.due) expect(t.due > T).toBe(true); }
    expect(s.tasks['exemple-paiement-1']!.due).toBe('2027-01-01');
    for (const [day, friday] of [['2026-12-24', '2026-12-25'], ['2026-12-25', '2027-01-01'], ['2026-12-27', '2027-01-01'], ['2027-02-28', '2027-03-05']]) expect(install(emptyState(), {}, day).tasks['exemple-reunions-3']!.due).toBe(friday);
    expect(install(emptyState(), {}, '2028-02-29').tasks['exemple-paiement-1']!.due).toBe('2028-03-01');
    expect(counts(s, readSettings(s), T).day).toBe(2);
  });
  it('deux notes et deux pense-bêtes, qui ne sont pas sur le bureau', () => {
    expect(Object.keys(s.notes)).toHaveLength(2); expect(Object.keys(s.pins)).toHaveLength(2);
    expect(Object.values(s.pin_windows).map((w) => w.shown)).toEqual([false, false]);
    expect(Object.keys(install(emptyState(), { notes: false, pins: false }).notes)).toHaveLength(0);
  });
  it('sur un deuxième appareil du compte : pas de doublon, et ce qui a été modifié reste', () => {
    const used = applyOps(s, stamp(s, [{ table: 'tasks', id: 'exemple-courses-1', set: { done: true } }], '2026-12-28T00:00:00.000Z'));
    const cloud = Object.fromEntries(Object.entries(used).map(([t, rows]) => [t, rows])) as never;
    const { up, down } = merge(install(emptyState(), {}, '2027-01-05'), cloud);
    expect(up).toEqual([]);
    expect(down.find((o) => o.id === 'exemple-courses-1')?.set).toMatchObject({ done: true });
    expect(down.every((o) => o.id.startsWith('exemple-'))).toBe(true);
  });
  it('s’ajoutent après ce qui existe déjà', () => {
    const had = applyOps(emptyState(), stamp(emptyState(), [{ table: 'lists', id: 'x', set: { name: 'À moi', position: 7 } }], NOW));
    expect(sorted(install(had).lists)[0]!.name).toBe('À moi');
  });
});

describe('sauvegarde protégée par un mot de passe', () => {
  const s = install(emptyState()), plain = writeBackup(s, 'todomana', {});
  it('s’ouvre avec le bon mot de passe seulement', async () => {
    const shut = await lockBackup(plain, 'phare de Noël', 1000);
    expect(isLocked(shut)).toBe(true); expect(isLocked(plain)).toBe(false);
    expect(new TextDecoder('latin1').decode(shut)).not.toContain('dentiste');
    expect(() => readBackup('todomana', shut)).toThrow();
    expect(await openBackup(shut, 'phare de Noel')).toBe('mot');
    // La même lettre accentuée peut s'écrire de deux façons selon le clavier.
    const back = await openBackup(shut, 'phare de Noël'.normalize('NFD'));
    expect(back).toEqual(plain); expect(summary(readBackup('todomana', back as Uint8Array))).toContain('8 listes');
    expect(await openBackup(plain, '')).toBe(plain);
  });
  it('deux sauvegardes identiques donnent deux fichiers différents', async () => {
    const [a, b] = [await lockBackup(plain, 'motdepasse', 1000), await lockBackup(plain, 'motdepasse', 1000)];
    expect(a).not.toEqual(b);
  });
  it('un fichier changé, coupé ou venu d’une version plus récente ne s’ouvre pas', async () => {
    const shut = await lockBackup(plain, 'motdepasse', 1000), poke = (i: number, v: number) => { const c = new Uint8Array(shut); c[i] = v; return c; };
    expect(await openBackup(poke(shut.length - 40, shut[shut.length - 40]! ^ 1), 'motdepasse')).toBe('mot');
    expect(await openBackup(shut.slice(0, -5), 'motdepasse')).toBe('mot');
    expect(await openBackup(poke(8, 2), 'motdepasse')).toBe('version');
    expect(await openBackup(poke(9, 255), 'motdepasse')).toBe('version');
  });
  it('le mot de passe choisi', () => {
    expect(vaultProblem('court', 'court')).toMatch(/8 caractères/); expect(vaultProblem('assez long', 'assez lont')).toMatch(/différentes/); expect(vaultProblem('assez long', 'assez long')).toBe('');
  });
  it('avec le nombre de tours réel, en moins de quelques secondes', async () => { expect(await openBackup(await lockBackup(plain, 'motdepasse'), 'motdepasse')).toEqual(plain); }, 15000);
});
