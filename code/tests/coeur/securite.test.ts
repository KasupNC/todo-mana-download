import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanCode, cleanRescue, lockProblem, pause, rescueCode, waitText } from '../../src/coeur/securite';
import { DEFAULTS, MIDDLE, widths } from '../../src/coeur/settings';
import { Early } from '../../src/windows/avant';
import { Lock, type Guard } from '../../src/windows/verrou';
import { bells } from '../../src/coeur/actions';
import { applyOps, emptyState } from '../../src/coeur/schema';

let dir = ''; beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verrou-')); }); afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));
/** « Windows » : il ne rouvre que ce qu'il a fermé lui-même. */
const windows = (who = 'camille'): Guard => ({ close: async (t) => Buffer.from(`${who}:${t}`), open: async (b) => { const t = b.toString(); if (!t.startsWith(who + ':')) throw new Error('refusé'); return t.slice(who.length + 1); } });
const file = () => path.join(dir, 'cle.json'), lock = (guard = windows(), old = '') => new Lock(file(), guard, old, 10), kept = () => JSON.parse(fs.readFileSync(file(), 'utf8')) as { until: number; fails: number };
/** Le temps d'attente passe d'un coup, comme si la personne revenait plus tard. */
const later = () => { for (const f of [file(), file() + '.double']) fs.writeFileSync(f, JSON.stringify({ ...kept(), until: Date.now() - 1 })); return lock(); };
const choose = async (l: Lock, kind: 'pin' | 'mot', code: string, old = '') => { const r = await l.set(old, kind, code); expect(r.ok).toBe(true); const rescue = (r.ok && r.rescue) || ''; expect(l.confirm(rescue).ok).toBe(true); return rescue; };
/** L'empreinte que gardait la base avant la 0.4.5.2. */
const before = (code: string, rescue: string) => { const salt = 'ab'.repeat(16), p = (t: string) => crypto.scryptSync(t.normalize('NFC'), Buffer.from(salt, 'hex'), 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 2 ** 26 }).toString('hex'); return JSON.stringify({ kind: 'pin', salt, code: p(code), rescue: p(cleanRescue(rescue)), show: true, fails: 0, until: 0 }); };

