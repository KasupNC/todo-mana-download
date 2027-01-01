/**
 * Sauvegarde complète protégée par un mot de passe, au choix de la personne (2026-12-27). Écrit avec WebCrypto, présent sur Windows comme sur Android.
 * Le fichier : « TODOMANA », le numéro du format, le nombre de tours, le sel, le vecteur, puis la sauvegarde chiffrée (AES-256-GCM).
 * L'en-tête est vérifié avec le reste : un fichier changé ne s'ouvre pas. Sans le mot de passe, personne ne peut le lire, nous non plus.
 */
const MAGIC = 'TODOMANA', FORMAT = 1, SALT = 16, IV = 12, HEAD = MAGIC.length + 1 + 4 + SALT + IV, TAG = 16;
/** Tours conseillés par l'OWASP pour PBKDF2 avec SHA-256. Écrits dans le fichier : on pourra les augmenter sans perdre les anciennes sauvegardes. */
const TURNS = 600_000, TURNS_MAX = 10_000_000;
/** Longueur du mot de passe d'une sauvegarde. */
export const VAULT_MIN = 8, VAULT_MAX = 200;
/** Ce qui ne va pas dans le mot de passe choisi, ou rien. */
export const vaultProblem = (word: string, again: string): string => (word.length < VAULT_MIN ? `Choisissez un mot de passe d’au moins ${VAULT_MIN} caractères.` : word !== again ? 'Les deux saisies sont différentes.' : '');

export const isLocked = (b: Uint8Array): boolean => b.length > HEAD + TAG && String.fromCharCode(...b.subarray(0, MAGIC.length)) === MAGIC;
/** Copie dans une mémoire à soi : c'est ce que demande WebCrypto. */
const own = (b: Uint8Array): Uint8Array<ArrayBuffer> => new Uint8Array(b);
async function keyOf(word: string, salt: Uint8Array, iterations: number, use: 'encrypt' | 'decrypt'): Promise<CryptoKey> {
  const { subtle } = globalThis.crypto, base = await subtle.importKey('raw', new TextEncoder().encode(word.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: own(salt), iterations }, base, { name: 'AES-GCM', length: 256 }, false, [use]);
}
export async function lockBackup(plain: Uint8Array, word: string, turns = TURNS): Promise<Uint8Array> {
  const head = new Uint8Array(HEAD), salt = head.subarray(HEAD - IV - SALT, HEAD - IV), iv = head.subarray(HEAD - IV);
  head.set([...MAGIC].map((c) => c.charCodeAt(0))); head[MAGIC.length] = FORMAT; new DataView(head.buffer).setUint32(MAGIC.length + 1, turns);
  globalThis.crypto.getRandomValues(salt); globalThis.crypto.getRandomValues(iv);
  const body = new Uint8Array(await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv: own(iv), additionalData: head }, await keyOf(word, salt, turns, 'encrypt'), own(plain))), out = new Uint8Array(HEAD + body.length);
  out.set(head); out.set(body, HEAD);
  return out;
}
/** Rend la sauvegarde, « mot » si ce n'est pas le bon mot de passe (ou un fichier abîmé, ce qui ne se distingue pas), ou « version » si elle vient d'une version plus récente. */
export async function openBackup(b: Uint8Array, word: string): Promise<Uint8Array | 'mot' | 'version'> {
  if (!isLocked(b)) return b;
  const head = own(b.subarray(0, HEAD)), turns = new DataView(head.buffer).getUint32(MAGIC.length + 1);
  // Un nombre de tours démesuré bloquerait l'appareil.
  if (head[MAGIC.length] !== FORMAT || !turns || turns > TURNS_MAX) return 'version';
  const key = await keyOf(word, head.subarray(HEAD - IV - SALT, HEAD - IV), turns, 'decrypt');
  try { return new Uint8Array(await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: head.slice(HEAD - IV), additionalData: head }, key, own(b.subarray(HEAD)))); } catch { return 'mot'; }
}
