/** « Sauvegarder », partie « Sauvegarde automatique ». Mêmes réglages que sur Windows (src/interface/AutoBackup.tsx) ; l'écriture est dans copies.ts. */
import { useState } from 'react';
import { AUTO_KEEP, autoLast } from '../coeur/copies';
import { dayLabel } from '../coeur/dates';
import { ask, mana, save, say, useApp } from '../interface/store';
import { clock } from '../langues/langue';
import { VaultWord } from './Backup';
import { folderLabel } from './copies';
import { sheet, shut } from './nav';
import { choose, I, Line, menu } from './parts';

const EVERY = [['non', 'Jamais'], ['jour', 'Tous les jours'], ['semaine', 'Toutes les semaines']] as const;
export function AutoBackup() {
  const { settings: o, today } = useApp(), [busy, setBusy] = useState(false), [copying, setCopying] = useState(false), last = autoLast(o), on = o.autoBackup !== 'non';
  /** « quiet » : la personne est en train de choisir un dossier, aucune copie n'est en cours. */
  const work = async (f: () => Promise<unknown>, quiet = false) => { setBusy(true); setCopying(!quiet); try { await f(); } catch (e) { console.warn(e); say('Ce réglage n’a pas pu être changé.'); } setBusy(false); setCopying(false); };
  const told = (f: () => Promise<string>) => async () => { const m = await f(); if (m) say(m); }, protect = (word: string) => void work(async () => {
    const left = await mana.setAutoWord!(word); say((word ? 'Vos copies automatiques sont protégées.' : 'Mot de passe retiré.') + (left ? ` ${left > 1 ? `${left} anciennes copies gardent` : 'Une ancienne copie garde'} le mot de passe d’avant.` : ''));
  });
  const secret = () => sheet('Protéger les copies automatiques', <VaultWord title="Protéger les copies automatiques" label="Mot de passe des copies" done={(w) => { shut(); protect(w); }}>
    <p>Todo Mana le garde sur ce téléphone, chiffré, pour protéger chaque copie sans vous le redemander. Les copies déjà faites le prennent aussi.</p>
    <p><strong>Notez-le dans un endroit sûr.</strong> Si ce téléphone tombe en panne, personne ne pourra ouvrir vos copies sans lui, pas même nous.</p></VaultWord>);
  const open = () => ask({ title: 'Retirer le mot de passe ?', name: 'Copies automatiques', text: 'Toute personne qui a accès au dossier pourra lire vos copies, même celles déjà faites.', yes: 'Retirer', act: () => protect('') });
  return (<>
    <h2 className="h2">Sauvegarde automatique</h2><p className="mut small">Todo Mana garde tout seul une copie complète de vos données : tâches, notes, pense-bêtes et fichiers joints.</p>
    <div className="card" inert={busy}>
      <Line label="Fréquence" value={EVERY.find(([k]) => k === o.autoBackup)?.[1]} go={() => choose({ title: 'Fréquence', rows: EVERY, now: o.autoBackup, pick: (k) => void work(() => mana.setAuto!(k)) })} />
      {on && <><Line label="Dossier" more={folderLabel(o.autoFolder)} go={() => menu('Dossier des copies', [{ icon: 'group', label: 'Choisir un autre dossier', go: () => void work(told(mana.pickAutoFolder!), true) }, { icon: 'open', label: 'Ouvrir ce dossier', go: () => void told(mana.openAutoFolder!)().catch(console.warn) }])} />
        <Line label="Mot de passe" more={o.autoLock ? 'Vos copies sont protégées. Il est demandé pour les ouvrir.' : 'Facultatif. Sans lui, toute personne qui a accès à ce dossier peut lire vos copies.'} value={o.autoLock ? 'Choisi' : 'Aucun'} go={() => { if (o.autoLock) menu('Mot de passe des copies', [{ icon: 'pencil', label: 'Changer le mot de passe', go: secret }, { icon: 'close', label: 'Retirer le mot de passe', red: true, go: open }]); else secret(); }} />
        <Line label="Copies gardées" more="Les plus anciennes sont effacées." value={String(o.autoKeep)} go={() => choose({ title: 'Copies gardées', rows: AUTO_KEEP.map((n) => [n, `${n} copies`] as const), now: o.autoKeep, pick: (n) => save('autoKeep', n) })} />
        <div className="row sep" role="status"><span className="grow"><b className="block">Dernière copie</b><small>{copying ? 'Un instant…' : last.at ? `${dayLabel(last.at.slice(0, 10), today)} à ${clock(last.at.slice(11))}` : 'Aucune pour le moment'}</small>{last.problem && !copying && <small className="late">{last.problem}</small>}</span></div></>}</div>
    {on ? <><button type="button" className="btn alt" disabled={busy} onClick={() => void work(() => mana.runAuto!())}><I n="save" size={20} />{last.problem ? 'Réessayer' : 'Faire une copie maintenant'}</button>
      <p className="mut small">La copie se fait quand vous ouvrez Todo Mana. Elle reste sur ce téléphone, même si vous enlevez l’application. S’il tombe en panne, elle serait perdue : choisissez un dossier de votre carte mémoire, ou envoyez de temps en temps une sauvegarde ailleurs.</p></>
      : <p className="mut small">Si Todo Mana est fermé au moment prévu, la copie se fait à sa prochaine ouverture.</p>}
  </>);
}
