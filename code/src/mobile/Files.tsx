/** Fichiers joints à une tâche ou à une note : ouvrir, joindre, garder sur ce téléphone ou en ligne. Mêmes règles que src/interface/Attachments.tsx. */
import { useState } from 'react';
import { filesOf } from '../coeur/actions';
import type { TooBig } from '../coeur/bridge';
import { canFiles, FILE_MAX, left } from '../coeur/cloud';
import type { FileRow } from '../coeur/schema';
import { filesShut, isFull, lastsText, perFile, TURN_ON } from '../interface/compte';
import { openImage, shrink } from '../interface/images';
import { MB, spare, weight } from '../interface/poids';
import { mana, say, useApp } from '../interface/store';
import { toss } from '../interface/trash';
import { low } from '../langues/langue';
import { natif } from './natif';
import { go, sheet, shut } from './nav';
import { choose, I, menu, useHold, type Sign } from './parts';

/** « owner » : la tâche ou la note. « off » : comment on dit « retirer » dans son menu. */
export function Files({ owner, off }: { owner: string; off: string }) {
  const { state, cloud: c } = useApp(), files = filesOf(state, owner), net = canFiles(c), room = c.space ? left(c, state.files) : null, [big, setBig] = useState<TooBig[]>([]), [busy, setBusy] = useState(false);
  const attach = (online: boolean) => { setBig([]); setBusy(true); void mana.attach(owner, online).then(setBig).catch(() => say('Ce fichier n’a pas pu être joint.')).finally(() => setBusy(false)); };
  const ask = () => {
    // Fermé sur le serveur, ou pas encore lu : une seule réponse est possible, et rien n'annonce ce qui n'est pas ouvert.
    if (!c.open || filesShut(c)) { if (c.email) mana.refreshCloud(); return attach(false); }
    choose({ title: 'Où garder le fichier ?', note: net && room !== null ? `Il reste ${spare(room)} dans votre espace en ligne.` : undefined, rows: [['tel', 'Sur ce téléphone', `${FILE_MAX / MB} Mo au plus`], ['net', 'En ligne', net ? `${perFile(c)} Mo au plus` : isFull(c) ? 'Déjà tous vos appareils' : 'Gratuit, à activer']], now: null as string | null, pick: (v) => { if (v === 'tel' || net) attach(v === 'net'); else if (isFull(c)) go('sync'); else turnOn(); } });
  };
  return (<>
    <section className="card" aria-label="Fichiers joints">{files.map((f) => <Joined key={f.id} f={f} off={off} />)}<button type="button" className={'row' + (files.length ? ' sep' : '')} disabled={busy} onClick={ask}><I n="clip" />{busy ? 'Un instant…' : 'Joindre un fichier ou une photo'}</button></section>
    {big.map((b) => <Heavy key={b.token} b={b} room={room ?? FILE_MAX} close={() => setBig((l) => l.filter((x) => x !== b))} />)}
  </>);
}
function Joined({ f, off }: { f: FileRow; off: string }) {
  const { cloud: c } = useApp(), net = canFiles(c), here = f.place === c.device, away = c.devices.find((d) => d.id === f.place), going = net && !f.place ? c.sending.find((x) => x.id === f.id) : undefined;
  // Éteint, ce qui est déjà en ligne y reste jusqu'à l'effacement annoncé.
  const until = lastsText(c), [where, icon]: [string, Sign] = !f.place ? (net ? ['en ligne', 'cloud'] : until ? [low(until), 'cloud'] : ['sur ce téléphone', 'tel']) : here ? ['sur ce téléphone', 'tel'] : [`resté sur ${away?.name ?? 'un autre appareil'}`, away?.system === 'android' ? 'tel' : 'pc'];
  const show = () => void mana.openFile(f.id).then((m) => { if (m) say(m); }).catch(() => say('Ce fichier ne peut pas être ouvert.')), drop = () => toss('file', [f.id], 'Fichier retiré');
  const move = (online: boolean) => void mana.moveFile(f.id, online).then((m) => say(m || (online ? 'Le fichier part en ligne.' : 'Le fichier reste maintenant sur ce téléphone.'))).catch(() => say('Ce fichier n’a pas pu être déplacé.'));
  const hold = useHold(() => menu(f.name, [{ icon: 'open', label: 'Ouvrir', go: show }, { icon: 'raise', label: 'Envoyer à une autre application', go: () => void natif.shareFile({ id: f.id, name: f.name }).catch(() => say('Ce fichier n’est pas sur ce téléphone.')) },
    net && here && { icon: 'cloud', label: 'Mettre en ligne', go: () => move(true) }, net && !f.place && { icon: 'tel', label: 'Garder sur ce téléphone', go: () => move(false) }, { icon: 'close', label: off, red: true, go: drop }]));
  return <div className="row" style={{ padding: '0 16px' }}><button type="button" className="grow" style={{ display: 'flex', alignItems: 'center', gap: 14, minHeight: 56 }} aria-label={`Ouvrir ${f.name}, ${where}`} onClick={show} {...hold}><I n={icon} /><span className="grow"><b className="block cut">{f.name}</b><small>{going ? (going.percent ? `Envoi en ligne : ${going.percent} %` : 'En attente d’envoi') : `${weight(f.size)}, ${where}`}</small>{going && <span className="going"><i style={{ width: going.percent + '%' }} /></span>}</span></button><button type="button" className="ib" aria-label={'Retirer le fichier ' + f.name} onClick={drop}><I n="close" size={20} /></button></div>;
}
/** Trop lourd : son poids, ce qui reste, puis réduire une image ou garder le fichier ici. */
function Heavy({ b, room, close }: { b: TooBig; room: number; close: () => void }) {
  const { cloud: c } = useApp(), [busy, setBusy] = useState(false), max = b.online ? Math.min(c.fileMax, room) : FILE_MAX;
  const reduce = async () => {
    setBusy(true);
    try {
      const src = await openImage(await mana.readBig(b.token));
      if (!src) { say('Cette image ne peut pas être ouverte.'); setBusy(false); return; }
      await mana.attachSmall(b.token, new Uint8Array(await (await shrink(src, 'image/jpeg', max)).arrayBuffer())); close(); say('Image réduite et jointe');
    } catch { say('Cette image n’a pas pu être réduite.'); setBusy(false); }
  };
  const keep = () => { setBusy(true); void mana.keepHere(b.token).then(() => { close(); say('Fichier gardé sur ce téléphone'); }).catch(() => { setBusy(false); say('Ce fichier n’a pas pu être joint.'); }); };
  return (
    <section className="card pad" role="alert"><strong style={{ overflowWrap: 'anywhere' }}>{b.name} pèse {weight(b.size)}.</strong><p>{b.why === 'max' ? `La limite est de ${FILE_MAX / MB} Mo par fichier.` : b.why === 'net' ? `En ligne, la limite est de ${perFile(c)} Mo par fichier.` : room < MB / 20 ? 'Votre espace en ligne est plein.' : `Il reste ${spare(room)} dans votre espace en ligne.`}</p>
      <div className="wrap" style={{ marginTop: 12 }}>{b.image && max > MB / 5 && <button type="button" className="btn" disabled={busy} onClick={() => void reduce()}>{busy ? 'Un instant…' : 'Réduire l’image'}</button>}{b.why !== 'max' && <button type="button" className="btn" disabled={busy} onClick={keep}>Garder sur ce téléphone</button>}<button type="button" className="btn alt" onClick={close}>Fermer</button></div></section>
  );
}

/** « En ligne » choisi alors que ce n'est pas activé : ce que cela apporte, et le chemin pour l'activer. */
const turnOn = (): void => sheet(TURN_ON.title, <><h2 style={{ display: 'flex', alignItems: 'center', gap: 10 }}><I n="cloud" />{TURN_ON.title}</h2><p style={{ padding: '0 8px 16px' }}>{TURN_ON.text}</p><button type="button" className="btn full" onClick={() => { shut(); go('sync'); }}>Ouvrir « Gestion du compte »</button></>);
