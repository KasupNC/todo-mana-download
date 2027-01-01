/** Images choisies par la personne : ouvertes, puis réduites jusqu'à passer sous la limite de poids. */

/** Poids d'un fond d'écran, bien assez pour remplir une fenêtre : il compte dans l'espace en ligne. */
export const BACK_MAX = 512 * 1024;
export async function openImage(bytes: Uint8Array): Promise<ImageBitmap | null> { return createImageBitmap(new Blob([bytes as BlobPart])).catch(() => null); }

/** Baisse d'abord un peu la qualité, puis la taille, jusqu'à « max » octets. */
export async function shrink(src: ImageBitmap, type: 'image/webp' | 'image/jpeg', max: number): Promise<Blob> {
  const long = Math.max(src.width, src.height);
  for (let i = 0, side = Math.min(2560, long), quality = 0.86; i < 16; i++) {
    const k = side / long, c = new OffscreenCanvas(Math.max(1, Math.round(src.width * k)), Math.max(1, Math.round(src.height * k))), x = c.getContext('2d')!;
    if (type === 'image/jpeg') { x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, c.width, c.height); } // le JPEG ne connaît pas la transparence
    x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height);
    const blob = await c.convertToBlob({ type, quality });
    if (blob.size <= max) return blob;
    if (quality > 0.72) quality -= 0.08; else side *= 0.8;
  }
  throw new Error('Image trop lourde');
}
