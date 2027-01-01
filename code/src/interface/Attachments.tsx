/** Fichiers joints à une tâche ou à une note : où les garder, sur ce PC ou en ligne, leur envoi, et ce qu'il faut faire quand ils sont trop lourds. */
import { useState, type MouseEvent, type ReactNode } from 'react';
import { filesOf } from '../coeur/actions';
import type { TooBig } from '../coeur/bridge';
import { canFiles, FILE_MAX, left, type CloudStatus } from '../coeur/cloud';
import type { FileRow } from '../coeur/schema';
import { Icon, IconButton, type IconName } from './icons';
import { openImage, shrink } from './images';
import { ContextMenu, type MenuItem } from './Menu';
import { filesShut, isFull, lastsText, perFile } from './compte';
import { MB, spare, weight } from './poids';
import { Reserved } from './Reserved';
import { toss } from './trash';
import { mana, say, useApp } from './store';

/** Place libre en ligne. Le serveur n'a peut-être jamais répondu : on ne montre alors aucun chiffre. */
const roomLeft = (c: CloudStatus, files: Record<string, FileRow>) => (c.space ? left(c, files) : null);

/** Où est un fichier, vu d'ici. */
function where(f: FileRow, c: CloudStatus): [string, IconName] {
  if (!f.place) { const until = lastsText(c); return canFiles(c) ? ['En ligne', 'cloud'] : until ? [until, 'cloud'] : ['Sur ce PC', 'pc']; }
  if (f.place === c.device) return ['Sur ce PC', 'pc'];
  const d = c.devices.find((x) => x.id === f.place);
  return [`Resté sur ${d?.name ?? 'un autre appareil'}`, d?.system === 'android' ? 'tel' : 'pc'];
}

/** « owner » : la tâche ou la note. Rend de quoi faire le bouton, et ce qui s'affiche dessous : où garder le fichier, les refus, puis les fichiers. */
export function useJoin(owner: string, go: (v: string) => void, off: string): { open: boolean; expanded: boolean | undefined; toggle: () => void; panel: ReactNode } {
  const { state, cloud } = useApp(), files = filesOf(state, owner), net = canFiles(cloud), ask = cloud.open && !filesShut(cloud), full = isFull(cloud), room = roomLeft(cloud, state.files);
  const [open, setOpen] = useState(false), [need, setNeed] = useState<HTMLElement | null>(null), [big, setBig] = useState<TooBig[]>([]), [menu, setMenu] = useState<{ f: FileRow; x: number; y: number } | null>(null);
  const attach = (online: boolean) => { setOpen(false); void mana.attach(owner, online).then(setBig).catch(() => say('Ce fichier n’a pas pu être joint.')); };
  const show = (f: FileRow) => void mana.openFile(f.id).then((m) => { if (m) say(m); });
  const drop = (f: FileRow) => toss('file', [f.id], 'Fichier retiré');
  const move = (f: FileRow, online: boolean) => void mana.moveFile(f.id, online).then((m) => say(m || (online ? 'Le fichier part en ligne.' : 'Le fichier reste maintenant sur ce PC.'))).catch(() => say('Ce fichier n’a pas pu être déplacé.'));
  const items = (f: FileRow): MenuItem[] => [
    { icon: 'clip', label: 'Ouvrir', go: () => show(f) },
    ...(net && f.place === cloud.device ? [{ icon: 'cloud', label: 'Mettre en ligne', go: () => move(f, true) } as MenuItem] : []),
    ...(net && !f.place ? [{ icon: 'pc', label: 'Garder sur ce PC', go: () => move(f, false) } as MenuItem] : []),
    { icon: 'close', label: off, red: true, go: () => drop(f) },
  ];
  const menuOf = (f: FileRow) => (e: MouseEvent) => { e.preventDefault(); const b = e.currentTarget.getBoundingClientRect(), hand = !e.clientX && !e.clientY; setMenu({ f, x: hand ? b.left + 40 : e.clientX, y: hand ? b.bottom : e.clientY }); };
  const toggle = () => { setBig([]); setNeed(null); if (cloud.email && !ask) mana.refreshCloud(); /* ce choix vient peut-être d'ouvrir : la question sera posée la prochaine fois */ if (ask) setOpen(!open); else attach(false); };
  const panel = open || big.length || files.length ? (<>
    {open && <div className="where" role="group" aria-label="Où garder le fichier ?"><strong>Où garder le fichier ?</strong>
      <button type="button" className="hov" onClick={() => attach(false)}><Icon n="pc" size={22} /><span className="grow"><b>Sur ce PC</b><span className="mut">Il reste sur cet ordinateur, {FILE_MAX / MB} Mo au plus par fichier.</span></span></button>
      <button type="button" className="hov" disabled={full} aria-haspopup={net || full ? undefined : 'dialog'} onClick={(e) => { if (net) attach(true); else setNeed(e.currentTarget); }}><Icon n="cloud" size={22} /><span className="grow"><b>En ligne</b><span className="mut">{full ? 'Votre compte a déjà tous ses appareils.' : net ? `Vous le retrouvez sur vos autres appareils, ${perFile(cloud)} Mo au plus par fichier.` : 'Gratuit, à activer dans votre compte.'}</span></span></button>
      {net && room !== null && <p className="mut">Il reste {spare(room)} dans votre espace en ligne.</p>}
      {need && <Reserved at={need} close={() => setNeed(null)} go={go} />}</div>}
    {big.map((b) => <Heavy key={b.token} b={b} room={room ?? FILE_MAX} close={() => setBig((l) => l.filter((x) => x !== b))} />)}
    {files.length > 0 && <div className="box" style={{ padding: '4px 0' }}>{files.map((f) => { const [place, icon] = where(f, cloud), going = net && !f.place ? cloud.sending.find((x) => x.id === f.id) : undefined, name = going ? 'Annuler l’envoi de ' + f.name : 'Retirer ' + f.name; return (
      <div key={f.id} className="file" onContextMenu={menuOf(f)}><span role="img" aria-label={place} data-tip={place} style={{ lineHeight: 0 }}><Icon n={icon} size={18} /></span>
        <button type="button" data-tip={'Ouvrir ' + f.name} onClick={() => show(f)}><b className="cut">{f.name}</b><span className="mut">{going ? (going.percent ? `Envoi en ligne : ${going.percent} %` : 'En attente d’envoi') : `${weight(f.size)}, ${place[0]!.toLowerCase()}${place.slice(1)}`}</span>{going && <span className="going" role="progressbar" aria-label="Envoi en ligne" aria-valuenow={going.percent} aria-valuemin={0} aria-valuemax={100}><i style={{ width: going.percent + '%' }} /></span>}</button>
        <IconButton className="s" label={name} n="close" size={13} onClick={() => drop(f)} /></div>); })}</div>}
    {menu && <ContextMenu key={menu.f.id + menu.x + menu.y} label={menu.f.name} x={menu.x} y={menu.y} items={items(menu.f)} close={() => setMenu(null)} />}
  </>) : null;
  return { open, expanded: ask ? open : undefined, toggle, panel };
}
export function Attachments({ task, go }: { task: string; go: (v: string) => void }) {
  const join = useJoin(task, go, 'Retirer de la tâche');
  return <><button type="button" className="btn line join" aria-label="Joindre un fichier" data-tip="Joindre un fichier" aria-expanded={join.expanded} style={join.open ? { background: 'var(--soft)' } : undefined} onClick={join.toggle}><Icon n="clip" size={21} /></button>{join.panel}</>;
}

