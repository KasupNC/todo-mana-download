/** Personnaliser une liste ou une catégorie : nom, couleur, émoji et fond d'écran. */
import { useState } from 'react';
import { listSheet, LIST_COLORS, PAPER } from '../coeur/colors';
import { EMOJIS } from '../coeur/emojis';
import { buildView } from '../coeur/views';
import { WALLS } from '../coeur/walls';
import { backgroundOf, chooseImage, images, isHere, lastImage, setBackground } from '../interface/fonds';
import { current, run, useApp } from '../interface/store';
import { useLook, type Place } from './nav';
import { Body, Head, I, Text } from './parts';
import { Gone, lookOf } from './Tasks';

export function CustomizePage({ place }: { place: Place }) {
  const { state, settings, today } = useApp(), { accent, dark } = useLook(), view = place.id, id = view.slice(2), l = view.startsWith('l:') ? state.lists[id] : undefined, v = buildView(state, view, '', settings, today), [family, setFamily] = useState(0);
  if (view.startsWith('l:') && !l && id !== 'tasks') return <Gone place={place} what="Cette liste n’existe plus." />;
  const set = (x: { name?: string; color?: string | null; emoji?: string }) => { if (current().lists[id]) run([{ table: 'lists', id, set: x }]); }, bg = backgroundOf(view), look = lookOf(view, state, accent, dark);
  const image = bg?.startsWith('image:') ? bg.slice(6) : lastImage[view], mine = image && isHere(image) ? image : null;
  if (mine) lastImage[view] = mine;
  const typed = (x: string) => { const g = [...new Intl.Segmenter('fr', { granularity: 'grapheme' }).segment(x.trim())].map((y) => y.segment).filter((y) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(y)).pop(); if (g || !x.trim()) set({ emoji: g ?? '' }); };
  const wall = (k: string | null, name: string, background: string) => <button key={k ?? 'aucun'} type="button" aria-pressed={bg === k} onClick={() => setBackground(view, k)}><span style={{ background }} />{name}</button>;
  return (<>
    <Head place={place} title="Personnaliser" />
    <Body place={place} className="col end">
      <div aria-hidden="true" className="demo" style={look.plain ? { ...look.style, boxShadow: 'inset 0 0 0 1.5px var(--line)' } : look.style}><strong>{v.emoji && v.emoji + ' '}{v.title}</strong><div className="card"><span className="ck s" />Aperçu d’une tâche</div></div>
      {l && <><label className="lab">Nom<Text label="Nom" className="fld" max={2000} value={l.name} save={(name) => { if (name.trim()) set({ name: name.trim() }); }} /></label>
        <h2 className="h2">Couleur</h2>
        <div className="dots" style={{ justifyContent: 'flex-start', gap: 8, flexWrap: 'wrap', margin: '0 -4px' }}>{[[null, 'Couleur principale', accent.c] as const, ...LIST_COLORS.filter(([k]) => k !== 'jaune' || accent.id !== 'jaune').map(([k, n]) => [k, n, PAPER[k]!] as const)].map(([k, n, c]) => <button key={n} type="button" className="ib" aria-label={n} aria-pressed={l.color === k} onClick={() => set({ color: k })}><span className="dot" style={{ background: c }} /></button>)}</div>
        <h2 className="h2">Émoji</h2>
        <div className="card" style={{ padding: 8 }}><div className="fams">{EMOJIS.map((f, i) => <button key={f.name} type="button" className="chip" aria-pressed={i === family} onClick={() => setFamily(i)}>{f.name}</button>)}</div>
          <div className="emojis">{EMOJIS[family]!.items.map((e) => <button key={e} type="button" aria-label={'Émoji ' + e} aria-pressed={l.emoji === e} onClick={() => set({ emoji: l.emoji === e ? '' : e })}>{e}</button>)}</div>
          <div className="row" style={{ padding: '8px 4px 0', gap: 8 }}><input className="fld grow" aria-label="Autre émoji" placeholder="Autre émoji, avec le clavier" value={l.emoji} onChange={(e) => typed(e.target.value)} />{l.emoji && <button type="button" className="btn alt" onClick={() => set({ emoji: '' })}>Retirer</button>}</div></div></>}
      <h2 className="h2">Fond d’écran</h2>
      <div className="walls"><button type="button" onClick={() => void chooseImage(view)}><span className="card"><I n="image" /></span>Ma photo</button>
        {mine && wall('image:' + mine, 'Mon image', `url("${images.url(state.files[mine]!)}") center / cover no-repeat`)}{wall(null, 'Aucun', l ? listSheet(l.color, accent, dark) : 'var(--card)')}{WALLS.map((w) => wall(w.id, w.name, w.url + ' center bottom / cover no-repeat'))}</div>
    </Body>
  </>);
}
