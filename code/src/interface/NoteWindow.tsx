/** Une note dans sa propre fenêtre Windows, avec le même éditeur que la page « Notes ». */
import { useEffect } from 'react';
import { AskDialog } from './AskDialog';
import { NoteEditor } from './Editor';
import { Logo } from './icons';
import { hush, mana, useApp } from './store';
import { cssVars, useAccent } from './theme';

export function NoteWindow({ id }: { id: string }) {
  const { state, toast, ask, covered } = useApp(), accent = useAccent(), n = state.notes[id], name = n?.title.trim() || 'Sans titre';
  useEffect(() => { document.title = name; }, [name]);
  if (!n) return null; // supprimée ailleurs : la fenêtre se ferme
  return (
    <div className="app" style={cssVars(accent)}><header className="bar"><Logo /><span className="grow cut">{name}</span></header>
      <div className="body" inert={!!ask || covered}><main className="main lone"><NoteEditor n={n} own go={(v) => mana.openMain(v)} /></main></div>
      {ask && <AskDialog q={ask} />}
      {toast && <div className="toast" role="status">{toast.text}{toast.undo && <button type="button" onClick={() => { const f = toast.undo!; hush(); f(); }}>Annuler</button>}</div>}
    </div>
  );
}
