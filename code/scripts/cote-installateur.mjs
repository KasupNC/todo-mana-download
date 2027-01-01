// Fabrique images/installateur.bmp et images/essai/installateur.bmp, l'image à gauche du dernier écran de l'installateur (164 × 314). Sans autre texte que le nom : elle sert dans toutes les langues.
// Utilise Playwright et la commande « convert » d'ImageMagick.
import { readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { identity } from '../src/coeur/identite.ts';
import { launch } from './chromium.mjs';
const b64 = (f) => readFileSync(f).toString('base64');
const b = await launch(), p = await b.newPage({ viewport: { width: 164, height: 314 } });
for (const [dir, { name }] of [['images', identity(false)], ['images/essai', identity(true)]]) {
await p.setContent(`<style>@font-face{font-family:F;font-weight:300 900;src:url(data:font/woff2;base64,${b64('node_modules/@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2')})}
body{margin:0;width:164px;height:314px;overflow:hidden;background:#FFF6D6;font-family:F;color:#2B2618;position:relative}
.n{position:absolute;border-radius:3px;box-shadow:0 5px 10px rgba(90,70,0,.14)}img{position:absolute;left:46px;top:74px;width:72px}
b{position:absolute;top:160px;width:100%;text-align:center;font-size:21px;font-weight:700;letter-spacing:-.3px}span{position:absolute;top:189px;width:100%;text-align:center;font-size:11.5px;color:#6A6046}</style>
<div class=n style="left:-22px;top:-20px;width:70px;height:62px;background:#FFD54A;transform:rotate(-9deg)"></div>
<div class=n style="right:-24px;top:242px;width:78px;height:70px;background:#A9DDF3;transform:rotate(8deg)"></div>
<div class=n style="left:-26px;top:262px;width:74px;height:68px;background:#F7B8C8;transform:rotate(-6deg)"></div>
<img src="data:image/png;base64,${b64(`${dir}/logo-256.png`)}"><b${name.length > 12 ? ' style="font-size:18px"' : ''}>${name}</b>`);
await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: '/tmp/cote.png' });
execFileSync('convert', ['/tmp/cote.png', '-alpha', 'off', '-type', 'TrueColor', `BMP3:${dir}/installateur.bmp`]); rmSync('/tmp/cote.png');
}
await b.close();
