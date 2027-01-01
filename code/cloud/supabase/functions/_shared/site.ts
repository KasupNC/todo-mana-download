/**
 * Visites de todomana.kasup.nc, déjà comptées par Cloudflare : sans script ni cookie sur le site. Seulement des totaux par jour de Nouméa, gardés dans la base
 * parce que Cloudflare les oublie après trente jours. Rien n'est lu avant le jour « site_since » de app_config, annoncé par la page Confidentialité du site.
 */
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.121.0';
import { config } from './outils.ts';

const DAY = 86400_000, HOUR = 3600_000, NOUMEA = 11 * HOUR, WINDOW = 30, TOP = 30, REST = 'autres';
/**
 * La liste des champs est fixe : ne jamais y ajouter « clientIP », « userAgent » ni un autre champ qui décrit une personne.
 * Une demande par jour : sur trente jours d'un coup, Cloudflare répond avec un échantillon, et les chiffres sont faux.
 * /verification/ est ouverte par l'application. Une redirection de http vers https et une adresse absente ne sont pas des pages ouvertes.
 */
const WHERE = 'datetime_geq: $from, datetime_lt: $to, clientRequestHttpHost: "todomana.kasup.nc", requestSource: "eyeball", verifiedBotCategory: "", clientRequestPath_notlike: "/verification%"';
const QUERY = `query ($zone: string!, $from: Time!, $to: Time!) { viewer { zones(filter: { zoneTag: $zone }) {
  pages: httpRequestsAdaptiveGroups(limit: 10000, filter: { ${WHERE}, clientRequestHttpMethodName: "GET", edgeResponseStatus_in: [200, 304], edgeResponseContentTypeName: "html" }) { count sum { visits } avg { sampleInterval } dimensions { clientCountryName clientRequestPath } }
  clicks: httpRequestsAdaptiveGroups(limit: 1000, filter: { ${WHERE}, clientRequestHttpMethodName: "GET", clientRequestPath_in: ["/telecharger", "/telecharger-android"], edgeResponseStatus: 302 }) { count avg { sampleInterval } dimensions { clientCountryName } }
  failures: httpRequestsAdaptiveGroups(limit: 1, filter: { ${WHERE}, edgeResponseStatus_geq: 500 }) { count avg { sampleInterval } }
} } }`;
interface Group { count: number; sum?: { visits: number }; avg: { sampleInterval: number }; dimensions?: { clientCountryName?: string; clientRequestPath?: string } }
interface Zone { pages: Group[]; clicks: Group[]; failures: Group[] }
export interface SiteDay { day: string; at: string; visits: number; views: number; clicks: number; failures: number; countries: Record<string, [number, number]>; pages: Record<string, number>; estimated: boolean }
export interface Site { missing: null | 'jeton' | 'droit' | 'service'; since: string | null; days: SiteDay[] }

const dayOf = (ms: number): string => new Date(ms + NOUMEA).toISOString().slice(0, 10);
const startOf = (day: string): number => Date.parse(day + 'T00:00:00Z') - NOUMEA;
/** Additionne par nom, garde les plus grands et réunit le reste. */
function top(rows: [name: string, a: number, b: number][]): [string, [number, number]][] {
  const all = new Map<string, [number, number]>(), add = (name: string, a: number, b: number) => { const o = all.get(name); all.set(name, [a + (o?.[0] ?? 0), b + (o?.[1] ?? 0)]); };
  for (const [name, a, b] of rows) add(name, a, b);
  const sorted = [...all].sort((x, y) => y[1][0] + y[1][1] - x[1][0] - x[1][1] || (x[0] < y[0] ? -1 : 1));
  all.clear(); for (const [i, [name, [a, b]]] of sorted.entries()) add(i < TOP ? name : REST, a, b);
  return [...all];
}

