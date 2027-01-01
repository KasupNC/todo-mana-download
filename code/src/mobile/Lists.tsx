/** L'onglet « Listes » : le compte, la recherche, les catégories, les listes et leurs groupes, puis leurs actions. */
import { useState, type ReactNode } from 'react';
import { dissolveGroup, moveList } from '../coeur/actions';
import { accentOf, listPaper } from '../coeur/colors';
import { DEFAULT_LIST, lastPosition, newId, sorted, type ListRow, type Op, type State } from '../coeur/schema';
import { buildView, counts } from '../coeur/views';
import { cloudIcon, cloudLine, isActive } from '../interface/compte';
import { ListSign, Logo } from '../interface/icons';
import { output } from '../interface/Print';
import { current, options, run, runWithUndo, say, useApp } from '../interface/store';
import { askToss } from '../interface/trash';
import { BinLine } from './Bin';
import { onBoard, swapBoard } from './Board';
import { go, here, tab, useLook, type Place } from './nav';
import { askName, Body, choose, I, menu, useHold, type Sign } from './parts';
import { NoteCard } from './Notes';
import { homeSign, pinTo } from './Pins';
import { fullName, TaskCard } from './Tasks';

const TOP: [string, string, Sign][] = [['star', 'Important', 'star'], ['plan', 'Planifié', 'plan'], ['cal', 'Calendrier', 'cal'], ['all', 'Toutes', 'all'], ['done', 'Effectuées', 'done'], ['l:' + DEFAULT_LIST, 'Tâches', 'inbox']];
const initials = (n: string) => n.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((x) => x[0]!.toUpperCase()).join('');
/** La recherche reste écrite quand on revient de la tâche trouvée. */
const words = new WeakMap<Place, string>();

