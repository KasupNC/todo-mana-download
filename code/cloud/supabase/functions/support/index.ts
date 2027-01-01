/**
 * Support technique, avec ou sans compte, depuis les applications et le site : envoyer un message, lire les réponses, écrire à nouveau, retirer l'avis d'un message supprimé.
 * Envoyer et écrire à nouveau demandent un captcha aux versions qui savent y répondre, voir _shared/captcha.ts.
 * Chaque message a sa clé, gardée par l'appareil. La base n'en connaît que l'empreinte. Personne ne peut supprimer un message par ici.
 */
import { email, messageOf, senderOf, text } from '../_shared/messages.ts';
import { human } from '../_shared/captcha.ts';
import { admin, forSite, json, person, refuse } from '../_shared/outils.ts';
import { isLang } from '../_shared/courrier.ts';

const KEYS = 200;
const isKey = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{32,100}$/.test(v);
const print = async (key: string): Promise<string> => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)))].map((b) => b.toString(16).padStart(2, '0')).join('');

Deno.serve(async (req) => forSite(req.method === 'OPTIONS' ? new Response(null, { status: 204, headers: { 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' } }) : await answer(req)));

async function answer(req: Request): Promise<Response> {
  if (req.method !== 'POST') return refuse('methode', 405);
  const b = await req.json().catch(() => null) as Record<string, unknown> | null, action = b?.action, id = text(b?.id, 200);
  if (!b || typeof action !== 'string') return refuse('demande');
  try {
    const db = admin(), who = req.headers.has('authorization') ? await person(req) : null;
    // Sans le code de son téléphone, elle écrit comme sans compte : avoir perdu son téléphone ne doit pas empêcher de demander de l'aide.
    const user = who && !who.code ? who.id : null;
    if (action === 'lire') {
      const keys = await Promise.all((Array.isArray(b.keys) ? b.keys : []).filter(isKey).slice(0, KEYS).map(print));
      const { data, error } = await db.rpc('support_read', { p_keys: keys, p_user: user });
      if (error) throw error;
      return json({ account: !!user, ...data });
    }
    if (!id || !(isKey(b.key) || user && action !== 'envoyer')) return refuse('demande');
    const keys = isKey(b.key) ? [await print(b.key)] : [];
    if (action === 'envoyer') {
      const m = messageOf(b); if (!m.message) return refuse('message');
      const no = await human(db, b.captcha); if (no) return no;
      const { data, error } = await db.rpc('support_send', { p: { ...m, id, lang: isLang(b.lang) ? b.lang : 'fr', user_id: user, key_hash: keys[0], sender: await senderOf(req) } });
      if (error) throw error;
      if (data === 'trop') return refuse('trop', 429);
      if (data === 'avis' && !(await email(m))) await db.from('feedback').update({ emailed_at: null }).eq('id', id);
      return json({ ok: true }); // « deja » aussi : la réponse s'était perdue
    }
    if (action === 'repondre') {
      const reply = text(b.reply, 200), words = text(b.text, 4000); if (!reply || !words) return refuse('message');
      const no = await human(db, b.captcha); if (no) return no;
      const { data, error } = await db.rpc('support_follow', { p_id: id, p_keys: keys, p_user: user, p_reply: reply, p_text: words, p_sender: await senderOf(req) });
      if (error) throw error;
      return data === 'ok' ? json({ ok: true }) : data === 'trop' ? refuse('trop', 429) : refuse('absent', 404);
    }
    if (action === 'retirer_avis') {
      const { error } = await db.rpc('support_dismiss', { p_id: id, p_keys: keys, p_user: user });
      if (error) throw error;
      return json({ ok: true });
    }
    return refuse('demande');
  } catch (e) { console.error(e); return refuse('serveur', 500); }
}
