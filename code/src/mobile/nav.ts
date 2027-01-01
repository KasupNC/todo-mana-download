/** Où l'on est dans l'application : les pages ouvertes l'une sur l'autre, les panneaux du bas, et ce que le téléphone nous dit. */
import { useSyncExternalStore, type ReactNode } from 'react';
import { ask, current, hush, options, useApp } from '../interface/store';
import { accentOf, type Accent } from '../coeur/colors';
import { natif, type PhoneState, type Target } from './natif';
import { phone } from './pont';

/** « id » : la tâche, la note, la page à personnaliser ou l'échange ouvert. « y » : la hauteur où l'on s'était arrêté. */
export interface Place { n: number; view: string; id: string; y: number }
export interface Sheet { n: number; label: string; body: ReactNode; /** Une question au milieu de l'écran, comme avant de supprimer, au lieu d'un panneau du bas. */ dialog?: boolean }
interface Nav { stack: Place[]; sheets: Sheet[]; phone: PhoneState; /** Plusieurs tâches sont en train d'être choisies : voir Several.tsx. Sert à quitter ce mode. */ picking: (() => void) | null }

let count = 0;
const place = (view: string, id = ''): Place => ({ n: ++count, view, id, y: 0 });
let nav: Nav = { stack: [place('day')], sheets: [], phone: phone.state, picking: null };
const subs = new Set<() => void>();
function put(x: Partial<Nav>): void { nav = { ...nav, ...x }; subs.forEach((f) => f()); }
export function useNav(): Nav { return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => nav); }
export const usePhone = (): PhoneState => useNav().phone;
phone.onState = (s) => put({ phone: s });
window.mana.licences = () => go('licences');

/** Couleurs de l'écran. « windows » est le nom enregistré du réglage « comme l'appareil ». */
export function useLook(): { dark: boolean; accent: Accent } { const { settings: o } = useApp(), { night } = usePhone(), dark = o.theme === 'sombre' || (o.theme === 'windows' && night); return { dark, accent: accentOf(o.accent, dark) }; }