describe('code à l’ouverture', () => {
  it('rien n’est demandé tant que la personne n’a rien choisi', async () => { const l = lock(); expect([l.kind, l.opened, l.sealed, l.wait]).toEqual([null, true, false, 0]); expect(await l.check('')).toEqual({ ok: true }); expect(l.key).toBeNull(); });
  it('rien ne change avant que le code de secours soit retapé', async () => {
    const l = lock(), r = await l.set('', 'pin', '482913'); expect(r.ok && r.rescue).toMatch(/^([A-HJKMNP-Z2-9]{4}-){3}[A-HJKMNP-Z2-9]{4}$/); expect(fs.readdirSync(dir)).toEqual([]); expect(l.kind).toBeNull();
    expect(l.confirm('ABCD-ABCD-ABCD-ABCD')).toMatchObject({ ok: false }); expect(fs.readdirSync(dir)).toEqual([]); expect(l.confirm(((r.ok && r.rescue) || '').toLowerCase().replaceAll('-', ' '))).toMatchObject({ ok: true, encrypt: true }); expect(l.key!.length).toBe(32); expect(l.confirm('')).toMatchObject({ ok: false });
  });
  it('ni le code ni la clé ne se lisent, et le code rend la même clé au lancement suivant', async () => {
    const a = lock(), rescue = await choose(a, 'pin', '482913'), text = fs.readFileSync(file(), 'utf8'); for (const t of ['482913', rescue, cleanRescue(rescue), a.key!.toString('hex'), a.key!.toString('base64')]) expect(text).not.toContain(t);
    const l = lock(); expect([l.kind, l.opened, l.sealed, l.key]).toEqual(['pin', false, true, null]);
    expect(await l.check('482914')).toMatchObject({ ok: false, problem: 'Ce code PIN n’est pas le bon.', wait: 0 }); expect(l.key).toBeNull(); expect(await l.check('482913')).toEqual({ ok: true }); expect(l.key).toEqual(a.key);
  });
  it('changer le code garde la clé et refait le code de secours ; il faut connaître l’ancien', async () => {
    const l = lock(), one = await choose(l, 'pin', '1234'), key = l.key; expect((await l.set('0000', 'mot', 'nouveau mot')).ok).toBe(false); const two = await choose(l, 'mot', 'nouveau mot', '1234'); expect(l.kind).toBe('mot'); expect(l.key).toEqual(key);
    const n = lock(); expect((await n.check('1234')).ok).toBe(false); expect((await n.check(one, true)).ok).toBe(false); expect(await n.check(two, true)).toEqual({ ok: true, renew: true }); expect(n.key).toEqual(key);
    const r = await l.renew('nouveau mot'); expect(l.confirm((r.ok && r.rescue) || '').ok).toBe(true); expect((await lock().check(two, true)).ok).toBe(false); expect((await lock().check('nouveau mot')).ok).toBe(true);
  });
  it('code oublié : le code de secours ouvre, puis oblige à choisir un nouveau code', async () => {
    const rescue = await choose(lock(), 'mot', 'mon secret'), l = lock(); expect((await l.check(rescue)).ok).toBe(false); expect(await l.check(rescue.toLowerCase().replaceAll('-', ' '), true)).toEqual({ ok: true, renew: true }); expect([l.opened, l.rescued]).toEqual([false, true]);
    // La fenêtre se referme avant : rien n'a changé.
    l.forget(); expect((await l.set('', 'pin', '2468')).ok).toBe(false); expect((await lock().check('mon secret')).ok).toBe(true);
    await l.check(rescue, true); await choose(l, 'pin', '2468'); expect(l.opened).toBe(true); const n = lock(); expect((await n.check('2468')).ok).toBe(true); expect(n.key).toEqual(l.key);
  });
  it('Windows réinstallé : le code ne suffit plus, le code de secours si, et rien n’est compté comme un essai raté', async () => {
    const l = lock(), rescue = await choose(l, 'pin', '1234'), other = lock(windows('autre')); expect(await other.check('1234')).toMatchObject({ ok: false, lost: true, wait: 0 }); expect(kept().fails).toBe(0);
    expect((await other.check(rescue, true)).ok).toBe(true); expect(other.key).toEqual(l.key); await choose(other, 'pin', '1234'); expect((await lock(windows('autre')).check('1234')).ok).toBe(true);
  });
  it('le fichier de la clé existe en double : l’un des deux suffit', async () => {
    await choose(lock(), 'pin', '1234'); fs.writeFileSync(file(), 'abîmé'); let l = lock(); expect((await l.check('1234')).ok).toBe(true); expect(l.kind).toBe('pin');
    fs.rmSync(file()); l = lock(); expect((await l.check('0000')).ok).toBe(false); expect(kept().fails).toBe(1); fs.rmSync(file() + '.double'); expect((await lock().check('1234')).ok).toBe(true);
  });
  it('retirer : le code reste demandé tant que tout n’est pas revenu en clair', async () => {
    const l = lock(); await choose(l, 'pin', '1234'); l.leave(); const n = lock(); expect([n.leaving, n.opened, n.kind]).toEqual([true, false, 'pin']); expect((await n.check('1234')).ok).toBe(true); expect(n.key).toEqual(l.key); n.stay(); expect(lock().leaving).toBe(false); n.leave(); n.drop(); expect(fs.readdirSync(dir)).toEqual([]); expect([n.kind, lock().opened]).toEqual([null, true]);
  });
  it('les essais ratés font attendre, même après un redémarrage, et le bon code remet le compte à zéro', async () => {
    let l = lock(); await choose(l, 'pin', '1234'); for (let i = 0; i < 4; i++) expect((await l.check('0000')).ok).toBe(false); expect(l.wait).toBe(0);
    expect(await l.check('0000')).toMatchObject({ ok: false, wait: 30 }); l = lock(); expect(l.wait).toBeGreaterThan(28); expect(await l.check('1234')).toMatchObject({ ok: false });
    l = later(); expect(await l.check('0000')).toMatchObject({ wait: 60 }); l = later(); expect(await l.check('1234')).toEqual({ ok: true }); expect(await l.check('0000')).toMatchObject({ wait: 0 });
  });
  it('des essais envoyés ensemble comptent tous', async () => { const l = lock(); await choose(l, 'pin', '1234'); const all = await Promise.all(Array.from({ length: 8 }, (_, i) => l.check(i === 7 ? '1234' : '0000'))); expect(all.some((r) => r.ok)).toBe(false); expect(l.wait).toBeGreaterThan(0); });
  it('code choisi avant la 0.4.5.2 : il marche encore, et propose de chiffrer', async () => {
    const old = before('1234', 'ABCD-EFGH-JKMN-PQRS'), l = lock(windows(), old), seen: string[] = []; l.onCount = (o) => seen.push(o); expect([l.kind, l.sealed, l.opened, l.offer]).toEqual(['pin', false, false, false]);
    expect((await l.check('0000')).ok).toBe(false); expect(JSON.parse(seen[0]!)).toMatchObject({ fails: 1 }); expect((await l.check('1234')).ok).toBe(true); expect([l.offer, fs.readdirSync(dir).length]).toEqual([true, 0]);
    // Un autre code commencé puis abandonné ne prend pas la place de celui-ci.
    expect((await l.set('1234', 'mot', 'autre code')).ok).toBe(true); const r = l.accept(); expect(l.confirm((r.ok && r.rescue) || '')).toMatchObject({ ok: true, encrypt: true }); l.settled(); expect([l.offer, l.sealed]).toEqual([false, true]); expect((await lock().check('1234')).ok).toBe(true);
    // Le chiffrement échoue : l'ancien code reste.
    fs.rmSync(file()); fs.rmSync(file() + '.double'); const n = lock(windows(), old); await n.check('1234'); const o = n.accept(); n.confirm((o.ok && o.rescue) || ''); n.undo(); expect([n.kind, n.sealed, fs.readdirSync(dir).length]).toEqual(['pin', false, 0]); expect((await n.check('1234')).ok).toBe(true);
    const m = lock(windows(), old); expect(await m.check('abcd efgh jkmn pqrs', true)).toEqual({ ok: true, renew: true }); await choose(m, 'pin', '9999'); expect((await lock().check('9999')).ok).toBe(true);
  });
  it('règles et phrases', () => {
    expect(['123', '12a4', '1234', '1234567890123'].map((c) => !!lockProblem('pin', c))).toEqual([true, true, false, true]); expect([!!lockProblem('mot', 'cinq5'), !!lockProblem('mot', 'été 24')]).toEqual([true, false]);
    expect([4, 5, 6, 7, 8, 50].map(pause)).toEqual([0, 30, 60, 300, 900, 900]); expect([1, 30, 60, 300, 899].map(waitText)).toEqual(['1 seconde', '30 secondes', '1 minute', '5 minutes', '15 minutes']);
    expect(rescueCode(new Uint8Array(16))).toBe('AAAA-AAAA-AAAA-AAAA'); expect(cleanCode(' 123 456 ')).toBe('123456');
  });
});

