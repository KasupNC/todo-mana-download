/**
 * Compte et sauvegarde en ligne, communs à Windows et Android. Aucun contact avec Internet tant que la personne n'a pas de compte ou n'ouvre pas ces pages.
 * Ce qui dépend de l'appareil (base, fichiers, coffre, navigateur) vient de « CloudHost » : src/windows/compte.ts et src/mobile/nuage.ts.
 */
import { column, Schema, Table, type CommonPowerSyncDatabase } from '@powersync/common';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { lang, numberText } from '../langues/langue';
import { atStart, canFiles, cleanKey, DEVICE_NAME_MAX, explain, left, NET_MAX, type Access, type CloudConfig, type CloudReply, type CloudStatus, type Device, type Online, type Service, type SignOutReply } from './cloud';
import { isoMinute } from './dates';
import { Engine, type EngineStatus, type Watch } from './engine';
import { send, type Ask, type Sent } from './envoi';
import { newId, SCHEMA, type FileRow, type Kind, type Op, type State, type TableName } from './schema';
import { changePassword, deleteAccount, giveCode, mailCode, needsCode, renewPassword, tooShort, twoStepConfirm, twoStepOff, twoStepOn, twoStepRescue, twoStepStart, useRescue, type RescueReply, type SignReply, type TwoStepStart } from './securite';
import { readSettings } from './settings';
import { OWN } from './sons';
import { received, supportAsked, type SupportAnswer } from './support';
import { SYNCED } from './sync';

/** Repères et file d'envoi, gardés à côté des données. */
export interface CloudDb {
  get(key: string): string; put(key: string, value: string): void; keys(prefix: string): string[];
  readonly linked: boolean; link(user: string): void; unlink(): void; merged(up: Op[]): void;
  outbox(): { upTo: number; ops: Op[] } | Promise<{ upTo: number; ops: Op[] }>; outboxDone(upTo: number): void | Promise<void>;
  /** Une modification attend-elle depuis la dernière lecture de la file ? */
  pending(): boolean;
}
export interface CloudFiles { has(f: FileRow): boolean | Promise<boolean>; size(f: FileRow): Promise<number>; read(f: FileRow, from?: number, to?: number): Promise<Uint8Array<ArrayBuffer>>; put(f: FileRow, bytes: Uint8Array): void | Promise<void> }
/** Garde la session, chiffrée par l'appareil. */
export interface CloudVault { filled(): boolean | Promise<boolean>; clear(): void | Promise<void>; getItem(k: string): string | null | Promise<string | null>; setItem(k: string, v: string): void | Promise<void>; removeItem(k: string): void | Promise<void> }
/** Réponse au captcha : un jeton pour le serveur, ou ce qui manque. */
export type Proof = { token: string } | { wait: 'personne' | 'reseau' };
export interface CloudHost {
  config: CloudConfig; version: string; system: Device['system']; deviceName: string; db: CloudDb; files: CloudFiles; vault: CloudVault;
  /** La copie du cloud, tenue par PowerSync. */
  store: { open(schema: Schema): CommonPowerSyncDatabase; drop(): Promise<void> };
  /** Demande au serveur qui rend compte de son avancement : « fetch » ne sait pas le faire. */
  ask: Ask;
  /** À la place de « fetch », quand l'appareil doit faire certaines demandes lui-même. */
  fetch?: typeof fetch;
  browse(url: string): Promise<void>;
  /** Montre le captcha avant l'envoi d'un message au support. « asked » : la personne vient de demander l'envoi, une fenêtre peut s'ouvrir. Absent : cet appareil ne sait pas le faire. */
  verify?(page: string, site: string, asked: boolean): Promise<Proof>;
  state(): State;
  applyRemote(ops: Op[]): void;
  /** Un changement fait ici par le compte lui-même : enregistré, affiché et synchronisé comme ceux de la personne. */
  commit(ops: Op[]): void;
  safety(): void | Promise<void>;
  changed(s: CloudStatus): void;
}

const psColumn = (k: Kind) => (k === 'bool' ? column.integer : k === 'num' || k === 'num?' ? column.real : column.text);
const schema = () => new Schema(Object.fromEntries(SYNCED.map((t) => [t, new Table(Object.fromEntries(Object.entries(SCHEMA[t].columns).map(([c, k]) => [c, psColumn(k as Kind)])))])));

/** Attentes avant de redemander un fichier : souvent, l'autre appareil finit de l'envoyer. Après une demi-heure, quatre fois par heure. */
const wait = (tries: number): number => [2000, 4000, 8000, 20_000][tries] ?? (tries < 34 ? 60_000 : 15 * 60_000);
/** Au-delà, un fichier part par morceaux, avec son avancement. */
const SMALL = 1024 * 1024;
/** Refus du serveur : cette session n'a donné que le mot de passe, et le compte demande aussi le code du téléphone. */
const CODE = /code_requis/;
const REMOVED = 'Cet appareil a été retiré de votre compte. Vos données restent ici. Reconnectez-vous pour reprendre la synchronisation.';
/** L'appareil se signale toutes les cinq minutes : retiré du compte, il cesse d'échanger à ce moment-là au plus tard. */
const BEAT = 5 * 60_000;

export class Cloud {
  status: CloudStatus;
  private supabase: SupabaseClient | undefined;
  private engine: Engine | undefined; private store: CommonPowerSyncDatabase | undefined; private userId = '';
  private lastCheck = 0; private epoch = 0;
  private filesTimer: ReturnType<typeof setTimeout> | undefined; private filesBusy = false; private filesTries = 0; private closed = false; private timers: ReturnType<typeof setTimeout>[] = []; private tooBig = 0; private full = 0; private engineProblem = ''; private lastBeat = 0; private beatOk = false; private telling = false; private tellAgain = false; private asked = false; private looking = false; private filesAgain = false; private abort = new AbortController();
  /** Fichiers présents en ligne, avec leur taille. Inconnus tant que le serveur n'a pas répondu, et relus à chaque démarrage : un fichier effacé après trente jours repart ainsi tout seul. */
  private there: Map<string, number> | null = null; private busy: Promise<unknown> = Promise.resolve();

  constructor(private host: CloudHost) {
    const { db } = host, saved = <T>(k: string): T | null => { try { return JSON.parse(db.get(k)) as T; } catch { return null; } }, start = atStart(host.config);
    // Comptes fermés : celui d'une autre version reste sur l'appareil, sans être lu, montré ni effacé. Il reprendra avec elle.
    if (!start.open) { this.status = { ...start, device: this.device }; return; }
    // Gardé par une version d'avant la gratuité, sans « files » : on attend la réponse du serveur.
    const space = saved<NonNullable<CloudStatus['space']>>('space');
    this.status = { ...start, access: saved<Access>('access') ?? { active: false }, online: saved<Online>('online'), last: db.get('last'), devices: saved<Device[]>('devices') ?? [], maxDevices: saved<number>('devicesMax'), device: this.device, space: space && 'files' in space ? space : null, fileMax: saved<number>('fileMax') ?? NET_MAX };
  }

