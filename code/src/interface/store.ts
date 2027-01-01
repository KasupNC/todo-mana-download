/** État de l'interface : une copie des données, tenue à jour avec le programme principal et les autres fenêtres. */
import { useSyncExternalStore } from 'react';
import { NO_UPDATE, type Bridge, type UpdateStatus } from '../coeur/bridge';
import { NO_CLOUD, type CloudStatus } from '../coeur/cloud';
import { isoDay } from '../coeur/dates';
import { applyOps, emptyState, inverseOps, stamp, type Op, type State } from '../coeur/schema';
import { NO_LOCK, type LockStatus } from '../coeur/securite';
import { readSettings, setting, type Settings } from '../coeur/settings';
import { noteSync } from './panne';

declare global { interface Window { mana: Bridge } }
export const mana = window.mana;

export interface Toast { text: string; undo: (() => void) | null }
/** Question posée avant une suppression ou un retrait. */
export interface Ask { title: string; name: string; text: string; yes: string; act: () => void; /** Phrase à retaper à l'identique avant de pouvoir confirmer. */ phrase?: string; /** Ce que la suppression entraîne, en plus. */ more?: string }
interface App { state: State; settings: Settings; today: string; toast: Toast | null; ask: Ask | null; /** Une fenêtre de l'application est ouverte par-dessus la page (Dialog.tsx). */ covered: boolean; userName: string; version: string; update: UpdateStatus; cloud: CloudStatus; lock: LockStatus }
let app: App = { state: emptyState(), settings: readSettings(emptyState()), today: isoDay(), toast: null, ask: null, covered: false, userName: '', version: '', update: NO_UPDATE, cloud: NO_CLOUD, lock: NO_LOCK };
const subs = new Set<() => void>();
function put(x: Partial<App>): void { app = { ...app, ...x }; subs.forEach((f) => f()); }

export function useApp(): App { return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => app); }
export function current(): State { return app.state; }
export function options(): Settings { return app.settings; }
/** Le compte, tel qu'il est maintenant : après une connexion, l'écran n'est pas encore redessiné. */
export function account(): CloudStatus { return app.cloud; }

function take(ops: Op[]): void {
  const state = applyOps(app.state, ops);
  put({ state, ...(ops.some((o) => o.table === 'settings') ? { settings: readSettings(state) } : {}) });
}
/** De quoi annuler la dernière action, tant que rien d'autre n'a changé ici : Ctrl + Z. */
let back: (() => void) | null = null;
/** Vrai s'il y avait quelque chose à annuler. */
export function undoLast(): boolean { const f = back; if (!f) return false; back = null; hush(); f(); return true; }
/** Applique tout de suite à l'écran, puis enregistre. */
export function run(ops: Op[]): void {
  if (!ops.length) return;
  back = null;
  const all = stamp(app.state, ops);
  take(all); mana.apply(all);
}
/** Comme run, avec un message et un bouton Annuler. */
export function runWithUndo(ops: Op[], text: string, after?: () => void): void {
  const old = inverseOps(app.state, stamp(app.state, ops)), undo = () => { run(old); after?.(); };
  run(ops); say(text, undo); back = undo;
}
export function save<K extends keyof Settings>(key: K, value: Settings[K]): void { run([setting(key, value)]); }

let timer: ReturnType<typeof setTimeout> | undefined;
export function say(text: string, undo: (() => void) | null = null): void { clearTimeout(timer); put({ toast: { text, undo } }); timer = setTimeout(() => put({ toast: null }), undo ? 8000 : 5000); }
export function ask(q: Ask | null): void { put({ ask: q }); }
export function cover(covered: boolean): void { put({ covered }); }
/** La phrase écrite par la personne, vide si elle n'en a pas. */
export const ownPhrase = (): string => options().askText.replace(/\s+/g, ' ').trim();
const KIND = { task: ['askTask', 'cette tâche'], tasks: ['askTask', 'ces tâches'], list: ['askTask', 'cette liste'], pin: ['askPin', 'ce pense-bête'], note: ['askNote', 'cette note'] } as const;
/** Demande avant de supprimer, si la personne l'a choisi dans Paramètres. Si elle a écrit sa propre phrase, il faut la retaper. */
export function askDelete(kind: keyof typeof KIND, name: string, act: () => void, more?: string, after = 'Vous pourrez encore annuler pendant quelques secondes.'): void {
  const [key, what] = KIND[kind], o = app.settings;
  if (o[key]) ask({ title: `Supprimer ${what} ?`, name, text: after, yes: 'Supprimer', act, more, phrase: o.ownMsg ? ownPhrase() : '' }); else act();
}
export function hush(): void { clearTimeout(timer); put({ toast: null }); }

export async function boot(): Promise<void> {
  let early: Op[] | null = [];
  let update: UpdateStatus | null = null, cloud: CloudStatus | null = null;
  mana.onCloud((c) => { cloud = c; noteSync(c); put({ cloud: c }); });
  mana.onUpdate((u) => { update = u; put({ update: u }); });
  mana.onLock((lock) => put({ lock }));
  mana.onChange((ops) => { if (early) early.push(...ops); else take(ops); });
  const s = await mana.load();
  noteSync(cloud ?? s.cloud);
  put({ state: s.state, settings: readSettings(s.state), userName: s.userName, version: s.version, today: s.today, update: update ?? s.update, cloud: cloud ?? s.cloud, lock: s.lock });
  if (s.say) say(s.say);
  if (s.updated) say(`Mise à jour terminée : vous avez la version ${s.version}.`);
  take(early); early = null;
  // « Ma journée » et les échéances changent à minuit, même si l'application reste ouverte.
  setInterval(() => { if (isoDay() !== app.today) put({ today: isoDay() }); }, 15000);
}
