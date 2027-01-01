/**
 * La sauvegarde automatique du téléphone. Mêmes règles que src/windows/main.ts, avec les mêmes calculs (src/coeur/copies.ts) ; l'écriture est dans Copies.kt.
 * Elle se fait quand Todo Mana est ouvert : Android ne laisse pas une page travailler quand l'application est fermée.
 */
import { lockBackup, isLocked, openBackup, VAULT_MAX, vaultProblem } from '../coeur/coffre';
import { autoDue, autoLast, autoName, autoOld, autoOwn } from '../coeur/copies';
import { isoDay, isoMinute } from '../coeur/dates';
import type { Op } from '../coeur/schema';
import { setting, type Settings } from '../coeur/settings';
import { natif, readFile, stage, type CopyWhy } from './natif';

interface Need { options: () => Settings; commit: (ops: Op[]) => void; /** Rien à sauvegarder. */ empty: () => boolean; /** La minute du dernier effacement de ce téléphone, ou vide. */ wiped: () => string; /** La sauvegarde complète, sans mot de passe. */ bytes: () => Promise<Uint8Array>; /** « Todo Mana », puis le nom du téléphone : sépare les copies de deux appareils qui partagent un dossier. */ head: () => string; app: () => string; android: () => number; say: (text: string) => void }
const MINUTE = 60_000;
const WHY: Record<Exclude<CopyWhy, ''> | 'mot', string> = { place: 'Il n’y a plus assez de place pour cette copie. Libérez un peu d’espace sur ce téléphone.', dossier: 'Le dossier est introuvable, ou Todo Mana n’a plus le droit d’y écrire. Choisissez-le à nouveau.', autre: 'La copie n’a pas pu être écrite.', mot: 'Ce téléphone ne peut plus lire le mot de passe de vos copies. Choisissez-le à nouveau.' };
class Souci extends Error { why: keyof typeof WHY; constructor(why: keyof typeof WHY) { super(why); this.why = why; } }
/** La réponse d'Android, ou ce qui l'a empêchée. */
async function got<T extends { why: CopyWhy }>(answer: Promise<T>): Promise<T> { const r = await answer; if (r.why) throw new Souci(r.why); return r; }

/** Le dernier doigt posé : une copie attend que la personne soit calme. */
let touched = 0;
if (typeof addEventListener === 'function') for (const k of ['pointerdown', 'keydown']) addEventListener(k, () => { touched = Date.now(); }, true);

