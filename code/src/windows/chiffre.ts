/**
 * Chiffrement des données sur ce PC. Une seule clé, tirée au sort, sert à la base, à la copie du cloud et aux fichiers joints.
 * Ici, seulement la serrure : qui garde la clé, et comment on l'ouvre, se décide ailleurs.
 */
import crypto from 'node:crypto';

const HEAD = Buffer.from('TODOSCEL1'), IV = 12, TAG = 16;
export type Key = Buffer;
export const newKey = (): Key => crypto.randomBytes(32);
/** Clé donnée à SQLite, telle quelle : elle est déjà tirée au sort, inutile de la recalculer à chaque ouverture. */
export const baseKey = (key: Key): string => `"raw:${key.toString('hex')}"`;

/** AES-256-GCM. « about » lie le contenu à sa place : un fichier mis à la place d'un autre est refusé. */
export function seal(key: Key, bytes: Uint8Array, about: string): Buffer {
  const iv = crypto.randomBytes(IV), c = crypto.createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(Buffer.from(about));
  return Buffer.concat([HEAD, iv, c.update(bytes), c.final(), c.getAuthTag()]);
}
/** Rien, si la clé n'est pas la bonne ou si le contenu a été changé. */
export function unseal(key: Key, bytes: Uint8Array, about: string): Buffer | null {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), at = HEAD.length + IV;
  if (b.length < at + TAG || !b.subarray(0, HEAD.length).equals(HEAD)) return null;
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(HEAD.length, at));
    d.setAAD(Buffer.from(about)); d.setAuthTag(b.subarray(-TAG));
    return Buffer.concat([d.update(b.subarray(at, -TAG)), d.final()]);
  } catch { return null; }
}
