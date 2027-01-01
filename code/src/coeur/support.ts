/**
 * Support technique : ce que la personne a écrit, et les réponses de l'administrateur. Tout est gardé sur l'appareil et se relit sans Internet.
 * Seul l'administrateur supprime un échange, pour lui et sur le serveur. L'appareil garde sa copie, avec un avis, jusqu'à ce que la personne la supprime (2026-12-26).
 */
import type { Op, Row, State } from './schema';

export type SupportRow = Row<'feedback'>;
export type SupportReply = Row<'feedback_replies'>;
export const SUPPORT_KINDS: Record<string, string> = { idee: 'Amélioration', souci: 'Problème', question: 'Question', avis: 'Avis' };
/** Les choix du formulaire, enregistrés en français : leur nom dans la langue de l'application. */
const CHOICES: Record<string, string> = {
  'Toute l’application': 'Toute l’application', 'Tâches et listes': 'Tâches et listes', Notes: 'Notes', 'Pense-bêtes': 'Pense-bêtes', Rappels: 'Rappels', Sauvegarde: 'Sauvegarde', 'Compte et sauvegarde en ligne': 'Compte et sauvegarde en ligne', /* ancien nom */ 'Abonnement et cloud': 'Compte et sauvegarde en ligne', Apparence: 'Apparence', Autre: 'Autre',
  'Les deux': 'Les deux', 'Petit plus': 'Petit plus', Utile: 'Utile', Indispensable: 'Indispensable',
};
export const choiceName = (v: string): string => CHOICES[v] ?? v;
/** Signes au plus, pour un message comme pour une réponse. */
export const SUPPORT_MAX = 4000;
/** Un échange est effacé ce nombre de mois après son dernier message. */
export const SUPPORT_MONTHS = 12;

/** Réponse du serveur à la demande « lire ». « account » : elle contient aussi les messages du compte connecté. */
export interface SupportAnswer {
  account: boolean;
  messages: { id: string; sent_at: string; kind: string; part: string; device: string; importance: string; message: string; replies: { id: string; author: 'equipe' | 'moi'; text: string; at: string }[] }[];
  removed: { id: string; sent_at: string; kind: string; part: string; at: string }[];
}

const KEYS = 200;
/** Échanges à demander à ce serveur : leurs clés, et leurs identifiants à rendre à « received ». Les plus récents d'abord. */
export function supportAsked(state: State, server: string): { ids: string[]; keys: string[] } {
  const rows = Object.values(state.feedback).filter((r) => r.server === server && r.sent_at && !r.cleared), own = rows.filter((r) => r.key).sort((a, b) => b.sent_at.localeCompare(a.sent_at)).slice(0, KEYS);
  return { ids: [...own, ...rows.filter((r) => !r.key)].map((r) => r.id), keys: own.map((r) => r.key) };
}

/**
 * Range la réponse du serveur. « asked » : les échanges connus au moment de la demande. L'un d'eux absent de la réponse a été effacé
 * par le serveur, douze mois après son dernier message : il disparaît sans avis, sauf une copie gardée après une suppression. Un échange du compte (sans clé) ne disparaît que si le compte est connecté.
 */
