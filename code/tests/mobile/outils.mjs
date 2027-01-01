/** Un faux téléphone : l'interface de src/mobile dans Chromium, et le module « Natif » joué ici, avec sa base, ses fichiers et ses widgets. */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { launch } from '../../scripts/chromium.mjs';
import { applyOps, emptyState, SCHEMA } from '../../src/coeur/schema.ts';

const require = createRequire(import.meta.url);
/** Le numéro de la version fabriquée : le premier titre des nouveautés. */
export const VERSION = /^## (\S+)/m.exec(fs.readFileSync('NOTES-ANDROID.md', 'utf8'))[1];
const PUBLIC = 'dist-android/assets/public', TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.wasm': 'application/wasm' };
const web = http.createServer((q, r) => {
  const file = path.join(PUBLIC, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!file.startsWith(PUBLIC) || !fs.existsSync(file)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(file.endsWith('index.html') ? fs.readFileSync(file, 'utf8').replace("connect-src 'self'", "connect-src 'self' http://127.0.0.1:* ws://127.0.0.1:*") : fs.readFileSync(file)); // les essais ont leur propre serveur
});
let browser;
export async function start() { await new Promise((ok) => web.listen(0, '127.0.0.1', ok)); browser = await launch(); }
export async function stop() { await browser.close(); web.close(); }

/** Comme SQLite : les oui et non sont des 1 et des 0. */
const raw = (state) => Object.fromEntries(Object.entries(state).map(([t, rows]) => [t, Object.fromEntries(Object.entries(rows).map(([id, row]) => [id, Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v === 'boolean' ? Number(v) : v]))]))]));
/** Un téléphone sans compte, dans une version où ils sont ouverts, et tout ce que l'écran peut demander au compte. */
/** Ce que le service propose à une personne sans compte. */
const SERVICE = { signup: true, data: true, files: true, paused: false, space: 5 * 1048576, file_max: 1048576, devices: 3 };
const VIDE = { open: true, feedback: true, check: false, don: '', code: '', email: '', access: { active: false }, online: null, service: SERVICE, sync: 'off', last: '', problem: '', twoStep: null, devices: [], maxDevices: null, device: 'ici', space: null, fileMax: 1048576, sending: [] };
const DEMANDES = ['signIn', 'signCode', 'signRescue', 'signOut', 'forgot', 'resetPassword', 'deleteAccount', 'setOnline', 'redeem', 'refreshCloud', 'loadDevices', 'renameDevice', 'removeDevice', 'removeOthers'];
export class Telephone {
  state = emptyState(); rev = 0; marks = {}; files = new Map(); staged = new Map(); secrets = {}; calls = []; left = 0; widgets = []; /** Pense-bêtes dont Android a déjà enlevé le widget. */ lost = new Set(); /** Dossiers des copies automatiques : leurs fichiers, par nom. */ folders = new Map(); queue = []; sent = 0; picks = []; saved = []; role = 'main'; go = undefined;
  phone = { notifications: true, night: false, canPin: true };
  /** Réponse à la demande de notifications, et accord pour poser un widget. */
  allow = true; places = true;
  /** Version installée, canal, réponse de GitHub, suite du téléchargement, et ce que rend la petite vérification du Support technique. */
  version = VERSION; code = 5105001; trial = true; releases = { status: 200, body: '[]' }; fetched = { why: '' }; installed = { why: '' }; proof = { token: '' };
  android = 35;
  /** Un compte joué ici, sans serveur : ce que le cœur annoncerait (voir « montre »), ce qu'il répondrait à chaque demande, et les demandes reçues. */
  compte = null; reponses = {}; demandes = [];
  service = SERVICE;
  constructor(x = {}) { Object.assign(this, x); }
  enqueue(ops) { this.queue.push(...ops.filter((o) => !SCHEMA[o.table].local)); }
  unlink() { this.queue = []; for (const k of Object.keys(this.marks)) if (/^(user|merged|refused|last)$|^file:/.test(k)) delete this.marks[k]; }
  status() { return { rev: this.rev, ...this.phone }; }
  /** Un widget ou une notification : enregistré par Android, puis dit à l'écran s'il est là. */
  change(ops, tell = true) { this.state = applyOps(this.state, ops); this.rev++; if (tell !== null && this.marks.user) this.enqueue(ops); if (tell) this.emit('change', { ops }); }
  emit(event, data) { return this.page?.evaluate(([e, d]) => window.__emit(e, d), [event, data]); }
  async call(name, x = {}) {
    this.calls.push([name, x]);
    const here = (id, n) => this.files.get(`/data/fichiers/${id}/${n}`);
    switch (name) {
      case 'open': { const go = this.go; this.go = undefined; return { ...this.status(), state: raw(this.state), marks: { ...this.marks }, role: this.role, go, version: this.version, trial: this.trial, depot: this.trial ? 'exemple/depot-prive' : '', code: this.code, made: 3, madeOn: '2027-01-01', device: 'Téléphone d’essai', android: this.android, files: '/data/fichiers' }; }
      case 'commit': if (this.fail) throw new Error('disque plein'); this.change(x.ops, null); if (x.queue && this.marks.user) this.enqueue(x.ops); return;
      case 'rev': return { rev: this.rev };
      case 'mark': if (x.value) this.marks[x.key] = x.value; else delete this.marks[x.key]; return;
      case 'link': this.unlink(); this.marks.user = x.user; return;
      case 'unlink': this.unlink(); return;
      case 'merged': this.queue = []; this.enqueue(x.ops); this.marks.merged = '1'; return;
      case 'marks': return { marks: { ...this.marks } };
      case 'secret': return { value: this.secrets[x.name] ?? '' };
      case 'keepSecret': this.secrets[x.name] = x.value; return;
      case 'outbox': return { rev: this.rev, last: this.sent + this.queue.length, ops: [...this.queue] };
      case 'outboxDone': this.queue.splice(0, x.last - this.sent); this.sent = x.last; return;
      case 'leave': this.left++; return;
      case 'askNotifications': this.phone.notifications = this.allow; return this.status();
      case 'removeWidget': this.widgets = this.widgets.filter((w) => w !== x.pin); this.change([{ table: 'pin_windows', id: x.pin, set: { shown: false } }]); return;
      case 'placeWidget': if (this.places) { this.widgets.push(x.pin ?? 'jour'); if (x.pin) this.change([{ table: 'pin_windows', id: x.pin, set: { shown: true } }]); } return { ok: this.places };
      case 'settle': { const off = [...this.lost].filter((id) => this.state.pin_windows[id]?.shown); if (off.length) this.change(off.map((id) => ({ table: 'pin_windows', id, set: { shown: false } }))); return; }
      case 'chooseWidget': this.widgets.push(x.pin); return;
      case 'pickFiles': return { files: (this.picks.shift() ?? []).map((f) => { if (f.bytes.length > x.max) return { name: f.name, size: f.bytes.length, mime: '', token: '', path: '' }; const token = randomUUID(), p = `/data/attente/${token}/${f.name}`; this.files.set(p, f.bytes); this.staged.set(token, p); return { name: f.name, size: f.bytes.length, mime: '', token, path: p }; }) };
      case 'stage': { const token = randomUUID(), p = `/data/attente/${token}/${x.name}`; this.files.set(p, Buffer.alloc(0)); this.staged.set(token, p); return { token, path: p }; }
      case 'append': { const p = this.staged.get(x.token); this.files.set(p, Buffer.concat([this.files.get(p), Buffer.from(x.data, 'base64')])); return; }
      case 'keep': { const p = this.staged.get(x.token); if (!p) throw new Error('jeton inconnu'); this.files.set(`/data/fichiers/${x.id}/${x.name}`, this.files.get(p)); this.files.delete(p); this.staged.delete(x.token); return; }
      case 'forget': for (const p of this.staged.values()) this.files.delete(p); this.staged.clear(); return;
      case 'clean': for (const p of this.files.keys()) if (p.startsWith('/data/fichiers/') && !x.keep.includes(p.split('/')[3])) this.files.delete(p); return;
      case 'drop': for (const p of this.files.keys()) if (p.startsWith('/data/fichiers/') && x.ids.includes(p.split('/')[3])) this.files.delete(p); return;
      case 'exists': return { ok: !!here(x.id, x.name) };
      case 'openFile': return { ok: true };
      case 'saveAs': { const p = this.staged.get(x.token), n = p.split('/').pop(); this.saved.push({ name: n, bytes: this.files.get(p) }); return { name: n }; }
      case 'copies': return this.folders.has(x.folder) || x.folder.startsWith('Download/') ? { why: '', names: [...(this.folders.get(x.folder)?.keys() ?? [])] } : { why: 'dossier' };
      case 'copyWrite': { if (this.full) return { why: this.full }; if (!this.folders.has(x.folder)) { if (!x.folder.startsWith('Download/')) return { why: 'dossier' }; this.folders.set(x.folder, new Map()); } this.folders.get(x.folder).set(x.name, this.files.get(this.staged.get(x.token))); return { why: '' }; }
      case 'copyRead': { const b = this.folders.get(x.folder)?.get(x.name); if (!b) return { why: 'autre' }; const token = randomUUID(), p = `/data/attente/${token}/${x.name}`; this.files.set(p, b); this.staged.set(token, p); return { why: '', token, path: p }; }
      case 'copyDrop': this.folders.get(x.folder)?.delete(x.name); return { why: '' };
      case 'pickFolder': { const f = this.folder; if (f === 'refus') return { why: 'dossier' }; if (f && !this.folders.has(f)) this.folders.set(f, new Map()); return { why: '', folder: f ?? '' }; }
      case 'openFolder': return { ok: true };
      case 'print': this.sheet = { ...x, title: await this.page.title(), html: await this.page.locator('.feuille').innerHTML(), wide2: await this.page.locator('.feuille.large').count() }; await this.printing; return { ok: !this.noPrinter };
      case 'safety': return { where: 'Téléchargements, dossier Todo Mana' };
      case 'setLanguage': this.lang = x.lang; return;
      case 'openSettings': this.settings = x.sound ? 'son' : 'notifications'; return;
      case 'verify': return typeof this.proof === 'function' ? this.proof(x) : this.proof;
      case 'updates': return typeof this.releases === 'function' ? this.releases() : this.releases;
      case 'downloadUpdate': return typeof this.fetched === 'function' ? this.fetched(x) : this.fetched;
      case 'installUpdate': return this.installed;
      case 'updateKey': if (x.value !== undefined) this.key = this.locked ? '' : x.value; return { has: !!this.key };
      case 'openUrl': this.url = x.url; return { ok: true };
      case 'request': { const r = await fetch(x.url, { method: x.method, headers: x.headers, body: x.body }); return { status: r.status, type: r.headers.get('content-type') ?? '', body: await r.text() }; }
      default: return;
    }
  }
  /** Rouvre l'application comme après un arrêt : la page repart de zéro, ce que le navigateur garde sur le disque reste. */
  async again() { await this.page.reload(); await this.page.waitForSelector('.tm'); return this.page; }
  /** Ouvre l'application sur un téléphone neuf. « cloud » : le serveur des essais. */
  async open({ width = 412, height = 892, scale = 1, now, lang = '' } = {}) {
    await this.context?.close(); this.cdp = undefined;
    this.context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: true, isMobile: true, locale: 'fr-FR', timezoneId: 'Pacific/Noumea' });
    this.page = await this.context.newPage(); this.errors = [];
    if (now) await this.page.clock.setFixedTime(new Date(now));
    this.page.on('pageerror', (e) => this.errors.push(String(e.stack ?? e))); this.page.on('console', (m) => { if (m.type() === 'error') this.errors.push(m.text()); });
    await this.page.exposeFunction('__appel', async (name, x) => { try { return { v: await this.call(name, x) }; } catch (e) { return { e: e.message }; } });
    if (this.cloud) await this.page.addInitScript((c) => {
      window.__cloud = c; let m;
      // Ce que le compte annonce à l'écran, gardé pour les essais.
      Object.defineProperty(window, 'mana', { get: () => m, set: (v) => { const on = v.onCloud; v.onCloud = (f) => on((s) => { window.__etat = s; f(s); }); m = v; } });
    }, this.cloud);
    if (this.compte) {
      this.compte = { ...VIDE, ...this.compte };
      await this.page.exposeFunction('__demande', async (name, x) => { this.demandes.push([name, ...x]); const f = this.reponses[name]; return (typeof f === 'function' ? await f(...x) : f) ?? { ok: true }; });
      await this.page.addInitScript(([c, names]) => {
        let m, tell = () => {}; window.__montre = (x) => tell(x);
        Object.defineProperty(window, 'mana', { get: () => m, set: (v) => { v.onCloud = (f) => { tell = f; f(c); }; for (const n of names) v[n] = (...x) => window.__demande(n, x.map((y) => y ?? null)); m = v; } });
      }, [this.compte, DEMANDES]);
    }
    await this.page.addInitScript(() => {
      const listeners = {};
      window.__emit = (e, d) => (listeners[e] ?? []).forEach((f) => f(d));
      window.__natif = new Proxy({}, { get: (_, name) => (name === 'then' ? undefined : name === 'addListener' ? async (e, f) => { (listeners[e] ??= []).push(f); return { remove: async () => {} }; } : async (x) => { const r = await window.__appel(name, x); if (r.e) throw new Error(r.e); return r.v; }) });
    });
    // L'état du service se lit sans compte, à l'ouverture des pages du compte : sans vrai réseau.
    await this.page.route('**/rest/v1/rpc/service', (route) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(this.service) }));
    await this.page.route('**/_capacitor_file_/**', (route) => { const b = this.files.get(decodeURIComponent(new URL(route.request().url()).pathname).replace('/_capacitor_file_', '')); return b ? route.fulfill({ body: b }) : route.fulfill({ status: 404 }); });
    await this.page.goto(`http://127.0.0.1:${web.address().port}/${lang && '?lang=' + lang}`);
    await this.page.waitForSelector('.tm');
    return this.page;
  }
  /** Change le compte joué ici, comme une réponse du serveur. */
  async montre(x) { this.compte = { ...this.compte, ...x }; await this.page.evaluate((c) => window.__montre(c), this.compte); }
  /** Dernier état du compte annoncé à l'écran. */
  etat() { return this.page.evaluate(() => window.__etat ?? {}); }
  apply(ops) { return this.page.evaluate((o) => window.mana.apply(o), ops); }
  back() { return this.emit('back'); }
  tab(name) { return this.page.locator('nav.nav button', { hasText: name }).click(); }
  /** Un vrai doigt, comme Android l'envoie à la page : posé, tenu « hold » ms, puis déplacé d'un point à l'autre. « stay » : il reste posé. */
  async finger(from, path = [], { hold = 0, stay } = {}) {
    const c = (this.cdp ??= await this.context.newCDPSession(this.page)), at = async (x) => (Array.isArray(x) ? x : await x.boundingBox().then((b) => [b.x + b.width / 2, b.y + b.height / 2])), send = (type, p) => c.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] });
    let [x, y] = await at(from); await send('touchStart', [x, y]); if (hold) await this.page.waitForTimeout(hold);
    for (const to of path) { const [a, b] = await at(to); for (let i = 1; i <= 8; i++) { await send('touchMove', [x + ((a - x) * i) / 8, y + ((b - y) * i) / 8]); await this.page.waitForTimeout(16); } [x, y] = [a, b]; }
    if (!stay) await send('touchEnd');
  }
  tap(name, role = 'button') { return this.page.getByRole(role, { name, exact: true }).click(); }
}