export function autoCopies(n: Need) {
  const save = (...x: Op[]) => n.commit(x), folder = () => n.options().autoFolder, PART = '.partiel';
  let copying: Promise<unknown> | null = null, dueSince = 0, retryAt = 0;
  /** Le dossier par défaut, dans « Téléchargements » : Android y laisse écrire sans rien demander, depuis Android 10. */
  const first = () => `Download/${n.app()}/Sauvegardes automatiques`;
  /** Mots de passe choisis, le dernier d'abord, chiffrés par le téléphone. Les précédents servent aux copies qui n'ont pas pu suivre. */
  const words = async (): Promise<string[]> => { try { return JSON.parse((await natif.secret({ name: 'copies' })).value || '[]') as string[]; } catch { return []; } };
  const keep = (all: string[]) => natif.keepSecret({ name: 'copies', value: all.length ? JSON.stringify(all) : '' });
  /** Un mot de passe perdu par le téléphone arrête les copies : elles ne se font jamais en clair à l'insu de la personne. */
  const word = async (): Promise<string> => { if (!n.options().autoLock) return ''; const w = (await words())[0]; if (!w) throw new Souci('mot'); return w; };
  const write = async (name: string, bytes: Uint8Array) => { await got(natif.copyWrite({ folder: folder(), token: await stage(name, bytes), name })); };
  const names = async () => (await got(natif.copies({ folder: folder() }))).names ?? [];
  const drop = (name: string) => natif.copyDrop({ folder: folder(), name }).catch(console.warn); // la prochaine fois

  /** Passe les copies déjà faites au mot de passe du moment. */
  async function turn(known: string[]): Promise<{ done: number; left: number }> {
    const next = await word(), r = { done: 0, left: 0 };
    for (const name of autoOwn(await names().catch(() => []), n.head())) try {
      const at = await got(natif.copyRead({ folder: folder(), name })), bytes = await readFile(at.path!); let plain: Uint8Array | string = isLocked(bytes) ? 'mot' : bytes;
      for (const w of known) { if (typeof plain !== 'string') break; plain = await openBackup(bytes, w); }
      if (typeof plain === 'string') { r.left++; continue; }
      await write(name, next ? await lockBackup(plain, next) : plain); r.done++;
    } catch (e) { console.warn(e); r.left++; }
    return r;
  }
  /** « alone » : personne ne l'a demandée. Un échec se dit alors une fois, pas à chaque nouvel essai. */
  function copy(alone = false): Promise<unknown> {
    return (copying ??= (async () => {
      await null; // un échec immédiat ne doit pas finir avant que « copying » soit posé
      const was = autoLast(n.options()), at = isoMinute(), name = autoName(n.head(), at);
      try {
        const w = await word(), plain = await n.bytes(); await write(name, w ? await lockBackup(plain, w) : plain);
        save(setting('autoLast', JSON.stringify({ at, file: name, problem: '' }))); dueSince = 0;
        try {
          const all = await names(), head = n.head();
          for (const old of [...autoOld(all, head, n.options().autoKeep, n.wiped()), ...all.filter((x) => x.endsWith(PART) && autoOwn([x.slice(0, -PART.length)], head).length)]) await drop(old);
        } catch (e) { console.warn(e); } // la copie est faite : ranger attendra la prochaine
      } catch (e) {
        console.warn(e); retryAt = Date.now() + 30 * MINUTE; save(setting('autoLast', JSON.stringify({ ...was, problem: WHY[e instanceof Souci ? e.why : 'autre'] })));
        if (alone && !was.problem) n.say('La copie automatique n’a pas pu se faire. Ouvrez « Sauvegarder » pour savoir pourquoi.');
      } finally { copying = null; }
    })());
  }
  const on = () => n.options().autoBackup !== 'non';
  /** Le message à dire, ou vide. « fine » : un dossier est prêt. */
  async function choose(): Promise<{ fine: boolean; say: string }> {
    const r = await natif.pickFolder(); if (r.why) return { fine: false, say: folder() ? 'Todo Mana ne peut pas écrire dans ce dossier. L’ancien dossier est gardé.' : 'Todo Mana ne peut pas écrire dans ce dossier. Choisissez-en un autre.' };
    if (!r.folder) return { fine: false, say: '' };
    save(setting('autoFolder', r.folder)); return { fine: true, say: '' };
  }
  return {
    /** Allumer, ou changer de dossier, fait aussitôt une première copie : la personne voit que cela marche. */
    async setAuto(every: 'non' | 'jour' | 'semaine'): Promise<void> {
      const begin = !on() && every !== 'non';
      if (begin && !folder()) { if (n.android() >= 29) save(setting('autoFolder', first())); else { const r = await choose(); if (!r.fine) { if (r.say) n.say(r.say); return; } } }
      save(setting('autoBackup', every)); if (begin) await copy();
    },
    async pickAutoFolder(): Promise<string> { const r = await choose(); if (r.fine && on()) await copy(); return r.say; },
    async openAutoFolder(): Promise<string> { return !folder() || (await natif.openFolder({ folder: folder() })).ok ? '' : 'Aucune application de ce téléphone n’ouvre ce dossier.'; },
    async runAuto(): Promise<void> { if (folder()) await copy(); },
    async setAutoWord(given: string): Promise<number> {
      if (given && (vaultProblem(given, given) || given.length > VAULT_MAX)) throw new Error('Demande refusée');
      while (copying) await copying;
      const work = (async () => {
        const old = await words(), all = given ? [given, ...old.filter((w) => w !== given)].slice(0, 5) : old;
        await keep(all); if (given && (await words())[0] !== given) throw new Error('Mot de passe non gardé');
        save(setting('autoLock', !!given)); const r = await turn(all); if (!given && !r.left) await keep([]); return r;
      })();
      copying = work.catch(() => 0).finally(() => { copying = null; });
      const r = await work; await copying;
      // Aucune copie n'a pu suivre : en faire une tout de suite, pour que la personne voie que cela marche, ou pourquoi cela ne marche pas.
      if ((!r.done || autoLast(n.options()).problem) && on()) await copy(); return r.left;
    },
    /** Quand la personne ne touche plus l'écran depuis cinq secondes, quand elle quitte Todo Mana, ou au bout d'une minute. Jamais sans rien à garder : après « Effacer mes données », des copies vides chasseraient les bonnes. */
    tick(): void {
      const now = Date.now(); if (copying || !autoDue(n.options(), isoDay()) || n.empty()) { dueSince = 0; return; }
      dueSince ||= now; if (now >= retryAt && (document.hidden || now - Math.max(touched, dueSince) >= 5000 || now - dueSince >= MINUTE)) void copy(true);
    },
  };
}

/** Où sont les copies, dit comme le téléphone le montre. */
export function folderLabel(folder: string): string {
  if (!folder.startsWith('content:')) return folder.replace(/^Download(?=\/|$)/, 'Téléchargements');
  const id = decodeURIComponent(folder.split('/tree/')[1] ?? ''), at = id.indexOf(':'), place = id.slice(at + 1);
  if (!/^content:\/\/com\.android\.externalstorage\./.test(folder) || at < 0) return 'Un dossier que vous avez choisi';
  return [/^(primary|home)$/.test(id.slice(0, at)) ? 'Ce téléphone' : 'Carte mémoire ou clé USB', ...(id.startsWith('home:') ? ['Documents'] : []), ...place.split('/').filter(Boolean)].join('/');
}
