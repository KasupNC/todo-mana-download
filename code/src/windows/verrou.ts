/**
 * Code demandé à l'ouverture, sur Windows, et clé des données (2026-12-27).
 * Dès qu'un code est choisi, les données sont chiffrées avec une clé tirée au sort. Cette clé n'est gardée que fermée, deux fois, dans « cle-des-donnees.json » :
 *  - par le code, puis par Windows par-dessus : un code PIN est court, copier le fichier sur un autre PC ne suffit pas pour le deviner ;
 *  - par le code de secours seul, assez long pour s'en passer : lui ouvre encore après une réinstallation de Windows.
 * Les deux codes perdus, personne ne peut plus ouvrir ces données : c'est voulu. Ni le code ni la clé ne partent dans une sauvegarde ou dans le cloud.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { cleanRescue, LOCK_NAME, lockProblem, pause, rescueCode, waitText, type LockKind, type LockReply } from '../coeur/securite';
import { newKey, seal, unseal, type Key } from './chiffre';
import { writeSure } from './conversion';

/** Ce que Windows ferme et ouvre pour la personne connectée. « open » échoue quand Windows a été réinstallé, ou son mot de passe changé de force. */
export interface Guard { close(text: string): Promise<Buffer>; open(b: Buffer): Promise<string> }
interface Box { salt: string; box: string }
interface Saved { v: 1; kind: LockKind; /** Coût du calcul (scrypt), en puissance de deux. */ cost: number; code: Box; rescue: Box; fails: number; until: number; /** Le code est en train d'être retiré : les données repassent en clair. */ leaving?: boolean }
/** Avant la 0.4.5.2, une simple empreinte dans la base en clair. */
type Ready = { saved: Saved; key: Key; rescue: string };
interface Old { kind: LockKind; salt: string; code: string; rescue: string; fails: number; until: number }

const LONGEST = pause(99) * 1000;
const derive = (text: string, salt: string, cost: number): Promise<Buffer> => new Promise((ok, no) => crypto.scrypt(text.normalize('NFC'), Buffer.from(salt, 'hex'), 32, { N: 2 ** cost, r: 8, p: 1, maxmem: 2 ** (cost + 11) }, (e, k) => (e ? no(e) : ok(k))));
const same = (a: Buffer, b: string): boolean => { const x = Buffer.from(b, 'hex'); return a.length === x.length && crypto.timingSafeEqual(a, x); };
const LOST = 'Windows a été réinstallé, ou son mot de passe a été réinitialisé : votre code ne suffit plus sur ce PC. Saisissez votre code de secours.';

export class Lock {
  private saved: Saved | null = null; private old: Old | null = null; private busy: Promise<unknown> = Promise.resolve();
  /** Code choisi, qui attend que le code de secours soit retapé. */
  private next: Ready | null = null;
  /** Le même code, prêt pour une personne qui l'avait choisi avant le chiffrement. */
  private offered: Ready | null = null;
  /** La clé, une fois le code donné. */
  key: Key | null = null;
  /** Le code a été donné depuis le lancement, ou il n'y en a pas. */
  opened: boolean;
  /** Le code de secours vient de servir : il faut choisir un nouveau code. */
  rescued = false;

  /** « old » : l'empreinte d'une version plus ancienne, lue dans la base en clair. « cost » plus bas : seulement dans les essais. */
  constructor(private file: string, private guard: Guard, old = '', private cost = 17) {
    // Sans ce fichier, les données sont perdues : il existe en double.
    for (const f of [file, file + '.double']) try { const s = JSON.parse(fs.readFileSync(f, 'utf8')) as Saved; if (s.v === 1 && s.code.box && s.rescue.box) { this.saved = s; break; } } catch { /* absent ou abîmé : l'autre */ }
    if (!this.saved && old) try { this.old = JSON.parse(old) as Old; } catch { /* aucun code */ }
    this.opened = !this.kind;
  }
  private write(s: Saved | null): void {
    this.saved = s; const both = [this.file, this.file + '.double'];
    if (s) for (const f of both) writeSure(f, Buffer.from(JSON.stringify(s))); else for (const f of both.reverse()) fs.rmSync(f, { force: true });
  }
  private get now(): Saved | Old | null { return this.saved ?? this.old; }
  get kind(): LockKind | null { return this.now?.kind ?? null; }
  /** Les données sont chiffrées, ou sont en train de l'être ou de ne plus l'être. */
  get sealed(): boolean { return !!this.saved; }
  get leaving(): boolean { return !!this.saved?.leaving; }
  /** Un code choisi avec une version plus ancienne vient d'être donné : on peut proposer de chiffrer les données. */
  get offer(): boolean { return !this.saved && this.opened && !!this.offered && !this.asked; }
  /** « Plus tard » : on n'en reparle plus avant le prochain lancement. */
  asked = false;
  accept(): LockReply { this.next = this.offered; return this.next ? { ok: true, rescue: this.next.rescue } : { ok: false, problem: 'Fermez Todo Mana, puis relancez-le.', wait: 0 }; }
  /** Secondes à attendre. L'horloge du PC reculée ne rallonge pas l'attente au-delà de la plus longue. */
  get wait(): number { return this.now ? Math.ceil(Math.max(0, Math.min(LONGEST, this.now.until - Date.now())) / 1000) : 0; }
  private count(fails: number, until: number): void { if (this.saved) this.write({ ...this.saved, fails, until }); else if (this.old) this.old = { ...this.old, fails, until }; this.onCount?.(this.old ? JSON.stringify(this.old) : ''); }
  /** Garde le compte des essais d'une ancienne empreinte, là où elle était. */
  onCount?: (old: string) => void;