export function received(state: State, answer: SupportAnswer, server: string, asked: string[]): Op[] {
  const ops: Op[] = [], replies = Object.values(state.feedback_replies), gone = (id: string) => { for (const r of replies) if (r.message_id === id) ops.push({ table: 'feedback_replies', id: r.id, set: null }); };
  for (const m of answer.messages) {
    const { id, replies: list, ...set } = m, have = state.feedback[id];
    if (have?.cleared) continue;
    if (!have) ops.push({ table: 'feedback', id, set: { ...set, server, created_at: m.sent_at } });
    else if (!have.sent_at) ops.push({ table: 'feedback', id, set: { sent_at: m.sent_at, server } });
    for (const r of list) {
      const old = state.feedback_replies[r.id];
      // Une réponse corrigée garde son identifiant : le texte change, sans redevenir « nouvelle ».
      if (!old) ops.push({ table: 'feedback_replies', id: r.id, set: { message_id: id, author: r.author, text: r.text, at: r.at, sent: true, read: r.author === 'moi' } });
      else if (old.text !== r.text || !old.sent) ops.push({ table: 'feedback_replies', id: r.id, set: { text: r.text, sent: true } });
    }
    for (const r of replies) if (r.message_id === id && r.author === 'equipe' && !list.some((x) => x.id === r.id)) ops.push({ table: 'feedback_replies', id: r.id, set: null });
  }
  for (const r of answer.removed) {
    const have = state.feedback[r.id];
    if (have?.cleared || have?.removed) continue;
    // Ce que la personne a déjà reçu reste lisible. Un appareil qui n'avait pas l'échange ne montre que l'avis.
    ops.push({ table: 'feedback', id: r.id, set: { ...(have ? {} : { kind: r.kind, part: r.part, server, created_at: r.sent_at }), sent_at: r.sent_at, removed: r.at, seen: false } });
  }
  const still = new Set([...answer.messages, ...answer.removed].map((x) => x.id));
  for (const id of asked) {
    const have = state.feedback[id];
    if (!have || still.has(id) || !have.sent_at || have.cleared || have.removed || (!have.key && !answer.account)) continue;
    ops.push({ table: 'feedback', id, set: null }); gone(id);
  }
  return ops;
}

export type SupportState = 'attente' | 'envoye' | 'nouvelle' | 'repondu';
export const SUPPORT_STATES: Record<SupportState, string> = { attente: 'En attente', envoye: 'Envoyé', nouvelle: 'Nouvelle réponse', repondu: 'Répondu' };
export interface Talk { id: string; about: string; /** Supprimé par l'administrateur, le jour donné. « bare » : cet appareil n'en a pas de copie, il ne reste que l'avis. */ removed: string; bare: boolean; state: SupportState; /** Date du premier et du dernier message. */ from: string; last: string; lines: { id: string; mine: boolean; text: string; at: string; sent: boolean }[] }
/** Les échanges, le plus récent en premier. */
export function talks(state: State): Talk[] {
  const all = Object.values(state.feedback_replies).sort((a, b) => a.at.localeCompare(b.at));
  return Object.values(state.feedback).filter((m) => !m.cleared).map((m): Talk => {
    const mine = all.filter((r) => r.message_id === m.id), lines = [{ id: m.id, mine: true, text: m.message, at: m.sent_at || m.created_at, sent: !!m.sent_at }, ...mine.map((r) => ({ id: r.id, mine: r.author !== 'equipe', text: r.text, at: r.at, sent: r.sent }))], end = lines.at(-1)!;
    return { id: m.id, about: `${SUPPORT_KINDS[m.kind] ?? 'Message'}  ·  ${choiceName(m.part)}`, removed: m.removed, bare: !!m.removed && !m.message, from: lines[0]!.at, last: m.removed || end.at, lines, state: mine.some((r) => r.author === 'equipe' && !r.read) ? 'nouvelle' : !end.mine ? 'repondu' : end.sent ? 'envoye' : 'attente' };
  }).sort((a, b) => b.last.localeCompare(a.last));
}
/** Ce que la personne n'a pas encore vu. */
export function supportNews(state: State): { replies: number; notices: number } {
  const open = Object.values(state.feedback).filter((m) => !m.cleared);
  return { replies: open.filter((m) => !m.removed && Object.values(state.feedback_replies).some((r) => r.message_id === m.id && r.author === 'equipe' && !r.read)).length, notices: open.filter((m) => m.removed && !m.seen).length };
}
/** La personne ouvre un échange, ou la liste où se trouvent les avis. */
export const readTalk = (state: State, id: string): Op[] => Object.values(state.feedback_replies).filter((r) => r.message_id === id && !r.read).map((r): Op => ({ table: 'feedback_replies', id: r.id, set: { read: true } }));
export const readNotices = (state: State): Op[] => Object.values(state.feedback).filter((m) => m.removed && !m.seen).map((m): Op => ({ table: 'feedback', id: m.id, set: { seen: true } }));
