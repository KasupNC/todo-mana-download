/** « Statistiques » de l'administration : relevés de GitHub, visites du site lues dans un faux Cloudflare, et santé du serveur. */
import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { admin, call, functions, member, phone, sql, visitor } from './outils.mjs';

const rpc = async (c, name, args) => { const { data, error } = await c.rpc(name, args); if (error) throw Object.assign(new Error(`${name} : ${error.message}`), { code: error.code, word: error.message }); return data; };
const DAY = 86400000, day = (n = 0) => new Date(Date.now() + 11 * 3600000 - n * DAY).toISOString().slice(0, 10), midnight = (d) => new Date(Date.parse(d + 'T00:00:00Z') - 11 * 3600000).toISOString();
const set = (key, value) => sql(value === null ? `delete from app_config where key = '${key}'` : `insert into app_config values ('${key}', '${value}') on conflict (key) do update set value = excluded.value`);
const logs = () => sql('select count(*) from prive.admin_log'), keys = ['site_since', 'cloudflare_zone', 'menage_ok_at', 'functions_url'];

let boss;
before(async () => {
  sql(`delete from administrateur; delete from activation; delete from prive.admin_log; delete from prive.stat_days; delete from feedback; delete from app_config where key in ('${keys.join("','")}')`); boss = await member('patron'); await phone(boss.c); await rpc(boss.c, 'admin_code');
  assert.equal(await rpc(boss.c, 'admin_claim', { p_code: sql('select code from activation') }), null);
});
after(() => { sql(`delete from administrateur; delete from prive.stat_days; delete from app_config where key in ('${keys.join("','")}')`); });

test('réservé : ni un autre compte, ni l’administrateur par la fonction du serveur', async () => {
  const other = await member(); await phone(other.c); const n = { p_windows: 1, p_android: 1, p_updates: 1, p_checks: 1 };
  for (const c of [visitor(), other.c]) { await assert.rejects(rpc(c, 'admin_health'), { code: '42501' }); await assert.rejects(rpc(c, 'admin_stats_github', n), { code: '42501' }); }
  for (const c of [visitor(), other.c, boss.c]) await assert.rejects(rpc(c, 'stat_site', { p_days: [] }), { code: '42501' }); assert.equal(sql('select count(*) from prive.stat_days'), '0');
});

test('GitHub : un relevé par jour, le dernier reste, du plus ancien au plus récent', async () => {
  const save = (...n) => rpc(boss.c, 'admin_stats_github', Object.fromEntries(['p_windows', 'p_android', 'p_updates', 'p_checks'].map((k, i) => [k, n[i]]))), before = logs();
  sql(`insert into prive.stat_days (kind, day, data) values ('github', '${day(3)}', '{"windows": 5, "android": 0, "updates": 2, "checks": 9}'), ('github', '${day(400)}', '{"windows": 1}')`);
  await save(10, 0, 3, 40); const all = await save(12, 0, 4, 1e9); assert.deepEqual(all.map(({ at, ...d }) => (assert.ok(Date.parse(at) > Date.now() - 60000), d)), [{ day: day(3), windows: 5, android: 0, updates: 2, checks: 9 }, { day: day(), windows: 12, android: 0, updates: 4, checks: 1e9 }]);
  for (const bad of [[-1, 0, 0, 0], [0, 0, 0, 1e9 + 1], [0, null, 0, 0]]) await assert.rejects(save(...bad), { code: '23514' }); assert.equal(sql("select data ->> 'windows' from prive.stat_days where kind = 'github' order by day desc limit 1"), '12'); assert.equal(logs(), before, 'rien dans le journal');
});