  /** Rend la clé si ce code l'ouvre ; « perdue » : Windows ne sait plus ouvrir la sienne. */
  private async try(typed: string, rescue: boolean): Promise<Key | 'perdue' | null> {
    const s = this.saved!, b = rescue ? s.rescue : s.code;
    let box = Buffer.from(b.box, 'base64');
    if (!rescue) try { box = Buffer.from(await this.guard.open(box), 'base64'); } catch { return 'perdue'; }
    return unseal(await derive(rescue ? cleanRescue(typed) : typed, b.salt, s.cost), box, rescue ? 'secours' : 'code');
  }
  /** Compare avec le code, ou avec le code de secours. Les essais ratés se comptent ensemble, même après un redémarrage. */
  check(typed: string, rescue = false): Promise<LockReply> {
    const run = async (): Promise<LockReply> => {
      const n = this.now;
      if (!n) return { ok: true };
      if (this.wait) return { ok: false, problem: `Trop d’essais. Réessayez dans ${waitText(this.wait)}.`, wait: this.wait };
      const key = this.saved ? await this.try(typed, rescue) : same(await derive(rescue ? cleanRescue(typed) : typed, this.old!.salt, 15), rescue ? this.old!.rescue : this.old!.code) ? newKey() : null;
      if (key === 'perdue') return { ok: false, problem: LOST, wait: 0, lost: true };
      if (key) {
        if (n.fails) this.count(0, 0);
        if (this.saved) this.key = key; else if (!rescue) this.offered ??= await this.prepare(n.kind, typed, key);
        if (rescue) this.rescued = true; else this.opened = true;
        return { ok: true, ...(rescue ? { renew: true } : {}) };
      }
      const fails = n.fails + 1, stop = pause(fails), what = rescue ? 'Ce code de secours n’est pas le bon.' : `Ce ${LOCK_NAME[n.kind]} n’est pas le bon.`;
      this.count(fails, stop ? Date.now() + stop * 1000 : 0);
      return { ok: false, problem: stop ? `${what} Réessayez dans ${waitText(stop)}.` : what, wait: stop };
    };
    const p = this.busy.then(run, run); this.busy = p.catch(() => {}); return p;
  }
  private async prepare(kind: LockKind, code: string, key: Key): Promise<Ready> {
    const salt = () => crypto.randomBytes(16).toString('hex'), [a, b] = [salt(), salt()], rescue = rescueCode(crypto.randomBytes(16)), { cost } = this;
    const shut = seal(await derive(code, a, cost), key, 'code').toString('base64');
    const saved: Saved = { v: 1, kind, cost, code: { salt: a, box: (await this.guard.close(shut)).toString('base64') }, rescue: { salt: b, box: seal(await derive(cleanRescue(rescue), b, cost), key, 'secours').toString('base64') }, fails: 0, until: 0 };
    return { saved, key, rescue };
  }
  /** Prépare un code, nouveau ou changé, et rend son code de secours. Rien ne change avant « confirm ». */
  async set(old: string, kind: LockKind, code: string): Promise<LockReply> {
    const problem = lockProblem(kind, code); if (problem) return { ok: false, problem, wait: 0 };
    if (!this.rescued) { const r = await this.check(old); if (!r.ok) return r; }
    this.next = await this.prepare(kind, code, this.key ?? newKey());
    return { ok: true, rescue: this.next.rescue };
  }
  /** Le même code, avec un nouveau code de secours. */
  async renew(code: string): Promise<LockReply> { return this.set(code, this.kind ?? 'mot', code); }
  /** Code de secours qui attend d'être retapé. */
  get waiting(): string { return this.next?.rescue ?? ''; }
  /** Le code de secours est bien noté : la clé est enregistrée. « encrypt » : les données sont encore en clair, à chiffrer avec « key ». */
  confirm(typed: string): (LockReply & { encrypt?: boolean }) {
    const n = this.next; if (!n) return { ok: false, problem: 'Recommencez : choisissez à nouveau votre code.', wait: 0 };
    if (cleanRescue(typed) !== cleanRescue(n.rescue)) return { ok: false, problem: 'Ce n’est pas le bon code. Vérifiez chaque signe.', wait: 0 };
    const encrypt = !this.saved;
    this.write(n.saved); this.key = n.key; this.next = null; this.opened = true; this.rescued = false;
    return { ok: true, encrypt };
  }
  /** Le chiffrement n'a pas pu se faire : tout redevient comme avant. */
  undo(): void { this.write(null); this.key = null; this.opened = true; }
  /** Les données sont chiffrées : l'ancienne empreinte n'existe plus. */
  settled(): void { this.old = this.offered = null; }
  /** À partir de là, même après une coupure, les données repassent en clair ; « drop » termine. */
  leave(): void { if (this.saved) this.write({ ...this.saved, leaving: true }); }
  stay(): void { if (this.saved) { const { leaving: _l, ...s } = this.saved; this.write(s); } }
  drop(): void { this.write(null); this.old = this.next = this.offered = this.key = null; this.opened = true; this.rescued = false; }
  /** La fenêtre se referme avant qu'un nouveau code soit choisi. */
  forget(): void { this.rescued = false; this.next = null; }
}
