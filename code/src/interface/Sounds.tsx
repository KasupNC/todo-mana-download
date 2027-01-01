/** Paramètres, partie « Tâches et rappels » : le son de tous les rappels, choisi et écouté ligne par ligne (2026-12-30). */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { canFiles } from '../coeur/cloud';
import { perFile } from './compte';
import type { FileRow } from '../coeur/schema';
import { ALARMS, NO_SOUND, OWN, ownSounds, RINGS, SHORT, soundOf, type Sound } from '../coeur/sons';
import { setting } from '../coeur/settings';
import { Icon } from './icons';
import { weight } from './poids';
import { mana, runWithUndo, save, say, useApp } from './store';

export function SoundSettings() {
  const { state, settings: o, cloud } = useApp(), now = soundOf(state, o.sound), [playing, setPlaying] = useState(''), [busy, setBusy] = useState(false), tape = useRef<HTMLAudioElement | null>(null), net = canFiles(cloud);
  const stop = () => { tape.current?.pause(); tape.current = null; setPlaying(''); };
  useEffect(() => () => { tape.current?.pause(); }, []);
  if (!mana.pickSound) return null;
  const play = (id: string) => {
    const again = playing === id; stop(); if (again) return;
    const a = (tape.current = new Audio('/son/' + encodeURIComponent(id))); setPlaying(id);
    const end = () => { if (tape.current === a) stop(); }; a.onended = end;
    a.play().catch(() => { if (tape.current !== a) return; end(); say('Ce son ne peut pas être lu sur ce PC.'); });
  };
  const add = () => { stop(); setBusy(true); void mana.pickSound!().then((m) => { if (m) say(m); }).catch(() => say('Ce son n’a pas pu être ajouté.')).finally(() => setBusy(false)); };
  const drop = (f: FileRow) => { stop(); runWithUndo([{ table: 'files', id: f.id, set: null }, ...(now === OWN + f.id ? [setting('sound', 'defaut')] : [])], 'Son supprimé'); };
  const move = (f: FileRow) => void mana.moveFile(f.id, true).then((m) => say(m || 'Le son part en ligne.'));
  const row = (id: string, name: string, more?: string, side?: ReactNode) => (
    <div key={id} className="set snd"><label className="row grow"><input type="radio" name="sound" checked={now === id} onChange={() => save('sound', id)} /><span className="grow" style={{ minWidth: 0 }}><span className="cut" style={{ display: 'block' }}>{name}</span>{more && <small>{more}</small>}</span></label>{side}
      {id !== NO_SOUND && <button type="button" className="btn line s" aria-label={(playing === id ? 'Arrêter : ' : 'Écouter : ') + name} onClick={() => play(id)}><Icon n={playing === id ? 'halt' : 'play'} size={15} w={2.2} />{playing === id ? 'Arrêter' : 'Écouter'}</button>}</div>);
  const group = (title: string, l: Sound[]) => <details className="snds" open={l.some((s) => s.id === now) || undefined}><summary className="set hov"><Icon n="right" size={16} w={2.2} /><span className="grow">{title}<small>{l.length} sons</small></span></summary>{l.map((s) => row(s.id, s.name))}</details>;
  const mine = ownSounds(state).filter((f) => !f.place || f.place === cloud.device || !cloud.device);
  return (
    <section aria-labelledby="soundh"><h2 id="soundh" style={{ marginBottom: 4, fontSize: 18 }}>Son des rappels</h2><p className="mut" style={{ marginBottom: 10, fontSize: 14 }}>Le même son pour tous vos rappels. Il suit le volume de Windows et le mode « Ne pas déranger ».</p>
      <div className="box">{row(NO_SOUND, 'Aucun son', 'Le rappel s’affiche en silence.')}{SHORT.map((s) => row(s.id, s.name))}{group('Alarmes', ALARMS)}{group('Sonneries', RINGS)}</div>
      <h3 style={{ margin: '18px 0 8px', fontSize: 15 }}>Votre propre son</h3>
      <div className="box">{mine.map((f) => row(OWN + f.id, f.name, `${weight(f.size)}, ${f.place || !net ? 'sur ce PC' : 'sur ce PC et dans votre espace en ligne'}`, <>
        {net && f.place && f.size <= cloud.fileMax && <button type="button" className="btn line s" onClick={() => move(f)}>Mettre en ligne</button>}
        <button type="button" className="ib s" aria-label={'Supprimer ' + f.name} data-tip="Supprimer ce son" onClick={() => drop(f)}><Icon n="trash" size={17} /></button></>))}
        <div className="set" style={{ flexWrap: 'wrap' }}><span style={{ flex: '1 1 240px' }}>{mine.length ? 'Ajouter un autre son' : 'Ajouter un fichier'}<small>MP3 ou WAV, {perFile(cloud)} Mo au plus. {net ? 'Il prend de la place sur ce PC et dans votre espace en ligne.' : 'Il prend de la place sur ce PC.'} Seules les 30 premières secondes sont jouées.</small></span><button type="button" className="btn line" disabled={busy} onClick={add}>Choisir un fichier</button></div></div>
    </section>
  );
}
