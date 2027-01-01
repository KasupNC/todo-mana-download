import { describe, expect, it, vi } from 'vitest';
import type { CommonPowerSyncDatabase } from '@powersync/common';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Engine, type Host } from '../../src/coeur/engine';
import { applyOps, emptyState, type Op, type State } from '../../src/coeur/schema';
import { raw, type Rows } from '../../src/coeur/sync';

const task = (id: string, title = id): Op => ({ table: 'tasks', id, set: { list_id: 'tasks', title, position: 1, created_at: '2026-01-01', updated_at: '2026-01-01' } }) as Op;
const rows = (s: State): Rows => ({ tasks: Object.fromEntries(Object.entries(s.tasks).map(([id, r]) => [id, Object.fromEntries(Object.entries(r).map(([k, v]) => [k, raw(v)]))])) });
/** Un appareil déjà réuni, et une copie du cloud que l'essai remplace. « known » : ce que répond le serveur ; « count » : ses lignes. */
async function device(ids: string[], known: boolean, count = 0) {
  let state = applyOps(emptyState(), ids.map((i) => task(i))), copy = rows(state), credentials: unknown, notify = () => {};
  const log = { safety: 0, sync: '' }, host = { known: vi.fn(async () => known) };
  const db = {
    registerListener: () => () => {}, onChange: ({ onChange }: { onChange: () => void }) => { notify = onChange; return () => {}; }, disconnect: async () => {}, currentStatus: { connected: true, dataFlowStatus: {} },
    connect: async (c: { fetchCredentials: () => Promise<unknown> }) => { credentials = await c.fetchCredentials(); },
    readTransaction: async (f: (tx: unknown) => Promise<void>) => f({ getAll: async (q: string) => Object.values(copy[/"(\w+)"/.exec(q)![1]!] ?? {}) }),
  } as unknown as CommonPowerSyncDatabase;
  const cloud = { auth: { getSession: async () => ({ data: { session: { access_token: `x.${btoa(JSON.stringify({ aud: 'authenticated' }))}.x` } } }) }, from: () => ({ select: () => ({ eq: async () => ({ count, error: null }) }) }) } as unknown as SupabaseClient;
  const engine = new Engine(db, cloud, 'moi', 'http://x', {
    state: () => state, apply: (ops) => { state = applyOps(state, ops); }, outbox: () => ({ upTo: 0, ops: [] }), outboxDone: () => {}, pending: () => false, isMerged: () => true, merged: () => {}, refused: () => [], setRefused: () => {},
    safety: () => { log.safety++; }, stillActive: async () => true, known: host.known, closed: () => {}, status: (s) => { log.sync = s.sync; },
  } satisfies Host);
  await engine.start();
  return { log, engine, credentials, ids: () => Object.keys(state.tasks).sort().join(), receive: async (next: Op[]) => { copy = rows(applyOps(applyOps(emptyState(), ids.map((i) => task(i))), next)); notify(); await new Promise((r) => setTimeout(r, 120)); } };
}
const gone = (...ids: string[]) => ids.map((id) => ({ table: 'tasks', id, set: null }) as Op);

describe('suppressions venues du cloud', () => {
  it('le serveur reconnaît l’appareil : une suppression est suivie', async () => { const d = await device(['a', 'b', 'c'], true); await d.receive(gone('a')); expect(d.ids()).toBe('b,c'); expect(d.log.safety).toBe(0); await d.engine.stop(); });
  it('le serveur ne répond pas, ou a effacé les données en ligne : pas d’échange, aucune suppression, le reste est suivi', async () => {
    const d = await device(['a', 'b', 'c'], false); expect(d.credentials).toBeNull();
    await d.receive([...gone('a', 'b'), task('d')]); expect(d.ids()).toBe('a,b,c,d'); await d.engine.stop();
  });
  it('tout disparaît, même trois lignes : copie de sécurité d’abord, et rien sans accord du serveur', async () => {
    const d = await device(['a', 'b', 'c'], true); await d.receive(gone('a', 'b', 'c')); expect(d.ids()).toBe(''); expect(d.log.safety).toBe(1); await d.engine.stop();
    const e = await device(['a', 'b', 'c'], false); await e.receive(gone('a', 'b', 'c')); expect(e.ids()).toBe('a,b,c'); expect(e.log.sync).toBe('stopped'); await e.engine.stop();
    const f = await device(['a', 'b', 'c'], true, 20); await f.receive(gone('a', 'b', 'c')); expect(f.ids()).toBe('a,b,c'); await f.engine.stop(); // le serveur en a vingt
  });
});

