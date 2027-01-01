/** Dessine le logo aux tailles demandées par Windows, à partir du même dessin que l'interface, celui de la version d'essai dans images/essai, et le petit « i » de l'installateur. */
import fs from 'node:fs';
import pngToIco from 'png-to-ico';
import { identity } from '../src/coeur/identite.ts';
import { launch } from './chromium.mjs';
const svg = (c) => (n) => `<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}" viewBox="2 2 20 20"><path d="M4 3h16a1 1 0 0 1 1 1v11l-6 6H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" fill="${c.sheet}"/><path d="M21 15h-5a1 1 0 0 0-1 1v5z" fill="${c.fold}"/><path d="M7 11.500l3.200 3.200L17 7.800" fill="none" stroke="${c.mark}" stroke-width="${n < 32 ? 3 : 2.4}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const info = (n) => `<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7.500" fill="#0067C0"/><rect x="7" y="3.500" width="2" height="2" fill="#fff"/><rect x="7" y="7" width="2" height="5.500" fill="#fff"/></svg>`;
const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const b = await launch(), p = await b.newPage();
async function draw(svg, sizes) {
  const png = {};
  for (const n of sizes) {
    await p.setViewportSize({ width: n, height: n });
    await p.setContent(`<style>body{margin:0;background:transparent}svg{display:block}</style>${svg(n)}`);
    png[n] = await p.screenshot({ omitBackground: true });
  }
  return png;
}
const [plain, trial] = [await draw(svg(identity(false).logo), SIZES), await draw(svg(identity(true).logo), SIZES)], i = await draw(info, [16, 20, 24, 32]);
await b.close();
fs.mkdirSync('images/essai', { recursive: true });
fs.writeFileSync('images/info.ico', await pngToIco(Object.values(i)));
for (const [dir, png] of [['images', plain], ['images/essai', trial]]) {
  fs.writeFileSync(`${dir}/logo.ico`, await pngToIco(Object.values(png)));
  for (const n of [32, 256]) fs.writeFileSync(`${dir}/logo-${n}.png`, png[n]);
}
