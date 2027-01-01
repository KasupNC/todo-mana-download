/** Page « Tableau de bord » : des modules à choisir et à déplacer. Chacun montre le début d'une page. */
import { useEffect, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { pinContent, toggleTask } from '../coeur/actions';
import { boardOf, moduleContent, modules, moveModule, ROWS, shownModules, swapModule, type Module } from '../coeur/board';
import { inkOn, listSheet } from '../coeur/colors';
import { longDay } from '../coeur/dates';
import type { PinRow, State, TaskRow } from '../coeur/schema';
import { setting, type Settings } from '../coeur/settings';
import { taskMeta } from '../coeur/views';
import { Marks } from './Categories';
import { Check, Grip, Icon, IconButton, ListSign, type IconName } from './icons';
import { ContextMenu, type MenuItem } from './Menu';
import { current, mana, options, run, runWithUndo, save, say, useApp } from './store';
import { backgroundOf, wallOf } from './fonds';
import { toggled } from './Tasks';
import { useAccent, useDark } from './theme';

export const onBoard = (s: State, o: Settings, id: string): boolean => boardOf(s, o).includes(id);
/** Ajoute ou retire un module, avec « Annuler ». Aucune tâche ne change. */
export function swap(id: string): void {
  const s = current(), board = boardOf(s, options());
  runWithUndo([setting('board', swapModule(s, board, id))], board.includes(id) ? 'Module retiré du tableau de bord' : 'Module ajouté au tableau de bord');
}
const SIGN: Record<string, IconName> = { day: 'day', star: 'star', plan: 'plan', all: 'all', done: 'done', 'l:tasks': 'inbox', notes: 'note', pins: 'pin' };
function Sign({ m }: { m: Module }) { const accent = useAccent(); return SIGN[m.id] ? <Icon n={SIGN[m.id]!} /> : <ListSign emoji={m.emoji} color={m.color} accent={accent} />; }

interface Props { go: (v: string) => void; /** Ouvre une page avec le détail d'une tâche. */ open: (view: string, task: string) => void; openNote: (id: string) => void; customize: (list: string) => void }
export function BoardPage({ go, open, openNote, customize }: Props) {
  const { state, settings: o, today } = useApp(), [choosing, setChoosing] = useState(false), [menu, setMenu] = useState<{ m: Module; x: number; y: number } | null>(null), [drag, setDrag] = useState<{ id: string; board: string[] } | null>(null);
  const grid = useRef<HTMLDivElement>(null), after = useRef<string | null>(null), board = boardOf(state, o), before = useRef(board), shown = shownModules(state, o, drag?.board);
  // Déplacer un module dans la page lui fait perdre le clavier : on le lui rend. Un module ajouté est amené sous les yeux.
  useEffect(() => {
    const find = (id: string) => grid.current?.querySelector<HTMLElement>(`[data-mod="${CSS.escape(id)}"]`), fresh = board.find((id) => !before.current.includes(id)); before.current = board;
    if (after.current) { find(after.current)?.querySelector<HTMLElement>('.grip')?.focus(); after.current = null; } else if (fresh) find(fresh)?.scrollIntoView({ block: 'nearest' });
  }, [board.join()]);
  useEffect(() => { const key = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) setChoosing(false); }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); }, []);
  const nudge = (id: string) => (e: KeyboardEvent) => {
    const d = ({ ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 } as Record<string, number>)[e.key], to = d && shown[shown.findIndex((m) => m.id === id) + d];
    if (!d) return;
    e.preventDefault(); if (to) { after.current = id; save('board', moveModule(board, id, to.id)); }
  };
  const drop = (e: DragEvent) => { if (!drag) return; e.preventDefault(); if (drag.board.join() !== board.join()) save('board', drag.board); setDrag(null); };
  const items = (m: Module): MenuItem[] => [
    { icon: 'open', label: 'Ouvrir', go: () => go(m.id) }, ...(m.group === 'Vos listes' ? [{ icon: 'palette', label: 'Personnalisation', go: () => customize(m.id.slice(2)) } as MenuItem] : []),
    { icon: 'close', label: 'Retirer du tableau de bord', go: () => swap(m.id) },
  ];
  const menuOf = (m: Module) => (e: MouseEvent) => { e.preventDefault(); const b = e.currentTarget.getBoundingClientRect(), hand = !e.clientX && !e.clientY; setMenu({ m, x: hand ? b.left + 40 : e.clientX, y: hand ? b.top + 44 : e.clientY }); };
  return (<>
    <main className="main">
      <div className="head"><div style={{ flex: '1 1 240px' }}><h1>Tableau de bord</h1><div className="sub">{longDay(today)}</div></div><button type="button" className="btn" data-tip="Ajouter ou retirer des modules" aria-expanded={choosing} style={{ padding: '0 14px' }} onClick={() => setChoosing(!choosing)}><Icon n="mods" size={18} w={2} />Modules</button></div>
      <div className={'board scr' + (choosing ? ' fixing' : '')}>
        {!shown.length && <div className="empty"><p style={{ marginBottom: 16 }}>Votre tableau de bord est vide. Affichez-y vos catégories, vos listes{o.useNotes ? ' et vos notes' : ''}.</p><button type="button" className="btn big" onClick={() => setChoosing(true)}>Choisir les modules</button></div>}
        <div className="mods" ref={grid} onDragOver={(e) => { if (drag) e.preventDefault(); }} onDrop={drop}>{shown.map((m) => (
          <section key={m.id} className={'mod' + (drag?.id === m.id ? ' lifted' : '')} data-mod={m.id} aria-label={m.name} style={{ position: 'relative' }} onContextMenu={menuOf(m)} onDragOver={() => { if (drag && drag.id !== m.id) setDrag({ id: drag.id, board: moveModule(drag.board, drag.id, m.id) }); }}>
            <ModuleBox m={m} go={go} open={open} openNote={openNote} nudge={nudge(m.id)} start={(e) => { const box = e.currentTarget.closest('.mod'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', m.name); if (box) e.dataTransfer.setDragImage(box, 24, 24); setTimeout(() => setDrag({ id: m.id, board: boardOf(current(), options()) })); }} end={() => setDrag(null)} />
          </section>))}</div>
      </div>
      {menu && <ContextMenu key={menu.m.id + menu.x + menu.y} label={menu.m.name} x={menu.x} y={menu.y} items={items(menu.m)} close={() => setMenu(null)} />}
    </main>
    {choosing && <Chooser close={() => setChoosing(false)} />}
  </>);
}

/** La couleur ou le fond d'écran de la page que montre le module. */
function useLook(m: Module): CSSProperties {
  const accent = useAccent(), dark = useDark(), wall = wallOf(m.group === 'Autres' ? null : backgroundOf(m.id));
  if (!wall) return { background: m.group === 'Vos listes' ? listSheet(m.color, accent, dark) : 'var(--soft)' };
  const white = dark || wall.tone === 'd', veil = dark ? 'linear-gradient(rgba(22,14,54,.5),rgba(22,14,54,.5))' : white ? 'linear-gradient(180deg,rgba(12,9,24,.5),rgba(12,9,24,0) 110px)' : 'linear-gradient(180deg,rgba(255,255,255,.6),rgba(255,255,255,0) 110px)';
  return { color: white ? '#FFFFFF' : '#1E1A36', background: `${veil}, ${wall.url} ${wall.pos} / cover no-repeat` };
}
function ModuleBox({ m, go, open, openNote, nudge, start, end }: { m: Module; go: (v: string) => void; open: Props['open']; openNote: Props['openNote']; nudge: (e: KeyboardEvent) => void; start: (e: DragEvent<HTMLElement>) => void; end: () => void }) {
  const { state, settings: o, today } = useApp(), c = moduleContent(state, m.id, o, today), look = useLook(m), more = c.total - ROWS;
  return (<div className="mi" style={look}>
    <div className="mt" draggable data-tip="Glisser pour déplacer" onDragStart={start} onDragEnd={end}><h2><button type="button" data-tip={`Ouvrir « ${m.name} »`} onClick={() => go(m.id)}><Sign m={m} /><span className="grow cut">{m.name}</span><span className="n">{c.count || ''}</span></button></h2>
      <div className="tools"><button type="button" className="grip" aria-label={`Déplacer « ${m.name} », flèches du clavier`} data-tip="Glisser pour déplacer" onKeyDown={nudge}><Grip /></button>
        <button type="button" aria-label={`Retirer « ${m.name} » du tableau de bord`} data-tip="Retirer du tableau de bord" onClick={() => swap(m.id)}><Icon n="close" size={16} w={2.3} /></button></div></div>
    <div className="mb">
      {c.tasks.slice(0, ROWS).map((t) => <Row key={t.id} t={t} showList={m.group === 'Menu' && m.id !== 'l:tasks'} open={() => open(m.id, t.id)} />)}
      {c.notes.slice(0, ROWS).map((n) => <button key={n.id} type="button" className="mn" data-tip="Ouvrir la note" onClick={() => openNote(n.id)}><b className="cut">{n.title || 'Sans titre'}</b><span className="cut mut">{n.body.split('\n').find((x) => x.trim()) ?? 'Note vide'}</span></button>)}
      {c.pins.slice(0, ROWS).map((p) => { const [title, first] = lines(state, p); return <button key={p.id} type="button" className="mn hand" data-tip="Poser sur le bureau" style={{ background: p.color, color: inkOn(p.color) }} onClick={() => put(p.id)}><b className="cut">{title}</b>{first && <span className="cut">{first}</span>}</button>; })}
      {!c.total && <p className="mn mut">{c.empty}</p>}
      {more > 0 && <button type="button" className="mo" onClick={() => go(m.id)}>{more > 1 ? `${more} autres` : '1 autre'}</button>}
    </div></div>);
}
/** Les deux premières lignes d'un pense-bête. */
function lines(s: State, p: PinRow): [string, string | undefined] {
  const c = pinContent(s, p), all = (c.text !== null ? c.text.split('\n') : c.items.map((i) => i.text)).filter((x) => x.trim());
  return c.head ? [c.head, all[0]] : [all[0] ?? 'Pense-bête vide', all[1]];
}
function put(id: string): void {
  const there = !!current().pin_windows[id]?.shown;
  if (!there) run([{ table: 'pin_windows', id, set: { shown: true } }]);
  mana.flashPin(id); say(there ? 'Ce pense-bête est déjà sur le bureau' : 'Pense-bête posé sur le bureau');
}
function Row({ t, showList, open }: { t: TaskRow; showList: boolean; open: () => void }) {
  const { state, today } = useApp(), m = taskMeta(state, t, showList, today);
  // La tâche cochée quitte le module : « Annuler » la fait revenir.
  const toggle = () => { const ops = toggleTask(state, t.id, today); runWithUndo(ops, t.done ? 'Tâche rouverte' : toggled(t, today) || 'Tâche terminée'); };
  return (
    <div className="mr"><button type="button" className="c" aria-label={(t.done ? 'Rouvrir : ' : 'Terminer : ') + t.title} aria-pressed={t.done} onClick={toggle}><Check on={t.done} size={19} /></button>
      <button type="button" className="t" onClick={open}><span className={'tt' + (t.done ? ' struck' : '')}>{t.title}</span>{m.text && <span className={'m' + (m.late ? ' late' : '')}>{m.text}</span>}<Marks x={t} /></button>
      {t.star && <span role="img" aria-label="Importante" style={{ marginRight: 9, lineHeight: 0, color: 'var(--accline)' }}><Icon n="star" size={17} w={1.7} fill="var(--acc)" /></span>}</div>
  );
}

/** Panneau « Modules » : un interrupteur pour chaque module possible. */
function Chooser({ close }: { close: () => void }) {
  const { state, settings: o } = useApp(), all = modules(state, o), board = boardOf(state, o);
  return (
    <aside className="det" aria-label="Modules du tableau de bord"><div className="row" style={{ padding: '14px 10px 6px 18px' }}><h2 className="grow" style={{ fontSize: 17 }}>Modules</h2><IconButton label="Fermer" n="close" size={17} onClick={close} /></div>
      <div className="scr choose"><p className="mut" style={{ fontSize: 14 }}>Choisissez ce que votre tableau de bord affiche. Pour déplacer un module, glissez-le par son titre.</p>
        {(['Menu', 'Vos listes', 'Autres'] as const).map((g) => [g, all.filter((m) => m.group === g)] as const).filter(([, l]) => l.length).map(([g, l]) => <section key={g}><h3>{g}</h3><div className="box">{l.map((m) => <div key={m.id} className="set"><Sign m={m} /><span className="grow cut">{m.name}</span><button type="button" className="switch" role="switch" aria-checked={board.includes(m.id)} aria-label={`Afficher « ${m.name} »`} onClick={() => save('board', swapModule(state, board, m.id))}><i /></button></div>)}</div></section>)}
      </div></aside>
  );
}