/** Des exemples inventés, pour les essais et les images. */
export function exemples(day, tomorrow, later, past) {
  const s = emptyState(), ops = [], put = (table, id, set) => ops.push({ table, id, set });
  [['vide', 'Vide-grenier', null, '🪑', null], ['rando', 'Randonnée', 'corail', '🥾', null], ['lire', 'À lire', 'lilas', '📚', null], ['courses', 'Courses', 'menthe', '🛒', 'g1'], ['appart', 'Appartement', 'ciel', '🏠', 'g1']].forEach(([id, name, color, emoji, group_id], i) => put('lists', id, { name, color, emoji, group_id, position: i + 1, background: id === 'rando' ? 'monts' : null }));
  put('list_groups', 'g1', { name: 'Maison', open: true, position: 1 });
  let n = 0; const task = (id, list_id, title, x = {}) => put('tasks', id, { list_id, title, position: ++n, ...x });
  task('v1', 'vide', 'Préparer l’affiche du vide-grenier', { star: true, my_day: day, due: day, reminder: day + 'T18:00', note: 'Garder le format A3 pour les commerces.' });
  ['Choisir la date', 'Écrire le texte', 'Dessiner la maquette', 'Imprimer vingt copies'].forEach((text, i) => put('steps', 'e' + i, { task_id: 'v1', text, done: i < 2, position: i + 1 }));
  task('v2', 'vide', 'Réserver la salle de repli', { due: past }); task('v4', 'vide', 'Trouver une sono', { due: later }); task('v5', 'vide', 'Demander l’accord de la mairie', { done: true, done_at: past + 'T00:00:00.000Z' });
  task('t1', 'tasks', 'Prendre rendez-vous chez le vétérinaire', { my_day: day }); task('t2', 'tasks', 'Rendre les livres à la médiathèque', { due: tomorrow, repeat: 'mois' });
  task('c1', 'courses', 'Pain complet', { my_day: day }); task('c2', 'courses', 'Citrons'); task('c3', 'courses', 'Café moulu'); task('c5', 'courses', 'Riz', { done: true, done_at: past + 'T00:00:00.000Z' });
  task('r1', 'rando', 'Réserver le refuge', { star: true, due: tomorrow }); task('r2', 'rando', 'Vérifier les chaussures');
  put('alarms', 'v1', { every: 2, next: null });
  put('notes', 'n1', { title: 'Idées pour le stand', body: 'Une table à prix unique près de l’entrée.\nDes caisses de livres classées par thème.\n\nPrévoir de la monnaie et des sacs en papier.', position: 1 }); put('notes', 'n2', { title: 'Curry de pois chiches', body: 'Oignon, ail, gingembre.\nTomates, lait de coco, pois chiches.', position: 2 });
  put('pins', 'p1', { kind: 'list', ref: 'courses', color: '#93DDBB', position: 1 }); put('pin_windows', 'p1', { shown: true }); put('pins', 'p3', { kind: 'text', title: 'À rappeler', text: 'Nora, pour la clé de la salle !', color: '#FFD94A', position: 2 }); put('pin_windows', 'p3', { shown: true });
  put('pins', 'p2', { kind: 'text', title: 'Idée cadeau', text: 'Pour Sami :\nun atlas illustré', color: '#93CCF7', position: 3 }); put('pin_windows', 'p2', { shown: false }); put('pins', 'p4', { kind: 'note', ref: 'n2', color: '#C9B6F5', position: 4 }); put('pin_windows', 'p4', { shown: false });
  put('settings', 'seenVersion', { value: JSON.stringify(VERSION) }); put('settings', 'name', { value: '"Camille Durand"' }); put('settings', 'backgrounds', { value: '{"day":"aube"}' });
  return applyOps(s, ops);
}