  /** Au démarrage : ne fait rien sur Internet sans compte, sauf pour une personne qui a écrit au support : envoyer ce qui attend, et demander les réponses. */
  start(): void {
    if (this.status.feedback) { const both = () => void this.sendSupport().then(() => this.lookSupport()); this.timers.push(setTimeout(both, 5000), setInterval(both, 60 * 60_000)); }
    if (!this.status.open) return;
    void this.queue(async () => {
      if (!(await this.host.vault.filled())) return;
      // Le jeton dure une heure. Passé ce temps, et sans réseau, la bibliothèque cherche longtemps puis ne rend rien : le compte se montre tout de suite.
      const kept = await this.kept(), { access } = this.status;
      if (kept && (kept.expires_at ?? 0) * 1000 < Date.now() && this.host.db.get('accessOf') === kept.user.id) this.set({ email: kept.user.email ?? '', sync: access.active ? 'offline' : 'off' });
      const { data } = await this.client().auth.getSession();
      // Une session refusée par le serveur est effacée de l'appareil. Encore là : il n'a pas répondu, et on continue avec elle.
      if (!data.session) { const still = await this.kept(); if (still) await this.enter(still); else this.leave(); }
      else if (await needsCode(this.client())) await this.exit(this.host.db.linked ? explain('code_requis') : ''); else await this.enter(data.session);
    });
    this.timers.push(setInterval(() => void this.check(), 15 * 60_000));
    // Sans place dans le compte, l'appareil la redemande : le réseau est revenu, ou une place s'est libérée.
    this.timers.push(setInterval(() => void (this.userId && !this.engine && /^(offline|full)$/.test(this.status.sync) ? this.check() : this.beat()), BEAT));
  }
  get running(): boolean { return !!this.store; }
  async stop(): Promise<void> { this.closed = true; this.timers.forEach(clearInterval); void this.supabase?.auth.stopAutoRefresh(); await this.halt(); }

  private set(x: Partial<CloudStatus>): void { const next = { ...this.status, ...x }; if (JSON.stringify(next) === JSON.stringify(this.status)) return; this.status = next; this.host.changed(next); }
  /** Les entrées et sorties de compte se font l'une après l'autre. */
  private queue<T>(f: () => Promise<T>): Promise<T> { const p = this.busy.then(f, f); this.busy = p.catch((e: unknown) => console.error(e)); return p; }

