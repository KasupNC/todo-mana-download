/** Petits outils communs aux fonctions en ligne de Todo Mana. */
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.121.0';

const key = (many: string, one: string): string => {
  const all = Deno.env.get(many);
  return (all ? (JSON.parse(all) as Record<string, string>).default : undefined) ?? Deno.env.get(one)!;
};
const options = { auth: { persistSession: false, autoRefreshToken: false } };
/** La clé secrète du projet : connue des fonctions en ligne seulement. */
export const secretKey = (): string => key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
/** Accès complet à la base : ne jamais renvoyer ce client, ni ses erreurs, à l'application. */
export const admin = (): SupabaseClient => createClient(Deno.env.get('SUPABASE_URL')!, secretKey(), options);

/** Personne connectée, vérifiée auprès de Supabase, ou null. « code » : elle a relié un téléphone et n'a encore donné que son mot de passe, donc aucun droit sur son compte. */
export async function person(req: Request): Promise<{ id: string; email: string; code: boolean } | null> {
  const token = /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '')?.[1];
  if (!token) return null;
  const { data } = await createClient(Deno.env.get('SUPABASE_URL')!, key('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), options).auth.getUser(token);
  if (!data.user) return null;
  const { aal } = JSON.parse(atob(token.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as { aal?: string };
  return { id: data.user.id, email: data.user.email ?? '', code: aal !== 'aal2' && !!data.user.factors?.some((f) => f.status === 'verified') };
}

/** La base, avec les droits de la personne qui appelle, et pas un de plus. */
export const asPerson = (req: Request): SupabaseClient => createClient(Deno.env.get('SUPABASE_URL')!, key('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), { ...options, global: { headers: { authorization: req.headers.get('authorization') ?? '' } } });

export const json = (body: unknown, status = 200): Response => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
/** Laisse le site lire la réponse. Seulement le nôtre : ailleurs, le navigateur la cache. */
export const forSite = (r: Response): Response => { r.headers.set('access-control-allow-origin', 'https://todomana.kasup.nc'); r.headers.set('vary', 'origin'); return r; };
/** Refus que l'application sait expliquer : « code » est traduit dans src/coeur/cloud.ts. */
export const refuse = (code: string, status = 400): Response => json({ error: code }, status);

export async function config(db: SupabaseClient): Promise<Record<string, string>> {
  const { data, error } = await db.from('app_config').select('key,value');
  if (error) throw error;
  return Object.fromEntries(data.map((r) => [r.key, r.value]));
}

export async function hmac(secret: string, text: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
/** Compare sans révéler, par le temps de réponse, où se trouve la première différence. */
export function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