describe('repos de la connexion', () => {
  /** PowerSync joué : ce qui compte ici est quand il se connecte et se déconnecte. */
  async function quiet() {
    let notify = () => {}, crud = false; const seen: string[] = [], s = { connected: false, connecting: false, lastSyncedAt: undefined as Date | undefined, dataFlowStatus: {} };
    const db = {
      registerListener: (l: { statusChanged: () => void }) => { notify = l.statusChanged; return () => {}; }, onChange: () => () => {}, currentStatus: s, getOptional: async () => (crud ? { 1: 1 } : null),
      connect: async () => { seen.push('connecte'); setTimeout(() => { s.connected = true; s.lastSyncedAt = new Date(); notify(); }, 500); }, disconnect: async () => { seen.push('ferme'); s.connected = false; notify(); },
      readTransaction: async (f: (tx: unknown) => Promise<void>) => f({ getAll: async () => [] }),
    } as unknown as CommonPowerSyncDatabase;
    const said: string[] = [], engine = new Engine(db, {} as SupabaseClient, 'moi', 'http://x', {
      state: emptyState, apply: () => {}, outbox: () => ({ upTo: 0, ops: [] }), outboxDone: () => {}, pending: () => false, isMerged: () => true, merged: () => {}, refused: () => [], setRefused: () => {}, safety: () => {}, stillActive: async () => true, known: async () => true, closed: () => {},
      status: (x) => { const v = x.sync + (x.resting ? ' au repos' : ''); if (said.at(-1) !== v) said.push(v); },
    } satisfies Host);
    await engine.start(); await vi.advanceTimersByTimeAsync(1000);
    return { engine, seen, said, crud: (v: boolean) => { crud = v; }, pass: (min: number) => vi.advanceTimersByTimeAsync(min * 60_000) };
  }
  const play = async (f: (q: Awaited<ReturnType<typeof quiet>>) => Promise<void>) => { vi.useFakeTimers(); try { const q = await quiet(); await f(q); await q.engine.stop(); } finally { vi.useRealTimers(); } };

  it('quelqu’un devant : jamais fermée', () => play(async (q) => { await q.pass(120); expect(q.seen).toEqual(['connecte']); }));
  it('personne : fermée au bout de deux minutes, puis un court passage tous les quarts d’heure', () => play(async (q) => {
    q.engine.attend('none'); await q.pass(1.5); expect(q.seen).toEqual(['connecte']); await q.pass(1); expect(q.seen).toEqual(['connecte', 'ferme']); expect(q.said.at(-1)).toBe('ok au repos');
    await q.pass(17); expect(q.seen).toEqual(['connecte', 'ferme', 'connecte', 'ferme']); expect(q.said).not.toContain('offline ');
  }));
  it('de retour, ou une modification faite ici : reprise aussitôt, sans dire « Hors connexion »', () => play(async (q) => {
    q.engine.attend('none'); await q.pass(3); q.said.length = 0; q.engine.attend('near'); await vi.advanceTimersByTimeAsync(1000); expect(q.seen.at(-1)).toBe('connecte'); expect(q.said).toEqual(['busy', 'ok']); await q.pass(60); expect(q.seen.length).toBe(3);
    q.engine.attend('none'); await q.pass(3); expect(q.seen.at(-1)).toBe('ferme'); q.engine.changed(); await vi.advanceTimersByTimeAsync(1000); expect(q.seen.at(-1)).toBe('connecte'); await q.pass(3); expect(q.seen.at(-1)).toBe('ferme');
  }));
  it('fenêtre affichée sans servir : dix minutes, puis toutes les cinq ; un envoi en attente garde la connexion', () => play(async (q) => {
    q.crud(true); q.engine.attend('seen'); await q.pass(15); expect(q.seen).toEqual(['connecte']); q.crud(false); await q.pass(1); expect(q.seen).toEqual(['connecte', 'ferme']); await q.pass(6); expect(q.seen.slice(2)).toEqual(['connecte', 'ferme']);
  }));
});
