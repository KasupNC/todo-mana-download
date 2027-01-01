/** Essais avec un vrai Supabase sur ce poste (« npx supabase start » dans cloud/). Aucun compte réel n'est utilisé. */
import { createClient } from '@supabase/supabase-js';
import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { Transform } from 'node:stream';

export const env = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { cwd: 'cloud', encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
const options = { auth: { persistSession: false, autoRefreshToken: false } };
export const admin = createClient(env.API_URL, env.SECRET_KEY, options);
export const visitor = () => createClient(env.API_URL, env.PUBLISHABLE_KEY, options);
export const PASSWORD = 'mot-de-passe-d-essai';
export async function member(name = 'essai') {
  const c = visitor(), email = `${name}-${crypto.randomUUID().slice(0, 8)}@exemple.fr`, { data, error } = await c.auth.signUp({ email, password: PASSWORD });
  if (error) throw error;
  return { c, email, id: data.user.id, token: data.session.access_token };
}
/** Le code à six chiffres, comme le ferait l'application du téléphone. */
export function totp(secret, at = Date.now()) {
  const bits = [...secret.replace(/=+$/, '')].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join(''), key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const n = Buffer.alloc(8); n.writeBigUInt64BE(BigInt(Math.floor(at / 30000))); const h = crypto.createHmac('sha1', key).update(n).digest(), o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
/** Relie un téléphone au compte et rend son secret. */
export async function phone(c, name = 'Téléphone') {
  const { data, error } = await c.auth.mfa.enroll({ factorType: 'totp', friendlyName: name }); if (error) throw error;
  const v = await c.auth.mfa.challengeAndVerify({ factorId: data.id, code: totp(data.totp.secret) }); if (v.error) throw v.error;
  return { id: data.id, secret: data.totp.secret };
}
/** Ce que la personne a activé, sans passer par l'application : « Sauvegarde en ligne », et « Fonds d'écran et pièces jointes en ligne » sauf si « files » est faux. */
export const turnOn = (user, files = true) => sql(`insert into accounts (user_id, data_on_at, files_on_at) values ('${user}', now(), ${files ? 'now()' : 'null'}) on conflict (user_id) do update set data_on_at = now(), data_off_at = null, files_on_at = excluded.files_on_at, files_off_at = null`);
/** Éteint depuis « days » jours : toute la sauvegarde, ou seulement les fichiers. */
export const turnOff = (user, days = 0, only = 'data') => sql(`update accounts set files_on_at = null, files_off_at = now() - interval '${days} days'${only === 'data' ? `, data_on_at = null, data_off_at = now() - interval '${days} days'` : ''} where user_id = '${user}'`);
/** Une clé comme celles que l'administrateur donne. Rend la clé. */
export async function newKey(more = {}) { const { data, error } = await admin.rpc('create_license', more); if (error) throw error; return data; }
/** Inscriptions et activations ouvertes, réglages du départ. Les limites de création de compte repartent à zéro : ici, tout vient du même appareil. */
export const opening = (more = {}) => { sql("delete from prive.account_tries; delete from app_config where key in ('places', 'paused_at'); update storage.buckets set file_size_limit = 1048576 where id = 'fichiers'"); return admin.from('app_config').upsert(Object.entries({ signup_open: 'true', data_open: 'true', files_open: 'true', allow_test: 'true', space: '5242880', file_max: '1048576', text_max: '5242880', devices_max: '2', files_total_max: '838860800', ...more }).map(([key, value]) => ({ key, value }))); };
/** Commande SQL directe, pour ce que l'application n'a pas le droit de faire : avancer une date, lire une table interne. */
export const sql = (q) => execFileSync('docker', ['exec', '-i', 'supabase_db_todo-mana', 'psql', '-U', 'postgres', '-d', 'postgres', '-Atqc', q], { encoding: 'utf8' }).trim();
/**
 * Les fonctions en ligne, lancées avec Deno (variable DENO), derrière une adresse unique qui renvoie le reste à Supabase.
 * « npx supabase functions serve » ferait de même, mais il lui faut un accès direct à registry.npmjs.org.
 */
export const GATE = 54398;
export async function functions(more = {}) {
  const line = { ms: 0, cut: 0, pieces: 0, late: null }, names = ['menage', 'administration', 'support', 'courrier', 'compte'], logs = [];
  const run = names.map((n, i) => {
    const p = spawn(process.env.DENO ?? 'deno', ['run', '-A', '--quiet', path.resolve('cloud/supabase/functions', n, 'index.ts')], { env: { ...process.env, DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${GATE + 10 + i}`, SUPABASE_URL: `http://127.0.0.1:${GATE}`, SUPABASE_SECRET_KEYS: JSON.stringify({ default: env.SECRET_KEY }), SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: env.PUBLISHABLE_KEY }), NO_PROXY: '127.0.0.1', ...more } });
    p.on('error', (e) => logs.push(`${n}: ${e.message}`));
    for (const o of [p.stdout, p.stderr]) o.on('data', (d) => logs.push(`${n}: ${d}`));
    return p;
  });
  const api = new URL(env.API_URL);
  const gate = http.createServer((q, r) => {
    const f = /^\/functions\/v1\/([\w-]+)/.exec(q.url), at = f ? { host: '127.0.0.1', port: GATE + 10 + names.indexOf(f[1]) } : { host: api.hostname, port: api.port };
    const up = http.request({ ...at, path: q.url, method: q.method, headers: { ...q.headers, 'x-forwarded-for': '203.0.113.7' } }, (a) => { r.writeHead(a.statusCode, a.headers); a.pipe(r); });
    up.on('error', () => { if (!r.headersSent) r.writeHead(503); r.end(); });
    // Une seule demande en retard : { url, ms }.
    if (line.late && q.url.includes(line.late.url)) { setTimeout(() => q.pipe(up), line.late.ms); return; }
    if (q.method !== 'PATCH' || !line.ms && !line.cut) { if (q.method === 'PATCH') line.pieces++; q.pipe(up); return; }
    // Connexion lente, ou coupée au bout de « cut » octets.
    let n = 0; line.pieces++; q.on('error', () => up.destroy());
    q.pipe(new Transform({ transform(d, _e, ok) { n += d.length; if (line.cut && n > line.cut) { line.cut = 0; q.destroy(); up.destroy(); return; } setTimeout(ok, line.ms, null, d); } })).pipe(up);
  });
  await new Promise((ok) => gate.listen(GATE, '127.0.0.1', ok));
  const open = (port) => new Promise((ok) => { const c = net.connect(port, '127.0.0.1', () => { c.destroy(); ok(true); }); c.on('error', () => ok(false)); });
  for (let i = 0; i < names.length; i++) { let n = 0; while (!(await open(GATE + 10 + i))) { if (n++ > 200) { run.forEach((p) => p.kill()); gate.close(); throw new Error('Fonctions absentes (Deno est-il dans la variable DENO ?) : ' + logs.join('')); } await new Promise((r) => setTimeout(r, 100)); } }
  return { logs, line, close: async () => { /* Attendre leur fin : leurs portes resservent aussitôt dans certains essais. */ await Promise.all(run.map((p) => p.exitCode !== null || p.signalCode ? null : new Promise((ok) => { p.once('exit', ok); p.kill(); }))); gate.closeAllConnections(); await new Promise((ok) => gate.close(ok)); } };
}
export const call = (name, body, headers = {}) => fetch(`http://127.0.0.1:${GATE}/functions/v1/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: env.PUBLISHABLE_KEY, ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