test('site : un jour à la fois, jamais avant l’annonce, et les anciens jours restent quand Cloudflare refuse', async () => {
  const asked = [], g = (country, path, count, visits, sampleInterval = 1) => ({ count, sum: { visits }, avg: { sampleInterval }, dimensions: { clientCountryName: country, clientRequestPath: path } });
  const normal = () => ({ pages: [g('NC', '/', 10, 4), g('FR', '/', 3, 2), g('NC', '/projet', 2, 0), g('US', '/projet', 1, 0)], clicks: [g('NC', undefined, 2, 0), g('WF', undefined, 1, 0)], failures: [{ count: 3, avg: { sampleInterval: 1 } }] });
  let zone = normal, answer = () => null;
  const cloudflare = http.createServer((q, r) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => { const a = JSON.parse(b), own = answer(a.variables); asked.push({ ...a, auth: q.headers.authorization }); r.writeHead(own?.[0] ?? 200, { 'content-type': 'application/json' }); r.end(JSON.stringify(own?.[1] ?? { data: { viewer: { zones: [zone()] } }, errors: null })); }); }); await new Promise((ok) => cloudflare.listen(54395, '127.0.0.1', ok));
  const url = { CLOUDFLARE_API_URL: 'http://127.0.0.1:54395' }, bearer = async (c) => ({ authorization: `Bearer ${(await c.auth.getSession()).data.session.access_token}` }), go = async (c = boss.c) => { asked.length = 0; const r = await call('administration', { action: 'site' }, c ? await bearer(c) : {}); return [r.status, await r.json()]; }, days = () => asked.map((a) => a.variables.from).sort();
  try {
    const bare = await functions(url); try { set('cloudflare_zone', 'zone-1'); set('site_since', day(2)); const [status, s] = await go(); assert.ok(Date.parse(s.read_at)); delete s.read_at; assert.deepEqual([status, s, asked.length], [200, { missing: 'jeton', since: day(2), days: [] }, 0]); } finally { await bare.close(); }
    const online = await functions({ ...url, CLOUDFLARE_STATISTIQUES: ' jeton-\nessai\n' });
    try {
      assert.deepEqual(await go(null), [403, { error: 'reserve' }]); const other = await member(); assert.deepEqual(await go(other.c), [403, { error: 'reserve' }]); set('cloudflare_zone', null); assert.equal((await go())[1].missing, 'jeton'); set('cloudflare_zone', 'zone-1');
      // Sans date, une date mal écrite ou future : rien n'est lu.
      for (const [value, since] of [[null, null], ['bientôt', null], [day(-1), day(-1)]]) { set('site_since', value); const [, s] = await go(); assert.deepEqual([s.missing, s.since, s.days, asked.length], [null, since, [], 0], String(value)); }

      set('site_since', day(2)); let [, s] = await go(); assert.deepEqual([s.missing, s.since, s.days.map((d) => d.day)], [null, day(2), [day(2), day(1), day()]]); assert.deepEqual(days(), [2, 1, 0].map((n) => midnight(day(n))));
      for (const a of asked) { assert.equal(a.auth, 'Bearer jeton-essai'); assert.equal(a.variables.zone, 'zone-1'); assert.ok(Date.parse(a.variables.to) - Date.parse(a.variables.from) <= DAY); assert.ok(Date.parse(a.variables.to) <= Date.now()); assert.doesNotMatch(a.query, /clientIP|userAgent|referer/i); assert.ok(a.query.includes('clientRequestPath_in: ["/telecharger", "/telecharger-android"]'), 'les deux boutons du site'); }
      const { at, ...d } = s.days[0]; assert.ok(Date.parse(at) > Date.now() - 60000); assert.deepEqual(d, { day: day(2), visits: 6, views: 16, clicks: 3, failures: 3, countries: { NC: [4, 2], FR: [2, 0], WF: [0, 1] }, pages: { '/': 13, '/projet': 3 }, estimated: false });
      // Ensuite, seulement aujourd'hui. Hier est relu s'il avait été lu avant la fin du jour, ou trop tôt après minuit.
      await go(); const early = Date.now() < Date.parse(midnight(day())) + 3600000; assert.deepEqual(days(), (early ? [1, 0] : [0]).map((n) => midnight(day(n)))); sql(`update prive.stat_days set at = '${new Date(Date.parse(midnight(day(1))) + 3600000 * 0.5).toISOString()}' where day = '${day(2)}' and kind = 'site'`); await go(); assert.ok(days().includes(midnight(day(2)))); 

      // Trente jours au plus, trente pays et trente pages au plus, et un échantillon signalé.
      zone = () => ({ pages: Array.from({ length: 35 }, (_, i) => g('P' + i, '/p' + i, 100 - i, 50 - i, i ? 1 : 1.4)), clicks: [], failures: [] }); set('site_since', day(60)); [, s] = await go(); assert.equal(asked.length, 30 - (early ? 1 : 2)); assert.equal(days()[0], midnight(day(29))); assert.equal(s.days.length, 30);
      const last = s.days.at(-1); assert.equal(last.estimated, true); assert.deepEqual([Object.keys(last.countries).length, Object.keys(last.pages).length], [31, 31]); assert.deepEqual([last.countries.autres, last.pages.autres], [[20 + 19 + 18 + 17 + 16, 0], 70 + 69 + 68 + 67 + 66]); assert.equal(last.views, Object.values(last.pages).reduce((a, b) => a + b)); assert.equal(s.days.find((x) => x.day === day(2)).views, 16, 'un jour fini ne change plus');

      // Refus ou panne : nommés, et les anciens jours restent.
      zone = normal; for (const [own, missing] of [[[403, { success: false, errors: [{ code: 10000, message: 'Authentication error' }] }], 'droit'], [[400, { errors: [{ code: 6003, message: 'Invalid request headers' }] }], 'droit'], [[200, { data: null, errors: [{ message: 'not authorized for that account' }] }], 'droit'], [[200, { data: null, errors: [{ message: 'Zone not found' }] }], 'droit'], [[200, { data: { viewer: { zones: [] } }, errors: null }], 'droit'], [[200, { data: null, errors: [{ message: 'internal server error' }] }], 'service'], [[502, 'panne'], 'service'], [[429, { errors: [{ message: 'limit reached' }] }], 'service']]) { answer = () => own; [, s] = await go(); assert.deepEqual([s.missing, s.days.length, s.days.at(-1).views], [missing, 30, last.views], JSON.stringify(own)); }
      // Un seul jour refusé : les autres sont gardés.
      sql(`delete from prive.stat_days where kind = 'site' and day in ('${day(3)}', '${day(4)}')`); answer = (v) => (v.from === midnight(day(3)) ? [502, 'panne'] : null); [, s] = await go(); assert.deepEqual([s.missing, s.days.length, s.days.at(-1).views, s.days.some((x) => x.day === day(4))], ['service', 29, 16, true]);

      // La nuit, le ménage lit aussi le site. Une panne de Cloudflare ne l'arrête pas.
      sql("delete from prive.stat_days where kind = 'site'"); const night = { 'x-menage': sql("select value from app_config where key = 'menage_token'") }; for (const down of [() => [502, 'panne'], () => null]) { answer = down; set('menage_ok_at', null); assert.equal((await call('menage', {}, night)).status, 200); assert.ok(Date.parse(sql("select value from app_config where key = 'menage_ok_at'")) > Date.now() - 60000); }
      assert.equal(sql("select count(*) from prive.stat_days where kind = 'site'"), '30');
      // La base refuse aussi, elle-même, un jour d'avant l'annonce ou futur.
      set('site_since', day(1)); const { data } = await admin.rpc('stat_site', { p_days: [2, -1].map((n) => ({ day: day(n), at: new Date().toISOString(), visits: 99 })) }); assert.ok(!data.days.some((x) => x.visits === 99));
    } finally { await online.close(); }
  } finally { cloudflare.closeAllConnections(); cloudflare.close(); }
});

