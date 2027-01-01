// Répond à la place de GitHub, depuis le dossier FAUX_GITHUB, et note les installateurs lancés au lieu de les exécuter.
const { app, session } = require('electron'), fs = require('node:fs'), path = require('node:path'), child = require('node:child_process');
const dir = process.env.FAUX_GITHUB, log = (f, x) => fs.appendFileSync(path.join(dir, f), x + '\n');
// Le dépôt privé des versions d'essai : l'API demande la clé, le fichier se télécharge avec un lien provisoire, sans la clé.
let liens = 0;
function prive(req, u) {
  const cle = req.headers.get('authorization'), json = (status, x) => new Response(JSON.stringify(x), { status }), file = path.join(dir, path.basename(u.pathname));
  log('cles.txt', `${u.host} ${cle ? 'avec' : 'sans'} clé`);
  if (u.host !== 'api.github.com') return u.searchParams.get('token') === `lien${liens}` ? new Response(fs.readFileSync(file)) : json(404, {});
  if (cle !== `Bearer ${fs.readFileSync(path.join(dir, 'cle'), 'utf8')}`) return json(401, { message: 'Bad credentials' });
  if (!u.pathname.startsWith('/repos/exemple/essais/contents/') || !fs.existsSync(file)) return json(404, { message: 'Not Found' });
  if (req.headers.get('accept') === 'application/vnd.github.raw+json') return new Response(fs.readFileSync(file));
  return json(200, { name: path.basename(file), download_url: `https://media.githubusercontent.com/media/exemple/essais/main/${path.basename(file)}?token=lien${++liens}` });
}
const real = child.spawn;
child.spawn = (cmd, args, o) => { if (!/\.exe$/.test(cmd)) return real(cmd, args, o); log('installations.txt', [path.basename(cmd), ...args].join(' ')); return { pid: 1, on() {}, unref() {} }; };
app.whenReady().then(() => session.fromPartition('electron-updater', { cache: false }).protocol.handle('https', async (req) => {
  const u = new URL(req.url), base = '/exemple/telechargements/releases', tag = fs.existsSync(path.join(dir, 'tag')) ? fs.readFileSync(path.join(dir, 'tag'), 'utf8') : '';
  log('demandes.txt', u.pathname + ' ' + (req.headers.get('x-user-staging-id') ?? ''));
  if (fs.existsSync(path.join(dir, 'hors-ligne'))) return Response.error();
  if (u.host === 'api.github.com' || u.host.endsWith('.githubusercontent.com')) return prive(req, u);
  if (u.host !== 'github.com') return new Response('', { status: 404 });
  if (u.pathname === base + '.atom') return new Response(`<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">${tag && `<entry><link rel="alternate" href="https://github.com${base}/tag/${tag}"/><title>${tag}</title><content type="html">x</content></entry>`}</feed>`);
  if (u.pathname === base + '/latest') return tag ? Response.json({ tag_name: tag }) : new Response('', { status: 404 });
  const f = path.join(dir, path.basename(u.pathname).replace('latest-linux', 'latest')); // sous Windows, le nom est latest.yml
  return u.pathname.startsWith(`${base}/download/${tag}/`) && fs.existsSync(f) ? new Response(fs.readFileSync(f)) : new Response('', { status: 404 });
}));
