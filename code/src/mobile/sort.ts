/**
 * Changer l'ordre des tâches entre elles, ou des étapes entre elles, avec le doigt. Les règles sont celles de src/interface/sort.ts :
 * seulement l'ordre, jamais d'une tâche à l'autre, et une ligne ne se range qu'avec celles de sa zone.
 * Un appui long soulève la ligne, le doigt la déplace. Relâchée sans avoir bougé, elle ouvre son menu.
 */
import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { reorder } from '../coeur/actions';
import { current, run } from '../interface/store';

interface Grab { id: string; line: HTMLElement; box: HTMLElement | null; x: number; y: number; at: number; top: number; up: boolean; moved: boolean }
/** Près d'un bord, la page avance toute seule. */
const EDGE = 72, PACE = 9;

export function useSort(table: 'tasks' | 'steps', rows: { id: string; zone: string }[]) {
  const [drag, setDrag] = useState<string | null>(null), [over, setOver] = useState<{ id: string; after: boolean } | null>(null), g = useRef<Grab | null>(null), spot = useRef(over), timer = useRef(0), frame = useRef(0), held = useRef(false);
  const zone = (id: string) => rows.find((r) => r.id === id)?.zone, mark = (x: typeof over) => { const o = spot.current; if (o?.id === x?.id && o?.after === x?.after) return; spot.current = x; setOver(x); };
  const stop = () => { clearTimeout(timer.current); cancelAnimationFrame(frame.current); const x = g.current; g.current = null; if (x) x.line.style.transform = ''; setDrag(null); mark(null); };
  useEffect(() => stop, []);
  // Une ligne retirée ailleurs pendant qu'on la tient.
  const lost = drag !== null && !rows.some((r) => r.id === drag); useEffect(() => { if (lost) stop(); }, [lost]);
  const lift = () => { const x = g.current; if (!x) return; clearTimeout(timer.current); x.up = held.current = true; setDrag(x.id); navigator.vibrate?.(12); };
  /** Suit le doigt, et cherche la ligne au-dessous. */
  const follow = () => {
    const x = g.current; if (!x?.up || !x.moved) return;
    x.line.style.transform = `translateY(${x.at - x.y + (x.box?.scrollTop ?? 0) - x.top}px)`;
    const near = rows.filter((r) => r.id !== x.id && r.zone === zone(x.id)), seen = near.map((r) => ({ id: r.id, box: document.querySelector(`[data-sort="${CSS.escape(r.id)}"]`)?.getBoundingClientRect() })).filter((r) => !!r.box);
    const first = seen[0], last = seen.at(-1), hit = seen.find((r) => x.at >= r.box!.top && x.at < r.box!.bottom);
    if (hit) mark({ id: hit.id, after: x.at > hit.box!.top + hit.box!.height / 2 }); else if (first && x.at < first.box!.top) mark({ id: first.id, after: false }); else if (last && x.at >= last.box!.bottom) mark({ id: last.id, after: true });
  };
  const glide = () => {
    const x = g.current; if (!x?.up) return;
    if (x.box && x.moved) { const b = x.box.getBoundingClientRect(), d = x.at < b.top + EDGE ? -PACE : x.at > b.bottom - EDGE ? PACE : 0; if (d) { x.box.scrollTop += d; follow(); } }
    frame.current = requestAnimationFrame(glide);
  };
  /** Sans cela, le doigt ferait défiler la page au lieu de déplacer la ligne. React ne sait pas poser cette écoute-là. */
  const still = useCallback((el: HTMLElement | null) => { if (!el) return; const f = (e: TouchEvent) => { if (g.current?.up) e.preventDefault(); }; el.addEventListener('touchmove', f, { passive: false }); return () => el.removeEventListener('touchmove', f); }, []);
  const near = (id: string, step: 1 | -1) => { const all = rows.filter((r) => r.zone === zone(id)); return all[all.findIndex((r) => r.id === id) + step]; };
  return {
    /** « now » : une poignée, qui se déplace sans appui long. « menu » : ce qui s'ouvre quand on relâche sans bouger. */
    grab: (id: string, menu: () => void, now = false) => ({
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        held.current = false; const line = e.currentTarget.closest<HTMLElement>('[data-sort]'); if (e.button || !line || g.current) return;
        const box = line.closest<HTMLElement>('.scr'); g.current = { id, line, box, x: e.clientX, y: e.clientY, at: e.clientY, top: box?.scrollTop ?? 0, up: false, moved: false };
        const el = e.currentTarget, pointer = e.pointerId; if (now) el.setPointerCapture(pointer); else timer.current = window.setTimeout(() => { lift(); try { el.setPointerCapture(pointer); } catch { /* le doigt vient de se lever */ } }, 380);
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        const x = g.current; if (!x || x.id !== id) return;
        const far = Math.hypot(e.clientX - x.x, e.clientY - x.y) > 8; x.at = e.clientY;
        if (!x.up) { if (!far) return; if (!now) { stop(); return; } lift(); }
        if (far && !x.moved) { x.moved = true; frame.current = requestAnimationFrame(glide); }
        follow();
      },
      onPointerUp: () => {
        const x = g.current, to = spot.current; if (!x || x.id !== id) return;
        const { up, moved } = x; stop(); setTimeout(() => { held.current = false; }, 350);
        if (now && !up) { held.current = true; menu(); } else if (up && !moved) menu(); else if (up && to) { const ops = reorder(current(), table, id, to.id, to.after); if (ops.length) run(ops); }
      },
      onPointerCancel: () => { if (g.current?.id === id) stop(); },
      // Android et le clavier ouvrent aussi un menu par ce chemin ; pendant un appui, c'est le relâchement qui compte.
      onContextMenu: (e: MouseEvent) => { e.preventDefault(); if (!g.current && !held.current) menu(); },
      onClickCapture: (e: MouseEvent) => { if (held.current) { held.current = false; e.preventDefault(); e.stopPropagation(); } },
    }),
    still,
    look: (id: string) => (drag === id ? ' lifted' : over?.id === id && drag ? (over.after ? ' below' : ' above') : ''),
    /** « Monter » et « Descendre », dans le menu de la ligne. Null : elle est déjà au bout. */
    step: (id: string, by: 1 | -1): (() => void) | null => { const to = near(id, by); return to ? () => run(reorder(current(), table, id, to.id, by === 1)) : null; },
  };
}
export type Sort = ReturnType<typeof useSort>;
