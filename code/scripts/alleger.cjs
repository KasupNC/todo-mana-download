/**
 * Appelé par electron-builder avant de fermer l'installateur : retire du moteur ce que Todo Mana n'utilise pas.
 * dxcompiler.dll et dxil.dll servent à WebGPU seulement (25 Mo une fois installés). Les autres fichiers graphiques servent à l'affichage : ne pas y toucher.
 */
const fs = require('node:fs');
const path = require('node:path');
module.exports = ({ appOutDir }) => { for (const f of ['dxcompiler.dll', 'dxil.dll']) fs.rmSync(path.join(appOutDir, f), { force: true }); };
