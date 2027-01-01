import { useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from 'react';
import { addTask, moveList, nextOf, pinFor, toggleTask } from '../coeur/actions';
import { LEVELS } from '../coeur/categories';
import { listPaper, listSheet, LIST_COLORS, PAPER, type Accent } from '../coeur/colors';
import { onDay } from '../coeur/dates';
import { EMOJIS } from '../coeur/emojis';
import { DEFAULT_LIST, sorted, type NoteRow, type TaskRow } from '../coeur/schema';
import { buildView, SMART, taskMeta } from '../coeur/views';
import { WALLS } from '../coeur/walls';
import { CategoryDialog, Marks } from './Categories';
import { backgroundOf, chooseImage, images, isHere, lastImage, setBackground, wallOf } from './fonds';
import { Check, Icon, IconButton } from './icons';
import { ContextMenu, type MenuItem } from './Menu';
import { Rename } from './Rename';
import { deleteTasks, TasksMenu, useSeveral, type At, type Several } from './Several';
import { useSort, type Sort } from './sort';
import { PrintButtons } from './Print';
import { askToss } from './trash';
import { current, mana, options, run, runWithUndo, save, say, useApp } from './store';
import { useAccent, useDark } from './theme';

/** Pose le pense-bête d'une liste, d'une tâche ou d'une note, ou le retrouve s'il existe déjà. */
export function pin(kind: 'list' | 'task' | 'note', ref: string, color: string): void {
  const r = pinFor(current(), kind, ref, color, options().pinsOnTop);
  run(r.ops); mana.flashPin(r.id);
  say(r.what === 'new' ? 'Pense-bête posé sur le bureau' : r.what === 'back' ? 'Pense-bête remis sur le bureau' : 'Ce pense-bête est déjà sur le bureau');
}

const BACK = 'Choisir un fond d’écran';

export function TasksPage({ view, q, sel, pick, openNote, cz, setCz }: { view: string; q: string; sel: string | null; pick: (id: string | null) => void; openNote: (id: string) => void; cz: string | null; setCz: (tab: string | null) => void }) {
  const { state, settings, today } = useApp(), accent = useAccent(), dark = useDark(), v = buildView(state, view, q, settings, today);
  const [draft, setDraft] = useState(''), box = useRef<HTMLInputElement>(null);
  const searching = !!q.trim(), id = view.startsWith('l:') ? view.slice(2) : null, cur = id && !searching ? state.lists[id] : undefined, styled = !searching && (!!id || SMART.includes(view));
  const bg = styled ? backgroundOf(view) : null, photo = wallOf(bg);
  const veil = photo && (dark ? (photo.tone === 'l' ? 'linear-gradient(rgba(22,14,54,.66),rgba(22,14,54,.66))' : 'linear-gradient(rgba(22,14,54,.34),rgba(22,14,54,.34))') : photo.tone === 'd' ? 'linear-gradient(180deg,rgba(12,9,24,.5),rgba(12,9,24,0) 200px)' : 'linear-gradient(180deg,rgba(255,255,255,.55),rgba(255,255,255,0) 200px)');
  const style: CSSProperties = { background: photo ? `${veil}, ${photo.url} ${photo.pos} / cover no-repeat` : cur ? listSheet(cur.color, accent, dark) : 'var(--sheet)' };
  const add = () => {
    const title = draft.trim();
    if (!title) return;
    run(addTask(state, { list: id ?? DEFAULT_LIST, title, my_day: view === 'day' ? today : null, star: view === 'star', due: view === 'plan' ? today : null }, settings.newFirst).ops); setDraft('');
  };
  // « Terminées » se range par date de fin, et une recherche mélange les listes : on n'y change pas l'ordre.
  const loose = searching || view === 'done' ? [] : v.groups.flatMap((g) => g.tasks.filter((t) => !t.done).map((t) => ({ id: t.id, zone: [g.key, view === 'plan' && t.due, settings.starFirst && view !== 'plan' && t.star].join() })));
  const sort = useSort('tasks', loose), free = new Set(loose.map((x) => x.id));
  const order = v.groups.flatMap((g) => (!g.title || !settings.shut[g.key] ? g.tasks.map((t) => t.id) : [])), [menu, setMenu] = useState<At | null>(null);
  // Une tâche ouverte compte comme la première choisie ; son détail se ferme, car il n'en montre qu'une.
  const many = useSeveral(order, { seed: sel, start: () => pick(null), remove: (ids) => deleteTasks(ids, () => many.clear()) });
  const nothing = !v.groups.length && !v.notes.length;
  return (
    <main className={'main' + (photo ? ' photo' : '') + (photo && (dark || photo.tone === 'd') ? ' white' : '')} style={style}>
      <div className="head"><div style={{ flex: '1 1 200px', minWidth: 0 }}><h1>{v.emoji && <span aria-hidden="true" style={{ marginRight: 10, fontWeight: 400 }}>{v.emoji}</span>}{v.title}</h1>{v.subtitle && <div className="sub">{v.subtitle}</div>}</div>
        {styled && <div className="row" style={{ gap: 6 }}>
          {id && settings.usePins && <button type="button" className="btn pin" data-tip="Afficher le pense-bête de cette liste" style={{ padding: '0 14px' }} onClick={() => pin('list', id, listPaper(cur?.color, accent))}><Icon n="pin" size={18} w={1.9} />Pense-bête</button>}
          <PrintButtons sheet={{ what: 'list', view, title: v.title }} className="ib card" />
          <IconButton className="card" label={cur ? 'Personnaliser la liste' : BACK} n="palette" onClick={() => { pick(null); setCz(cur ? 'general' : 'fond'); }} /></div>}
      </div>
      <div className="list scr" {...sort.area} onClick={(e) => { if (e.target === e.currentTarget) many.clear(); }}>
        {v.groups.map((g) => { const open = !g.title || !settings.shut[g.key]; return (
          <div key={g.key} style={{ display: 'contents' }}>
            {g.title && <button type="button" className="gt" aria-expanded={open} onClick={() => save('shut', { ...settings.shut, [g.key]: open })}><Icon n={open ? 'down' : 'right'} size={16} w={2.2} /><span className="cut">{g.title}</span><span className="mut">{g.tasks.length}</span></button>}
            {open && g.tasks.map((t) => <TaskLine key={t.id} t={t} on={sel === t.id} showList={v.showList} sort={free.has(t.id) ? sort : undefined} many={many} group={setMenu} pick={() => { many.clear(); many.from(t.id); pick(sel === t.id ? null : t.id); }} />)}
          </div>); })}
        {v.notes.length > 0 && <><div className="gt">Notes<span className="mut">{v.notes.length}</span></div>{v.notes.map((n: NoteRow) => <button key={n.id} type="button" className="nl" onClick={() => openNote(n.id)}><b className="cut">{n.title || 'Sans titre'}</b><span className="cut">{n.body.split('\n').find((x) => x.trim()) ?? 'Note vide'}</span></button>)}</>}
        {nothing && <div className="empty">{v.empty}</div>}
      </div>
      {menu && many.ids.length > 1 && <TasksMenu key={menu.x + '-' + menu.y} ids={many.ids} at={menu} close={() => setMenu(null)} clear={() => { setMenu(null); many.clear(); }} />}
      {v.canAdd && <div className="add"><div><label htmlFor="add"><Icon n="plus" size={22} w={2.2} /></label><input ref={box} id="add" aria-label="Nouvelle tâche" placeholder="Ajouter une tâche" value={draft} maxLength={2000} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e: KeyboardEvent) => { if (e.key === 'Enter') add(); }} /><button type="button" className="send" aria-label="Ajouter la tâche" data-tip="Ajouter la tâche" disabled={!draft.trim()} onClick={() => { add(); box.current?.focus(); }}><Icon n="send" size={20} w={2} /></button></div></div>}
      {cz && styled && <Customize view={view} tab={cz} setTab={setCz} accent={accent} dark={dark} bg={bg} />}
    </main>
  );
}

