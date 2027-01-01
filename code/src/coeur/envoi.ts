/**
 * Envoi d'un gros fichier vers l'espace en ligne, par morceaux (protocole TUS, celui de Supabase au-delà de quelques Mo).
 * Après une coupure, l'envoi reprend au dernier morceau reçu, même si l'application a été fermée entre-temps.
 */

/** Taille imposée par Supabase, sauf pour le dernier morceau. */
const PIECE = 6 * 1024 * 1024;
/** Sans aucun octet échangé pendant ce temps, la connexion est considérée comme perdue. */
export const SILENCE = 45_000;

/** Une demande au serveur, avec son avancement. « header » lit un en-tête de la réponse. Une coupure ou un silence trop long lève une erreur. */
export type Ask = (method: string, url: string, headers: Record<string, string>, body: Uint8Array<ArrayBuffer> | null, signal: AbortSignal, sent?: (n: number) => void) => Promise<{ status: number; header(name: string): string }>;
export interface Upload {
  /** Adresse du projet Supabase, et espace, dossier et nom du fichier en ligne. */
  base: string; key: string; bucket: string; name: string;
  size: number; mime: string; read(from: number, to: number): Promise<Uint8Array<ArrayBuffer>>;
  ask: Ask; token(): Promise<string>;
  /** Envoi commencé plus tôt : son repère, rendu par « started ». */
  resume: string; started(id: string): void;
  progress(sent: number): void; signal: AbortSignal;
}
/** « plein » : la base refuse, faute de place ou de droit. « deja » : le fichier est déjà en ligne. */
export type Sent = 'fait' | 'deja' | 'plein' | 'echec';

export async function send(u: Upload): Promise<Sent> {
  const root = `${u.base}/storage/v1/upload/resumable`, b64 = (v: string) => btoa(String.fromCharCode(...new TextEncoder().encode(v)));
  const head = async () => ({ authorization: `Bearer ${await u.token()}`, apikey: u.key, 'tus-resumable': '1.0.0' });
  let id = u.resume, at = 0;
  if (id) {
    const r = await u.ask('HEAD', `${root}/${id}`, await head(), null, u.signal);
    if (r.status === 200) at = Number(r.header('upload-offset')); else if (r.status >= 500) return 'echec'; else id = '';
  }
  if (!id) {
    const meta = { bucketName: u.bucket, objectName: u.name, contentType: u.mime };
    const r = await u.ask('POST', root, { ...(await head()), 'upload-length': String(u.size), 'upload-metadata': Object.entries(meta).map(([k, v]) => `${k} ${b64(v)}`).join(',') }, null, u.signal);
    if (r.status !== 201) { u.started(''); return verdict(r.status); }
    // Seule la fin de l'adresse est gardée : le code d'accès ne part jamais ailleurs que vers notre projet.
    id = /([\w-]+)\/?$/.exec(r.header('location'))?.[1] ?? ''; if (!id) return 'echec';
    u.started(id);
  }
  while (at < u.size) {
    const from = at, piece = await u.read(at, Math.min(u.size, at + PIECE)), r = await u.ask('PATCH', `${root}/${id}`, { ...(await head()), 'content-type': 'application/offset+octet-stream', 'upload-offset': String(at) }, piece, u.signal, (n) => u.progress(from + n));
    if (r.status !== 204) { if (r.status < 500 && r.status !== 423 && r.status !== 401) u.started(''); return verdict(r.status); }
    const now = Number(r.header('upload-offset')); if (!(now > at)) return 'echec';
    u.progress((at = now));
  }
  return 'fait';
}
const verdict = (status: number): Sent => (status === 409 ? 'deja' : status === 403 ? 'plein' : 'echec');
