/**
 * Le son des rappels : ceux que Windows accepte dans une notification, aucun, ou un fichier de la personne (2026-12-30).
 * « file » : le même son dans C:\Windows\Media, pour l'écouter. Le réglage garde « defaut », « rien », un nom de cette liste, ou « fichier:<id> ».
 */
import type { FileRow, State } from './schema';

export interface Sound { id: string; name: string; /** ms-winsoundevent */ event: string; file: string }
const two = (n: number) => String(n).padStart(2, '0'), nth = (n: number) => (n === 1 ? '' : String(n)), ten = Array.from({ length: 10 }, (_, i) => i + 1);
export const SHORT: Sound[] = [
  { id: 'defaut', name: 'Son habituel de Windows', event: 'Notification.Default', file: 'Windows Notify System Generic.wav' },
  { id: 'calendrier', name: 'Calendrier', event: 'Notification.Reminder', file: 'Windows Notify Calendar.wav' },
  { id: 'message', name: 'Message', event: 'Notification.IM', file: 'Windows Notify Messaging.wav' },
  { id: 'courrier', name: 'E-mail', event: 'Notification.Mail', file: 'Windows Notify Email.wav' }];
/** Des noms, pas des numéros (2027-01-01). Alarmes : ceux de l'application Horloge de Windows, dans son ordre. Sonneries : Windows n'en donne pas, ceux-ci sont à nous. */
const CLOCK = ['Carillons', 'Xylophone', 'Accords', 'Tapotement', 'Jingle', 'Transition', 'Descendant', 'Rebond', 'Écho', 'Ascendant'];
const SEA = ['Lagon', 'Récif', 'Corail', 'Alizé', 'Palmier', 'Marée', 'Étoile', 'Nacre', 'Cascade', 'Horizon'];
export const ALARMS: Sound[] = ten.map((n) => ({ id: `alarme${n}`, name: CLOCK[n - 1]!, event: `Notification.Looping.Alarm${nth(n)}`, file: `Alarm${two(n)}.wav` }));
export const RINGS: Sound[] = ten.map((n) => ({ id: `sonnerie${n}`, name: SEA[n - 1]!, event: `Notification.Looping.Call${nth(n)}`, file: `Ring${two(n)}.wav` }));
export const SOUNDS: Sound[] = [...SHORT, ...ALARMS, ...RINGS];
export const NO_SOUND = 'rien', OWN = 'fichier:';

/** Les fichiers son de la personne, le plus ancien d'abord. */
export const ownSounds = (s: State): FileRow[] => Object.values(s.files).filter((f) => f.kind === 'sound').sort((a, b) => a.position - b.position);
/** Le fichier choisi, s'il existe encore. */
export const ownSound = (s: State, sound: string): FileRow | null => { const f = sound.startsWith(OWN) ? s.files[sound.slice(OWN.length)] : undefined; return f?.kind === 'sound' ? f : null; };
/** Ce qui sonne vraiment : un son inconnu ou supprimé laisse la place au son habituel. */
export const soundOf = (s: State, sound: string): string => (sound === NO_SOUND || SOUNDS.some((x) => x.id === sound) || ownSound(s, sound) ? sound : 'defaut');

/** Type d'un fichier son, reconnu à son contenu et non à son nom. */
export function soundType(b: Uint8Array): '' | 'audio/wav' | 'audio/mpeg' {
  const word = (at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
  if (word(0, 4) === 'RIFF' && word(8, 4) === 'WAVE') return 'audio/wav';
  return word(0, 3) === 'ID3' || (b[0] === 0xff && (b[1]! & 0xe6) === 0xe2) ? 'audio/mpeg' : '';
}
