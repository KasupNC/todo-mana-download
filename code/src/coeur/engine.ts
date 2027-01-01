/**
 * Moteur de synchronisation, commun à Windows et Android.
 *
 * L'application garde sa propre base : elle fonctionne sans compte et sans Internet. PowerSync tient à côté une copie du cloud.
 *  1. chaque modification faite ici attend dans une file, puis passe dans la copie, qui l'envoie à Supabase ;
 *  2. quand la file est vide, l'appareil est mis à l'identique de la copie, qui reçoit aussi les changements des autres appareils.
 */
import type { CommonPowerSyncDatabase as PowerSyncDb, SyncStatus } from '@powersync/common';
import type { SupabaseClient } from '@supabase/supabase-js';
import { collapse, diff, keyOf, massive, merge, raw, SYNCED, tooLong, toServer, wiped, type Rows } from './sync';
import type { Op, State } from './schema';

export interface Host {
  state(): State;
  /** Enregistre et affiche des changements venus du cloud, sans les y renvoyer. */
  apply(ops: Op[]): void;
  outbox(): { upTo: number; ops: Op[] } | Promise<{ upTo: number; ops: Op[] }>;
  outboxDone(upTo: number): void | Promise<void>;
  /** Une modification est-elle arrivée depuis la dernière lecture de la file ? */
  pending(): boolean;
  isMerged(): boolean;
  merged(up: Op[]): void;
  /** Lignes que la base en ligne refuse : elles restent sur l'appareil, sans être effacées. */
  refused(): string[];
  setRefused(keys: string[]): void;
  /** Copie de sécurité avant une grande suppression venue du cloud. */
  safety(): void | Promise<void>;
  /** La sauvegarde en ligne est-elle toujours activée, d'après le serveur ? */
  stillActive(): Promise<boolean>;
  /**
   * Le serveur reconnaît-il cette session, avec un accès ouvert, et garde-t-il toujours les mêmes données en ligne que cet appareil ?
   * Faux aussi quand il ne répond pas. Demandé avant chaque échange et avant toute suppression : les données en ligne sont effacées
   * 30 jours après qu'on a éteint la sauvegarde, et ce vide ne doit jamais passer pour des suppressions faites sur un autre appareil.
   */
  known(): Promise<boolean>;
  /** La base répond que la session est fermée : cet appareil vient sans doute d'être retiré du compte. */
  closed(): void;
  status(s: EngineStatus): void;
}
/** « resting » : tout était à jour, et la connexion est fermée parce que personne ne se sert de l'application. */
export interface EngineStatus { sync: 'first' | 'busy' | 'ok' | 'offline' | 'stopped'; problem: string; resting: boolean }
/** Qui regarde l'application : quelqu'un s'en sert ; elle est seulement affichée ; personne. */
export type Watch = 'near' | 'seen' | 'none';
/** Repos, en millisecondes : « after », sans personne devant l'application ; « every », entre deux passages pour prendre les nouveautés. */
export interface Rest { after: number; every: number }
/** PowerSync compte les appareils connectés en même temps : une application oubliée à côté de l'horloge ne doit pas garder une place. */
export const REST: Record<'seen' | 'none', Rest> = { seen: { after: 10 * 60_000, every: 5 * 60_000 }, none: { after: 2 * 60_000, every: 15 * 60_000 } };