  private client(): SupabaseClient {
    if (this.supabase) return this.supabase;
    const { url, key } = this.host.config, global = this.host.fetch ? { fetch: this.host.fetch } : {};
    // Comptes fermés : aucune session, même si une autre version en a laissé une.
    if (!this.status.open) return (this.supabase = createClient(url, key, { global, auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }));
    const c = createClient(url, key, { global, auth: { storage: this.host.vault, storageKey: 'session', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
    c.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') setTimeout(() => void this.queue(async () => { if (this.status.email) { await this.halt(); this.leave(); } })); });
    // Ouvert sans réseau, puis le réseau revient : l'appareil qui attendait sa place la demande aussitôt.
    c.auth.onAuthStateChange((event) => { if (event === 'TOKEN_REFRESHED') setTimeout(() => { if (this.userId && !this.engine) void this.check(); }); });
    void c.auth.startAutoRefresh();
    return (this.supabase = c);
  }
  /** La session gardée sur l'appareil, même si son jeton est fini. */
  private async kept(): Promise<Session | null> { try { const s = JSON.parse((await this.host.vault.getItem('session')) ?? '') as Session; return s?.refresh_token && s.user?.id ? s : null; } catch { return null; } }
  private leave(): void { this.userId = ''; this.set({ email: '', online: null, sync: 'off', devices: [], space: null, twoStep: null, problem: this.host.db.linked ? 'Votre session a expiré. Reconnectez-vous pour reprendre la synchronisation.' : '' }); }

  private async enter(s: Session): Promise<void> {
    if (this.userId !== s.user.id && this.host.db.get('accessOf') !== s.user.id) this.set({ access: { active: false }, online: null, space: null });
    this.userId = s.user.id; this.set({ email: s.user.email ?? '', problem: '' }); void this.lookSupport(); void this.seeTwoStep();
    // Sans réseau, on se fie à la dernière réponse connue. Un appareil jamais inscrit attend celle du serveur.
    if ((await this.ask()) || !this.status.access.active) return;
    if (this.host.db.get('deviceOf') === this.userId) await this.run(); else this.set({ sync: 'offline' });
  }

  // ---------------------------------------------------------------- compte

  signIn(email: string, password: string, create: boolean): Promise<SignReply> {
    if (!this.status.open) return Promise.resolve({ ok: false, problem: explain('signup_disabled') });
    return this.queue(async () => {
      if (create) {
        const r = await this.account({ action: 'creer', email, password, lang: lang() });
        if (r.refused) return { ok: false, problem: explain(r.refused) };
        if (r.confirm) return { ok: false, confirm: true, problem: 'Compte créé. Ouvrez le lien reçu par e-mail pour confirmer votre adresse, puis connectez-vous ici.' };
      }
      const c = this.client(), { data, error } = await c.auth.signInWithPassword({ email, password });
      if (error) return { ok: false, problem: explain(error.name === 'AuthRetryableFetchError' ? 'reseau' : error.code), ...(error.code === 'email_not_confirmed' ? { confirm: true as const } : {}) };
      if (!data.session) return { ok: false, problem: explain('connexion') };
      // Le compte demande aussi le code du téléphone : rien n'est ouvert avant « signCode ».
      if (await needsCode(c)) return { ok: false, code: true, problem: '' };
      return this.welcome();
    });
  }
  /** Créer un compte ou demander un code. Le serveur vérifie d'abord, avec un captcha, que c'est une personne : la fenêtre ne s'ouvre qu'à sa demande. */
  private async account(body: Record<string, unknown>): Promise<{ refused?: string; confirm?: boolean }> {
    const { host } = this, page = host.verify && host.config.captcha, send = (more: object) => this.invoke<{ confirm?: boolean }>('compte', { ...body, ...more });
    let x = await send(page ? { captcha: '' } : {});
    if (page && x.refused === 'captcha' && x.site) {
      const p = await host.verify!(page + '?pour=compte', x.site, true);
      x = 'token' in p ? await send({ captcha: p.token }) : { refused: p.wait === 'reseau' ? 'reseau' : 'captcha' };
    }
    return x.refused ? { refused: x.refused } : x.data ?? {};
  }
  private async welcome(): Promise<CloudReply> {
    const { data } = await this.client().auth.getSession(); if (!data.session) return { ok: false, problem: explain('connexion') };
    this.host.db.put('deviceOf', ''); // après le mot de passe, un appareil retiré a le droit de revenir
    await this.enter(data.session);
    return { ok: true };
  }
  /** Le code du téléphone, juste après le mot de passe. */
  signCode(code: string): Promise<CloudReply> { return this.queue(async () => { const r = await giveCode(this.client(), code); return r.ok ? this.welcome() : r; }); }
  /** Téléphone perdu : le code de secours, juste après le mot de passe. */
  signRescue(code: string): Promise<CloudReply> { return this.queue(async () => { const r = await useRescue(this.client(), code); return r.ok ? this.welcome() : r; }); }

  // ---------------------------------------------------------------- mot de passe et double authentification

  private async seeTwoStep(): Promise<void> { const user = this.userId, twoStep = await twoStepOn(this.client()).catch(() => null); if (this.userId === user) this.set({ twoStep }); }
  /** Pour le compte connecté seulement, l'une après l'autre avec les autres actions du compte. */
  private mine<T>(f: (c: SupabaseClient) => Promise<T | CloudReply>): Promise<T | CloudReply> { return this.queue(async () => { if (!this.userId) return { ok: false, problem: explain('connexion') }; const r = await f(this.client()); void this.seeTwoStep(); return r; }); }
  changePassword(old: string, next: string): Promise<CloudReply> {
    return this.mine((c) => changePassword(c, () => this.fresh(), this.status.email, old, next));
  }
  /** Une session à part, oubliée aussitôt : celle du compte n'est pas touchée. */
  private fresh(): SupabaseClient { const { url, key } = this.host.config; return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'verification' } }); }
  private recovering: { email: string; c: SupabaseClient } | undefined;
  /** Mot de passe oublié : envoie un code de huit chiffres. La réponse est la même si l'adresse n'a pas de compte. */
  forgot(email: string): Promise<CloudReply> {
    if (!this.status.open) return Promise.resolve({ ok: false, problem: explain('signup_disabled') });
    this.recovering = undefined;
    return this.queue(async () => { const r = await this.account({ action: 'oublie', email: email.trim(), lang: lang() }); return r.refused ? { ok: false, problem: explain(r.refused) } : { ok: true }; });
  }
  /** Le code reçu et le nouveau mot de passe ; connecte ensuite. Rend « code » quand le compte demande aussi celui du téléphone : rappeler avec « phone ». */
  resetPassword(email: string, code: string, next: string, phone = ''): Promise<SignReply> {
    email = email.trim(); const short = tooShort(next); if (short) return Promise.resolve(short);
    return this.queue(async () => {
      if (this.recovering?.email !== email) { const c = this.fresh(), r = await mailCode(c, email, code); if (!r.ok) return r; this.recovering = { email, c }; }
      const { c } = this.recovering!;
      if (await needsCode(c)) { if (!phone) return { ok: false, code: true, problem: '' }; const r = await giveCode(c, phone); if (!r.ok) return { ...r, code: true }; }
      const r = await renewPassword(c, next); if (!r.ok) return r;
      const { data: { session } } = await c.auth.getSession(); this.recovering = undefined;
      const { error } = session ? await this.client().auth.setSession(session) : { error: true };
      return error ? { ok: false, problem: 'Votre mot de passe est changé. Connectez-vous avec le nouveau.' } : this.welcome();
    });
  }
  /** Supprime le compte en ligne. Les données de l'appareil restent. « code » : celui du téléphone, quand « twoStep » est vrai. */
  deleteAccount(password: string, code = ''): Promise<CloudReply> {
    return this.mine(async () => { const r = await deleteAccount(this.fresh(), this.status.email, password, code); if (r.ok) await this.exit(''); return r; });
  }
  twoStepStart(): Promise<TwoStepStart> { return this.mine<TwoStepStart>(twoStepStart) as Promise<TwoStepStart>; }
  /** La session change de niveau : la synchronisation repart avec la nouvelle. */
  twoStepConfirm(factor: string, code: string): Promise<CloudReply> { return this.mine(async (c) => { const r = await twoStepConfirm(c, factor, code); if (r.ok) { if (this.engine) { await this.halt(); await this.run(); } await this.ask(); } return r; }); }
  twoStepRescue(code: string | null): Promise<RescueReply> { return this.mine<RescueReply>(async (c) => { const r = await twoStepRescue(c, code); if (r.ok) await this.ask(); return r; }) as Promise<RescueReply>; }
  twoStepOff(code: string): Promise<CloudReply> { return this.mine((c) => twoStepOff(c, code)); }
  /**
   * Retire la liaison avec le compte. Les données restent sur l'appareil, sauf avec « erase » : la personne a éteint « Garder mes données » et l'a confirmé.
   * Si des données n'existent que sur cet appareil, rien n'est fait avant une deuxième confirmation, « sure ».
   */
  signOut(erase = false, sure = false): Promise<SignOutReply> {
    return this.queue(async () => {
      const { db } = this.host;
      if (erase && !sure) { const alone = await this.alone(); if (alone) return { ok: false, alone, problem: alone === 1 ? 'Un élément existe seulement sur cet appareil, et serait perdu.' : `${alone} éléments existent seulement sur cet appareil, et seraient perdus.` }; }
      if (this.userId && db.get('deviceOf') === this.userId) await this.client().rpc('remove_device', { p_id: this.device }).abortSignal(AbortSignal.timeout(4000)).then(() => {}, () => {});
      await this.exit('');
      // Après la liaison : ces suppressions ne regardent que cet appareil et ne partent nulle part.
      if (erase) { const s = this.host.state(); this.host.applyRemote((Object.keys(SCHEMA) as TableName[]).filter((t) => t !== 'settings').flatMap((table) => Object.keys(s[table]).map((id): Op => ({ table, id, set: null })))); }
      return { ok: true };
    });
  }
  /** Lignes et fichiers que le cloud n'a pas, Corbeille et messages pas encore partis compris. Sans échange en cours et à jour, tout compte : on ne sait pas ce qui manque. */
  private async alone(): Promise<number> {
    const s = this.host.state(), { db } = this.host, own = Object.keys(s.bin).length + Object.values(s.feedback).filter((m) => !m.sent_at).length + Object.values(s.feedback_replies).filter((r) => r.author === 'moi' && !r.sent).length, all = () => own + SYNCED.reduce((n, t) => n + Object.keys(s[t]).length, 0);
    await this.engine?.flush().catch(() => {});
    const waiting = async () => (await this.store!.get<{ n: number }>('SELECT count(*) AS n FROM ps_crud')).n;
    for (let i = 0; i < 20 && this.store && this.status.sync === 'busy' && await waiting(); i++) await new Promise((ok) => setTimeout(ok, 250));
    if (!this.store || !this.there || !/^(ok|busy)$/.test(this.status.sync) || !db.get('merged')) return all();
    const files = Object.values(s.files).filter((f) => f.place === this.device || (!f.place && !this.there!.has(f.id))).length;
    return own + files + (db.get('refused') ? (JSON.parse(db.get('refused')) as string[]).length : 0) + (await db.outbox()).ops.length + await waiting();
  }
  private async exit(problem: string): Promise<void> {
    await this.halt(); await this.forget(); this.userId = '';
    await this.supabase?.auth.signOut({ scope: 'local' }).catch(() => {});
    await this.host.vault.clear();
    this.set({ email: '', access: { active: false }, online: null, sync: 'off', last: '', problem, devices: [], space: null, twoStep: null });
  }

