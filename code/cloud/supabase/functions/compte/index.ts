/**
 * Créer un compte, ou demander un code pour un nouveau mot de passe. Ces deux demandes se font sans être connecté et envoient un e-mail :
 * elles passent par ici plutôt que directement par Supabase, pour demander un captcha, compter les demandes et écrire dans la langue de la personne.
 * La création directe est fermée dans Supabase (« Allow new users to sign up »). Le mot de passe passe par cette fonction sans y être gardé ni écrit dans un journal.
 */
import { guarded, human } from '../_shared/captcha.ts';
import { access, isLang, post } from '../_shared/courrier.ts';
import { senderOf, text } from '../_shared/messages.ts';
import { admin, config, json, refuse } from '../_shared/outils.ts';

const CONFIRMED = { fr: 'https://todomana.kasup.nc/compte-confirme', en: 'https://todomana.kasup.nc/en/account-confirmed', es: 'https://todomana.kasup.nc/es/cuenta-confirmada' };

Deno.serve(async (req) => {
  if (req.method !== 'POST') return refuse('methode', 405);
  const b = await req.json().catch(() => null) as Record<string, unknown> | null, email = text(b?.email, 255).toLowerCase(), lang = isLang(b?.lang) ? b.lang : 'fr';
  if (!b || (b.action !== 'creer' && b.action !== 'oublie')) return refuse('demande');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return refuse('email_address_invalid');
  try {
    const db = admin(), c = await config(db);
    // Sans captcha, ces demandes seraient ouvertes aux robots : accepté seulement sur un projet réservé aux essais.
    if (!guarded() && c.allow_test !== 'true') return refuse('serveur', 503);
    const mail = !!Deno.env.get('RESEND_API_KEY') && !!c.mail_from;
    if (b.action === 'creer') {
      const password = typeof b.password === 'string' ? b.password : '';
      if (password.length < 8 || password.length > 72) return refuse('weak_password');
      if (c.paused_at) return refuse('pause', 403);
      if (c.signup_open !== 'true') return refuse('signup_disabled', 403);
      // Sans e-mail possible, l'adresse ne se vérifie pas : accepté seulement sur un projet réservé aux essais.
      if (!mail && c.allow_test !== 'true') return refuse('courrier_ferme', 403);
      const no = await human(db, b.captcha ?? ''); if (no) return no;
      const may = await allowed(db, req, email, 'creer'); if (may !== 'ok') return refuse(may === 'suspendu' ? may : 'trop', may === 'suspendu' ? 403 : 429);
      if (!mail) {
        const { error } = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { lang } });
        return error ? refuse(codeOf(error), 400) : json({ ok: true, confirm: false });
      }
      // Une adresse jamais confirmée peut recommencer : le dernier mot de passe choisi compte, pas celui de quelqu'un qui l'aurait inscrite avant.
      const link = () => db.auth.admin.generateLink({ type: 'signup', email, password, options: { data: { lang }, redirectTo: CONFIRMED[lang] } });
      const first = await link(); if (first.error) return refuse(codeOf(first.error), 400); // une adresse déjà confirmée s'arrête ici
      // Supabase garde l'ancien mot de passe d'un compte pas encore confirmé. Le changer annule le lien : on en refait un.
      const own = await db.auth.admin.updateUserById(first.data.user.id, { password }); if (own.error) return refuse(codeOf(own.error), 400);
      const { data, error } = await link(); if (error) return refuse(codeOf(error), 400);
      await post(c.mail_from, email, access('lien', data.properties.action_link, lang), lang, `lien/${data.properties.hashed_token}`);
      return json({ ok: true, confirm: true });
    }
    if (!mail) return refuse('courrier_ferme', 403);
    const no = await human(db, b.captcha ?? ''); if (no) return no;
    const may = await allowed(db, req, email, 'oublie'); if (may === 'trop') return refuse('trop', 429);
    // Cette boîte a déjà reçu ses codes : quelqu'un d'autre les a peut-être demandés. Rien de plus ne part, et le dernier code reçu reste bon.
    if (may !== 'ok') return json({ ok: true });
    const { data, error } = await db.auth.admin.generateLink({ type: 'recovery', email });
    // Sans compte à cette adresse, la réponse est la même.
    if (!error) await post(c.mail_from, email, access('code', data.properties.email_otp, lang), lang, `code/${data.properties.hashed_token}`);
    else if (error.code !== 'user_not_found') throw error;
    return json({ ok: true });
  } catch (e) { console.error(e); return refuse('serveur', 500); }
});
async function allowed(db: ReturnType<typeof admin>, req: Request, email: string, what: 'creer' | 'oublie'): Promise<string> {
  const { data, error } = await db.rpc('account_try', { p_sender: await senderOf(req), p_email: email, p_what: what });
  if (error) throw error;
  return data as string;
}
const codeOf = (e: { code?: string }): string => (e.code === 'email_exists' ? 'user_already_exists' : e.code ?? 'serveur');