/** Fichier trop lourd : on dit son poids et ce qui reste, puis on propose de réduire une image ou de garder le fichier ici. */
function Heavy({ b, room, close }: { b: TooBig; room: number; close: () => void }) {
  const { cloud } = useApp();
  const [busy, setBusy] = useState(false), max = b.online ? Math.min(cloud.fileMax, room) : FILE_MAX;
  const reduce = async () => {
    setBusy(true);
    try {
      const src = await openImage(await mana.readBig(b.token));
      if (!src) { say('Cette image ne peut pas être ouverte.'); setBusy(false); return; }
      await mana.attachSmall(b.token, new Uint8Array(await (await shrink(src, 'image/jpeg', max)).arrayBuffer()));
      close(); say('Image réduite et jointe');
    } catch { say('Cette image n’a pas pu être réduite.'); setBusy(false); }
  };
  const keep = () => { setBusy(true); void mana.keepHere(b.token).then(() => { close(); say('Fichier gardé sur ce PC'); }).catch(() => { setBusy(false); say('Ce fichier n’a pas pu être joint.'); }); };
  return (
    <div className="heavy" role="alert"><strong>{b.name} pèse {weight(b.size)}.</strong>{b.why === 'max' ? `La limite est de ${FILE_MAX / MB} Mo par fichier.` : b.why === 'net' ? `En ligne, la limite est de ${perFile(cloud)} Mo par fichier.` : room < MB / 20 ? 'Votre espace en ligne est plein.' : `Il reste ${spare(room)} dans votre espace en ligne.`}
      <div className="wrap" style={{ gap: 6, marginTop: 10 }}>{b.image && max > MB / 5 && <button type="button" className="btn" disabled={busy} onClick={() => void reduce()}>{busy ? 'Un instant…' : 'Réduire l’image'}</button>}{b.why !== 'max' && <button type="button" className="btn" disabled={busy} onClick={keep}>Garder sur ce PC</button>}<button type="button" className="btn line" onClick={close}>Fermer</button></div></div>
  );
}