  // ---------------------------------------------------------------- appareils

  /** Identité de cet appareil, tirée au sort une fois pour toutes. */
  private get device(): string { const { db } = this.host; if (!db.get('device')) db.put('device', newId()); return db.get('device'); }
  private about() { const { db } = this.host; return { p_id: this.device, p_name: db.get('deviceName') || this.host.deviceName.trim().slice(0, DEVICE_NAME_MAX), p_system: this.host.system, p_version: this.host.version }; }
  /** Demande une place dans le compte, avant tout échange. « plein » : il a déjà tous ses appareils. « retire » : la personne a retiré celui-ci depuis un autre. */
  private async join(): Promise<'ok' | 'plein' | 'retire' | 'reseau'> {
    const known = this.host.db.get('deviceOf') === this.userId;
    const { data, error } = await this.client().rpc('device_join', { ...this.about(), p_new: !known });
    // Pas de réponse : une place déjà obtenue suffit, le prochain signal vérifiera.
    return error ? (known ? 'ok' : 'reseau') : (data as 'ok' | 'plein' | 'retire');
  }
  /** Date le dernier échange de cet appareil. S'il a été retiré depuis un autre appareil, il se déconnecte. */
  private async beat(gap = BEAT - 30_000): Promise<void> {
    const user = this.userId, synced = this.status.sync === 'ok' && !this.resting;
    // Le premier échange réussi se signale tout de suite.
    if (!user || !this.engine || (Date.now() - this.lastBeat < gap && (this.beatOk || !synced))) return;
    this.lastBeat = Date.now(); this.beatOk = synced;
    const { data, error } = await this.client().rpc('device_seen', { ...this.about(), p_synced: synced, p_new: false });
    if (error) { this.lastBeat -= BEAT - 60_000; if (CODE.test(error.message)) this.out(user, explain('code_requis')); return; }
    if (!data) { this.out(user, (await this.erased()) ? explain('supprime') : REMOVED); return; }
    await this.client().auth.getUser(); // une session fermée ailleurs, par un nouveau mot de passe, se voit ici : « SIGNED_OUT »
  }
  private out(user: string, why: string): void { void this.queue(async () => { if (this.userId === user) await this.exit(why); }); }
  /** Le compte n'existe plus. Demandé à part : sinon la session s'effacerait avant d'avoir dit pourquoi. */
  private async erased(): Promise<boolean> {
    const token = (await this.client().auth.getSession()).data.session?.access_token;
    return !!token && (await this.fresh().auth.getUser(token)).error?.code === 'user_not_found';
  }
  private lastLost = 0; private serviceAt = 0;
  /** Le serveur refuse cette session : appareil retiré, mot de passe changé ailleurs ou code du téléphone demandé. Une demande par demi-minute, l'envoi est réessayé plus souvent. */
  private async lost(): Promise<void> {
    const user = this.userId; if (!user || Date.now() - this.lastLost < 30_000) return;
    this.lastLost = Date.now();
    if (await this.erased()) { this.out(user, explain('supprime')); return; }
    // Un appareil qui avait sa place ne l'a plus : il a été retiré. Sinon, le mot de passe a changé, et la session s'efface.
    if (this.host.db.get('deviceOf') === user) {
      const { data, error } = await this.client().rpc('device_seen', { ...this.about(), p_synced: false, p_new: false });
      if (error && CODE.test(error.message)) { this.out(user, explain('code_requis')); return; }
      if (error) { this.lastLost = 0; return; }
      if (!data) { this.out(user, REMOVED); return; }
    }
    await this.client().auth.getUser();
  }
  private setDevices(devices: Device[]): void { this.host.db.put('devices', devices.length ? JSON.stringify(devices) : ''); this.set({ devices }); }
  /** La liste a été lue avant que cet appareil ait sa place : il y manque. */
  private get unlisted(): boolean { const { devices } = this.status; return !!this.engine && !!devices.length && !devices.some((d) => d.here); }
  /** La page « Gestion du compte » s'ouvre. Sans réponse du serveur, la dernière liste connue reste affichée. */
  async loadDevices(again = false): Promise<void> {
    const user = this.userId; if (!again) void this.seeService();
    if (!user) return;
    void this.check(10_000); await this.beat(30_000);
    const { data, error } = await this.client().from('devices').select('id,name,system,version,last_sync').order('last_sync', { ascending: false, nullsFirst: false }).order('created_at');
    if (error || this.userId !== user) return;
    const rows = data as { id: string; name: string; system: Device['system']; version: string; last_sync: string | null }[], me = this.device;
    const list = rows.map((d): Device => ({ id: d.id, name: d.name, system: d.system, version: d.version, here: d.id === me, last: d.id === me && this.status.last ? this.status.last : d.last_sync ? isoMinute(new Date(d.last_sync)) : '' }));
    const mine = list.find((d) => d.here);
    if (mine) this.host.db.put('deviceName', mine.name); // gardé pour une prochaine connexion
    this.setDevices(list.sort((x, y) => Number(y.here) - Number(x.here)));
    if (this.unlisted && !again) await this.loadDevices(true);
  }
  async renameDevice(id: string, name: string): Promise<CloudReply> {
    const clean = name.trim().replace(/\s+/g, ' ');
    if (!clean || clean.length > DEVICE_NAME_MAX) return { ok: false, problem: explain('nom') };
    if (!this.userId) return { ok: false, problem: explain('connexion') };
    const { data, error } = await this.client().from('devices').update({ name: clean }).eq('id', id).select('id');
    if (error) return { ok: false, problem: explain(error.code ? '' : 'reseau') };
    if (!data.length) { void this.loadDevices(); return { ok: false, problem: explain('appareil') }; }
    if (id === this.device) this.host.db.put('deviceName', clean);
    this.setDevices(this.status.devices.map((d) => (d.id === id ? { ...d, name: clean } : d)));
    return { ok: true };
  }
  /** L'autre appareil garde ses données et se déconnecte à son prochain contact avec Internet. */
  async removeDevice(id: string): Promise<CloudReply> {
    if (id === this.device) return { ok: false, problem: explain('appareil_ici') };
    if (!this.userId) return { ok: false, problem: explain('connexion') };
    const { error } = await this.client().rpc('remove_device', { p_id: id });
    if (error) return { ok: false, problem: explain(error.code ? '' : 'reseau') };
    this.setDevices(this.status.devices.filter((d) => d.id !== id)); await this.enterFreed();
    return { ok: true };
  }
  /** Déconnecte tous les autres appareils d'un coup, même ceux qui ne sont pas dans la liste affichée. */
  async removeOthers(): Promise<CloudReply> {
    if (!this.userId) return { ok: false, problem: explain('connexion') };
    const { error } = await this.client().rpc('remove_other_devices', { p_id: this.device });
    if (error) return { ok: false, problem: explain(error.code ? '' : 'reseau') };
    this.setDevices(this.status.devices.filter((d) => d.here)); await this.enterFreed(); void this.loadDevices();
    return { ok: true };
  }
  /** Une place vient de se libérer pour cet appareil, qui en attendait une. */
  private async enterFreed(): Promise<void> { if (this.status.sync === 'full') await this.check(); }

