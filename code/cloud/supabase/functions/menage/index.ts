/**
 * Efface les fichiers en ligne éteints depuis trente jours, et ceux des comptes supprimés. Garde aussi les visites du site, que Cloudflare oublie après trente jours.
 * Appelée chaque nuit par la base, avec un code qu'elle seule connaît.
 */
import { admin, config, json, refuse, same } from '../_shared/outils.ts';
import { site } from '../_shared/site.ts';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.121.0';

/** Supabase accepte mille fichiers par demande. Ce qui dépasse sera effacé la nuit suivante. */
const PAGE = 1000, ROUNDS = 20;

async function erase(db: SupabaseClient): Promise<number> {
  let done = 0;
  for (let i = 0; i < ROUNDS; i++) {
    const { data, error } = await db.rpc('erasable_files', { p_limit: PAGE });
    if (error) throw error;
    const names = data as string[];
    if (!names.length) {
      // Plus rien à effacer : l'administration montre cette heure, voir admin_health().
      const saved = await db.from('app_config').upsert({ key: 'menage_ok_at', value: new Date().toISOString() }); if (saved.error) throw saved.error;
      break;
    }
    const out = await db.storage.from('fichiers').remove(names);
    if (out.error) throw out.error;
    done += out.data.length;
    if (!out.data.length) break;
  }
  return done;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return refuse('methode', 405);
  try {
    const db = admin(), token = (await config(db)).menage_token;
    if (!token || !same(req.headers.get('x-menage') ?? '', token)) return refuse('refus', 403);
    // L'un ne doit pas empêcher l'autre.
    const [files, visits] = await Promise.allSettled([erase(db), site(db)]);
    if (visits.status === 'rejected') console.error(visits.reason);
    if (files.status === 'rejected') throw files.reason;
    console.log(`${files.value} fichiers effacés`);
    return json({ ok: true, done: files.value });
  } catch (e) {
    console.error(e);
    return refuse('serveur', 500); // nouvelle tentative la nuit suivante
  }
});
