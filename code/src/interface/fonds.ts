/** Fonds d'écran des vues et des listes : lequel, où est son image, et le choix d'une image par la personne. */
import { DEFAULT_LIST, type FileRow } from '../coeur/schema';
import { WALLS } from '../coeur/walls';
import { BACK_MAX, openImage, shrink } from './images';
import { account, current, mana, options, run, save, say } from './store';

/** Adresse d'une image gardée par l'application. Android la remplace par la sienne. */
export const images = { url: (f: FileRow): string => `app://todomana/image/${f.id}` };

/** Un fond retiré depuis, comme « Cahier », laisse la couleur de la liste. */
export function backgroundOf(view: string): string | null {
  const bg = view.startsWith('l:') && view !== 'l:' + DEFAULT_LIST ? current().lists[view.slice(2)]?.background : options().backgrounds[view];
  return bg && (bg.startsWith('image:') || WALLS.some((w) => w.id === bg)) ? bg : null;
}
/** Cette image peut être affichée ici : elle n'est pas restée sur un autre appareil. */
export const isHere = (id: string): boolean => { const f = current().files[id]; return !!f && (!f.place || f.place === account().device); };
/** L'image d'un fond, sauf si elle est restée sur un autre appareil, et si son haut est clair (« l ») ou sombre (« d »). */
export function wallOf(bg: string | null): { url: string; tone: string; pos: string } | null {
  const row = bg?.startsWith('image:') ? current().files[bg.slice(6)] : undefined, file = row && isHere(bg!.slice(6)) ? row : undefined, w = row ? undefined : WALLS.find((x) => x.id === bg);
  return file ? { url: `url("${images.url(file)}")`, tone: file.tone === 'l' ? 'l' : 'd', pos: 'center' } : w?.url ? { url: w.url, tone: w.tone, pos: 'center bottom' } : null;
}
export function setBackground(view: string, bg: string | null): void {
  if (view.startsWith('l:') && view !== 'l:' + DEFAULT_LIST) { run([{ table: 'lists', id: view.slice(2), set: { background: bg } }]); return; }
  const { [view]: _old, ...rest } = options().backgrounds; save('backgrounds', bg ? { ...rest, [view]: bg } : rest);
}
/** Dernière image choisie pour chaque vue : on peut y revenir après avoir essayé un autre fond. */
export const lastImage: Record<string, string> = {};

/** Réduit l'image et regarde si son haut est clair ou sombre, pour choisir la couleur du titre. */
export async function chooseImage(view: string): Promise<void> {
  try {
    const picked = await mana.pickImage();
    if (!picked) return;
    const src = await openImage(picked.bytes);
    if (!src) return say('Cette image ne peut pas être ouverte.');
    const small = new OffscreenCanvas(32, 20), x = small.getContext('2d')!; x.drawImage(src, 0, 0, 32, 20);
    const d = x.getImageData(0, 0, 32, 6).data; let light = 0;
    for (let i = 0; i < d.length; i += 4) light += (d[i]! * 0.299 + d[i + 1]! * 0.587 + d[i + 2]! * 0.114) / (d.length / 4);
    const blob = await shrink(src, 'image/webp', BACK_MAX);
    const id = await mana.saveImage(new Uint8Array(await blob.arrayBuffer()), blob.type, 'fond.webp', light > 150 ? 'l' : 'd');
    lastImage[view] = id; setBackground(view, 'image:' + id);
  } catch { say('Cette image n’a pas pu être enregistrée.'); }
}