  // ---------------------------------------------------------------- sauvegarde en ligne

  /** Ce qui est ouvert aujourd'hui. Demandé à l'ouverture d'une page, jamais au démarrage. */
  private async seeService(): Promise<void> {
    if (!this.status.open || Date.now() - this.serviceAt < 10_000) return;
    this.serviceAt = Date.now();
    try { const { data, error } = await this.client().rpc('service'); if (!error && data) this.set({ service: data as Service }); else this.serviceAt = 0; } catch { this.serviceAt = 0; }
  }
  /** La langue et le fuseau horaire servent à écrire les e-mails du compte. Envoyés une fois, puis seulement s'ils changent. */
  private async tellLang(): Promise<void> {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone, now = [this.userId, lang(), zone].join(' '), { db } = this.host;
    if (!this.userId || db.get('langOf') === now) return;
    const { error } = await this.client().rpc('set_lang', { p_lang: lang(), p_zone: zone }); if (!error) db.put('langOf', now);
  }
  /** Demande l'état du compte. Faux si le serveur n'a pas répondu. */
  private async ask(): Promise<boolean> {
    if (!this.userId) return false;
    const { data, error } = await this.client().rpc('cloud_status');
    // La double authentification vient d'être activée depuis un autre appareil : celui-ci doit donner le code.
    if (error && CODE.test(error.message)) { await this.exit(explain('code_requis')); return true; }
    // Session fermée depuis un autre appareil : soit celui-ci a été retiré, soit le mot de passe a changé. L'une des deux demandes le dit, et le déconnecte.
    if (error?.code === 'PT401') void this.lost();
    if (error || !data) return false;
    const { space, devices_max: max, file_max: fileMax, epoch, online, ...access } = data as Access & { online?: Online; space?: NonNullable<CloudStatus['space']>; devices_max?: number; file_max?: number; epoch?: number }, { db } = this.host, was = this.status.access.active, before = JSON.stringify(this.status.space);
    // Sauvegarde éteinte : le compte a peut-être été supprimé depuis un autre appareil. Cette session resterait ouverte jusqu'à une heure.
    if (!access.active && /^(user|session)_not_found$/.test((await this.client().auth.getUser()).error?.code ?? '')) { await this.exit(explain('supprime')); return true; }
    this.lastCheck = Date.now(); void this.tellLang();
    this.set({ access, online: online ?? null, space: space ?? null, maxDevices: max ?? null, fileMax: fileMax ?? NET_MAX }); db.put('devicesMax', max ? String(max) : ''); db.put('fileMax', fileMax ? String(fileMax) : ''); db.put('online', online ? JSON.stringify(online) : '');
    if (!online?.files) db.put('filesOn', '');
    if (access.active) {
      this.epoch = epoch ?? 0;
      const place = this.engine ? 'ok' : await this.join();
      if (place === 'retire') { await this.exit(REMOVED); return true; }
      if (place === 'ok') { if (!this.sameEpoch(epoch)) await this.reunite(); await this.run(); db.put('deviceOf', this.userId); void this.beat(); if (this.unlisted) void this.loadDevices(); if (online?.files && !db.get('filesOn') || this.full && JSON.stringify(this.status.space) !== before) this.syncFiles(500); }
      else if (place === 'plein') { await this.loadDevices(); this.set({ sync: 'full', problem: '' }); }
      else this.set({ sync: 'offline' });
    } else {
      await this.halt();
      this.set({ sync: 'off', problem: was && db.linked ? `${access.suspended ? explain('suspendu') : access.paused ? 'La sauvegarde en ligne est en pause pour tout le monde.' : 'La sauvegarde en ligne est désactivée.'} Vos données restent sur cet appareil.` : '' });
    }
    db.put('access', JSON.stringify(access)); db.put('accessOf', this.userId); db.put('space', space ? JSON.stringify(space) : '');
    return true;
  }
  check(gap = 0): Promise<boolean> { if (!this.userId || Date.now() - this.lastCheck < gap) return Promise.resolve(false); this.lastCheck = Date.now(); return this.queue(() => this.ask()); }
  /** Une page du compte s'ouvre : une réponse d'il y a moins d'une seconde est redemandée un peu plus tard, jamais ignorée. */
  refresh(): void { void this.seeService(); setTimeout(() => void this.check(), Math.max(0, this.lastCheck + 1000 - Date.now())); }
  /** La fenêtre revient devant. */
  focused(): void { void this.check(60_000); }
  private watch: Watch = 'near'; private resting = false;
  /** Quelqu'un se sert de l'application, ou non. Sans personne, la connexion se ferme après quelques minutes, puis revient de temps en temps prendre les nouveautés. */
  attend(watch: Watch): void { this.watch = watch; this.engine?.attend(watch); }
  /** Sur un téléphone, de retour après « away » millisecondes. Android coupe les connexions d'une application qu'on ne regarde plus : on les refait sans attendre. */
  resumed(away: number): void { const was = this.resting; this.attend('near'); this.focused(); if (away > 20_000 && !was) void this.engine?.reconnect().catch((e: unknown) => console.error(e)); this.engine?.changed(); this.syncFiles(1000); }

  /** Allume ou éteint un choix du compte, pour tous ses appareils. Éteindre n'efface rien ici ; le serveur efface ce qui est en ligne trente jours après. */
  setOnline(what: keyof Online, on: boolean): Promise<CloudReply> {
    return this.mine(async (c) => {
      const { data, error } = await c.rpc('set_online', { p_what: what, p_on: on });
      if (error || data) { void this.seeService(); return { ok: false, problem: explain(error ? (error.code ? '' : 'reseau') : String(data)) }; }
      await this.ask();
      return { ok: true };
    });
  }
  /** Active une clé de licence sur le compte connecté. La réponse du serveur dit pourquoi une clé est refusée. */
  redeem(typed: string): Promise<CloudReply> {
    const key = cleanKey(typed);
    if (!this.userId) return Promise.resolve({ ok: false, problem: explain('connexion') });
    if (!key) return Promise.resolve({ ok: false, problem: explain('cle_forme') });
    return this.queue(async () => {
      const { data, error } = await this.client().rpc('redeem_license', { p_key: key });
      if (error) return { ok: false, problem: explain(error.code ? '' : 'reseau') };
      if (data) return { ok: false, problem: explain(data as string) };
      await this.ask();
      return { ok: true };
    });
  }
  // ---------------------------------------------------------------- synchronisation

