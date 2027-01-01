/** L'éditeur de note qui a le clavier. Le menu du clic droit s'en sert : « Annuler » y passe par l'historique de l'éditeur, pas par celui du navigateur. */
export interface Editing { dom: HTMLElement; canUndo: () => boolean; undo: () => void }
let now: Editing | null = null;
export function editing(): Editing | null { return now?.dom.contains(document.activeElement) ? now : null; }
export function setEditing(e: Editing | null, only?: HTMLElement): void { if (!only || now?.dom === only) now = e; }
