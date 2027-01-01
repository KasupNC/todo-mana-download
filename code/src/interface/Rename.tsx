import { useRef, useState } from 'react';

/** Le nom d'une liste, d'un groupe ou d'une tâche, réécrit à sa place. Entrée ou un clic ailleurs l'enregistre, Échap le laisse comme il était. */
export function Rename({ name, label, max = 60, done }: { name: string; label: string; max?: number; done: (name: string | null) => void }) {
  const [draft, setDraft] = useState(name), over = useRef(false);
  const end = (keep: boolean) => { if (over.current) return; over.current = true; const v = draft.trim(); done(keep && v && v !== name ? v : null); };
  return <input className="ren" autoFocus aria-label={label} maxLength={max} value={draft} onFocus={(e) => e.target.select()} onChange={(e) => setDraft(e.target.value)} onBlur={() => end(true)}
    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(e.key === 'Enter'); } }} />;
}