describe('avant le code', () => {
  it('les heures des rappels à venir, sans rien dire d’autre', () => {
    const t = (id: string, set: object) => ({ table: 'tasks', id, set: { title: 'Dentiste', list_id: 'x', done: false, ...set } }) as never;
    const s = applyOps(emptyState(), [t('a', { reminder: '2027-01-05T09:00' }), t('b', { reminder: '2027-01-04T08:00', done: true, done_at: '2027-01-04T01:00:00Z' }), t('c', { reminder: '2026-12-30T07:00' }), { table: 'reminded', id: 'c', set: { at: '2026-12-30T07:00' } }, { table: 'alarms', id: 'c', set: { every: 10, next: '2026-12-30T07:10' } }, t('d', { reminder: '2027-01-03T18:30', done: true, done_at: '2027-01-03T01:00:00Z', repeat: 'jour' })] as never);
    expect(bells(s, '2027-01-03')).toEqual(['2026-12-30T07:10', '2027-01-04T18:30', '2027-01-05T09:00']);
  });
  it('gardées chiffrées, relues au lancement, et chacune ne sonne qu’une fois', async () => {
    const f = path.join(dir, 'avant.json'), paper = { id: 'pense-1', x: 40, y: 60, w: 262, h: 260, top: true, color: '#FFD94A' }, guard = windows(), e = await new Early(f, guard).read(); e.write({ ...DEFAULTS, theme: 'sombre', name: 'Camille' }, ['2027-01-04T18:30', '2027-01-05T09:00'], [paper]); const text = fs.readFileSync(f, 'utf8'); expect(text).not.toMatch(/2027|18:30|Camille|FFD94A|pense-1/);
    const n = await new Early(f, guard).read(); expect([n.face.theme, n.pins, n.bells.length]).toEqual(['sombre', true, 2]); expect(n.papers).toEqual([paper]); expect(n.rang('2027-01-04T18:29')).toEqual([]); expect(n.rang('2027-01-04T18:31')).toEqual(['2027-01-04T18:30']); expect((await new Early(f, guard).read()).bells).toEqual(['2027-01-05T09:00']);
    const other = await new Early(f, windows('autre')).read(); expect([other.face.theme, other.bells, other.pins, other.papers]).toEqual(['sombre', [], true, []]);
  });
});

describe('largeurs du menu et du détail', () => {
  it('jamais sous la largeur d’origine, et la page du milieu garde sa place', () => {
    expect(widths(1180, DEFAULTS.sideWidth, DEFAULTS.detWidth)).toMatchObject({ side: 256, det: 296 });
    expect(widths(1180, 100, 100)).toMatchObject({ side: 256, det: 296 });
    for (const total of [960, 1000, 1180, 1920]) for (const [s, d] of [[256, 296], [5000, 296], [256, 5000], [5000, 5000]] as const) { const w = widths(total, s, d); expect(total - w.side - w.det).toBeGreaterThanOrEqual(MIDDLE); expect(w.side).toBeGreaterThanOrEqual(256); expect(w.det).toBeGreaterThanOrEqual(296); }
    expect(widths(1920, 5000, 5000)).toMatchObject({ side: 420, det: 560 });
  });
});