test('santé : tâches de nuit, retards et dernier signe d’un utilisateur', async () => {
  const jobs = async () => Object.fromEntries((await rpc(boss.c, 'admin_health')).jobs.map(({ name, ...j }) => [name, j])), run = (job, status, ago) => sql(`insert into cron.job_run_details (jobid, runid, status, start_time, end_time) select jobid, (select coalesce(max(runid), 0) + 1 from cron.job_run_details), '${status}', now() - interval '${ago}', now() - interval '${ago}' from cron.job where jobname = '${job}'`);
  const FILES = 'menage-des-fichiers', MESSAGES = 'support-douze-mois', before = logs(); sql('delete from cron.job_run_details'); set('site_since', null); set('menage_ok_at', null);
  const h = await rpc(boss.c, 'admin_health'); assert.deepEqual(Object.keys(h).sort(), ['database', 'jobs', 'read_at', 'read_only', 'seen_at']); assert.ok(h.database > 1e6); assert.equal(h.read_only, false); assert.deepEqual(h.jobs.map((j) => [j.name, j.last_at, j.ok, j.ok_at]), [['fichiers', null, null, null], ['messages', null, null, null]]);

  // Des fichiers à effacer depuis un moment, et une fonction en ligne qui ne répond pas : le SQL a réussi, pas le ménage.
  const dir = crypto.randomUUID(); assert.equal((await admin.storage.from('fichiers').upload(`${dir}/vieux`, Buffer.from('x'))).error, null); sql('select prive.menage()'); assert.equal(sql("select count(*) from app_config where key = 'menage_ok_at'"), '0');
  run(FILES, 'succeeded', '3 minutes'); assert.equal((await jobs()).fichiers.ok, null, 'encore en route'); run(FILES, 'succeeded', '1 hour'); let j = (await jobs()).fichiers; assert.deepEqual([j.ok, j.ok_at], [false, null]); assert.ok(j.late >= 1);
  const { data } = await admin.rpc('erasable_files', { p_limit: 1000 }); await admin.storage.from('fichiers').remove(data); sql('select prive.menage()'); j = (await jobs()).fichiers; assert.deepEqual([j.ok, j.late], [true, 0]); assert.ok(Date.parse(j.ok_at) > Date.now() - 60000); run(FILES, 'failed', '1 minute'); assert.equal((await jobs()).fichiers.ok, false);

  run(MESSAGES, 'succeeded', '25 hours'); run(MESSAGES, 'failed', '1 hour'); j = (await jobs()).messages; assert.deepEqual([j.ok, j.late], [false, 0]); assert.ok(Math.abs(Date.now() - Date.parse(j.ok_at) - 25 * 3600000) < 60000); run(MESSAGES, 'running', '0 minutes'); assert.equal((await jobs()).messages.ok, null);

  // Un message de l'administrateur ne compte pas. Un échange trop vieux est en retard.
  sql(`delete from auth.sessions where user_id <> '${boss.id}'; update auth.users set last_sign_in_at = null where id <> '${boss.id}'; delete from devices`); assert.equal((await rpc(boss.c, 'admin_health')).seen_at, null);
  assert.equal((await admin.from('feedback').insert([{ id: 'a', user_id: boss.id, kind: 'Idée', part: '', device: '', importance: '', message: 'x', received_at: new Date().toISOString() }, { id: 'b', user_id: null, kind: 'Idée', part: '', device: '', importance: '', message: 'x', received_at: new Date(Date.now() - 400 * DAY).toISOString() }])).error, null); sql("update feedback set last_at = received_at where id = 'b'");
  const seen = await rpc(boss.c, 'admin_health'); assert.ok(Math.abs(Date.now() - 400 * DAY - Date.parse(seen.seen_at)) < 60000); assert.equal((await jobs()).messages.late, 1); sql('select prive.support_clean()'); assert.equal((await jobs()).messages.late, 0);
  await member(); assert.ok(Date.parse((await rpc(boss.c, 'admin_health')).seen_at) > Date.now() - 60000); assert.equal(logs(), before, 'rien dans le journal'); sql('delete from cron.job_run_details; delete from feedback');
});