/** Ce qu'on dit d'une tâche répétée qu'on vient de cocher. */
export function toggled(t: TaskRow, today: string): string {
  if (t.done || !t.repeat || !t.due) return '';
  const next = nextOf(t, today); return next ? `Tâche terminée. La prochaine est prévue ${onDay(next, today)}.` : 'Tâche terminée. C’était la dernière fois.';
}
function TaskLine({ t, on, showList, sort, pick, many, group }: { many: Several; /** Clic droit sur plusieurs tâches choisies. */ group: (at: At) => void; t: TaskRow; on: boolean; showList: boolean; /** Absent : cette ligne ne se déplace pas. */ sort?: Sort; pick: () => void }) {
  const { state, today } = useApp(), m = taskMeta(state, t, showList, today), [naming, setNaming] = useState(false), [menu, setMenu] = useState<{ x: number; y: number } | null>(null), [cats, setCats] = useState(false), inDay = t.my_day === today;
  const toggle = () => { const ops = toggleTask(state, t.id, today), said = toggled(t, today); if (said) runWithUndo(ops, said); else run(ops); };
  const items: MenuItem[] = [
    { icon: 'pencil', label: 'Renommer', go: () => setNaming(true) }, { icon: 'day', label: inDay ? 'Retirer de Ma journée' : 'Ajouter à Ma journée', go: () => run([{ table: 'tasks', id: t.id, set: { my_day: inDay ? null : today } }]) },
    { icon: 'tag', label: 'Catégories', go: () => setCats(true) },
    { icon: 'flag', label: 'Criticité', go: () => {}, choices: LEVELS.map(([k, name]) => ({ name, on: t.level === k, go: () => run([{ table: 'tasks', id: t.id, set: { level: t.level === k ? null : k } }]) })) },
    { icon: 'trash', label: 'Supprimer la tâche', red: true, go: () => askToss('task', [t.id], t.title, 'Tâche supprimée') },
  ];
  const open = (e: MouseEvent) => { e.preventDefault(); const b = e.currentTarget.getBoundingClientRect(), hand = !e.clientX && !e.clientY, at = { x: hand ? b.left + 48 : e.clientX, y: hand ? b.bottom : e.clientY }; if (many.has(t.id) && many.ids.length > 1) { group(at); return; } many.clear(); setMenu(at); };
  if (naming) return <div className="task naming" data-task={t.id}><span className="c"><Check on={t.done} /></span><Rename name={t.title} label="Nom de la tâche" max={2000} done={(title) => { setNaming(false); if (title) run([{ table: 'tasks', id: t.id, set: { title } }]); }} /></div>;
  return (
    <div className={'task' + (on ? ' on' : '') + (many.has(t.id) ? ' many' : '') + (sort?.look(t.id) ?? '')} data-task={t.id} onContextMenu={open} {...many.line(t.id)} {...sort?.handle(t.id)} {...sort?.spot(t.id)}>
      <button type="button" className="c" aria-label={(t.done ? 'Rouvrir : ' : 'Terminer : ') + t.title} aria-pressed={t.done} onClick={toggle}><Check on={t.done} /></button>
      <button type="button" className="t" aria-pressed={many.ids.length ? many.has(t.id) : undefined} onClick={(e) => { if (e.detail < 2) pick(); }} onDoubleClick={(e) => { if (!e.ctrlKey && !e.shiftKey) setNaming(true); }} onKeyDown={(e) => { if (e.key === 'F2') { e.preventDefault(); setNaming(true); } else if (e.altKey) sort?.nudge(t.id)(e); }}><span className={'tt' + (t.done ? ' struck' : '')}>{t.title}</span>{m.text && <span className={'m' + (m.late ? ' late' : '')}>{m.text}</span>}<Marks x={t} /></button>
      <button type="button" className="c" aria-label={(t.star ? 'Retirer des importantes : ' : 'Marquer comme importante : ') + t.title} aria-pressed={t.star} onClick={() => run([{ table: 'tasks', id: t.id, set: { star: !t.star } }])}><Icon n="star" size={21} w={1.7} fill={t.star ? 'var(--acc)' : 'none'} style={{ color: t.star ? 'var(--accline)' : 'var(--mut)' }} /></button>
      {menu && <ContextMenu key={menu.x + '-' + menu.y} label={t.title} sign={<Check on={t.done} size={18} />} x={menu.x} y={menu.y} items={items} close={() => setMenu(null)} />}
      {cats && <CategoryDialog table="tasks" ids={[t.id]} close={() => setCats(false)} />}
    </div>
  );
}

