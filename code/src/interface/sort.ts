/** Changer l'ordre des tâches entre elles, ou des étapes entre elles, à la souris ou au clavier (2026-12-28 : seulement l'ordre, jamais d'une tâche à l'autre). */
import { useState, type DragEvent, type KeyboardEvent } from 'react';
import { reorder } from '../coeur/actions';
import { current, run } from './store';

/** Un genre à part : lâchée dans une case à écrire, une ligne n'y laisse pas son texte. */
const KIND = 'application/x-todo-mana-ordre';

/**
 * « rows » : ce qui est à l'écran, dans l'ordre. Une ligne ne se range qu'avec celles de sa zone : une tâche importante mise en premier,
 * ou rangée par échéance, reviendrait sinon aussitôt à sa place.
 */
export function useSort(table: 'tasks' | 'steps', rows: { id: string; zone: string }[]) {
  const [drag, setDrag] = useState<string | null>(null), [over, setOver] = useState<{ id: string; after: boolean } | null>(null);
  const zone = (id: string | null) => rows.find((r) => r.id === id)?.zone, clear = () => { setDrag(null); setOver(null); };
  const half = (e: DragEvent) => { const b = e.currentTarget.getBoundingClientRect(); return e.clientY > b.top + b.height / 2; };
  const move = (id: string, target: string, after: boolean) => { const ops = reorder(current(), table, id, target, after); if (ops.length) run(ops); };
  return {
    /** Ce qu'on attrape : la ligne d'une tâche, la poignée d'une étape. */
    handle: (id: string) => ({
      draggable: true,
      onDragStart: (e: DragEvent<HTMLElement>) => { e.stopPropagation(); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData(KIND, id); const line = e.currentTarget.closest<HTMLElement>('[data-sort]'); if (line && line !== e.currentTarget) e.dataTransfer.setDragImage(line, line.offsetWidth - 40, line.offsetHeight / 2); setDrag(id); },
      onDragEnd: clear,
    }),
    /** Où on la pose : au-dessus ou au-dessous de cette ligne, selon la moitié survolée. */
    spot: (id: string) => ({
      'data-sort': id,
      onDragOver: (e: DragEvent) => { if (!drag || zone(id) !== zone(drag)) { if (drag && over) setOver(null); return; } e.preventDefault(); e.dataTransfer.dropEffect = 'move'; const after = half(e); if (over?.id !== id || over.after !== after) setOver({ id, after }); },
      onDrop: (e: DragEvent) => { if (!drag || zone(id) !== zone(drag)) return; e.preventDefault(); e.stopPropagation(); move(drag, id, half(e)); clear(); },
    }),
    /** Tout autour : lâchée entre deux lignes, elle va là où est le trait. */
    area: { onDragOver: (e: DragEvent) => { if (drag && over) e.preventDefault(); }, onDrop: (e: DragEvent) => { if (!drag || !over) return; e.preventDefault(); move(drag, over.id, over.after); clear(); } },
    look: (id: string) => (drag === id ? ' lifted' : over?.id === id && drag ? (over.after ? ' below' : ' above') : ''),
    /** Flèches du clavier : vers le haut ou vers le bas, d'une ligne. */
    nudge: (id: string) => (e: KeyboardEvent) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault(); const near = rows.filter((r) => r.zone === zone(id)), i = near.findIndex((r) => r.id === id), to = near[i + (e.key === 'ArrowUp' ? -1 : 1)];
      if (to) move(id, to.id, e.key === 'ArrowDown');
    },
  };
}
export type Sort = ReturnType<typeof useSort>;
