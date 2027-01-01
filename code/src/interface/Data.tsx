/** « Données », dans Paramètres (2027-01-01) : ce qui est gardé ici, ce qui est en ligne, et comment l'effacer. Visible seulement avec un compte. */
import { useEffect, useState, type ReactNode } from 'react';
import { canFiles, canStore, left, PASSWORD_MIN } from '../coeur/cloud';
import { binFiles } from '../coeur/corbeille';
import type { State } from '../coeur/schema';
import { isActive, keptUntil, loseText, syncText, syncTitle, wipeText } from './compte';
import { Dialog } from './Dialog';
import { useDown } from './panne';
import { weight } from './poids';
import { Form, PhoneCode, Secret } from './Security';
import { mana, save, say, useApp } from './store';

const OOPS = 'Une erreur est survenue. Réessayez.';
export const LEFT = 'Vous êtes déconnecté. Vos données restent sur ce PC.';
const bytes = (x: unknown) => new Blob([JSON.stringify(x)]).size;
/** La place prise ici : les textes, puis les fichiers. Ceux qui sont restés sur un autre appareil ne comptent pas, ceux de la « Corbeille » oui. */
export function spaceHere(s: State, device: string): { text: number; files: number } {
  return { text: bytes([s.tasks, s.steps, s.lists, s.categories, s.notes, s.pins, s.bin]), files: [...Object.values(s.files), ...binFiles(s)].filter((f) => !f.place || f.place === device).reduce((n, f) => n + f.size, 0) };
}
function Line({ title, text, children }: { title: string; text?: ReactNode; children?: ReactNode }) {
  return <div className="set" style={{ flexWrap: 'wrap', gap: '8px 16px', padding: '10px 16px' }}><span style={{ flex: '1 1 220px', minWidth: 0 }}>{title}{text && <small>{text}</small>}</span>{children}</div>;
}
const KEEP_IT = 'Garder mes données sur cet appareil après la déconnexion';

/** « simple » : seulement ce qui décide de vos données, sans les mesures. */
export function DataSettings({ go, simple }: { go: (v: string) => void; simple?: boolean }) {
  const { cloud: c, settings: o, state, today } = useApp(), [open, setOpen] = useState<'wipe' | 'delete' | null>(null), shut = () => setOpen(null), down = useDown(c), net = canStore(c);
  const here = spaceHere(state, c.device), space = net && canFiles(c) ? c.space : null, used = space ? Math.max(space.files, space.total - left(c, state.files)) : 0, part = space?.total ? Math.min(100, Math.floor((used / space.total) * 100)) : 0;
  useEffect(() => { mana.refreshCloud(); if (net) mana.loadDevices(); }, [net]);
  return (<>
    <section aria-labelledby="dhere"><h3 id="dhere">Sur cet appareil</h3><div className="box">
      {!simple && <Line title="Place utilisée" text={here.files ? `Tâches, notes et pense-bêtes : ${weight(here.text)}. Fichiers : ${weight(here.files)}.` : 'Tâches, notes et pense-bêtes. Aucun fichier.'}><strong style={{ fontSize: 17 }}>{weight(here.text + here.files)}</strong></Line>}
      <div className="set"><span className="grow">{KEEP_IT}<small>{o.keepData ? 'Ce choix vaut pour ce PC seulement.' : net ? 'Quand vous vous déconnecterez, vos tâches, vos notes et vos pense-bêtes seront effacés de cet appareil. Ils resteront dans votre compte.' : 'Quand vous vous déconnecterez, vos tâches, vos notes et vos pense-bêtes seront effacés de cet appareil. La synchronisation est arrêtée : ce qui n’est pas dans votre compte sera perdu.'}</small></span><button type="button" className="switch" role="switch" aria-checked={o.keepData} aria-label={KEEP_IT} onClick={() => save('keepData', !o.keepData)}><i /></button></div>
      {!simple && <Line title="Sauvegarder dans un fichier" text="La synchronisation ne remplace pas vos sauvegardes."><button type="button" className="btn line" onClick={() => go('backup')}>Sauvegarder</button></Line>}
    </div></section>
    {!simple && <section aria-labelledby="dsync"><h3 id="dsync">Synchronisation</h3><div className="box">
      <Line title={syncTitle(c, down)} text={syncText(c, today, down)}><button type="button" className="btn line" onClick={() => go('sync')}>{isActive(c) ? 'Gérer mes appareils' : 'Gestion du compte'}</button></Line>
      {space && <div className={'set' + (part >= 100 ? ' full' : part >= 80 ? ' near' : '')} style={{ display: 'block', padding: '14px 16px 16px' }}><div className="row" style={{ gap: 12 }}><span className="grow">Fonds d’écran et pièces jointes en ligne</span><span><strong>{weight(used)}</strong> utilisés sur {weight(space.total)}</span></div><div className="gauge" role="progressbar" aria-label="Fonds d’écran et pièces jointes en ligne" aria-valuenow={part} aria-valuemin={0} aria-valuemax={100} style={{ marginTop: 10 }}><i style={{ width: part + '%' }} /></div></div>}
    </div></section>}
    <section aria-labelledby="ddel"><h3 id="ddel">Supprimer</h3><div className="box">
      <Line title="Effacer mes données sur cet appareil" text="Ce PC sera déconnecté et vidé. Votre compte et vos autres appareils ne changent pas."><button type="button" className="btn line" aria-label="Effacer mes données sur cet appareil" onClick={() => setOpen('wipe')}>Effacer</button></Line>
      <Line title="Supprimer mon compte en ligne" text="Vos données en ligne seront effacées. Vos appareils gardent les leurs."><button type="button" className="btn line late" aria-label="Supprimer mon compte en ligne" onClick={() => setOpen('delete')}>Supprimer</button></Line>
    </div></section>
    {open === 'wipe' && <EraseDialog go={go} close={shut} />}
    {open === 'delete' && <DeleteAccount close={shut} />}
  </>);
}

