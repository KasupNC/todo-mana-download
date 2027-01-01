/**
 * Notification d'un rappel, écrite dans le format de Windows.
 * Electron sait l'écrire seul, mais il place un bouton « Fermer » avant la liste, alors que Windows attend la liste d'abord,
 * et il ne choisit aucun délai d'avance. Les réponses (« arguments ») gardent la forme qu'Electron sait relire.
 */
const NOT_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|\p{Surrogate}/gu;
const text = (s: string) => s.replace(NOT_XML, ' ').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Le son : un de ceux de Windows (« Notification.Mail »), joué une fois, ou aucun. Windows le retient lui-même en mode « Ne pas déranger ». */
const audio = (event: string) => (event ? `<audio src="ms-winsoundevent:${event}"/>` : '<audio silent="true"/>');
/** Plusieurs rappels d'un coup, ou un rappel dont le texte est caché : un clic l'ouvre, sans bouton. */
export function plainXml(title: string, body: string, event: string): string {
  return `<toast scenario="reminder" launch="type=click&amp;tag="><visual><binding template="ToastGeneric"><text>${text(title)}</text><text>${text(body)}</text></binding></visual>${audio(event)}</toast>`;
}
/** « chosen » : rang du délai proposé d'avance. L'action 0 est « Rappeler », l'action 1 « Arrêter ». */
export function reminderXml(tag: string, title: string, body: string, waits: string[], chosen: number, event: string): string {
  const args = (s: string) => `arguments="${text(`type=action&action=${s}&tag=${tag}`)}"`;
  return `<toast scenario="reminder" launch="${text(`type=click&tag=${tag}`)}"><visual><binding template="ToastGeneric"><text>${text(title)}</text><text>${text(body)}</text></binding></visual><actions>`
    + `<input id="selection0" type="selection" defaultInput="${chosen}">${waits.map((w, i) => `<selection id="${i}" content="${text(w)}"/>`).join('')}</input>`
    + `<action content="${text('Rappeler')}" activationType="foreground" ${args('0')} hint-inputId="selection0"/><action content="${text('Arrêter')}" activationType="foreground" ${args('1')}/></actions>${audio(event)}</toast>`;
}
/** Étiquette de la notification dont vient une réponse : c'est l'identifiant de la tâche. */
export function tagOf(args: string): string { return new URLSearchParams(args).get('tag') ?? ''; }

const PROFILE = Buffer.from('Microsoft.QuietHoursProfile.', 'utf16le');
/** « Ne pas déranger » est-il en marche, d'après ce que Windows en garde dans le Registre ? La copie la plus récente décide. Voir « doNotDisturb », dans sons.ts. */
export function quietIn(blobs: Buffer[]): boolean {
  let best = -1, quiet = false;
  for (const b of blobs) {
    const at = b.indexOf(PROFILE); if (at < 0) continue;
    let when = 0; if (b[8] === 0x2a && b[9] === 0x06) for (let i = 0; i < 5; i++) when += (b[10 + i]! & 0x7f) * 2 ** (7 * i);
    if (when > best) { best = when; quiet = !b.subarray(at + PROFILE.length).toString('utf16le').startsWith('Unrestricted'); }
  }
  return quiet;
}
