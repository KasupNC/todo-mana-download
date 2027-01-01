/**
 * Envoie les e-mails du compte avec Resend : l'avertissement avant la suppression d'un compte oublié, celui d'une double authentification retirée, et les réponses du support aux messages écrits depuis le site.
 * Appelée par la base chaque heure, et dès qu'une réponse est écrite, avec un code qu'elle seule connaît. Un e-mail non parti est repris l'heure suivante, et la suppression recule d'autant.
 */
import { admin, config, json, refuse, same } from '../_shared/outils.ts';
import { post, write, type Mail } from '../_shared/courrier.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return refuse('methode', 405);
  try {
    const db = admin(), c = await config(db), ready = !!Deno.env.get('RESEND_API_KEY');
    if (!c.menage_token || !same(req.headers.get('x-menage') ?? '', c.menage_token)) return refuse('refus', 403);
    if (!ready || !c.mail_from) return refuse('courrier_ferme', 503);
    const { data, error } = await db.rpc('mails_take', { p_limit: 50 });
    if (error) throw error;
    let sent = 0, failed = 0;
    for (const m of data as Mail[]) {
      try {
        await post(c.mail_from, m.email, write(m), m.lang, m.kind === 'reponse' ? `reponse/${m.id}` : `${m.kind}/${m.user}/${Date.parse(m.about)}`);
        const done = m.kind === 'reponse' ? await db.rpc('reply_mailed', { p_id: m.id }) : await db.rpc('mail_sent', { p_user: m.user, p_kind: m.kind, p_about: m.about }); if (done.error) throw done.error;
        sent++;
      } catch (e) { failed++; console.error(m.kind, e); }
      await new Promise((ok) => setTimeout(ok, 250)); // Resend limite le nombre de demandes par seconde
    }
    return json({ ok: !failed, sent, failed });
  } catch (e) {
    console.error(e);
    return refuse('serveur', 500);
  }
});