interface Reply { error: { code?: string; message: string } | null; status: number }
class Refused extends Error {}
/** À qui ce jeton s'adresse. Le serveur n'écrit « authenticated » que pour un compte dont l'accès est ouvert. */
const audience = (token: string): unknown => { try { return (JSON.parse(atob(token.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as { aud?: unknown }).aud; } catch { return null; } };
const TYPING = 700, AGAIN = 30_000;

export class Engine {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> | null = null;
  private again = false; private closed = false; private stopped = ''; private failure = '';
  private off: (() => void)[] = [];
  private watch: Watch = 'near'; private resting = false; private back = false; private idle: ReturnType<typeof setTimeout> | undefined; private since = 0;

  constructor(private db: PowerSyncDb, private cloud: SupabaseClient, private user: string, private endpoint: string, private host: Host, private fixed?: Rest) {}

  async start(): Promise<void> {
    this.off.push(this.db.registerListener({ statusChanged: () => this.tell() }));
    this.off.push(this.db.onChange({ onChange: () => this.wake(40) }, { tables: [...SYNCED], throttleMs: 60 }));
    this.tell();
    await this.reconnect();
    if (!this.host.isMerged()) {
      await this.db.waitForFirstSync();
      if (this.closed) return;
      const cloud = await this.read(), { up, down } = merge(this.host.state(), cloud);
      if (this.closed) return;
      this.host.apply(down); this.host.merged(up);
      this.tell();
    }
    this.wake(0);
  }
  /** Ouvre l'échange avec le cloud, ou le refait quand l'appareil a dormi. */
  async reconnect(): Promise<void> {
    if (this.closed || this.stopped) return;
    this.resting = false; this.since = Date.now(); this.doze(this.pace.after);
    await this.db.connect({
      fetchCredentials: async () => {
        if (!(await this.host.known())) return null;
        let { data: { session } } = await this.cloud.auth.getSession();
        // Ce jeton date d'avant l'activation : PowerSync le refuserait. Le suivant dit que l'accès est ouvert.
        if (session && audience(session.access_token) !== 'authenticated') session = (await this.cloud.auth.refreshSession()).data.session;
        return session && audience(session.access_token) === 'authenticated' ? { endpoint: this.endpoint, token: session.access_token } : null;
      },
      uploadData: () => this.upload(),
    });
  }
  /** L'appareil vient d'enregistrer une modification : on laisse finir de taper avant d'envoyer. */
  changed(): void { this.wake(TYPING); if (this.resting) this.rouse(); else this.doze(this.pace.after); }

  // ---------------------------------------------------------------- repos

  private get pace(): Rest { return this.fixed ?? REST[this.watch === 'seen' ? 'seen' : 'none']; }
  /** Quelqu'un est devant l'application, ou vient d'en partir. */
  attend(watch: Watch): void { if (watch === this.watch) return; this.watch = watch; if (!this.resting) this.doze(this.pace.after); else if (watch === 'near') this.rouse(); else this.sleep(); }
  private sleep(): void { clearTimeout(this.idle); /* Pas tous à la même seconde : les appareils d'un même soir reviendraient ensemble. */ this.idle = setTimeout(() => this.rouse(Math.min(10_000, this.pace.after)), this.pace.every * (0.9 + Math.random() * 0.2)); }
  private doze(ms: number): void { clearTimeout(this.idle); if (this.watch !== 'near' && !this.closed && !this.stopped) this.idle = setTimeout(() => void this.rest().catch((e: unknown) => console.error(e)), ms); }
  /** Reprend l'échange. Sans personne, il s'arrête de nouveau dès que tout est à jour. */
  private rouse(after = this.pace.after): void { this.back = true; void this.reconnect().then(() => { this.tell(); this.doze(after); }, (e: unknown) => console.error(e)); }
  private async rest(): Promise<void> {
    if (this.closed || this.stopped || this.watch === 'near' || this.resting) return;
    const s = this.db.currentStatus, flow = s.dataFlowStatus, waits = this.running || this.host.pending() || (await this.db.getOptional('SELECT 1 FROM ps_crud LIMIT 1'));
    // Hors connexion, il n'y a rien à fermer ; et un envoi, ou une première réunion, va d'abord au bout.
    if (!this.host.isMerged() || !s.connected || flow.uploading || flow.downloading || waits || !((s.lastSyncedAt?.getTime() ?? 0) >= this.since)) { this.doze(Math.min(10_000, this.pace.after)); return; }
    if (this.closed || (this.watch as Watch) === 'near') return;
    this.resting = true; await this.db.disconnect(); this.tell();
    if (this.resting && !this.closed) this.sleep();
  }
  /** Attend que tout ce qui est prêt soit rangé dans la copie, par exemple avant de fermer. */
  async flush(): Promise<void> { if (this.closed || !this.host.isMerged()) return; await this.running; await this.drain(); }
  async stop(): Promise<void> { this.closed = true; clearTimeout(this.timer); clearTimeout(this.idle); this.off.forEach((f) => f()); this.off = []; await this.running?.catch(() => {}); await this.db.disconnect(); }

  private wake(ms: number): void {
    if (this.closed || this.stopped || !this.host.isMerged()) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (this.running) { this.again = true; return; }
      this.running = this.round().then(() => { this.failure = ''; }, (e: unknown) => { this.failure = 'La copie locale du cloud n’a pas pu être lue.'; console.error(e); }).finally(() => { this.running = null; this.tell(); if (this.again) { this.again = false; this.wake(40); } });
    }, ms);
  }
  private async round(): Promise<void> {
    await this.drain();
    const cloud = await this.read();
    // Modifié pendant la lecture : la copie n'est déjà plus à jour, on recommence quand la personne a fini.
    if (this.closed || this.host.pending()) { this.wake(TYPING); return; }
    let ops = diff(this.host.state(), cloud, new Set(this.host.refused()));
    if (!ops.length) return;
    if (massive(this.host.state(), ops) || wiped(this.host.state(), ops)) {
      if (!(await this.confirmed(cloud))) { this.stopped = 'Les données reçues semblent incomplètes. La synchronisation est arrêtée et rien n’a été effacé sur cet appareil.'; await this.db.disconnect(); return; }
      if (this.closed || this.host.pending()) { this.wake(TYPING); return; }
      await this.host.safety();
    } else if (ops.some((o) => o.set === null)) {
      // Sans réponse du serveur, les suppressions attendent ; le reste est suivi.
      const sure = await this.host.known();
      if (this.closed || this.host.pending()) { this.wake(TYPING); return; }
      if (!sure) { ops = ops.filter((o) => o.set !== null); this.wake(AGAIN); if (!ops.length) return; }
    }
    this.host.apply(ops);
  }

  /** Range les modifications en attente dans la copie du cloud. Refaire le même travail après une coupure ne change rien. */
  private async drain(): Promise<void> {
    const { upTo, ops } = await this.host.outbox();
    if (!ops.length) return;
    const state = this.host.state(), refused = new Set(this.host.refused());
    await this.db.writeTransaction(async (tx) => {
      for (const { table, id, set } of collapse(ops)) {
        const row = (state[table] as Record<string, Record<string, unknown>>)[id], key = keyOf(table, id);
        if (set === null) { refused.delete(key); await tx.execute(`DELETE FROM "${table}" WHERE id = ?`, [id]); continue; }
        if (!row) continue; // supprimée depuis : la suppression est plus loin dans la file
        if (tooLong(row)) { refused.add(key); continue; }
        const there = await tx.getOptional(`SELECT id FROM "${table}" WHERE id = ?`, [id]), values = Object.entries(there ? set : row).filter(([c]) => c !== 'id');
        refused.delete(key);
        if (!there) await tx.execute(`INSERT INTO "${table}" (id, ${values.map(([c]) => `"${c}"`).join(', ')}) VALUES (?${', ?'.repeat(values.length)})`, [id, ...values.map(([, v]) => raw(v))]);
        else if (values.length) await tx.execute(`UPDATE "${table}" SET ${values.map(([c]) => `"${c}" = ?`).join(', ')} WHERE id = ?`, [...values.map(([, v]) => raw(v)), id]);
      }
    });
    await this.host.outboxDone(upTo); this.host.setRefused([...refused]);
  }
  private async read(): Promise<Rows> {
    const out: Rows = {};
    await this.db.readTransaction(async (tx) => { for (const t of SYNCED) out[t] = Object.fromEntries((await tx.getAll<Record<string, unknown>>(`SELECT * FROM "${t}"`)).map((r) => [r.id as string, r])); });
    return out;
  }
  /** Demande à la base en ligne si elle a vraiment aussi peu de lignes que la copie. */
  private async confirmed(cloud: Rows): Promise<boolean> {
    // Une session à moitié reconnue, sans le code du téléphone, peut recevoir zéro ligne sans erreur : le serveur doit d'abord dire qu'il nous reconnaît.
    if (!(await this.host.known())) return false;
    let server = 0, here = 0;
    for (const t of SYNCED) {
      const { count, error } = await this.cloud.from(t).select('id', { count: 'exact', head: true }).eq('user_id', this.user);
      if (error || count === null) return false;
      server += count; here += Object.keys(cloud[t] ?? {}).length;
    }
    return server <= here + 5;
  }

  // ---------------------------------------------------------------- envoi à Supabase

  private async upload(): Promise<void> {
    const batch = await this.db.getCrudBatch(200);
    if (!batch) return;
    const refused = new Set(this.host.refused()), list = batch.crud;
    for (let i = 0; i < list.length;) {
      const e = list[i]!, group = [e];
      if (e.op === 'PUT') while (list[i + group.length]?.op === 'PUT' && list[i + group.length]!.table === e.table) group.push(list[i + group.length]!);
      const put = (rows: typeof group) => this.cloud.from(e.table).upsert(rows.map((r) => ({ ...toServer(r.table, r.opData ?? {}), id: r.id, user_id: this.user })), { onConflict: 'user_id,id', ignoreDuplicates: false });
      const one = (r: typeof e) => (r.op === 'PUT' ? put([r]) : r.op === 'PATCH' ? this.cloud.from(r.table).update(toServer(r.table, r.opData ?? {})).eq('user_id', this.user).eq('id', r.id) : this.cloud.from(r.table).delete().eq('user_id', this.user).eq('id', r.id));
      try { await this.check(e.op === 'PUT' ? await put(group) : await one(e)); }
      catch (err) {
        if (!(err instanceof Refused)) throw err;
        // Une ligne est refusée : on les reprend une par une pour ne garder de côté que celle-là.
        for (const r of group) { try { await this.check(await one(r)); } catch (x) { if (!(x instanceof Refused)) throw x; refused.add(keyOf(r.table, r.id)); this.host.setRefused([...refused]); } }
      }
      i += group.length;
    }
    await batch.complete();
  }
  private async check({ error, status }: Reply): Promise<void> {
    if (!error) return;
    // Jeton fini et pas encore renouvelé : la demande est partie sans compte. Son refus ne dit rien de la ligne.
    if (error.code === '42501' && !(await this.cloud.auth.getSession()).data.session) throw new Error('session');
    if (error.code === '42501' && !(await this.host.stillActive())) { void this.db.disconnect(); throw new Error('sauvegarde'); }
    if (error.code === 'PT401') this.host.closed(); // rien n'est mis de côté : le changement attend une nouvelle connexion
    // 22, 23 : valeur que la base n'accepte pas ; réessayer ne servirait à rien. Le reste (réseau, session) est temporaire.
    if (error.code === '42501' || /^2[23]/.test(error.code ?? '')) throw new Refused(error.message);
    throw new Error(`Supabase ${status} ${error.code ?? ''} ${error.message}`);
  }

  private tell(): void {
    if (this.closed) return;
    const s: SyncStatus = this.db.currentStatus; if (s.connected || Date.now() - this.since > 10_000) this.back = false;
    const flow = s.dataFlowStatus, kept = this.host.refused().length;
    const problem = this.stopped || this.failure || (kept ? `${kept === 1 ? 'Un élément reste' : `${kept} éléments restent`} seulement sur cet appareil : texte trop long, ou plus de place en ligne.` : '');
    this.host.status({ resting: this.resting, sync: this.stopped ? 'stopped' : !this.host.isMerged() ? (s.connected || s.connecting ? 'first' : 'offline') : this.resting ? 'ok' : !s.connected ? (this.back ? 'busy' : 'offline') : flow.uploading || flow.downloading ? 'busy' : 'ok', problem });
  }
}
