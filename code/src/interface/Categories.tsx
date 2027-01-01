/** Catégories et criticité : les étiquettes montrées sur une tâche ou une étape, et la fenêtre où on les choisit, les crée et les modifie. */
import { useEffect, useRef, useState } from 'react';
import { addCategory, categoriesOf, categoryNamed, CATEGORY_COLORS, CATEGORY_MAX, deleteCategory, flipCategory, levelName, usedBy } from '../coeur/categories';
import { inkOn } from '../coeur/colors';
import { sorted, type CategoryRow, type State } from '../coeur/schema';
import { ColorPicker } from './ColorPicker';
import { Dialog } from './Dialog';
import { Check, Icon, IconButton } from './icons';
import { ask, current, run, runWithUndo, useApp } from './store';

const Tag = ({ c }: { c: CategoryRow }) => <span className="cat" style={{ background: c.color, color: inkOn(c.color) }}>{c.name}</span>;
/** La criticité est écrite en toutes lettres : la couleur seule ne se voit pas de tout le monde. */
export function Marks({ x }: { x: { categories: string; level?: string | null } }) {
  const { state } = useApp(), all = categoriesOf(state, x);
  if (!all.length && !x.level) return null;
  return <span className="cats">{x.level && <span className={'lv ' + x.level}><Icon n="flag" size={13} w={2.2} />{levelName(x.level)}</span>}{all.map((c) => <Tag key={c.id} c={c} />)}</span>;
}

/** Choisir, créer et modifier. Chaque changement s'applique tout de suite. */
export function CategoryDialog({ table, ids, close }: { table: 'tasks' | 'steps'; /** Une ligne, ou plusieurs : une catégorie se met alors sur toutes, ou se retire de toutes. */ ids: string[]; close: () => void }) {
  const { state } = useApp(), rows = ids.map((id) => state[table][id]).filter((x) => !!x), first = ids.length > 1 ? undefined : table === 'tasks' ? state.tasks[ids[0]!]?.title : state.steps[ids[0]!]?.text, all = sorted(state.categories), [draft, setDraft] = useState(''), [open, setOpen] = useState<string | null>(null), box = useRef<HTMLInputElement>(null);
  const gone = !rows.length; useEffect(() => { if (gone) close(); }, [gone]);
  if (gone) return null;
  const on = (s: State, c: string) => rows.filter((x) => categoriesOf(s, s[table][x.id] ?? x).some((k) => k.id === c)).length, has = (c: string) => on(state, c) === rows.length;
  const flip = (c: string) => { const s = current(), n = on(s, c); run(rows.filter((x) => n === rows.length || !categoriesOf(s, s[table][x.id] ?? x).some((k) => k.id === c)).flatMap((x) => flipCategory(s, table, x.id, c))); };
  const text = draft.trim(), twin = text ? categoryNamed(state, text) : undefined;
  const add = () => {
    if (!text) return;
    if (twin) { if (!has(twin.id)) flip(twin.id); } else { const c = addCategory(state, text); run(c.ops); flip(c.id); }
    setDraft(''); box.current?.focus();
  };
  return (
    <Dialog title="Catégories" close={close}>
      <p className="mut cut" style={{ marginBottom: 10 }}>{ids.length > 1 ? `${rows.length} ${table === 'tasks' ? 'tâches' : 'étapes'}` : `${table === 'tasks' ? 'Tâche' : 'Étape'} « ${first} »`}</p>
      <div className="row" style={{ gap: 8 }}><input ref={box} className="field grow" aria-label="Nouvelle catégorie" placeholder="Nouvelle catégorie" maxLength={CATEGORY_MAX} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} /><button type="button" className="btn" disabled={!text} onClick={add}>{twin ? 'Choisir' : 'Créer'}</button></div>
      {all.length ? <div className="box catl">{all.map((c) => <div key={c.id}><div className="row"><button type="button" className="hov grow row" role="checkbox" aria-checked={has(c.id) || (on(state, c.id) > 0 && 'mixed')} aria-label={c.name} onClick={() => flip(c.id)}><Check on={has(c.id)} size={20} /><Tag c={c} />{!has(c.id) && on(state, c.id) > 0 && <span className="mut">sur {on(state, c.id)}</span>}</button><IconButton className="s" label={`Modifier « ${c.name} »`} n={open === c.id ? 'up' : 'pencil'} size={16} onClick={() => setOpen(open === c.id ? null : c.id)} /></div>
        {open === c.id && <Edit c={c} close={() => setOpen(null)} />}</div>)}</div> : <p className="mut" style={{ marginTop: 14 }}>Une catégorie a un nom et une couleur. Elle sert à toutes vos tâches, quelle que soit leur liste.</p>}
      <div className="wrap" style={{ justifyContent: 'flex-end', marginTop: 18 }}><button type="button" className="btn" onClick={close}>Terminé</button></div>
    </Dialog>
  );
}
function Edit({ c, close }: { c: CategoryRow; close: () => void }) {
  const { state } = useApp(), [name, setName] = useState(c.name), [free, setFree] = useState(false), set = (v: { name?: string; color?: string }) => run([{ table: 'categories', id: c.id, set: v }]), n = usedBy(state, c.id);
  const drop = () => runWithUndo(deleteCategory(current(), c.id), 'Catégorie supprimée');
  return (
    <div className="cated"><input className="field" aria-label="Nom de la catégorie" maxLength={CATEGORY_MAX} value={name} onChange={(e) => { setName(e.target.value); if (e.target.value.trim()) set({ name: e.target.value.trim() }); }} onBlur={() => setName(current().categories[c.id]?.name ?? name)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); close(); } }} />
      <div className="wrap" style={{ gap: 6, marginTop: 12 }} role="group" aria-label="Couleur de la catégorie">{CATEGORY_COLORS.map((v, i) => <button key={v} type="button" className={'sw' + (c.color === v ? ' on' : '')} aria-label={`Couleur ${i + 1}`} aria-pressed={c.color === v} style={{ background: v }} onClick={() => { set({ color: v }); setFree(false); }} />)}<IconButton className="s" label="Autre couleur" n="palette" onClick={() => setFree(!free)} /></div>
      {free && <ColorPicker title="Couleur de la catégorie" color={c.color} onPick={(color) => set({ color })} onClose={() => setFree(false)} />}
      <button type="button" className="link late" style={{ marginTop: 12 }} onClick={() => { if (n) ask({ title: 'Supprimer cette catégorie ?', name: c.name, text: 'Vos tâches et vos étapes restent. Vous pourrez encore annuler pendant quelques secondes.', yes: 'Supprimer', act: drop, more: n > 1 ? `Elle sera retirée de ${n} tâches ou étapes.` : 'Elle sera retirée de la tâche ou de l’étape qui la porte.' }); else drop(); }}>Supprimer cette catégorie</button>
    </div>
  );
}
