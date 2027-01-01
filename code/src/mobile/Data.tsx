/** Paramètres, partie « Données » : ce qui est gardé ici et en ligne, l'effacement de ce téléphone et la suppression du compte. Visible avec un compte seulement (2027-01-01). Mêmes règles que sur Windows. */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { canFiles, canStore, explain, type SignOutReply } from '../coeur/cloud';
import { isActive, keptUntil, loseText, maxDevices, wipeText } from '../interface/compte';
import { spaceHere } from '../interface/Data';
import { tie } from '../interface/icons';
import { weight } from '../interface/poids';
import { mana, save, say, useApp } from '../interface/store';
import { Gauge, room, useSync } from './Account';
import { dialog, go, leave, shutAll, type Place } from './nav';
import { I, Line, Toggle } from './parts';
import { PhoneCode, Secret } from './Security';

const OOPS = 'Une erreur est survenue. Réessayez.';

/** Sans « place » : la vue « Simple » des Paramètres, avec seulement ce qui décide de vos données, sans les mesures. */
export function DataPart({ place }: { place?: Place }) {
  const { state, settings: o, cloud: c, today } = useApp(), net = canStore(c), active = isActive(c), sync = useSync(c, today), gone = !!place && !c.email, max = maxDevices(c);
  useEffect(() => { mana.refreshCloud(); if (active) mana.loadDevices(); }, [active]);
  // Déconnecté, ici ou depuis un autre appareil : cette partie n'existe plus.
  useEffect(() => { if (gone) leave(place!.n); }, [gone]);
  const { text, files } = spaceHere(state, c.device), space = net && canFiles(c) && c.space ? room(c, state.files) : null, n = c.devices.length;
  const keep = <Toggle on={o.keepData} label="Garder mes données sur cet appareil après la déconnexion" more={o.keepData ? 'Ce choix vaut pour ce téléphone seulement.' : net ? 'Quand vous vous déconnecterez, vos tâches, vos notes et vos pense-bêtes seront effacés de cet appareil. Ils resteront dans votre compte.' : 'Quand vous vous déconnecterez, vos tâches, vos notes et vos pense-bêtes seront effacés de cet appareil. La synchronisation est arrêtée : ce qui n’est pas dans votre compte sera perdu.'} set={(on) => save('keepData', on)} />;
  const remove = <><Line tall label="Effacer mes données sur cet appareil" more="Ce téléphone sera déconnecté et vidé. Votre compte et vos autres appareils ne changent pas." go={wipe} />
    <Line tall red label="Supprimer mon compte en ligne" more="Vos données en ligne seront effacées. Vos appareils gardent les leurs." go={() => dialog('Supprimer mon compte en ligne', <Remove />)} /></>;
  if (!place) return <div className="card">{keep}{remove}</div>;
  return (<>
    <h2 className="h2">Sur cet appareil</h2>
    <div className="card"><div className="row tall"><span className="grow"><b className="block">Place utilisée</b><small>{files ? `Tâches, notes et pense-bêtes : ${weight(text)}. Fichiers : ${weight(files)}.` : 'Tâches, notes et pense-bêtes. Aucun fichier.'}</small></span><span className="val">{weight(text + files)}</span></div>
      {keep}<Line tall label="Sauvegarder dans un fichier" more="La synchronisation ne remplace pas vos sauvegardes." go={() => go('backup')} /></div>
    <h2 className="h2">Synchronisation</h2>
    <div className="card"><div className="row tall"><span className="grow" role="status"><b className="block">{sync.title}</b>{sync.text && <small>{sync.text}</small>}</span><I n={sync.icon} /></div>
      {space && <div className="row sep"><Gauge label="Fonds d’écran et pièces jointes en ligne" {...space} /></div>}
      {active ? <Line tall label="Gérer mes appareils" more={n > 1 ? `${n} appareils sur ${max}` : n ? `1 appareil sur ${max}` : undefined} go={() => go('sync')} /> : <Line tall label="Gestion du compte" more="Choisir ce qui est gardé en ligne." go={() => go('sync')} />}</div>
    <h2 className="h2">Supprimer</h2>
    <div className="card">{remove}</div>
  </>);
}

/** Une question au milieu de l'écran : son titre, son texte, puis ses boutons, l'un sous l'autre. */
function Question({ title, children, foot }: { title: string; children: ReactNode; foot: ReactNode }) {
  const head = useRef<HTMLHeadingElement>(null);
  // La question suivante remplace la première dans la même fenêtre : un lecteur d'écran doit l'annoncer, avant son bouton rouge.
  useEffect(() => { const box = head.current!.closest('[role=alertdialog]'); if (!box || box.getAttribute('aria-label') === title) return; box.setAttribute('aria-label', title); if (!(document.activeElement instanceof HTMLInputElement)) head.current!.focus(); }, [title]);
  return <><h2 ref={head} tabIndex={-1}>{tie(title)}</h2><div className="scr">{children}</div><div className="foot2">{foot}</div></>;
}
const Cancel = ({ busy }: { busy?: boolean }) => <button type="button" className="btn alt" disabled={busy} onClick={shutAll}>Annuler</button>;