async function read(day: string, zone: string, token: string): Promise<SiteDay> {
  const at = Date.now(), from = startOf(day), res = await fetch(Deno.env.get('CLOUDFLARE_API_URL') ?? 'https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({ query: QUERY, variables: { zone, from: new Date(from).toISOString(), to: new Date(Math.min(from + DAY, at)).toISOString() } }),
  });
  const said = await res.text(), out = (() => { try { return JSON.parse(said) as { data?: { viewer?: { zones?: Zone[] } } | null; errors?: unknown[] | null }; } catch { return null; } })(), z = out?.data?.viewer?.zones?.[0];
  // Cloudflare refuse parfois avec un état 200 ou 400 et une phrase : jeton faux, expiré, ou sans droit sur cette zone.
  if (!res.ok || out?.errors?.length || !z) throw Object.assign(new Error(`Cloudflare ${day} : ${res.status} ${said.slice(0, 300)}`), { denied: res.status === 401 || res.status === 403 || res.ok && !!out && !out.errors?.length || /authenti|authoriz|zone not found|permission|invalid request headers/i.test(said) });
  const sum = (l: Group[], f: (g: Group) => number) => l.reduce((n, g) => n + f(g), 0), visits = (g: Group) => g.sum?.visits ?? 0, country = (g: Group) => g.dimensions?.clientCountryName || 'XX';
  return {
    day, at: new Date(at).toISOString(), visits: sum(z.pages, visits), views: sum(z.pages, (g) => g.count), clicks: sum(z.clicks, (g) => g.count), failures: sum(z.failures, (g) => g.count),
    countries: Object.fromEntries(top([...z.pages.map((g) => [country(g), visits(g), 0] as [string, number, number]), ...z.clicks.map((g) => [country(g), 0, g.count] as [string, number, number])]).filter(([, [a, b]]) => a + b)),
    pages: Object.fromEntries(top(z.pages.map((g) => [(g.dimensions?.clientRequestPath ?? '').slice(0, 100), g.count, 0])).map(([name, [n]]) => [name, n])),
    estimated: [...z.pages, ...z.clicks, ...z.failures].some((g) => g.avg.sampleInterval > 1),
  };
}

/** Lit ce qui manque, l'enregistre, puis rend les jours connus. Un refus de Cloudflare est nommé dans « missing », sans cacher les anciens jours. */
export async function site(db: SupabaseClient): Promise<Site> {
  const stored = async (days: SiteDay[] = []): Promise<{ since: string | null; days: SiteDay[] }> => { const { data, error } = await db.rpc('stat_site', { p_days: days }); if (error) throw error; return data; };
  // Un jeton collé sur deux lignes ferait échouer fetch(), dont l'erreur écrit le jeton entier dans le journal.
  const token = Deno.env.get('CLOUDFLARE_STATISTIQUES')?.replace(/\s+/g, ''), zone = (await config(db)).cloudflare_zone, known = await stored();
  if (!token || !zone) return { missing: 'jeton', ...known };
  if (!known.since) return { missing: null, ...known };
  // Un jour est fini quand il a été lu plus d'une heure après minuit : Cloudflare compte avec un peu de retard. Aujourd'hui est donc toujours relu.
  const now = Date.now(), seen = new Map(known.days.map((d) => [d.day, Date.parse(d.at)])), wanted = Array.from({ length: WINDOW }, (_, i) => dayOf(now - i * DAY)).filter((d) => d >= known.since! && !(seen.get(d)! >= startOf(d) + DAY + HOUR));
  const fresh: SiteDay[] = []; let missing: Site['missing'] = null;
  for (let i = 0; i < wanted.length && !missing; i += 5) for (const r of await Promise.allSettled(wanted.slice(i, i + 5).map((d) => read(d, zone, token)))) {
    if (r.status === 'fulfilled') fresh.push(r.value);
    else { console.error(r.reason); missing = (r.reason as { denied?: boolean }).denied ? 'droit' : missing ?? 'service'; }
  }
  return { missing, ...(fresh.length ? await stored(fresh) : known) };
}
