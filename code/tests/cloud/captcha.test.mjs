/** Captcha du Support technique, côté serveur. Un faux Cloudflare répond comme « siteverify ». */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test, { after, before } from 'node:test';
import { admin, call, functions, member } from './outils.mjs';

const PORT = 54397, seen = [];
let online, cloudflare, broken = false, wrong = false;
/** Un jeton « bon:… » ne sert qu'une fois. « ailleurs » vient d'un autre site, « autre » a été fait pour autre chose. */
before(async () => {
  cloudflare = http.createServer(async (q, r) => {
    let b = ''; for await (const c of q) b += c; const { secret, response, ...rest } = JSON.parse(b), again = seen.includes(response); seen.push(response);
    if (broken) { r.writeHead(502); return r.end('panne'); }
    if (wrong) { r.writeHead(200); return r.end(JSON.stringify({ success: false, 'error-codes': ['invalid-input-secret'] })); }
    assert.deepEqual(rest, {}, 'l’adresse Internet de la personne n’est pas transmise');
    const ok = secret === 'secret-essai' && !again && /^(bon|ailleurs|autre):/.test(response);
    r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(ok ? { success: true, hostname: response.startsWith('ailleurs') ? 'exemple.fr' : 'todomana.kasup.nc', action: response.startsWith('autre') ? 'connexion' : 'support', 'error-codes': [] } : { success: false, 'error-codes': [again ? 'timeout-or-duplicate' : 'invalid-input-response'] }));
  }).listen(PORT, '127.0.0.1');
  online = await functions({ TURNSTILE_SITE: '0x4AAAessai', TURNSTILE_SECRET: 'secret-essai', TURNSTILE_URL: `http://127.0.0.1:${PORT}/siteverify` });
});
after(async () => { await online.close(); cloudflare.closeAllConnections(); cloudflare.close(); await admin.from('app_config').delete().eq('key', 'captcha'); });

const ask = async (b, headers) => { const r = await call('support', b, headers); return [r.status, await r.json()]; };
const empty = async () => { await admin.from('support_replies').delete().neq('id', ''); await admin.from('feedback').delete().neq('id', ''); };
const m = (more = {}) => ({ action: 'envoyer', key: crypto.randomBytes(32).toString('hex'), id: crypto.randomUUID(), kind: 'idee', part: 'Notes', device: 'Windows', importance: 'Utile', message: 'Trier par couleur', email: '', version: '0.4.6.2', ...more });
const good = () => 'bon:' + crypto.randomUUID(), ok = [200, { ok: true }], wanted = [403, { error: 'captcha', site: '0x4AAAessai' }], count = async () => (await admin.from('feedback').select('id')).data.length;

test('un message et sa suite demandent un jeton valable, fait pour ce site et cet usage, une seule fois', async () => {
  await empty(); const one = m(), token = good();
  for (const captcha of ['', null, true, 0, [], {}, 'faux', 'ailleurs:1', 'autre:1', 'x'.repeat(3000)]) assert.deepEqual(await ask({ ...one, captcha }), wanted, String(captcha).slice(0, 10)); assert.equal(await count(), 0); assert.ok(!seen.includes('') && !seen.some((s) => s.length > 2048));
  assert.deepEqual(await ask({ ...one, captcha: token }), ok); assert.deepEqual(await ask({ ...m(), captcha: token }), wanted, 'jeton déjà utilisé'); assert.equal(await count(), 1);
  assert.deepEqual(await ask({ ...one, captcha: good() }), ok, 'réponse perdue : renvoyé sans doublon'); assert.equal(await count(), 1);
  const again = { action: 'repondre', key: one.key, id: one.id, reply: 'r1', text: 'Et par date ?' };
  assert.deepEqual(await ask({ ...again, captcha: '' }), wanted); assert.deepEqual(await ask({ ...again, captcha: good() }), ok);
  // Lire et retirer un avis ne demandent jamais rien.
  const [s, x] = await ask({ action: 'lire', keys: [one.key] }); assert.deepEqual([s, x.messages[0].replies.length], [200, 1]); assert.deepEqual(await ask({ action: 'retirer_avis', key: one.key, id: one.id }), ok);
});

test('Cloudflare en panne : rien n’est accepté, et l’application réessaiera', async () => {
  await empty(); broken = true; assert.equal((await ask({ ...m(), captcha: good() }))[0], 503); broken = false; assert.equal(await count(), 0);
  wrong = true; assert.equal((await ask({ ...m(), captcha: good() }))[0], 503, 'secret mal collé'); wrong = false; assert.equal(await count(), 0);
});

test('les versions sans captcha passent encore, jusqu’à la ligne « toujours »', async () => {
  await empty(); const old = m({ version: '0.4.6' }); assert.deepEqual(await ask(old), ok); assert.deepEqual(await ask({ action: 'repondre', key: old.key, id: old.id, reply: 'r9', text: 'Suite' }), ok);
  const a = await member('captcha'), auth = { authorization: `Bearer ${a.token}` }; assert.deepEqual(await ask({ ...m(), captcha: good() }, auth), ok);
  await admin.from('app_config').insert({ key: 'captcha', value: 'toujours' }); assert.deepEqual(await ask(m({ version: '0.4.6' })), wanted); assert.deepEqual(await ask({ ...m(), captcha: good() }), ok);
});

test('trop d’envois : refusés, même envoyés tous ensemble', async () => {
  await empty(); await admin.from('app_config').delete().eq('key', 'captcha'); const all = await Promise.all(Array.from({ length: 12 }, () => ask({ ...m(), captcha: good() }))); assert.deepEqual([all.filter((r) => r[0] === 200).length, all.filter((r) => r[0] === 429).length, await count()], [6, 6, 6]);
  await empty(); const first = m(); await ask({ ...first, captcha: good() }); const more = await Promise.all(Array.from({ length: 15 }, (_, i) => ask({ action: 'repondre', key: first.key, id: first.id, reply: 'r' + i, text: 'x', captcha: good() }))); assert.deepEqual([more.filter((r) => r[0] === 200).length, more.filter((r) => r[0] === 429).length], [12, 3]);
});
