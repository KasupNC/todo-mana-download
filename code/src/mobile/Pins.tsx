/** Les pense-bêtes : la page, le papier à écrire, et le choix d'un widget posé depuis l'écran d'accueil. */
import { useEffect, useRef, type FormEvent } from 'react';
import { addPin, addTask, deletePin, PIN_KIND, pinContent, pinFor, pinOn, stepsOf } from '../coeur/actions';
import { fromHsv, inkOn, LIST_COLORS, listPaper, nextPaper, PAPER, toHsv } from '../coeur/colors';
import { DEFAULT_LIST, lastPosition, newId, sorted, type Op, type PinRow, type State } from '../coeur/schema';
import { counts } from '../coeur/views';
import { current, options, run, say, useApp } from '../interface/store';
import { askToss, toss } from '../interface/trash';
import { go, openers, sheet, shut, shutAll, useLook, usePhone, type Place } from './nav';
import { Body, Ck, Grow, Head, I, keepDrafts, Text, useDraft, useLine, type Sign } from './parts';
import { phone } from './pont';
import { fullName, toggle } from './Tasks';

const shown = (s: State, id: string) => !!s.pin_windows[id]?.shown;
/** Sur Windows, un pense-bête créé est aussitôt sur le bureau. Ici, seul Android sait si son widget existe : Widgets.kt le note. */
const hidden = (ops: Op[]): Op[] => ops.map((o) => (o.table === 'pin_windows' && o.set ? { ...o, set: { ...o.set, shown: false } } : o));
export const homeSign = (s: State, kind: PinRow['kind'], ref: string): Sign => (Object.values(s.pins).some((p) => p.kind === kind && p.ref === ref && shown(s, p.id)) ? 'homeDone' : 'home');

/** Pose sur l'écran d'accueil le pense-bête d'une liste, d'une tâche ou d'une note, ou l'en retire. Il est créé la première fois. */
export function pinTo(kind: 'list' | 'task' | 'note', ref: string, color: string): void {
  const s = current(), old = Object.values(s.pins).find((p) => p.kind === kind && p.ref === ref);
  if (old) return place(old.id);
  const r = pinFor(s, kind, ref, color, true); run(hidden(r.ops)); place(r.id);
}
/** Pense-bêtes que la personne a voulu poser : Android lui demande peut-être encore son accord. */
const asked = new Set<string>();
/** Le même bouton pose et retire (2027-01-01). Retirer n'efface rien. */
export function place(id?: string): void {
  if (id && shown(current(), id)) { asked.add(id); return void phone.unplace(id).then(() => say('Retiré de l’écran d’accueil. Ce pense-bête reste dans Todo Mana.', () => place(id))).catch(() => say('Android n’a pas pu retirer ce widget.')); }
  keepDrafts(); if (id) asked.add(id);
  void phone.place(id).then((ok) => { if (ok) shutAll(); else say('Ici, un widget se pose à la main : appuyez longtemps sur l’écran d’accueil, puis touchez « Widgets » et « Todo Mana ».'); }).catch(() => say('Android n’a pas pu poser ce widget.'));
}
/** Le contenu d'un pense-bête, en quelques lignes. */
function lines(s: State, p: PinRow): { head: string; text: string; name: string } {
  const c = pinContent(s, p), text = c.text ?? (c.items.filter((i) => !i.done).slice(0, 8).map((i) => '– ' + i.text).join('\n') || (c.items.length ? 'Tout est fait.' : 'Rien pour le moment.'));
  return { head: c.head, text, name: c.head || c.items[0]?.text || c.text?.split('\n').find((l) => l.trim()) || 'Pense-bête vide' };
}
function drop(p: PinRow): void { const s = current(); askToss('pin', [p.id], lines(s, p).name, 'Pense-bête supprimé', { before: shutAll, more: shown(s, p.id) ? 'Il quittera aussi l’écran d’accueil.' : undefined }); }
/** Le même texte que sur le widget : rien, son type ou son titre. */
const headOf = (o: { pinHead: string }, s: State, p: PinRow) => (o.pinHead === 'rien' ? '' : o.pinHead === 'type' ? PIN_KIND[p.kind] ?? '' : lines(s, p).head);

