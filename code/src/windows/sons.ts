/** Faire entendre un son : ceux de Windows, pour les écouter dans Paramètres, et le fichier de la personne quand un rappel arrive. */
import { app, BrowserWindow } from 'electron';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Sound } from '../coeur/sons';
import { quietIn } from './toast';

const win32 = process.platform === 'win32', windir = process.env.SystemRoot ?? 'C:\\Windows';
const media = (!app.isPackaged && process.env.TODOMANA_SONS) || path.join(windir, 'Media');
/** Ce que répond « reg query », ou rien. */
const reg = (...args: string[]): Promise<string> => new Promise((ok) => { if (!win32) { ok(''); return; } execFile(path.join(windir, 'System32', 'reg.exe'), ['query', ...args], { windowsHide: true, timeout: 3000, maxBuffer: 4e6 }, (e, out) => ok(e ? '' : out)); });

/** Le contenu du son, tel que cette personne l'entendra : elle a pu le remplacer dans les sons de Windows. Null : absent de ce PC. */
export async function windowsSound(s: Sound): Promise<Buffer | null> {
  const own = /REG_(?:EXPAND_)?SZ\s+(.+?)\s*$/m.exec(await reg(`HKCU\\AppEvents\\Schemes\\Apps\\.Default\\${s.event}\\.Current`, '/ve'))?.[1]?.replace(/%SystemRoot%|%windir%/gi, windir);
  for (const f of [own, path.join(media, s.file)]) if (f && /\.wav$/i.test(f)) try { return await fs.promises.readFile(f); } catch { /* l'autre */ }
  return null;
}

let player: BrowserWindow | null = null;
/** Chromium lit seul le fichier dans une fenêtre qui ne se montre jamais, sans attendre la fenêtre principale. Trente secondes au plus. */
export function playFile(url: string): void {
  player?.destroy();
  const w = (player = new BrowserWindow({ show: false, width: 200, height: 100, skipTaskbar: true, focusable: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false } }));
  const end = () => { clearTimeout(t); if (!w.isDestroyed()) w.destroy(); }, t = setTimeout(end, 30_000);
  let going = false; setTimeout(() => { if (!going) end(); }, 5000);
  w.webContents.on('media-started-playing', () => { going = true; });
  w.on('closed', () => { clearTimeout(t); if (player === w) player = null; });
  w.webContents.on('media-paused', () => setTimeout(end, 500));
  // Electron annonce un échec pour une page faite d'un seul son, même quand il joue : on attend plutôt de l'entendre commencer.
  void w.loadURL(url).catch(() => undefined);
}

const QUIET = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\CloudStore\\Store\\DefaultAccount\\Current';
/**
 * « Ne pas déranger » d'après le Registre. Windows n'offre aucun moyen officiel de le lire, et cet endroit peut changer : dans le doute, le rappel sonne.
 * Les règles automatiques de Windows (jeu en plein écran, présentation) n'y sont pas toujours écrites.
 */
export async function doNotDisturb(): Promise<boolean> {
  const keys = (await reg(QUIET, '/f', 'quiethourssettings', '/k')).split(/\r?\n/).filter((l) => /^HKEY_.*quiethourssettings/i.test(l));
  return quietIn((await Promise.all(keys.slice(0, 6).map((k) => reg(k.trim(), '/s', '/v', 'Data')))).flatMap((o) => [...o.matchAll(/REG_BINARY\s+([0-9A-F]+)/gi)].map((m) => Buffer.from(m[1]!, 'hex'))));
}
