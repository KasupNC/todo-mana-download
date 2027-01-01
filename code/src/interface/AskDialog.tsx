/**
 * Question posée avant de supprimer. « Annuler » reçoit le clavier : une touche Entrée de trop n'efface rien.
 * Avec une phrase personnelle, « Supprimer » reste éteint tant qu'elle n'est pas retapée à l'identique.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { almost, phrase } from '../coeur/settings';
import { ask, type Ask } from './store';

export function AskDialog({ q }: { q: Ask }) {
  const box = useRef<HTMLElement>(null), [typed, setTyped] = useState(''), same = !q.phrase || phrase(typed) === phrase(q.phrase);
  const stops = () => [...(box.current?.querySelectorAll<HTMLElement>('input, button:not(:disabled)') ?? [])];
  useEffect(() => { const before = document.activeElement as HTMLElement | null; stops()[0]?.focus(); return () => { if (before?.isConnected) before.focus(); }; }, []);
  const go = () => { if (same) { ask(null); q.act(); } };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); ask(null); }
    else if (e.key === 'Tab') { e.preventDefault(); const all = stops(), i = all.indexOf(document.activeElement as HTMLElement); all.at((i + (e.shiftKey ? -1 : 1)) % all.length)?.focus(); }
    else if (e.ctrlKey) e.stopPropagation();
  };
  return (
    <div className="ask" onKeyDown={key}><section ref={box} role="alertdialog" aria-modal="true" aria-labelledby="askh" aria-describedby="askp">
      <h2 id="askh">{q.title}</h2><p className="it">{q.name}</p>
      <div id="askp" className="scr">{q.more && <p className="also">{q.more}</p>}{q.phrase ? <><p>Pour supprimer, retapez votre phrase :</p><p className="own">{q.phrase}</p></> : <p>{q.text}</p>}</div>
      {q.phrase && <><input className="field" aria-label="Retapez votre phrase de confirmation" aria-describedby="askhint" autoComplete="off" spellCheck={false} value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } }} />
        <p id="askhint" role="status" className="mut">{same ? 'C’est la bonne phrase.' : almost(typed, q.phrase) ? 'Presque : vérifiez les majuscules, les accents et la ponctuation.' : 'Respectez les majuscules, les accents et la ponctuation.'}</p></>}
      <div className="wrap" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 20 }}><button type="button" className="btn line" style={{ padding: '0 14px' }} onClick={() => ask(null)}>Annuler</button><button type="button" className="btn red" disabled={!same} onClick={go}>{q.yes}</button></div>
    </section></div>
  );
}
