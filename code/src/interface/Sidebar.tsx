import { useEffect, useRef, useState, type DragEvent, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { dissolveGroup, moveList } from '../coeur/actions';
import { binOf } from '../coeur/corbeille';
import { listEdge } from '../coeur/colors';
import { lastPosition, newId, sorted, type GroupRow, type ListRow } from '../coeur/schema';
import { counts } from '../coeur/views';
import { binMenu } from './Bin';
import { onBoard, swap } from './Board';
import { Dots, Icon, ListSign, type IconName } from './icons';
import { ContextMenu, type MenuItem } from './Menu';
import { Options } from './Options';
import { Rename } from './Rename';
import { askToss } from './trash';
import { mana, run, runWithUndo, say, useApp } from './store';
import { cloudIcon, cloudLine, isActive } from './compte';
import { useAccent } from './theme';

const TOP: [string, string, IconName][] = [['board', 'Tableau de bord', 'board'], ['day', 'Ma journée', 'day'], ['star', 'Important', 'star'], ['plan', 'Planifié', 'plan'], ['all', 'Toutes', 'all'], ['done', 'Effectuées', 'done'], ['l:tasks', 'Tâches', 'inbox']];
export const initials = (n: string) => n.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((x) => x[0]!.toUpperCase()).join('') || 'TM';

export function Sidebar({ view, go, customize, q, setQ, style, edge }: { view: string; go: (v: string) => void; /** Ouvre une liste avec son panneau « Personnaliser ». */ customize: (list: string) => void; q: string; setQ: (q: string) => void; style?: CSSProperties; /** Bord à glisser. */ edge?: ReactNode }) {
  const { state, settings, today, userName, version, update, cloud, lock } = useApp(), accent = useAccent(), n = counts(state, settings, today), news = update.phase === 'available' || update.phase === 'ready' || settings.seenVersion !== version, name = settings.name || userName || 'Todo Mana';
  const [adding, setAdding] = useState<null | 'list' | 'group'>(null), [draft, setDraft] = useState(''), [naming, setNaming] = useState<string | null>(null), [menu, setMenu] = useState<{ label: string; sign: ReactNode; x: number; y: number; items: MenuItem[] } | null>(null), [drag, setDrag] = useState<string | null>(null), [over, setOver] = useState<string | null>(null);
  const nav = useRef<HTMLDivElement>(null), on = (v: string) => view === v && !q.trim(), me = cloud.open ? 'sync' : 'settings';
  useEffect(() => { nav.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); }, [view]);

  const add = () => {
    const v = draft.trim(), id = newId();
    setAdding(null); setDraft('');
    if (!v) return;
    if (adding === 'group') { run([{ table: 'list_groups', id, set: { name: v, open: true, position: lastPosition(Object.values(state.list_groups)) } }]); say('Groupe créé. Glissez-y vos listes.'); setTimeout(() => nav.current?.scrollTo({ top: 1e6 }), 50); return; }
    run([{ table: 'lists', id, set: { name: v, position: lastPosition(Object.values(state.lists)) } }]); go('l:' + id);
  };
  const drop = (group: string | null, before: string | null) => (e: DragEvent) => { e.preventDefault(); if (drag) run(moveList(state, drag, group, before)); setDrag(null); setOver(null); };
  const hover = (key: string) => (e: DragEvent) => { if (!drag) return; e.preventDefault(); if (over !== key) setOver(key); };
  const item = (v: string, label: string, icon: IconName) => <button key={v} type="button" data-page={v} className={'ni hov' + (on(v) ? ' on' : '')} aria-current={on(v) ? 'page' : undefined} onClick={() => go(v)}><Icon n={icon} /><span className="grow cut">{label}</span><span className="n">{n[v] || ''}</span></button>;
  /** Ouvert au clavier, un menu n'a pas de position de souris : il se place sous son bouton. */
  const openMenu = (label: string, sign: ReactNode, items: MenuItem[]) => (e: MouseEvent) => { e.preventDefault(); const b = e.currentTarget.getBoundingClientRect(), hand = !e.clientX && !e.clientY; setMenu({ label, sign, items, x: hand ? b.left + 40 : e.clientX, y: hand ? b.bottom : e.clientY }); };
  const erase = (l: ListRow) => { const c = Object.values(state.tasks).filter((t) => t.list_id === l.id).length; askToss('list', [l.id], (l.emoji ? l.emoji + ' ' : '') + l.name, c ? 'Liste supprimée avec ses tâches' : 'Liste supprimée', { more: c > 1 ? `Ses ${c} tâches seront supprimées aussi.` : c ? 'Sa tâche sera supprimée aussi.' : undefined }); };
  const rename = (table: 'lists' | 'list_groups', x: ListRow | GroupRow, label: string) => <Rename name={x.name} label={label} done={(name) => { setNaming(null); if (name) run([{ table, id: x.id, set: { name } }]); }} />;
  const list = (l: ListRow) => { const v = 'l:' + l.id, edge = on(v) && naming !== l.id ? 'var(--accink)' : listEdge(l.color, accent), sign = <ListSign emoji={l.emoji} color={l.color} accent={accent} edge={edge} />;
    if (naming === l.id) return <div key={l.id} className={'ni naming' + (l.group_id ? ' in' : '')}>{sign}{rename('lists', l, 'Nom de la liste')}</div>;
    return (
    <div key={l.id} className="own" data-list={l.id} onContextMenu={openMenu(l.name, <ListSign emoji={l.emoji} color={l.color} accent={accent} edge={listEdge(l.color, accent)} />, [{ icon: 'pencil', label: 'Renommer', go: () => setNaming(l.id) }, { icon: 'palette', label: 'Personnalisation', go: () => customize(l.id) }, { icon: 'board', label: onBoard(state, settings, v) ? 'Retirer du tableau de bord' : 'Ajouter au tableau de bord', go: () => swap(v) }, { icon: 'trash', label: 'Supprimer la liste', red: true, go: () => erase(l) }])}><button type="button" className={'ni hov' + (on(v) ? ' on' : '') + (l.group_id ? ' in' : '') + (over === l.id && drag !== l.id ? ' over' : '')} aria-current={on(v) ? 'page' : undefined} onClick={() => go(v)} draggable
      onDragStart={(e) => { setDrag(l.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', l.name); }} onDragOver={hover(l.id)} onDrop={drop(l.group_id, l.id)} onDragEnd={() => { setDrag(null); setOver(null); }}>
      {sign}<span className="grow cut">{l.name}</span><span className="n">{n[v] || ''}</span></button><button type="button" className={'dot' + (on(v) ? ' on' : '')} aria-label={'Renommer la liste ' + l.name} data-tip="Renommer" onClick={() => setNaming(l.id)}><Dots size={16} /></button></div>); };
  const lists = sorted(state.lists), groups = sorted(state.list_groups), free = lists.filter((l) => !l.group_id || !state.list_groups[l.group_id]);
  const dissolve = (g: GroupRow) => runWithUndo(dissolveGroup(state, g.id), 'Groupe dissous, ses listes sont gardées');
  const group = (g: GroupRow) => { const inside = lists.filter((l) => l.group_id === g.id), key = 'g:' + g.id, fold = <Icon n={g.open ? 'down' : 'right'} size={14} w={2.4} />; return (
    <div key={g.id} style={{ display: 'contents' }}>
      {naming === g.id ? <div className="gh naming">{fold}{rename('list_groups', g, 'Nom du groupe')}</div>
        : <div className={'gh' + (over === key ? ' over' : '')} data-group={g.id} onDragOver={hover(key)} onDrop={drop(g.id, null)} onContextMenu={openMenu(g.name, <Icon n="group" />, [{ icon: 'pencil', label: 'Renommer', go: () => setNaming(g.id) }, { icon: 'group', label: 'Dissoudre le groupe', go: () => dissolve(g) }])}><button type="button" className="hov" aria-expanded={g.open} onClick={() => run([{ table: 'list_groups', id: g.id, set: { open: !g.open } }])}>{fold}<span className="cut">{g.name}</span></button><button type="button" className="ib s hov" aria-label={'Renommer le groupe ' + g.name} data-tip="Renommer" onClick={() => setNaming(g.id)}><Dots size={16} /></button></div>}
      {g.open && (inside.length ? inside.map(list) : <div className="hint" onDragOver={hover(key)} onDrop={drop(g.id, null)}>Groupe vide : glissez-y une liste</div>)}
    </div>); };

  return (
    <nav className="side" aria-label="Menu principal" style={style}>{edge}
      <div className="who"><button type="button" className={'me hov' + (on(me) ? ' here' : '')} data-tip={cloud.email ? cloud.email : cloud.open ? 'Ouvrir « Gestion du compte »' : 'Ouvrir « Paramètres »'} aria-current={on(me) ? 'page' : undefined} onClick={() => go(me)}>
        <span className="av" aria-hidden="true">{initials(name)}</span><span className="grow"><span className="cut" style={{ display: 'block', fontWeight: 700 }}>{name}</span><span className="cut mut" style={{ display: 'block', fontSize: 13 }}>{cloud.email ? cloud.email : cloud.open ? cloudLine(cloud) : 'Sur ce PC'}</span></span>
        {(isActive(cloud) || (cloud.open && !cloud.email && cloud.problem)) && <span role="img" aria-label={cloudLine(cloud)} data-tip={cloudLine(cloud)} style={{ lineHeight: 0 }}><Icon n={cloudIcon(cloud)} /></span>}<Icon n="right" size={16} w={2.2} />
        </button>
        {lock.kind && settings.lockButton && mana.lockNow && <button type="button" className="shut" aria-label="Verrouiller Todo Mana" data-tip="Verrouiller Todo Mana" onClick={() => mana.lockNow!()}><Icon n="lock" size={22} w={2} /></button>}</div>
      <div className="find"><Icon n="search" size={18} w={2} /><input id="find" className="field" type="search" aria-label="Rechercher" placeholder="Rechercher" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div className="nav scr" ref={nav}>
        {TOP.map((x) => item(...x))}
        <div className="binrow" onContextMenu={openMenu('Corbeille', <Icon n="trash" size={18} />, binMenu(binOf(state), () => go('bin')))}>{item('bin', 'Corbeille', 'trash')}</div><div className="sep" />
        {settings.useCalendar && item('cal', 'Calendrier', 'cal')}{settings.useNotes && item('notes', 'Notes', 'note')}{settings.usePins && item('pins', 'Pense-bêtes', 'pin')}{(settings.useCalendar || settings.useNotes || settings.usePins) && <div className="sep" />}
        {free.map(list)}
        {drag && state.lists[drag]?.group_id && <div className={'hint' + (over === 'free' ? ' over' : '')} style={{ borderRadius: 8, paddingLeft: 12 }} onDragOver={hover('free')} onDrop={drop(null, null)}>Déposer ici pour sortir du groupe</div>}
        {groups.map(group)}
      </div>
      <div className="adds">{adding
        ? <><input className="field" autoFocus aria-label={adding === 'group' ? 'Nom du groupe' : 'Nom de la liste'} placeholder={adding === 'group' ? 'Nom du groupe' : 'Nom de la liste'} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); if (e.key === 'Escape') { e.stopPropagation(); setAdding(null); setDraft(''); } }} /><button type="button" className="btn" onClick={add}>OK</button></>
        : <><button type="button" className="hov" aria-label="Nouvelle liste" onClick={() => setAdding('list')}><Icon n="plus" size={18} w={2} />Liste</button><button type="button" className="hov" aria-label="Nouveau groupe" onClick={() => setAdding('group')}><Icon n="group" size={18} w={2} />Groupe</button></>}</div>
      <Options view={q.trim() ? '' : view} go={go} news={news} />
      {menu && <ContextMenu key={menu.label + menu.x + menu.y} {...menu} close={() => setMenu(null)} />}
    </nav>
  );
}