/** Déconnecte ce téléphone et l'efface, après une question. Aussi « Se déconnecter », quand « Garder mes données » est éteint. */
export function wipe(): void { dialog('Se déconnecter et effacer les données de cet appareil ?', <Wipe />); }
function Wipe() {
  const { state, cloud: c } = useApp(), [busy, setBusy] = useState(false), [alone, setAlone] = useState('');
  // Compté une fois : l'effacement change ces nombres pendant que la question est encore à l'écran.
  const [text] = useState(() => wipeText(c, Object.keys(state.tasks).length, Object.keys(state.notes).length)), [lose] = useState(() => loseText(Object.values(state.files).filter((f) => f.place === c.device).length, Object.keys(state.bin).length)), [until] = useState(() => keptUntil(c)), [talks] = useState(() => Object.keys(state.feedback).length > 0);
  const out = async (erase: boolean, sure = false) => {
    setBusy(true); let r: SignOutReply; try { r = await mana.signOut(erase, sure); } catch { r = { ok: false, problem: '', alone: 0 }; } setBusy(false);
    if (r.ok) { shutAll(); say(erase ? 'Ce téléphone est déconnecté, et vos données y sont effacées.' : 'Vous êtes déconnecté. Vos données restent sur ce téléphone.'); } else if (r.alone) setAlone(r.problem); else say(r.problem || OOPS);
  };
  // Le serveur n'a pas tout : une deuxième question, avec ce qui serait perdu.
  if (alone) return <Question title="Effacer quand même ?" foot={<><button type="button" className="btn red" disabled={busy} onClick={() => void out(true, true)}>{busy ? 'Un instant…' : 'Effacer quand même'}</button><button type="button" className="btn alt" disabled={busy} onClick={() => { shutAll(); go('backup'); }}>Faire une sauvegarde</button><Cancel busy={busy} /></>}><p role="alert"><strong>{alone}</strong></p><p>Vous ne pourrez plus revenir en arrière. Une sauvegarde dans un fichier les garderait.</p></Question>;
  return <Question title="Se déconnecter et effacer les données de cet appareil ?" foot={<><button type="button" className="btn red" disabled={busy} onClick={() => void out(true)}>{busy ? 'Un instant…' : 'Effacer et se déconnecter'}</button><button type="button" className="btn alt" disabled={busy} onClick={() => void out(false)}>Se déconnecter sans effacer</button><Cancel busy={busy} /></>}>
    <p>{text}</p>{lose && <p><strong>{lose}</strong></p>}{until && <p><strong>Ce qui est dans votre compte y reste jusqu’au {until}. Si vous n’avez pas d’autre appareil, faites d’abord une sauvegarde dans un fichier.</strong></p>}{talks && <p>Vos échanges avec le Support technique seront aussi effacés d’ici.</p>}<p className="mut small">Les pense-bêtes posés sur l’écran d’accueil se videront. Les sauvegardes déjà faites, à la main ou automatiques, restent sur ce téléphone : pour le donner, effacez-les aussi.</p></Question>;
}

/** Le mot de passe, puis une dernière question. Le serveur vérifie les deux à la fin : un refus ramène au mot de passe. */
function Remove() {
  const { cloud: c } = useApp(), [word, setWord] = useState(''), [code, setCode] = useState(''), [two, setTwo] = useState(!!c.twoStep), [sure, setSure] = useState(false), [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  const next = (e: FormEvent) => { e.preventDefault(); if (word && (!two || code.length === 6)) setSure(true); };
  const remove = async () => {
    setBusy(true); setProblem('');
    try {
      const r = await mana.deleteAccount(word, two ? code : undefined);
      if (r.ok) { shutAll(); return say('Votre compte en ligne est supprimé. Vos données restent sur ce téléphone.'); }
      // La double authentification a été activée depuis un autre appareil : il manque le code du téléphone.
      if (!two && r.problem === explain('code_forme')) setTwo(true); setProblem(r.problem); setCode('');
    } catch { setProblem(OOPS); }
    setBusy(false); setSure(false);
  };
  if (sure) return <Question title="Supprimer définitivement votre compte en ligne ?" foot={<><button type="button" className="btn red" disabled={busy} onClick={() => void remove()}>{busy ? 'Un instant…' : 'Supprimer mon compte'}</button><Cancel busy={busy} /></>}>
    <p>Vos tâches, vos notes et vos fichiers en ligne seront effacés. Vos appareils seront déconnectés et garderont leurs données.</p>{c.access.license && <p>Votre clé de licence sera perdue.</p>}<p><strong>Ce compte ne pourra pas être récupéré.</strong></p></Question>;
  return <form onSubmit={next} style={{ display: 'contents' }}><Question title="Supprimer mon compte en ligne" foot={<><button className="btn" disabled={!word || (two && code.length < 6)}>Continuer</button><Cancel /></>}>
    <p>Pour continuer, prouvez que ce compte est à vous.</p><input type="text" autoComplete="username" value={c.email} readOnly hidden />
    <Secret label="Mot de passe du compte" fill="current-password" value={word} set={(v) => { setWord(v); setProblem(''); }} focus />
    {two && <PhoneCode label="Code de la double authentification" value={code} set={(v) => { setCode(v); setProblem(''); }} />}{problem && <p role="alert" className="late">{problem}</p>}</Question></form>;
}
