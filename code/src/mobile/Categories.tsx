/** Les catégories d'une tâche ou d'une étape, dans un panneau : on les choisit, on les crée, on les modifie. Les règles sont dans src/coeur/categories.ts. */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { addCategory, categoriesOf, categoryNamed, CATEGORY_COLORS, CATEGORY_MAX, deleteCategory, flipCategory, LEVELS, usedBy } from '../coeur/categories';
import { fromHsv, inkOn, toHsv } from '../coeur/colors';
import { sorted, type CategoryRow, type State, type TaskRow } from '../coeur/schema';
import { ask, current, run, runWithUndo, useApp } from '../interface/store';
import { sheet, shut } from './nav';
import { choose, Ck, I, Text, useDraft } from './parts';

export function categoriesFor(table: 'tasks' | 'steps', ids: string | string[]): void { sheet('Catégories', <Categories table={table} ids={typeof ids === 'string' ? [ids] : ids} />); }
export function levelFor(all: TaskRow[], pick: (level: string | null) => void): void { choose({ title: 'Criticité', rows: [['', 'Aucune'], ...LEVELS], now: all.every((t) => t.level === all[0]!.level) ? all[0]!.level ?? '' : null, pick: (level) => pick(level || null) }); }
export function chooseLevel(t: TaskRow): void { levelFor([t], (level) => { if (current().tasks[t.id]) run([{ table: 'tasks', id: t.id, set: { level } }]); }); }

/** Chaque changement s'applique tout de suite. Pour plusieurs tâches, une case cochée veut dire « toutes ». */
function Categories({ table, ids }: { table: 'tasks' | 'steps'; ids: string[] }) {
  const { state } = useApp(), xs = ids.map((id) => state[table][id]).filter((v) => !!v), id = xs[0]?.id ?? '', name = table === 'tasks' ? state.tasks[id]?.title : state.steps[id]?.text, all = sorted(state.categories), [draft, setDraft] = useState(''), [open, setOpen] = useState<string | null>(null), box = useRef<HTMLInputElement>(null), gone = !xs.length;
  useEffect(() => { if (gone) shut(); }, [gone]);
  if (gone) return null;
  const sets = xs.map((x) => new Set(categoriesOf(state, x).map((c) => c.id))), mine = { has: (c: string) => sets.every((s) => s.has(c)) },
    /** La donne à toutes, ou la retire à toutes. */ flip = (s: State, c: string) => xs.filter((_, i) => sets[i]!.has(c) === mine.has(c)).flatMap((x) => flipCategory(s, table, x.id, c)),
    text = draft.trim(), twin = text ? categoryNamed(state, text) : undefined;
  const add = (e: FormEvent) => {
    e.preventDefault(); if (!text) return;
    if (twin) { if (!mine.has(twin.id)) run(flip(state, twin.id)); } else { const c = addCategory(state, text); run(c.ops); run(flip(current(), c.id)); }
    setDraft(''); box.current?.focus();
  };
  return (<><h2 style={{ paddingBottom: 2 }}>Catégories</h2><p className="mut small cut" style={{ flex: 'none', padding: '0 8px 10px' }}>{xs.length > 1 ? `${xs.length} tâches` : `${table === 'tasks' ? 'Tâche' : 'Étape'} « ${name} »`}</p>
    <form onSubmit={add} style={{ display: 'flex', flex: 'none', gap: 8 }}><input ref={box} className="fld grow" aria-label="Nouvelle catégorie" placeholder="Nouvelle catégorie" maxLength={CATEGORY_MAX} value={draft} enterKeyHint="done" onChange={(e) => setDraft(e.target.value)} /><button className="btn" disabled={!text}>{twin ? 'Choisir' : 'Créer'}</button></form>
    <div className="scr" style={{ marginTop: 8 }}>{all.length ? all.map((c) => <div key={c.id}>
      <div className="li"><button type="button" role="checkbox" aria-checked={mine.has(c.id)} aria-label={c.name} style={{ minHeight: 52, padding: '0 8px' }} onClick={() => run(flip(state, c.id))}><Ck on={mine.has(c.id)} /><span className="cat big" style={{ background: c.color, color: inkOn(c.color) }}>{c.name}</span></button><button type="button" className="ib" aria-label={`Modifier « ${c.name} »`} aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}><I n={open === c.id ? 'up' : 'pencil'} size={22} /></button></div>
      {open === c.id && <Edit c={c} />}</div>) : <p className="mut" style={{ padding: '10px 8px 4px' }}>Une catégorie a un nom et une couleur. Elle sert à toutes vos tâches, quelle que soit leur liste.</p>}</div>
    <button type="button" className="btn full" style={{ flex: 'none', marginTop: 12 }} onClick={() => shut()}>Terminé</button></>);
}
function Edit({ c }: { c: CategoryRow }) {
  const { state } = useApp(), set = (v: { name?: string; color?: string }) => { if (current().categories[c.id]) run([{ table: 'categories', id: c.id, set: v }]); }, n = usedBy(state, c.id), hue = useDraft(c.color, (color) => set({ color }));
  const drop = () => runWithUndo(deleteCategory(current(), c.id), 'Catégorie supprimée');
  return (
    <div className="cated"><Text label="Nom de la catégorie" className="fld" max={CATEGORY_MAX} value={c.name} save={(v) => { if (v.trim()) set({ name: v.trim() }); }} />
      <div className="tints" role="group" aria-label="Couleur de la catégorie">{CATEGORY_COLORS.map((v, i) => <button key={v} type="button" className="ib" aria-label={`Couleur ${i + 1}`} aria-pressed={c.color === v} onClick={() => { hue.set(v); hue.keep(); }}><span className="dot" style={{ background: v }} /></button>)}</div>
      <label className="hue">Autre couleur<input type="range" min={0} max={359} value={toHsv(hue.value).h} onChange={(e) => hue.set(fromHsv(Number(e.target.value), 0.6, 0.9))} /></label>
      <button type="button" className="btn alt full late" onClick={() => { if (n) ask({ title: 'Supprimer cette catégorie ?', name: c.name, text: 'Vos tâches et vos étapes restent. Vous pourrez encore annuler pendant quelques secondes.', yes: 'Supprimer', act: drop, more: n > 1 ? `Elle sera retirée de ${n} tâches ou étapes.` : 'Elle sera retirée de la tâche ou de l’étape qui la porte.' }); else drop(); }}><I n="trash" size={20} />Supprimer cette catégorie</button></div>
  );
}