export const TABS = ['day', 'lists', 'notes', 'pins', 'opts'];
export const here = (): Place => nav.stack.at(-1)!;
export function go(view: string, id = ''): void {
  if (TABS.includes(view)) return tab(view);
  const now = here(), under = nav.stack.at(-2);
  // La page demandée est juste en dessous, comme entre « Gestion du compte » et « Données » : on y revient, sans les empiler sans fin.
  if (under?.view === view && under.id === id) return put({ stack: nav.stack.slice(0, -1), sheets: [] });
  if (now.view !== view || now.id !== id) put({ stack: [...nav.stack, place(view, id)], sheets: [] }); else put({ sheets: [] });
}
export function tab(view: string): void {
  if (nav.stack.length === 1 && here().view === view) { put({ sheets: [] }); document.querySelector('main.scr')?.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  put({ stack: [place(view)], sheets: [] });
}
/** Remplace la page ouverte : après une création, « Retour » ne revient pas sur un formulaire vide. Si la page voulue est juste en dessous, on y revient. */
export function swap(view: string, id = ''): void { const rest = nav.stack.slice(0, -1), under = rest.at(-1); put({ stack: under?.view === view && under.id === id ? rest : [...rest, place(view, id)], sheets: [] }); }
export const opened = (view: string): boolean => nav.stack.some((p) => p.view === view);
/** La connexion est faite : ses pages s'en vont, et l'on retrouve celle qui l'avait demandée. Sinon, « Gestion du compte ». */
export function signedIn(): void { const stack = nav.stack.filter((p) => p.view !== 'login'), top = stack.at(-1)?.view; put({ stack: top === 'sync' || top === 'part' ? stack : [...stack, place('sync')], sheets: [] }); }
/** Quitte une page précise, par exemple celle d'une tâche supprimée ailleurs. */
export function leave(n: number): void { const stack = nav.stack.filter((p) => p.n !== n); put({ stack: stack.length ? stack : [place('day')], sheets: [] }); }
/** Une page que « Retour » ne ferme pas tout de suite : un code montré une seule fois, une étape du tutoriel. Elle reçoit de quoi se fermer quand même. */
let guard: ((quit: () => void) => void) | null = null;
export const setGuard = (f: typeof guard): void => { guard = f; };
export function back(): void { if (guard) { const f = guard; return f(() => { guard = null; back(); }); } if (nav.stack.length > 1) put({ stack: nav.stack.slice(0, -1), sheets: [] }); else tab('day'); }

export function sheet(label: string, body: ReactNode): void { put({ sheets: [...nav.sheets, { n: ++count, label, body }] }); }
export function dialog(label: string, body: ReactNode): void { put({ sheets: [...nav.sheets, { n: ++count, label, body, dialog: true }] }); }
export function shut(n?: number): void { put({ sheets: n === undefined ? nav.sheets.slice(0, -1) : nav.sheets.filter((s) => s.n !== n) }); }
export function shutAll(): void { if (nav.sheets.length) put({ sheets: [] }); }

/** Le bouton ou le geste « Retour » d'Android : la question, le panneau, la page, puis « Ma journée ». Ensuite, l'application se range. */
let asking = false, root = 'day';
export const setAsking = (on: boolean): void => { asking = on; };
export const setRoot = (view: string): void => { root = view; put({ stack: [place(view)] }); };
export const setPicking = (picking: Nav['picking']): void => put({ picking });
phone.onBack = () => {
  if (asking) ask(null);
  else if (nav.sheets.length) shut();
  else if (nav.picking) nav.picking();
  else if (here().view === 'hello') { if (guard) back(); else void natif.leave(); }
  else if (nav.stack.length > 1) back();
  else if (here().view !== root) tab(root);
  else { hush(); void natif.leave(); }
};

/** Ce qu'il faut ouvrir en plus d'une page : le papier d'un pense-bête, l'ajout rapide. Rempli par les pages concernées. */
export const openers = { pin: (_id: string): void => {}, add: (_view: string): void => {} };
/** Changer de langue relance l'écran : on revient où l'on était dans « Paramètres », pour voir le résultat et se reprendre en un geste. Android refait toute la page, donc seul localStorage passe de l'une à l'autre. Une minute au plus : un changement manqué ne détourne pas la prochaine ouverture. */
export const comeBack = (): void => { const p = here(); localStorage.setItem('retour', JSON.stringify({ at: Date.now(), view: p.view === 'part' ? 'lang' : 'settings', y: p.y })); };
export function cameBack(): Target | null {
  const kept = localStorage.getItem('retour'); localStorage.removeItem('retour');
  try { const { at, view, y } = JSON.parse(kept ?? '') as { at: number; view: string; y: number }, ago = Date.now() - at; return ago >= 0 && ago < 60_000 ? { view, y } : null; } catch { return null; }
}
/** Une notification, un widget ou un raccourci a demandé une page. */
export function open(to: Target): void {
  const s = current(), o = options();
  if (root !== 'day') return;
  if (to.view === 'settings') { put({ stack: [place('opts'), { ...place('settings'), y: to.y ?? 0 }], sheets: [] }); return; }
  if (to.view === 'lang') { put({ stack: [place('opts'), place('settings'), place('part', 'lang')], sheets: [] }); return; }
  // L'étape en cours d'une connexion, gardée pendant que la personne lisait son e-mail : voir Account.tsx.
  if (to.view === 'login') { put({ stack: [place('opts'), place('sync'), place('login', to.task)], sheets: [] }); return; }
  if (to.view === 'versions') { put({ stack: [place('opts'), place('versions')], sheets: [] }); return; }
  if (to.view === 'feedback') { put({ stack: [place('opts'), place('feedback', to.task ?? '')], sheets: [] }); return; }
  if (to.task && s.tasks[to.task]) { put({ stack: [place('day'), place('task', to.task)], sheets: [] }); return; }
  if (to.pin && s.pins[to.pin]) {
    const p = s.pins[to.pin]!;
    if (p.kind === 'list' && s.lists[p.ref ?? '']) put({ stack: [place('lists'), place('l:' + p.ref)], sheets: [] });
    else if (p.kind === 'task' && s.tasks[p.ref ?? '']) put({ stack: [place('day'), place('task', p.ref!)], sheets: [] });
    else if (p.kind === 'note' && o.useNotes && s.notes[p.ref ?? '']) put({ stack: [place('notes'), place('note', p.ref!)], sheets: [] });
    else if (o.usePins) { put({ stack: [place('pins')], sheets: [] }); openers.pin(to.pin); }
    return;
  }
  if (to.view) tab(TABS.includes(to.view) ? to.view : 'day');
  if (to.add) openers.add(to.view ?? 'day');
}
phone.onTarget = open;
