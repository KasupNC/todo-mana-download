import { describe, expect, it } from 'vitest';
import { readBackup, restoreOps, writeFull } from '../../src/coeur/formats';
import { applyOps, checkOps, emptyState, type Op, type State } from '../../src/coeur/schema';
import { readNotices, readTalk, received, supportAsked, supportNews, talks, type SupportAnswer } from '../../src/coeur/support';

const HERE = 'paris', T = (d: number) => `2026-12-${String(d).padStart(2, '0')}T10:00:00.000Z`;
const mine = (id: string, x: object = {}): Op => ({ table: 'feedback', id, set: { kind: 'idee', part: 'Rappels', message: 'Texte ' + id, key: 'cle-' + id, created_at: T(1), ...x } });
const sent = (id: string, x: object = {}) => mine(id, { sent_at: T(2), server: HERE, ...x });
const on = (s: State, ops: Op[]) => { checkOps(ops); return applyOps(s, ops); };
const online = (id: string, replies: SupportAnswer['messages'][number]['replies'] = []): SupportAnswer['messages'][number] => ({ id, sent_at: T(2), kind: 'idee', part: 'Rappels', device: 'Windows', importance: '', message: 'Texte ' + id, replies });
const answer = (x: Partial<SupportAnswer> = {}): SupportAnswer => ({ account: false, messages: [], removed: [], ...x });
const reply = (id: string, text = 'Merci', d = 3) => ({ id, author: 'equipe' as const, text, at: T(d) });
const get = (s: State, a: SupportAnswer, asked = supportAsked(s, HERE).ids) => on(s, received(s, a, HERE, asked));

describe('support technique', () => {
  it('une réponse arrive, se lit, et sa correction ne la rend pas nouvelle', () => {
    let s = get(on(emptyState(), [sent('a')]), answer({ messages: [online('a', [reply('r')])] }));
    expect(talks(s)[0]).toMatchObject({ state: 'nouvelle', about: 'Amélioration  ·  Rappels', lines: [{ mine: true }, { mine: false, text: 'Merci' }] });
    expect(supportNews(s)).toEqual({ replies: 1, notices: 0 });
    s = on(s, readTalk(s, 'a')); expect(talks(s)[0]!.state).toBe('repondu');
    s = get(s, answer({ messages: [online('a', [reply('r', 'Merci beaucoup')])] }));
    expect(talks(s)[0]).toMatchObject({ state: 'repondu', lines: [{}, { text: 'Merci beaucoup' }] });
    // La même réponse deux fois ne change plus rien, et une réponse retirée par l'administrateur disparaît.
    expect(received(s, answer({ messages: [online('a', [reply('r', 'Merci beaucoup')])] }), HERE, ['a'])).toEqual([]);
    expect(talks(get(s, answer({ messages: [online('a')] })))[0]!.state).toBe('envoye');
  });
  it('écrire à nouveau : en attente, puis envoyé, sans être repris au serveur', () => {
    let s = get(on(emptyState(), [sent('a')]), answer({ messages: [online('a', [reply('r')])] }));
    s = on(s, [...readTalk(s, 'a'), { table: 'feedback_replies', id: 'n', set: { message_id: 'a', author: 'moi', text: 'Et sur Android ?', at: T(4) } }]);
    expect(talks(s)[0]!.state).toBe('attente');
    s = get(s, answer({ messages: [online('a', [reply('r')])] })); expect(talks(s)[0]!.lines).toHaveLength(3);
    s = get(s, answer({ messages: [online('a', [reply('r'), { id: 'n', author: 'moi', text: 'Et sur Android ?', at: T(4) }])] })); expect(talks(s)[0]!.state).toBe('envoye');
    expect(supportNews(s).replies).toBe(0);
  });
  it('échange supprimé par l’administrateur : la copie reste lisible avec un avis, jusqu’à ce que la personne la supprime', () => {
    let s = get(on(emptyState(), [sent('a')]), answer({ messages: [online('a', [reply('r')])] }));
    const gone = answer({ removed: [{ id: 'a', sent_at: T(2), kind: 'idee', part: 'Rappels', at: T(5) }] });
    s = get(s, gone); expect(supportNews(s)).toEqual({ replies: 0, notices: 1 }); expect(talks(s)[0]).toMatchObject({ removed: T(5), bare: false }); expect(talks(s)[0]!.lines.map((l) => l.text)).toEqual(['Texte a', s.feedback_replies.r!.text]);
    // Le serveur oublie l'avis avant la personne : sa copie reste.
    expect(received(s, answer({ account: true }), HERE, ['a'])).toEqual([]);
    // Une sauvegarde complète la garde aussi.
    expect(talks(on(emptyState(), restoreOps(emptyState(), readBackup('todomana', writeFull(s, {})), 'add')))[0]).toMatchObject({ removed: T(5), bare: false });
    s = on(s, readNotices(s)); expect(supportNews(s).notices).toBe(0); expect(received(s, gone, HERE, ['a'])).toEqual([]);
    s = on(s, [{ table: 'feedback', id: 'a', set: { cleared: true } }]); expect(talks(s)).toEqual([]); expect(received(s, gone, HERE, ['a'])).toEqual([]); expect(supportAsked(s, HERE).keys).toEqual([]);
    // Un appareil qui n'avait pas reçu l'échange ne montre que l'avis.
    expect(talks(get(emptyState(), gone))[0]).toMatchObject({ removed: T(5), bare: true, about: 'Amélioration  ·  Rappels' });
  });
  it('échange effacé après douze mois : sans avis, et seulement s’il a été demandé à ce serveur', () => {
    const s = on(emptyState(), [sent('vieux'), sent('essai', { server: 'autre' }), mine('attente'), sent('compte', { key: '' }), sent('parti-pendant')]), ids = (x: State) => Object.keys(x.feedback).sort();
    expect(supportAsked(s, HERE)).toEqual({ ids: ['vieux', 'parti-pendant', 'compte'], keys: ['cle-vieux', 'cle-parti-pendant'] });
    expect(ids(get(s, answer(), ['vieux', 'compte']))).toEqual(['attente', 'compte', 'essai', 'parti-pendant']);
    expect(ids(get(s, answer({ account: true }), ['vieux', 'compte']))).toEqual(['attente', 'essai', 'parti-pendant']);
  });
  it('avec un compte, un message écrit sur un autre appareil arrive ici avec sa réponse', () => {
    const s = get(emptyState(), answer({ account: true, messages: [online('b', [reply('r')])] }));
    expect(s.feedback.b).toMatchObject({ key: '', server: HERE, sent_at: T(2), device: 'Windows', message: 'Texte b' }); expect(supportNews(s).replies).toBe(1);
  });
  it('sauvegarde complète : les échanges reviennent avec leur clé, sans remplacer ni effacer ceux d’ici', () => {
    const s = get(on(emptyState(), [sent('a'), mine('attente'), sent('retire', { removed: T(3), cleared: true })]), answer({ messages: [online('a', [reply('r')])] })), b = readBackup('todomana', writeFull(s, {}));
    const back = on(emptyState(), restoreOps(emptyState(), b, 'add'));
    expect(Object.keys(back.feedback).sort()).toEqual(['a', 'attente']); expect(back.feedback.a).toEqual(s.feedback.a); expect(back.feedback_replies).toEqual(s.feedback_replies);
    const other = on(emptyState(), [sent('ici')]); expect(Object.keys(on(other, restoreOps(other, b, 'swap')).feedback).sort()).toEqual(['a', 'attente', 'ici']);
  });
});