  private async run(): Promise<void> {
    if (this.closed || this.engine || !this.host.config.powersync || !this.userId) return;
    const { db } = this.host;
    if (db.get('user') !== this.userId) { await this.forget(); this.link(); }
    const store = (this.store = this.host.store.open(schema()));
    // La copie du cloud a disparu, ou n'a jamais fini d'arriver : on refait une réunion, sinon son vide effacerait les données d'ici.
    await store.init(); if (this.store !== store) return;
    if (db.get('merged') && !store.currentStatus.hasSynced) db.put('merged', '');
    this.there = null; this.full = this.tooBig = this.filesTries = 0; this.abort = new AbortController();
    const engine = (this.engine = new Engine(store, this.client(), this.userId, this.host.config.powersync, {
      state: () => this.host.state(),
      apply: (ops) => { if (ops.length) this.host.applyRemote(ops); if (ops.some((o) => o.table === 'files')) this.syncFiles(200); },
      outbox: () => db.outbox(), outboxDone: (n) => db.outboxDone(n), pending: () => db.pending(), isMerged: () => !!db.get('merged'), merged: (up) => { db.merged(up); this.syncFiles(500); },
      refused: () => { const r = db.get('refused'); return r ? (JSON.parse(r) as string[]) : []; }, setRefused: (k) => db.put('refused', k.length ? JSON.stringify(k) : ''),
      safety: () => this.host.safety(),
      stillActive: async () => { const { data, error } = await this.client().rpc('cloud_status'); if ((error && !CODE.test(error.message)) || (!error && !data)) return true; const ok = !error && (data as Access).active; if (!ok) setTimeout(() => void this.check()); return ok; },
      known: async () => { const { data, error } = await this.client().rpc('cloud_status'); if (error) { if (CODE.test(error.message)) setTimeout(() => void this.check()); else if (error.code === 'PT401') void this.lost(); return false; } const ok = !!data && (data as Access).active && this.sameEpoch((data as { epoch?: number }).epoch); if (!ok) setTimeout(() => void this.check()); return ok; },
      closed: () => void this.lost(),
      status: (s) => this.fromEngine(s),
    }, this.host.config.rest));
    engine.attend(this.watch);
    this.set({ sync: 'first' });
    engine.start().then(() => this.syncFiles(1000), (e: unknown) => { console.error(e); if (this.engine === engine) this.set({ sync: 'stopped', problem: 'La synchronisation n’a pas pu démarrer. Fermez puis rouvrez Todo Mana.' }); });
  }
  private fromEngine(s: EngineStatus): void {
    this.resting = s.resting; if (s.sync === 'ok' && !s.resting) this.host.db.put('last', isoMinute());
    this.engineProblem = s.problem;
    this.set({ sync: s.sync, last: this.host.db.get('last'), problem: s.problem || this.filesProblem() });
    if (s.sync === 'ok') void this.beat();
  }
  private filesProblem(): string {
    const { tooBig: b, full: f } = this;
    if (f) return `Votre espace en ligne est plein. ${f === 1 ? 'Un fichier reste' : `${f} fichiers restent`} seulement sur cet appareil.`;
    return b ? `${b === 1 ? 'Un fichier trop lourd reste' : `${b} fichiers trop lourds restent`} seulement sur cet appareil. En ligne, la limite est de ${numberText(this.status.fileMax / 1048576, { maximumFractionDigits: 1 })} Mo par fichier.` : '';
  }
  private async halt(): Promise<void> {
    const { engine, store } = this; this.engine = this.store = undefined; clearTimeout(this.filesTimer); this.abort.abort(); this.set({ sending: [] });
    await engine?.stop().catch((e: unknown) => console.error(e)); await store?.close().catch((e: unknown) => console.error(e));
  }
  /** Les données en ligne sont-elles toujours celles que cet appareil a connues ? Le serveur change ce numéro chaque fois qu'il les efface, trente jours après qu'on a éteint la sauvegarde. Un serveur d'avant ne le donne pas. */
  private sameEpoch(epoch: number | undefined): boolean { const { db } = this.host; return epoch === undefined || db.get('user') !== this.userId || Number(db.get('epoch') || 0) === epoch; }
  /** Les données en ligne ont été effacées depuis le dernier échange : la copie du cloud et sa file d'envoi ne valent plus rien. On les oublie, et une première réunion renvoie tout ce que cet appareil a gardé, changements faits hors ligne compris. */
  private async reunite(): Promise<void> { await this.halt(); await this.host.store.drop(); this.link(); }
  private link(): void { const { db } = this.host; db.link(this.userId); db.put('epoch', this.epoch ? String(this.epoch) : ''); }
  /** Oublie la liaison : la copie du cloud est effacée, pas les données de l'application. */
  private async forget(): Promise<void> {
    this.host.db.unlink(); this.lastBeat = 0; this.beatOk = false; for (const k of ['access', 'accessOf', 'online', 'filesOn', 'deviceOf', 'devices', 'space', 'epoch']) this.host.db.put(k, '');
    await this.host.store.drop();
  }
  /** Une modification vient d'être enregistrée sur cet appareil. */
  changed(ops: Op[]): void {
    this.engine?.changed();
    if (ops.some((o) => o.table === 'files')) this.syncFiles(300);
    if (ops.some((o) => (o.table === 'feedback' || o.table === 'feedback_replies') && o.set)) void this.sendSupport(true);
  }

  // ---------------------------------------------------------------- images et fichiers joints