function Customize({ view, tab, setTab, accent, dark, bg }: { view: string; tab: string; setTab: (t: string | null) => void; accent: Accent; dark: boolean; bg: string | null }) {
  const { state } = useApp(), id = view.slice(2), l = view.startsWith('l:') ? state.lists[id] : undefined, t = l ? tab : 'fond', close = () => setTab(null), label = l ? 'Personnaliser la liste' : BACK;
  const set = (x: Partial<Pick<NonNullable<typeof l>, 'name' | 'color' | 'emoji'>>) => run([{ table: 'lists', id, set: x }]);
  const image = bg?.startsWith('image:') ? bg.slice(6) : lastImage[view], mine = image && isHere(image) ? image : null;
  if (mine) lastImage[view] = mine;
  const typed = (v: string) => { const g = [...new Intl.Segmenter('fr', { granularity: 'grapheme' }).segment(v.trim())].map((x) => x.segment).filter((x) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(x)).pop(); if (g || !v.trim()) set({ emoji: g ?? '' }); };
  const wallButton = (k: string | null, name: string, look: string) => <button key={k ?? 'aucun'} type="button" className={'wl' + (bg === k ? ' on' : '')} aria-pressed={bg === k} onClick={() => setBackground(view, k)}><span style={{ background: look }} />{name}</button>;
  return (<>
    <button type="button" className="back" aria-label="Fermer la personnalisation" tabIndex={-1} onClick={close} />
    <section className="cz" aria-label={label}>
      <div className="row" style={{ padding: '12px 10px 8px 18px' }}><strong className="grow" style={{ fontSize: 17 }}>{label}</strong><IconButton label="Fermer" n="close" size={17} onClick={close} /></div>
      {l && <div className="row" style={{ gap: 6, padding: '0 18px 10px' }}>{[['general', 'Général'], ['emoji', 'Émoji'], ['fond', 'Fond d’écran']].map(([k, name]) => <button key={k} type="button" className={'chip grow' + (t === k ? ' on' : '')} aria-pressed={t === k} onClick={() => setTab(k!)}>{name}</button>)}</div>}
      <div className="scr" style={{ flex: 1, padding: '0 18px 18px' }}>
        {l && t === 'general' && <>
          <label className="lab" htmlFor="lname" style={{ marginTop: 6 }}>Nom</label><input id="lname" className="field" value={l.name} onChange={(e) => set({ name: e.target.value })} onBlur={() => { if (!l.name.trim()) set({ name: 'Liste' }); }} />
          <div className="lab">Couleur</div><div className="wrap" style={{ gap: 9 }}>{[[null, 'Couleur principale', accent.c] as const, ...LIST_COLORS.filter(([k]) => k !== 'jaune' || accent.id !== 'jaune').map(([k, n]) => [k, n, PAPER[k]!] as const)].map(([k, n, c]) => <button key={n} type="button" className={'sw' + (l.color === k ? ' on' : '')} aria-label={n} data-tip={n} aria-pressed={l.color === k} style={{ background: c }} onClick={() => set({ color: k })} />)}</div>
          <div className="lab">Groupe</div><div className="wrap" style={{ gap: 8 }}>{[{ id: null, name: 'Aucun' }, ...sorted(state.list_groups)].map((g) => <button key={g.id ?? 'aucun'} type="button" className={'chip' + ((l.group_id ?? null) === g.id ? ' on' : '')} aria-pressed={(l.group_id ?? null) === g.id} onClick={() => run(moveList(state, id, g.id, null))}>{g.name}</button>)}</div>
          <p className="mut" style={{ marginTop: 10, fontSize: 13 }}>Vous pouvez aussi glisser la liste vers un groupe dans le menu.</p></>}
        {l && t === 'emoji' && <>
          <div className="row" style={{ gap: 8, marginTop: 6 }}><span style={{ width: 40, height: 40, flex: 'none', borderRadius: 9, background: 'var(--soft)', display: 'grid', placeItems: 'center', fontSize: 22 }}>{l.emoji}</span><input className="field grow" aria-label="Autre émoji" placeholder="Autre émoji" value={l.emoji} onChange={(e) => typed(e.target.value)} /><button type="button" className="btn line" style={{ fontSize: 14, padding: '0 12px' }} onClick={() => set({ emoji: '' })}>Retirer</button></div>
          <p className="mut" style={{ marginTop: 8, fontSize: 13 }}>Windows + point ouvre la liste complète des émojis.</p>
          {EMOJIS.map((k) => <div key={k.name}><div className="lab" style={{ margin: '14px 0 6px' }}>{k.name}</div><div className="eg">{k.items.map((e) => <button key={e} type="button" className={'hov' + (l.emoji === e ? ' on' : '')} aria-label={'Émoji ' + e} aria-pressed={l.emoji === e} onClick={() => set({ emoji: e })}>{e}</button>)}</div></div>)}</>}
        {t === 'fond' && <>
          {l && <h3 className="lab" style={{ margin: '6px 0 10px' }}>{BACK}</h3>}
          <button type="button" className="btn" style={{ width: '100%', height: 46, margin: '0 0 14px' }} onClick={() => void chooseImage(view)}>Choisir une image sur ce PC</button>
          <div className="wg">{wallButton(null, 'Aucun', l ? listSheet(l.color, accent, dark) : 'var(--sheet)')}{WALLS.map((w) => wallButton(w.id, w.name, w.url + ' center bottom / cover no-repeat'))}{mine && wallButton('image:' + mine, 'Mon image', `url("${images.url(state.files[mine]!)}") center / cover no-repeat`)}</div></>}
      </div>
    </section></>);
}
