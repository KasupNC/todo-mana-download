/**
 * Captcha des messages au Support technique, avec Turnstile de Cloudflare. L'application montre la page cloud/verification/index.html, puis envoie le jeton obtenu.
 * Sans les secrets TURNSTILE_SITE et TURNSTILE_SECRET, rien n'est demandé.
 */
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.121.0';
import { config, json, refuse } from './outils.ts';

/** Le mot et le site attendus dans le jeton : un jeton fait pour autre chose est refusé. */
const ACTION = 'support', HOST = 'todomana.kasup.nc';
/** Vrai si le captcha peut être demandé : ses deux secrets sont là. */
export const guarded = (): boolean => !!Deno.env.get('TURNSTILE_SITE')?.trim() && !!Deno.env.get('TURNSTILE_SECRET')?.trim();
/**
 * Null si la demande peut passer, sinon la réponse à rendre. « captcha » absent : une version d'avant, acceptée tant que « captcha » ne vaut pas « toujours »
 * dans app_config ; vide, ou autre chose qu'un texte : la version sait répondre, on lui donne la clé publique ; rempli : un jeton, vérifié une seule fois par Cloudflare.
 */
export async function human(db: SupabaseClient, captcha: unknown): Promise<Response | null> {
  const site = Deno.env.get('TURNSTILE_SITE')?.trim(), secret = Deno.env.get('TURNSTILE_SECRET')?.trim();
  if (!site || !secret) return null;
  const wanted = () => json({ error: 'captcha', site }, 403);
  if (captcha === undefined) return (await config(db)).captcha === 'toujours' ? wanted() : null;
  if (typeof captcha !== 'string' || !captcha || captcha.length > 2048) return wanted();
  try {
    const res = await fetch(Deno.env.get('TURNSTILE_URL') ?? 'https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ secret, response: captcha }), signal: AbortSignal.timeout(10_000) });
    const r = await res.json() as { success?: boolean; action?: string; hostname?: string; 'error-codes'?: string[] };
    if (r.success && r.action === ACTION && r.hostname === HOST) return null;
    console.error('Turnstile', res.status, r.action ?? '', r.hostname ?? '', (r['error-codes'] ?? []).join(' '));
    // Un secret mal collé : recommencer le captcha n'y changerait rien, le message attend comme pendant une panne.
    return r['error-codes']?.some((c) => c.endsWith('-input-secret')) ? refuse('serveur', 503) : wanted();
  } catch (e) { console.error('Turnstile', e); return refuse('serveur', 503); } // Cloudflare ne répond pas : le message attend sur l'appareil et repartira
}
