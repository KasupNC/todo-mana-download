/**
 * Captcha avant l'envoi d'un message au support : la page du site (cloud/verification/index.html) dans une fenêtre à part, sans aucun accès à l'application.
 * Elle travaille d'abord cachée, car Cloudflare ne demande le plus souvent rien. Elle ne se montre que s'il faut cocher la case, ou si la réponse tarde,
 * et seulement quand la personne vient de demander l'envoi. Ne pas changer le « user agent » de cette fenêtre : Turnstile refuse alors de répondre (erreur 600010).
 */
import { BrowserWindow, session } from 'electron';
import type { Proof } from '../coeur/nuage';
import { lang } from '../langues/langue';

/** Attente cachée, puis attente de la personne. */
const HIDDEN = 8000, SHOWN = 3 * 60_000;
const TURNSTILE = 'challenges.cloudflare.com';

export function verify(page: string, site: string, look: { parent?: BrowserWindow; icon: string; dark: boolean; /** La personne attend l'envoi : la fenêtre peut se montrer. */ asked: boolean }): Promise<Proof> {
  const url = new URL(page), part = session.fromPartition('verification'); // gardée en mémoire seulement
  url.searchParams.set('cle', site); url.searchParams.set('langue', lang());
  part.setPermissionRequestHandler((_wc, _p, done) => done(false));
  part.webRequest.onBeforeRequest((d, done) => done({ cancel: /^(https?|wss?):/.test(d.url) && ![url.host, TURNSTILE].includes(new URL(d.url).host) }));
  const { parent } = look, w = new BrowserWindow({
    width: 420, height: 300, useContentSize: true, show: false, resizable: false, minimizable: false, maximizable: false, fullscreenable: false, title: 'Vérification avant l’envoi', icon: look.icon, backgroundColor: look.dark ? '#20232b' : '#ffffff',
    ...(parent && !parent.isDestroyed() ? { parent } : {}), webPreferences: { session: part, sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false },
  });
  return new Promise((ok) => {
    let timer: ReturnType<typeof setTimeout>, over = false;
    const end = (p: Proof) => { if (over) return; over = true; clearTimeout(timer); ok(p); if (!w.isDestroyed()) w.destroy(); };
    const show = () => {
      if (over || w.isVisible()) return;
      if (!look.asked) { end({ wait: 'personne' }); return; }
      clearTimeout(timer); timer = setTimeout(() => end({ wait: 'personne' }), SHOWN); w.show();
    };
    timer = setTimeout(show, HIDDEN);
    w.on('closed', () => end({ wait: 'personne' }));
    w.webContents.on('did-fail-load', (_e, code, _d, _u, main) => { if (main && code !== -3) end({ wait: 'reseau' }); });
    w.webContents.on('did-navigate', (_e, _u, status) => { if (status >= 400) end({ wait: 'reseau' }); });
    w.webContents.on('did-navigate-in-page', (_e, u, main) => {
      if (!main) return;
      const [what, value = ''] = new URL(u).hash.slice(1).split('=');
      if (what === 'jeton' && value) end({ token: decodeURIComponent(value) });
      else if (what === 'personne') show();
      else if (what === 'erreur') { console.error('Vérification', value); if (value === 'script') end({ wait: 'reseau' }); else show(); }
    });
    w.loadURL(url.href).catch(() => { /* voir « did-fail-load » */ });
  });
}