export function PinsPage({ place: at }: { place: Place }) {
  const { state, settings: o } = useApp(), { canPin } = usePhone(), all = sorted(state.pins), pins = all.filter((p) => pinOn(o, p));
  const add = () => { const r = addPin(state, { color: nextPaper(all.at(-1)?.color) }, true); run(hidden(r.ops)); edit(r.id); };
  return (<>
    <Head place={at} title="Pense-bêtes" acts={[{ label: 'Nouveau pense-bête', icon: 'plus', main: true, go: add }]} />
    <Body place={at}>
      {pins.length ? <div className="pins">{pins.map((p) => { const l = lines(state, p), ink = inkOn(p.color), on = shown(state, p.id); return (
        <div key={p.id} className="pin" data-pin={p.id} style={{ background: p.color, color: ink }}><button type="button" aria-label={'Pense-bête : ' + l.name} onClick={() => edit(p.id)}>{headOf(o, state, p) && <strong>{headOf(o, state, p)}</strong>}<span>{l.text || (l.head ? '' : 'Pense-bête vide')}</span></button>
          <div><button type="button" className="place" aria-label={on ? 'Retirer de l’écran d’accueil' : 'Poser sur l’écran d’accueil'} onClick={() => place(p.id)}><span style={on ? { background: ink, color: p.color } : undefined}><I n={on ? 'homeDone' : 'home'} size={22} />{on ? 'Retirer' : 'Poser'}</span></button><button type="button" className="ib" aria-label="Supprimer ce pense-bête" onClick={() => drop(p)}><I n="trash" /></button></div></div>); })}</div>
        : <p className="card empty">Aucun pense-bête. Le bouton « + » en crée un{o.useNotes ? ', et vous pouvez aussi poser une liste, une tâche ou une note' : ', et vous pouvez aussi poser une liste ou une tâche'}.</p>}
      <p className="mut" style={{ margin: '16px 4px', fontSize: 15 }}>Un pense-bête peut être posé sur l’écran d’accueil du téléphone, sous forme de widget. Il suit vos modifications.</p>
      {canPin && <button type="button" className="btn alt full" onClick={() => place()}><I n="home" />Poser « Ma journée » sur l’écran d’accueil</button>}
    </Body>
  </>);
}

export function edit(id: string): void { shutAll(); sheet('Pense-bête', <Paper id={id} />); }
openers.pin = edit;
function Paper({ id }: { id: string }) {
  const { state } = useApp(), p = state.pins[id];
  // Un papier resté vide ne sert à rien, sauf s'il attend déjà sur l'écran d'accueil.
  useEffect(() => () => { keepDrafts(); const s = current(), x = s.pins[id]; if (x?.kind === 'text' && !x.title.trim() && !x.text.trim() && !shown(s, id) && !asked.has(id)) run(deletePin(id)); }, [id]);
  return p ? <Edit p={p} /> : <p className="empty">Ce pense-bête n’existe plus.</p>;
}
function Edit({ p }: { p: PinRow }) {
  const { state } = useApp(), set = (x: Partial<Omit<PinRow, 'id'>>) => { if (current().pins[p.id]) run([{ table: 'pins', id: p.id, set: x }]); }, l = lines(state, p), free = p.kind === 'text', on = shown(state, p.id);
  const hue = useDraft(p.color, (color) => set({ color }));
  const to = p.kind === 'list' && state.lists[p.ref ?? ''] ? ['Ouvrir la liste', () => go('l:' + p.ref)] as const : p.kind === 'note' && state.notes[p.ref ?? ''] ? ['Ouvrir la note', () => go('note', p.ref!)] as const : p.kind === 'task' && state.tasks[p.ref ?? ''] ? ['Ouvrir la tâche', () => go('task', p.ref!)] as const : null;
  return (
    <div className="scr"><div className="paper" style={{ background: hue.value, color: inkOn(hue.value) }}>{free ? <><Text next label="Titre du pense-bête" placeholder="Titre" max={200} value={p.title} save={(title) => set({ title })} /><Text area label="Texte du pense-bête" placeholder="Écrire…" value={p.text} save={(text) => set({ text })} /></> : <>{l.head && <strong>{l.head}</strong>}{writable(state, p) ? <Rows p={p} /> : <p>{l.text}</p>}</>}</div>
      <div className="dots" style={{ padding: '12px 0 2px' }}>{LIST_COLORS.map(([k, n]) => <button key={k} type="button" className="ib" aria-label={n} aria-pressed={p.color === PAPER[k]} onClick={() => { hue.set(PAPER[k]!); hue.keep(); }}><span className="dot" style={{ background: PAPER[k] }} /></button>)}</div>
      <label className="hue">Autre couleur<input type="range" min={0} max={359} value={toHsv(hue.value).h} onChange={(e) => hue.set(fromHsv(Number(e.target.value), 0.42, 0.97))} /></label>
      <button type="button" className="btn full" style={{ minHeight: 52, marginTop: 6 }} onClick={() => { keepDrafts(); if (on) shut(); else place(p.id); }}>{!on && <I n="home" />}{on ? 'Terminé' : 'Poser sur l’écran d’accueil'}</button>
      {on && <button type="button" className="btn alt full" style={{ marginTop: 8 }} onClick={() => place(p.id)}><I n="homeDone" size={20} />Retirer de l’écran d’accueil</button>}
      <div className="two" style={{ marginTop: 8, gridTemplateColumns: to ? undefined : '1fr' }}>{to && <button type="button" className="btn alt" onClick={to[1]}>{to[0]}</button>}<button type="button" className="btn alt" onClick={() => drop(p)}><I n="trash" size={20} />Supprimer</button></div></div>
  );
}