const acts = { justifyContent: 'flex-end', gap: 8, marginTop: 20 } as const;
/** Se déconnecter en vidant cet appareil. Ce qui n'existe qu'ici demande une deuxième réponse, avec le compte exact. */
export function EraseDialog({ go, close }: { go: (v: string) => void; close: () => void }) {
  const { cloud: c, state } = useApp(), [alone, setAlone] = useState(''), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  const only = Object.values(state.files).filter((f) => f.place === c.device).length, lost = loseText(only, Object.keys(state.bin).length), until = keptUntil(c);
  const leave = async (erase: boolean, sure?: boolean) => {
    setBusy(true); setProblem('');
    try { const r = await mana.signOut(erase, sure); if (r.ok) { close(); say(erase ? 'Vous êtes déconnecté, et ce PC est vidé.' : LEFT); return; } if (r.alone) setAlone(r.problem); else setProblem(r.problem || OOPS); } catch { setProblem(OOPS); }
    setBusy(false);
  };
  if (alone) return <Dialog wide title="Effacer quand même ?" close={busy ? undefined : close}><div className="dask"><p role="alert" style={{ fontWeight: 600 }}>{alone}</p><p>Vous ne pourrez plus revenir en arrière. Une sauvegarde dans un fichier les garderait.</p>{problem && <p className="late" role="alert">{problem}</p>}
    <div className="wrap" style={acts}><button type="button" className="btn line" disabled={busy} onClick={close}>Annuler</button><button type="button" className="btn line" disabled={busy} onClick={() => { close(); go('backup'); }}>Faire une sauvegarde</button><button type="button" className="btn red" disabled={busy} onClick={() => void leave(true, true)}>{busy ? 'Un instant…' : 'Effacer quand même'}</button></div></div></Dialog>;
  return <Dialog wide title="Se déconnecter et effacer les données de cet appareil ?" close={busy ? undefined : close}><div className="dask"><p>{wipeText(c, Object.keys(state.tasks).length, Object.keys(state.notes).length)}</p>{lost && <p style={{ fontWeight: 600 }}>{lost}</p>}{until && <p style={{ fontWeight: 600 }}>Ce qui est dans votre compte y reste jusqu’au {until}. Si vous n’avez pas d’autre appareil, faites d’abord une sauvegarde dans un fichier.</p>}{Object.keys(state.feedback).length > 0 && <p>Vos échanges avec le Support technique seront aussi effacés d’ici.</p>}<p className="mut">Les sauvegardes déjà faites, à la main ou automatiques, restent sur ce PC. S’il est partagé, effacez-les aussi.</p>{problem && <p className="late" role="alert">{problem}</p>}
    <div className="wrap" style={acts}><button type="button" className="btn line" disabled={busy} onClick={close}>Annuler</button><button type="button" className="btn line" disabled={busy} onClick={() => void leave(false)}>Se déconnecter sans effacer</button><button type="button" className="btn red" disabled={busy} onClick={() => void leave(true)}>{busy ? 'Un instant…' : 'Effacer et se déconnecter'}</button></div></div></Dialog>;
}

/** Le mot de passe, puis la question. La suppression est immédiate. */
function DeleteAccount({ close }: { close: () => void }) {
  const { cloud: c } = useApp(), [step, setStep] = useState<'word' | 'ask'>('word'), [word, setWord] = useState(''), [code, setCode] = useState(''), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try { const r = await mana.deleteAccount(word, c.twoStep ? code : undefined); if (r.ok) { close(); say('Votre compte en ligne est supprimé. Vos données restent sur ce PC.'); return; } setProblem(r.problem); } catch { setProblem(OOPS); }
    setCode(''); setStep('word'); setBusy(false);
  };
  if (step === 'word') return <Dialog title="Supprimer mon compte en ligne" close={close}><Form send={() => { setProblem(''); setStep('ask'); }} yes="Continuer" ready={word.length >= Math.min(PASSWORD_MIN, 6) && (!c.twoStep || code.length === 6)} problem={problem} busy={false} cancel={close}>
    <p>Pour continuer, prouvez que ce compte est à vous.</p><input type="text" autoComplete="username" value={c.email} readOnly hidden />
    <Secret id="delword" label="Mot de passe du compte" fill="current-password" value={word} set={(v) => { setWord(v); setProblem(''); }} focus />{c.twoStep && <PhoneCode id="delcode" value={code} set={(v) => { setCode(v); setProblem(''); }} />}</Form></Dialog>;
  return <Dialog title="Supprimer définitivement votre compte en ligne ?" close={busy ? undefined : close}><div className="dask">
    <p>Vos tâches, vos notes et vos fichiers en ligne seront effacés. Vos appareils seront déconnectés et garderont leurs données.</p>{c.access.license && <p>Votre clé de licence sera perdue.</p>}
    <p style={{ fontWeight: 600 }}>Ce compte ne pourra pas être récupéré.</p>
    <div className="wrap" style={acts}><button type="button" className="btn line" disabled={busy} onClick={close}>Annuler</button><button type="button" className="btn red" disabled={busy} onClick={() => void send()}>{busy ? 'Un instant…' : 'Supprimer mon compte'}</button></div></div></Dialog>;
}