  private unseen = '';
  private bucket() { return this.client().storage.from('fichiers'); }
  private syncFiles(ms: number): void { if (!this.engine) return; clearTimeout(this.filesTimer); this.filesTimer = setTimeout(() => void this.moveFiles(), ms); }
  /** Un fichier est « en ligne » quand sa ligne n'a pas de « place » : chaque appareil en garde une copie. Les autres restent sur l'appareil nommé par « place ». */
  private async moveFiles(): Promise<void> {
    const { engine } = this, { db, files } = this.host, user = this.userId, live = () => this.engine === engine, rows = () => this.host.state().files, wanted = (id: string) => rows()[id]?.place === '';
    if (!engine || !db.get('merged')) return;
    if (this.filesBusy) { this.filesAgain = true; return; }
    const on = canFiles(this.status);
    // « Fonds d'écran et pièces jointes en ligne » vient d'être allumé, ici ou ailleurs : l'image de fond et le son choisis partent tout seuls. Pour une pièce jointe, la personne a déjà dit où la garder.
    if (on && !db.get('filesOn')) { db.put('filesOn', '1'); this.there = null; /* éteint longtemps, ce choix a pu laisser le serveur tout effacer */ const ops = this.follow(); if (ops.length) { this.host.commit(ops); return; } }
    this.filesBusy = true; this.filesAgain = false;
    const max = this.status.fileMax; let failed = false, big = 0, full = 0, moved = false;
    try {
      const there = (this.there ??= await this.listFiles(user));
      if (!live()) return;
      // Lignes supprimées, y compris après un « Annuler » non utilisé, ou fichier ramené sur cet appareil : la copie en ligne ne sert plus.
      const mine = (id: string) => { const f = rows()[id]; return !f || f.place === this.device; };
      const gone = [...new Set([...db.keys('file:'), ...Object.values(rows()).filter((f) => f.place === this.device && there.has(f.id)).map((f) => f.id)])].filter(mine);
      if (gone.length) {
        if ((await this.bucket().remove(gone.map((id) => `${user}/${id}`))).error) failed = true;
        else for (const id of gone) { moved ||= there.delete(id); db.put('file:' + id, ''); }
      }
      // D'abord ce qui manque ici, puis les envois, du plus petit au plus gros : une photo n'attend pas derrière une vidéo.
      const list = Object.values(rows()).filter((f) => f.place === ''), near = new Set<string>(), here = (f: FileRow) => near.has(f.id);
      for (const f of list) if (await files.has(f)) near.add(f.id);
      // Fichiers éteints : ce qui est encore en ligne se télécharge, mais ce qui n'y est plus ne viendra pas.
      for (const f of list) { if (!live()) return; if (wanted(f.id) && !here(f) && (on || there.has(f.id))) { if (await this.fetchFile(f)) near.add(f.id); else failed = true; } }
      // Un fichier en ligne arrive alors que ce choix est éteint ici : il vient peut-être d'être allumé sur un autre appareil. Une seule demande par nouveau fichier.
      const unseen = on ? '' : list.filter((f) => !here(f) && !there.has(f.id)).map((f) => f.id).sort().join();
      if (unseen && unseen !== this.unseen) setTimeout(() => void this.check(), 1500);
      this.unseen = unseen;
      const queue = (on ? list : []).filter((f) => here(f) && !there.has(f.id)).sort((x, y) => x.size - y.size), sending = new Map<string, number>();
      for (const f of list) if (there.has(f.id) && here(f) && !/^(reçu|envoyé)$/.test(db.get('file:' + f.id))) db.put('file:' + f.id, 'envoyé');
      const show = () => { if (live()) this.set({ sending: [...sending].map(([id, percent]) => ({ id, percent })) }); };
      const room = () => { const s = this.status.space; return s ? s.total - Math.max(s.files, [...there.values()].reduce((n, v) => n + v, 0)) : Infinity; };
      for (const f of queue) if (f.size <= max) sending.set(f.id, 0);
      show();
      for (const f of queue) {
        if (!live()) return;
        if (!wanted(f.id)) { sending.delete(f.id); continue; }
        if (f.size > max) { big++; continue; }
        if (f.size > room()) { full++; sending.delete(f.id); show(); continue; }
        const r = await this.sendFile(user, f, (percent) => { if (!wanted(f.id)) return false; if (sending.get(f.id) !== percent) { sending.set(f.id, percent); show(); } return true; });
        if (!live()) return;
        if (r === 'fait' || r === 'deja') { there.set(f.id, f.size); db.put('file:' + f.id, 'envoyé'); moved = true; }
        // La base compte plus que nous : on relit la liste et l'espace avant de réessayer.
        else if (r === 'plein') { full++; failed = true; this.there = null; void this.check(30_000); } else if (wanted(f.id)) failed = true;
        sending.delete(f.id); show();
        if (!wanted(f.id)) this.filesAgain = true; // retiré pendant son envoi
      }
    } catch (e) { failed = true; if (live()) console.error(e); }
    finally {
      this.filesBusy = false;
      if (live()) { this.tooBig = big; this.full = full; this.set({ sending: [], problem: this.engineProblem || this.filesProblem() }); if (moved) void this.check(); }
    }
    if (this.filesAgain) this.syncFiles(100);
    if (failed) { if (!this.filesAgain) this.syncFiles(wait(this.filesTries++)); } else this.filesTries = 0;
  }
  /** Les images de fond et le son choisis, restés sur cet appareil, et qui ont la place d'aller en ligne. */
  private follow(): Op[] {
    const s = this.host.state(), { fileMax } = this.status, opts = readSettings(s), own = opts.sound.startsWith(OWN) ? [opts.sound.slice(OWN.length)] : [];
    const used = new Set([...[...Object.values(s.lists).map((l) => l.background), ...Object.values(opts.backgrounds)].filter((b) => b?.startsWith('image:')).map((b) => b!.slice(6)), ...own]);
    let room = left(this.status, s.files);
    return [...used].map((id) => s.files[id]).filter((f) => f?.place === this.device && f.size <= fileMax && (room -= f.size) >= 0).map((f): Op => ({ table: 'files', id: f!.id, set: { place: '' } }));
  }
  private async listFiles(user: string): Promise<Map<string, number>> {
    const out = new Map<string, number>(), limit = 1000;
    for (let offset = 0; ; offset += limit) {
      const { data, error } = await this.bucket().list(user, { limit, offset });
      if (error) throw error;
      for (const o of data) out.set(o.name, Number((o.metadata as { size?: number } | null)?.size ?? 0));
      if (data.length < limit) return out;
    }
  }
  /** « step » reçoit l'avancement et rend faux pour arrêter l'envoi. */
  private async sendFile(user: string, f: FileRow, step: (percent: number) => boolean): Promise<Sent> {
    const { db, files, config } = this.host, name = `${user}/${f.id}`, mime = f.mime || 'application/octet-stream', key = 'file:' + f.id;
    if (!(await this.client().auth.getSession()).data.session) return 'echec'; // sans jeton, le serveur refuserait comme si la place manquait
    if (f.size <= SMALL) {
      const { error } = await this.bucket().upload(name, await files.read(f), { contentType: mime });
      return !error ? 'fait' : /exist|duplicate/i.test(error.message) ? 'deja' : /row-level security/i.test(error.message) ? 'plein' : 'echec';
    }
    const stop = new AbortController(), halt = () => stop.abort(), { signal } = this.abort; signal.addEventListener('abort', halt); if (signal.aborted) halt();
    try {
      return await send({
        base: config.url, key: config.key, bucket: 'fichiers', name, size: await files.size(f), read: (from, to) => files.read(f, from, to), ask: this.host.ask, mime, signal: stop.signal,
        token: async () => (await this.client().auth.getSession()).data.session?.access_token ?? '',
        resume: /^envoi (.+)$/.exec(db.get(key))?.[1] ?? '', started: (id) => db.put(key, id && 'envoi ' + id),
        progress: (n) => { if (!step(Math.min(99, Math.floor((n / f.size) * 100)))) halt(); },
      });
    } catch { return 'echec'; } // coupure : l'envoi reprendra où il en était
    finally { signal.removeEventListener('abort', halt); }
  }
  private fetching = new Map<string, Promise<boolean>>();
  /** Télécharge un fichier venu d'un autre appareil, s'il manque ici. */
  fetchFile(f: FileRow): Promise<boolean> {
    if (!this.userId || !this.host.db.linked) return Promise.resolve(false);
    const old = this.fetching.get(f.id);
    if (old) return old;
    const p = (async () => {
      const { data, error } = await this.bucket().download(`${this.userId}/${f.id}`);
      if (error || !data) return false;
      await this.host.files.put(f, new Uint8Array(await data.arrayBuffer())); this.host.db.put('file:' + f.id, 'reçu'); this.there?.set(f.id, f.size);
      return true;
    })().catch(() => false).finally(() => this.fetching.delete(f.id));
    this.fetching.set(f.id, p);
    return p;
  }
  /** Pour une image affichée à l'écran : laisse deux minutes à l'autre appareil pour finir de l'envoyer. */
  async awaitFile(f: FileRow): Promise<boolean> {
    for (let i = 0; ; i++) {
      if (await this.host.files.has(f) || await this.fetchFile(f)) return true;
      if (i >= 40 || !this.engine || this.closed) return false;
      await new Promise((ok) => setTimeout(ok, 3000));
    }
  }