/** Une liste ou une tâche épinglée se remplit sur le papier, comme sur le bureau de Windows. */
const writable = (s: State, p: PinRow) => (p.kind === 'list' && (p.ref === DEFAULT_LIST || !!s.lists[p.ref ?? ''])) || (p.kind === 'task' && !!s.tasks[p.ref ?? '']);
function Rows({ p }: { p: PinRow }) {
  const { state, today } = useApp(), list = p.kind === 'list', items = pinContent(state, p).items.filter((i) => !list || !i.done), box = useRef<HTMLInputElement>(null), next = () => box.current?.focus();
  const line = useLine((text) => { const s = current(); if (writable(s, p)) run(list ? addTask(s, { list: p.ref!, title: text }, options().newFirst).ops : [{ table: 'steps', id: newId(), set: { task_id: p.ref!, text, position: lastPosition(stepsOf(s, p.ref!)) } }]); });
  const send = (e: FormEvent) => { e.preventDefault(); line.done(); setTimeout(() => box.current?.scrollIntoView({ block: 'nearest' })); }, tick = (i: (typeof items)[number]) => { const t = state.tasks[i.id]; if (i.kind === 'step') run([{ table: 'steps', id: i.id, set: { done: !i.done } }]); else if (t) toggle(t, today); };
  return (
    <div className="rows">{items.map((i) => <div key={i.id} className="step"><button type="button" className="ib" role="checkbox" aria-checked={i.done} aria-label={(i.done ? 'Remettre à faire : ' : 'Terminer : ') + i.text} onClick={() => tick(i)}><Ck on={i.done} small /></button>
      <Grow label={i.kind === 'step' ? 'Texte de l’étape' : 'Titre de la tâche'} className={i.done ? 'struck' : ''} value={i.text} next={next} save={(v) => { const s = current(); if (i.kind === 'step' ? s.steps[i.id] : s.tasks[i.id]) run([i.kind === 'step' ? { table: 'steps', id: i.id, set: { text: v } } : { table: 'tasks', id: i.id, set: { title: v } }]); }} empty={i.kind === 'step' ? () => toss('step', [i.id], 'Étape supprimée') : undefined} /></div>)}
      <form className="step" onSubmit={send}><span className="ib"><I n="plus" size={20} /></span><input ref={box} aria-label={list ? 'Ajouter une tâche' : 'Ajouter une étape'} placeholder={list ? 'Ajouter une tâche' : 'Ajouter une étape'} value={line.value} maxLength={2000} enterKeyHint="enter" onChange={(e) => line.set(e.target.value)} onBlur={line.done} /></form></div>
  );
}

/** Android vient de poser un widget « Pense-bête » : que doit-il montrer ? */
export function ChoicePage({ place: at }: { place: Place }) {
  const { state, settings: o, today } = useApp(), { accent } = useLook(), n = counts(state, o, today), all = sorted(state.pins), pins = all.filter((p) => pinOn(o, p) && !shown(state, p.id));
  const free = sorted(state.lists).filter((l) => !all.some((p) => p.kind === 'list' && p.ref === l.id));
  const take = (id: string) => { void phone.choose(id).catch(() => say('Ce widget n’a pas pu être posé.')); };
  const row = (key: string, color: string, sign: string, name: string, sub: string, act: () => void) => <button key={key} type="button" className="row" style={{ minHeight: 60 }} onClick={act}><span aria-hidden="true" className="av" style={{ width: 40, height: 40, borderRadius: 11, background: color, color: inkOn(color), fontSize: 20 }}>{sign}</span><span className="grow"><b className="block cut">{name}</b><small className="cut">{sub}</small></span></button>;
  if (!o.usePins) return <><Head place={at} title="Nouveau widget" /><Body place={at} className="col end"><p className="card empty">Les pense-bêtes sont désactivés. Rallumez-les dans Todo Mana : « Options », puis « Paramètres ».</p></Body></>;
  return (<>
    <Head place={at} title="Nouveau widget" />
    <Body place={at} className="col end">
      <p className="mut">Choisissez ce que montre ce widget.</p>
      <h2 className="h2">Pense-bête</h2>
      <div className="card">{row('new', PAPER.jaune!, '+', 'Nouveau pense-bête', 'Un papier vide : touchez-le pour l’écrire.', () => { const r = addPin(state, { color: nextPaper(all.at(-1)?.color) }, true); run(hidden(r.ops)); take(r.id); })}
        {pins.map((p) => { const l = lines(state, p); return row(p.id, p.color, '', l.name, l.head ? l.text.split('\n')[0]! : PIN_KIND[p.kind] ?? '', () => take(p.id)); })}</div>
      {free.length > 0 && <><h2 className="h2">Une liste</h2><div className="card">{free.map((l) => { const c = n['l:' + l.id] ?? 0; return row(l.id, listPaper(l.color, accent), l.emoji, fullName(state, l.id), c ? `${c} à faire, à cocher sur place` : 'Rien à faire pour le moment', () => { const r = addPin(state, { kind: 'list', ref: l.id, color: listPaper(l.color, accent) }, true); run(hidden(r.ops)); take(r.id); }); })}</div></>}
    </Body>
  </>);
}
