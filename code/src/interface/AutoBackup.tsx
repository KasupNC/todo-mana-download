/** « Sauvegarder », partie « Sauvegarde automatique » : tous les jours ou toutes les semaines, dans un dossier au choix (2027-01-01). */
import { useState } from 'react';
import { AUTO_KEEP, autoLast } from '../coeur/copies';
import { dayLabel } from '../coeur/jours';
import { clock } from '../langues/langue';
import { Dialog } from './Dialog';
import { Icon } from './icons';
import { Form } from './Security';
import { mana, save, say, useApp } from './store';
import { VaultWord } from './Vault';

const EVERY = [['non', 'Jamais'], ['jour', 'Tous les jours'], ['semaine', 'Toutes les semaines']] as const;
export function AutoBackup() {
  const { settings: o, today, lock } = useApp(), [busy, setBusy] = useState(false), [copying, setCopying] = useState(false), [asking, setAsking] = useState<'set' | 'off' | null>(null), last = autoLast(o), on = o.autoBackup !== 'non';
  if (!mana.setAuto) return null;
  /** « quiet » : la personne est en train de choisir un dossier, aucune copie n'est en cours. */
  const work = async (f: () => Promise<unknown>, quiet = false) => { setBusy(true); setCopying(!quiet); try { await f(); } catch { say('Ce réglage n’a pas pu être changé.'); } setBusy(false); setCopying(false); };
  const shut = () => setAsking(null), protect = (word: string) => { shut(); void work(async () => {
    const left = await mana.setAutoWord!(word); say((word ? 'Vos copies automatiques sont protégées.' : 'Mot de passe retiré.') + (left ? ` ${left > 1 ? `${left} anciennes copies gardent` : 'Une ancienne copie garde'} le mot de passe d’avant.` : ''));
  }); };
  return (
    <section className="sec auto"><h2>Sauvegarde automatique</h2><p className="lead">Todo Mana garde tout seul une copie complète de vos données : tâches, notes, pense-bêtes et fichiers joints.</p>
      <div className="seg" role="group" aria-label="Fréquence de la sauvegarde automatique">{EVERY.map(([k, n]) => <button key={k} type="button" aria-pressed={o.autoBackup === k} disabled={busy} onClick={() => void work(() => mana.setAuto!(k))}>{n}</button>)}</div>
      {on && <>
        <div className="box"><div className="wrap line"><span className="grow"><b>Dossier</b><span className="mut path">{o.autoFolder}</span></span><span className="wrap" style={{ gap: 8 }}><button type="button" className="btn line" disabled={busy} onClick={() => void work(async () => { const m = await mana.pickAutoFolder!(); if (m) say(m); }, true)}>Changer</button><button type="button" className="btn line" onClick={() => void mana.openAutoFolder!().then((m) => { if (m) say(m); })}>Ouvrir</button></span></div>
          <div className="wrap line"><span className="grow"><b>Mot de passe</b><span className="mut">{o.autoLock ? 'Vos copies sont protégées. Il est demandé pour les ouvrir.' : lock.sealed ? 'Facultatif. Votre code de secours protège déjà vos copies.' : 'Facultatif. Sans lui, toute personne qui a accès à ce dossier peut lire vos copies.'}</span></span><span className="wrap" style={{ gap: 8 }}><button type="button" className="btn line" disabled={busy} aria-label={o.autoLock ? 'Changer le mot de passe des copies' : 'Choisir un mot de passe pour les copies'} onClick={() => setAsking('set')}>{o.autoLock ? 'Changer' : 'Choisir'}</button>{o.autoLock && <button type="button" className="btn line" disabled={busy} aria-label="Retirer le mot de passe des copies" onClick={() => setAsking('off')}>Retirer</button>}</span></div>
          <label className="wrap line"><span className="grow"><b>Copies gardées</b><span className="mut">Les plus anciennes sont effacées.</span></span><select className="sel" value={o.autoKeep} onChange={(e) => save('autoKeep', Number(e.target.value))}>{AUTO_KEEP.map((n) => <option key={n} value={n}>{`${n} copies`}</option>)}</select></label>
          <div className="wrap line" role="status"><span className="grow"><b>Dernière copie</b><span className="mut">{copying ? 'Un instant…' : last.at ? `${dayLabel(last.at.slice(0, 10), today)} à ${clock(last.at.slice(11))}` : 'Aucune pour le moment'}</span>{last.problem && !copying && <span className="late">{last.problem}</span>}</span><button type="button" className="btn line" disabled={busy} onClick={() => void work(() => mana.runAuto!())}>{last.problem ? 'Réessayer' : 'Faire une copie'}</button></div></div>
        <p className="mut tipl"><Icon n="info" size={18} /><span>Choisissez de préférence un autre disque, une clé USB ou un dossier OneDrive : vos copies restent là si ce PC tombe en panne.{lock.sealed && !o.autoLock && ' Elles sont protégées par votre code de secours, demandé pour les ouvrir sur un autre PC.'}</span></p></>}
      {!on && <p className="mut" style={{ marginTop: 12 }}>Si le PC est éteint au moment prévu, la copie se fait à la prochaine ouverture de Todo Mana.</p>}
      {asking === 'set' && <Dialog title="Protéger les copies automatiques" close={shut}><VaultWord label="Mot de passe des copies" cancel={shut} done={protect}>
        <p>Todo Mana le garde sur ce PC, chiffré par Windows, pour protéger chaque copie sans vous le redemander. Les copies déjà faites le prennent aussi.{lock.sealed && ' Il remplace votre code de secours pour ouvrir ces copies.'}</p>
        <p><strong>Notez-le dans un endroit sûr.</strong> Si ce PC tombe en panne, personne ne pourra ouvrir vos copies sans lui, pas même nous.</p></VaultWord></Dialog>}
      {asking === 'off' && <Dialog title="Retirer le mot de passe des copies" close={shut}><Form send={() => protect('')} yes="Retirer le mot de passe" ready problem="" busy={busy} cancel={shut}><p>{lock.sealed ? 'Vos copies seront de nouveau protégées par votre code de secours.' : 'Toute personne qui a accès au dossier pourra lire vos copies, même celles déjà faites.'}</p></Form></Dialog>}
    </section>
  );
}