export function ListsPage({ place }: { place: Place }) {
  const { state, settings: o, today, cloud } = useApp(), { accent } = useLook(), [q, setQ] = useState(words.get(place) ?? ''), n = counts(state, o, today), lists = sorted(state.lists), groups = sorted(state.list_groups);
  const seek = (v: string) => { words.set(place, v); setQ(v); }, me = cloud.open ? 'sync' : 'settings';
  const smart = ([v, label, icon]: [string, string, Sign]) => <div key={v} className="li"><button type="button" onClick={() => go(v)}><I n={icon} /><span className="grow cut">{label}</span><span className="n">{n[v] || ''}</span></button></div>;
  const line = (l: ListRow, inside: boolean) => <ListLine key={l.id} l={l} n={n['l:' + l.id] ?? 0} inside={inside} sign={<ListSign emoji={l.emoji} color={l.color} accent={accent} />} />;
  return (
    <Body place={place} className="lists" label="Listes">
      <div style={{ height: 'calc(var(--top) + 8px)' }} />
      <button type="button" className="me" onClick={() => go(me)}>{o.name ? <span className="av" aria-hidden="true">{initials(o.name) || 'TM'}</span> : <Logo size={44} />}<span className="grow"><strong className="block cut">{o.name || 'Todo Mana'}</strong><span className="mut small block cut">{cloud.email ? cloud.email : cloud.open ? cloudLine(cloud) : 'Sur ce téléphone'}</span></span>{cloud.open && (isActive(cloud) || (!cloud.email && cloud.problem)) && <I n={cloudIcon(cloud)} />}</button>
      <label className="card find"><I n="search" size={22} /><input type="search" aria-label="Rechercher" placeholder="Rechercher" value={q} enterKeyHint="search" onChange={(e) => seek(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />{q && <button type="button" className="ib" aria-label="Effacer la recherche" onClick={() => seek('')}><I n="close" size={20} /></button>}</label>
      {q.trim() ? <Found q={q} /> : <>
        <div className="li"><button type="button" onClick={() => go('board')}><I n="board" /><span className="grow cut">Tableau de bord</span></button></div>{TOP.filter(([v]) => v !== 'cal' || o.useCalendar).map(smart)}<BinLine />
        {(lists.length > 0 || groups.length > 0) && <div className="menuline" />}
        {lists.filter((l) => !l.group_id || !state.list_groups[l.group_id]).map((l) => line(l, false))}
        {groups.map((g) => { const inside = lists.filter((l) => l.group_id === g.id); return (
          <div key={g.id}><div className="li"><button type="button" aria-expanded={g.open} style={{ fontWeight: 700 }} onClick={() => run([{ table: 'list_groups', id: g.id, set: { open: !g.open } }])}><I n={g.open ? 'down' : 'right'} /><span className="grow cut">{g.name}</span></button><button type="button" className="ib" aria-label={'Actions pour le groupe ' + g.name} onClick={() => groupMenu(g.id)}><I n="more" w={3} /></button></div>
            {g.open && (inside.length ? inside.map((l) => line(l, true)) : <p className="mut small" style={{ padding: '4px 12px 10px 50px' }}>Groupe vide. Rangez-y une liste avec son menu.</p>)}</div>); })}
        <div className="two" style={{ padding: '6px 4px 0' }}><button type="button" className="btn alt" onClick={newList}><I n="plus" />Liste</button><button type="button" className="btn alt" onClick={newGroup}><I n="group" />Groupe</button></div></>}
    </Body>
  );
}
function ListLine({ l, n, inside, sign }: { l: ListRow; n: number; inside: boolean; sign: ReactNode }) {
  const hold = useHold(() => listMenu(l.id));
  return <div className={'li' + (inside ? ' in' : '')} data-list={l.id}><button type="button" onClick={() => go('l:' + l.id)} {...hold}><span className="e" style={{ display: 'grid', placeItems: 'center' }}>{sign}</span><span className="grow cut">{l.name}</span><span className="n">{n || ''}</span></button><button type="button" className="ib" aria-label={'Actions pour la liste ' + l.name} onClick={() => listMenu(l.id)}><I n="more" w={3} /></button></div>;
}
function Found({ q }: { q: string }) {
  const { state, settings: o, today } = useApp(), v = buildView(state, 'all', q, o, today);
  return <div style={{ padding: '0 4px' }}><div className="tasks">{v.groups.flatMap((g) => g.tasks).map((t) => <TaskCard key={t.id} t={t} showList />)}{v.notes.map((n) => <NoteCard key={n.id} n={n} />)}</div>{!v.groups.length && !v.notes.length && <p className="card empty" role="status">{v.empty}</p>}</div>;
}

// ---------------------------------------------------------------- actions

function newList(): void { askName({ title: 'Nouvelle liste', yes: 'Créer la liste', value: '', done: (name) => { const id = newId(); run([{ table: 'lists', id, set: { name, position: lastPosition(Object.values(current().lists)) } }]); go('l:' + id); } }); }
function newGroup(): void { askName({ title: 'Nouveau groupe', yes: 'Créer le groupe', value: '', done: (name) => { run([{ table: 'list_groups', id: newId(), set: { name, open: true, position: lastPosition(Object.values(current().list_groups)) } }]); say('Groupe créé. Rangez-y une liste avec son menu.'); } }); }
/** Les listes rangées au même endroit, dans l'ordre. */
const mates = (s: State, l: ListRow) => { const at = (x: ListRow) => (x.group_id && s.list_groups[x.group_id] ? x.group_id : null); return sorted(s.lists).filter((x) => at(x) === at(l)); };

export function listMenu(id: string): void {
  const s = current(), l = s.lists[id];
  if (!l) return;
  const all = mates(s, l), i = all.findIndex((x) => x.id === id), group = l.group_id && s.list_groups[l.group_id] ? l.group_id : null, view = 'l:' + id, on = onBoard(view), groups = sorted(s.list_groups);
  menu(fullName(s, id), [
    { icon: 'pencil', label: 'Renommer', go: () => askName({ title: 'Renommer la liste', yes: 'Renommer', value: l.name, done: (name) => run([{ table: 'lists', id, set: { name } }]) }) },
    { icon: 'palette', label: 'Personnaliser', go: () => go('cz', view) },
    options().usePins && { icon: homeSign(current(), 'list', id), label: homeSign(current(), 'list', id) === 'homeDone' ? 'Retirer de l’écran d’accueil' : 'Poser sur l’écran d’accueil', go: () => pinTo('list', id, listPaper(l.color, accentOf(options().accent, false))) },
    { icon: 'board', label: on ? 'Retirer du tableau de bord' : 'Mettre au tableau de bord', go: () => swapBoard(view) },
    { icon: 'print', label: 'Imprimer ou enregistrer en PDF', go: () => void output({ what: 'list', view, title: l.name }) },
    groups.length > 0 && { icon: 'group', label: 'Ranger dans un groupe', go: () => choose({ title: `Ranger « ${l.name} »`, rows: [[null, 'Hors d’un groupe'], ...groups.map((g) => [g.id, g.name] as const)], now: group, pick: (g: string | null) => run(moveList(current(), id, g, null)) }) },
    i > 0 && { icon: 'raise', label: 'Monter', go: () => run(moveList(current(), id, group, all[i - 1]!.id)) }, i < all.length - 1 && { icon: 'lower', label: 'Descendre', go: () => run(moveList(current(), id, group, all[i + 2]?.id ?? null)) },
    { icon: 'trash', label: 'Supprimer la liste', red: true, go: () => erase(l) },
  ]);
}
function erase(l: ListRow): void {
  const c = Object.values(current().tasks).filter((t) => t.list_id === l.id).length;
  askToss('list', [l.id], (l.emoji ? l.emoji + ' ' : '') + l.name, c ? 'Liste supprimée avec ses tâches' : 'Liste supprimée', { more: c > 1 ? `Ses ${c} tâches seront supprimées aussi.` : c ? 'Sa tâche sera supprimée aussi.' : undefined, before: () => { if (here().id === 'l:' + l.id || here().view === 'l:' + l.id) tab('lists'); } });
}
function groupMenu(id: string): void {
  const s = current(), g = s.list_groups[id], all = sorted(s.list_groups), i = all.findIndex((x) => x.id === id);
  if (!g) return;
  /** Échange sa place avec celle du groupe voisin. */
  const trade = (to: number) => { const order = all.filter((x) => x.id !== id); order.splice(to, 0, g); run(order.map((x, n): Op => ({ table: 'list_groups', id: x.id, set: { position: n + 1 } }))); };
  menu(g.name, [
    { icon: 'pencil', label: 'Renommer', go: () => askName({ title: 'Renommer le groupe', yes: 'Renommer', value: g.name, done: (name) => run([{ table: 'list_groups', id, set: { name } }]) }) },
    i > 0 && { icon: 'raise', label: 'Monter', go: () => trade(i - 1) }, i < all.length - 1 && { icon: 'lower', label: 'Descendre', go: () => trade(i + 1) },
    { icon: 'group', label: 'Dissoudre le groupe', go: () => runWithUndo(dissolveGroup(current(), id), 'Groupe dissous, ses listes sont gardées') },
  ]);
}
