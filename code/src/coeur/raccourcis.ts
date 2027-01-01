/** Raccourcis clavier (0.5.1.1) : ceux de l'application, et celui de Windows qui crée une tâche depuis n'importe quel programme. */
export const QUICK = 'Control+Alt+T';

/** Touches acceptées pour le raccourci de Windows, d'après leur code de touche : le même sur tous les claviers, là où « AltGr + E » écrirait « € ». */
function keyName(code: number): string { return (code >= 65 && code <= 90) || (code >= 48 && code <= 57) ? String.fromCharCode(code) : code >= 112 && code <= 123 ? 'F' + (code - 111) : ''; }
/** Le raccourci que la personne vient de taper, comme Electron l'écrit. Il faut deux touches parmi Ctrl, Alt et Maj : seul, « Ctrl + C » ne copierait plus nulle part. */
export function shortcutOf(e: { ctrlKey: boolean; altKey: boolean; shiftKey: boolean; keyCode: number }): string {
  const mods = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean), key = keyName(e.keyCode); return mods.length > 1 && key ? [...mods, key].join('+') : '';
}
export function isShortcut(s: unknown): s is string { return typeof s === 'string' && /^(Control\+Alt(\+Shift)?|Control\+Shift|Alt\+Shift)\+([A-Z]|[0-9]|F([1-9]|1[0-2]))$/.test(s); }
/** Comme sur les touches du clavier. */
export function keysOf(shortcut: string): string[] { return shortcut.split('+').map((k) => (k === 'Control' ? 'Ctrl' : k === 'Shift' ? 'Maj' : k)); }
