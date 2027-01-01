/** Une panne du service, à ne pas confondre avec une coupure d'Internet : l'appareil est en ligne, mais le cloud ne répond plus depuis un moment. */
import { useEffect, useState } from 'react';
import type { CloudStatus } from '../coeur/cloud';

const WAIT = 60_000;
let since = 0;
/** Appelé à chaque nouvel état. Un nouvel essai (« busy ») ne remet pas le compteur à zéro. */
export function noteSync(c: CloudStatus): void { if (c.sync === 'offline') since ||= Date.now(); else if (c.sync !== 'busy') since = 0; }
/** Vrai après une minute sans réponse, avec Internet. */
export function useDown(c: CloudStatus): boolean {
  const look = () => c.sync === 'offline' && navigator.onLine && !!since && Date.now() - since >= WAIT, [down, setDown] = useState(look);
  useEffect(() => {
    const f = () => setDown(look()); f(); if (c.sync !== 'offline') return;
    const t = setInterval(f, 5000); window.addEventListener('online', f); window.addEventListener('offline', f);
    return () => { clearInterval(t); window.removeEventListener('online', f); window.removeEventListener('offline', f); };
  }, [c.sync]);
  return down;
}
