/** Chiffres officiels de Supabase, et visites du site, pour le programme d'administration. La base vérifie que c'est bien l'administrateur, avec le code de son téléphone. */
import { admin, asPerson, config, json, refuse } from '../_shared/outils.ts';
import { site } from '../_shared/site.ts';

const METERS = ['egress', 'storage_size', 'database_size', 'monthly_active_users', 'function_invocations'] as const;
interface Meter { attributes: { aggregation: string; summary: { quantity: number }; buckets: { quantity: number }[] } }
interface Definition { id: string; attributes: { unit: string; display_aggregation: string } }
interface Plan { attributes: { plan: { id: string; name: string }; billing_cycle: { start: string; end: string }; rates?: { meter: string; unit?: { base_units?: number }; included?: { quantity: number } | null }[] } }

/** Consommation officielle de l'organisation pendant le cycle en cours. Demande un jeton que le propriétaire crée dans Supabase, limité à la lecture de la facturation. */
async function supabase(): Promise<Response> {
  const token = Deno.env.get('JETON_USAGE_SUPABASE'), org = (await config(admin())).supabase_org;
  if (!token || !org) return json({ missing: 'jeton' });
  const get = async <T>(path: string): Promise<T> => {
    const res = await fetch((Deno.env.get('USAGE_API_URL') ?? 'https://api.supabase.com') + path, { headers: { authorization: `Bearer ${token}` } });
    if (!res.ok) throw Object.assign(new Error(`Supabase ${path} : ${res.status} ${(await res.text()).slice(0, 300)}`), { status: res.status });
    return (await res.json() as { data: T }).data;
  };
  try {
    const plan = await get<Plan>(`/v2/organizations/${org}/billing/subscription`), { start, end } = plan.attributes.billing_cycle, catalog = await get<Definition[]>('/v2/public/usage-meter-catalog');
    const now = new Date().toISOString(), window = new URLSearchParams({ start_at: start, end_at: now < end ? now : end });
    const meters = await Promise.all(METERS.map(async (id) => {
      const { summary, buckets, aggregation } = (await get<Meter>(`/v2/organizations/${org}/usage/meters/${id}?${window}`)).attributes, def = catalog.find((d) => d.id === id)?.attributes, big = def?.unit === 'gigabyte' ? 1e9 : 1, rate = plan.attributes.rates?.find((r) => r.meter === id && r.included);
      // Une taille additionnée heure par heure ne veut rien dire ici : on prend la dernière relevée.
      const value = aggregation === 'sum' && def?.display_aggregation === 'last' ? buckets.at(-1)?.quantity ?? 0 : summary.quantity;
      return [id, { value: value * big, included: rate?.included ? rate.included.quantity * (rate.unit?.base_units ?? 1) : null }];
    }));
    return json({ read_at: now, plan: plan.attributes.plan, cycle: { start, end }, meters: Object.fromEntries(meters) });
  } catch (e) {
    console.error(e); const { status = 0, message } = e as { status?: number; message: string };
    // Fin décembre 2026, Supabase n'a pas encore ouvert cette partie à tous les comptes : le jeton n'y est pour rien.
    return json({ missing: (status === 401 || status === 403) && !/not available yet/i.test(message) ? 'droit' : 'service' });
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return refuse('methode', 405);
  if (!req.headers.get('authorization')) return refuse('reserve', 403);
  try {
    const me = asPerson(req), { data, error } = await me.rpc('admin_me'), bad = !!error && (error.code === '42501' || /jwt/i.test(error.message));
    if (error && !bad) throw error;
    if (data !== 'oui') return refuse('reserve', 403);
    const ask = await req.json().catch(() => null) as { action?: string } | null;
    if (ask?.action === 'supabase') return await supabase();
    if (ask?.action === 'site') return json({ read_at: new Date().toISOString(), ...await site(admin()) });
    return refuse('demande');
  } catch (e) { console.error(e); return refuse('serveur', 500); }
});