  // ---------------------------------------------------------------- support technique

  private get server(): string { return new URL(this.host.config.url).host; }
  /** Rend la réponse, ou le mot du refus. « reseau » : rien n'est arrivé jusqu'au serveur, ou il est en panne. */
  private support<T>(body: Record<string, unknown>) { return this.invoke<T>('support', body); }
  private async invoke<T>(name: string, body: Record<string, unknown>): Promise<{ data: T; refused?: undefined; site?: undefined } | { refused: string; site?: string; data?: undefined }> {
    const { data, error } = await this.client().functions.invoke<T>(name, { body });
    if (!error && data) return { data };
    const answer = (error as { context?: unknown } | null)?.context;
    if (!(answer instanceof Response) || answer.status >= 500) return { refused: 'reseau' };
    const no = (await answer.json().catch(() => null)) as { error?: string; site?: string } | null;
    return { refused: no?.error ?? 'demande', ...(no?.site ? { site: no.site } : {}) };
  }
  /** Envoie un message. Le serveur dit s'il veut un captcha, et avec quelle clé publique : le message repart alors avec le jeton obtenu. */
  private async write(body: Record<string, unknown>): Promise<{ refused?: string }> {
    const { host } = this, page = host.verify && host.config.captcha;
    let x = await this.support<unknown>(page ? { ...body, captcha: '' } : body) as { refused?: string; site?: string };
    if (page && x.refused === 'captcha' && x.site) {
      const p = await host.verify!(page, x.site, this.asked);
      x = 'token' in p ? await this.support<unknown>({ ...body, captcha: p.token }) as { refused?: string } : { refused: p.wait === 'reseau' ? 'reseau' : 'captcha' };
    }
    if (x.refused !== 'reseau') this.set({ check: x.refused === 'captcha' });
    return x;
  }
  /** Envoie les messages, les suites et les avis retirés. Sans connexion, tout reste en attente et repartira dans l'heure, ou au prochain démarrage. « asked » : la personne attend l'envoi, le captcha peut se montrer. */
  async sendSupport(asked = false): Promise<void> {
    if (!this.status.feedback) return;
    this.asked ||= asked;
    if (this.telling) { this.tellAgain = true; return; }
    this.telling = true;
    try { do this.tellAgain = false; while ((await this.tell()) && this.tellAgain && !this.closed); } catch (e) { console.error(e); } finally { this.telling = this.asked = false; }
  }
  /** Rend faux quand il vaut mieux réessayer plus tard. Un message refusé pour lui-même n'arrête pas les suivants. */
  private async tell(): Promise<boolean> {
    const { server } = this, { state, applyRemote, version } = this.host, later = (x: { refused?: string }) => x.refused === 'reseau' || x.refused === 'trop' || x.refused === 'captcha';
    for (const m of Object.values(state().feedback)) {
      if (m.cleared ? m.server !== server : !!m.sent_at) continue;
      if (m.cleared) {
        const x = await this.support({ action: 'retirer_avis', key: m.key, id: m.id }); if (later(x)) return false;
        if (!x.refused) applyRemote([{ table: 'feedback', id: m.id, set: null }]);
        continue;
      }
      // La clé est gardée avant l'envoi : si la réponse se perd, l'échange reste lisible.
      const key = m.key || [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join(''), { id, kind, part, device, importance, message, email } = m;
      if (!m.key) applyRemote([{ table: 'feedback', id, set: { key } }]);
      const x = await this.write({ action: 'envoyer', key, id, kind, part, device, importance, message, email, version }); if (later(x)) return false;
      if (!x.refused && state().feedback[id]) applyRemote([{ table: 'feedback', id, set: { server, sent_at: new Date().toISOString() } }]);
    }
    for (const r of Object.values(state().feedback_replies)) {
      const m = state().feedback[r.message_id];
      if (r.author !== 'moi' || r.sent || !m?.sent_at || m.removed || m.server !== server) continue;
      const x = await this.write({ action: 'repondre', key: m.key, id: m.id, reply: r.id, text: r.text }); if (later(x)) return false;
      if (x.refused === 'absent') void this.lookSupport(); // supprimé entre-temps : la lecture apporte l'avis
      else if (!x.refused && state().feedback_replies[r.id]) applyRemote([{ table: 'feedback_replies', id: r.id, set: { sent: true } }]);
    }
    return true;
  }
  /** Demande les réponses. Ne contacte pas le serveur pour une personne qui ne lui a jamais écrit, sauf avec un compte : son autre appareil a pu le faire. */
  async lookSupport(): Promise<void> {
    if (!this.status.feedback || this.looking) return;
    const { ids, keys } = supportAsked(this.host.state(), this.server);
    if (!ids.length && !this.userId) return;
    this.looking = true;
    try {
      const x = await this.support<SupportAnswer>({ action: 'lire', keys });
      if (x.refused === undefined) { const ops = received(this.host.state(), x.data, this.server, ids); if (ops.length) this.host.applyRemote(ops); }
    } catch (e) { console.error(e); } finally { this.looking = false; }
  }
}
