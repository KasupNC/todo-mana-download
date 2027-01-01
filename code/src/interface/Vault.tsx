/** Les deux boîtes du mot de passe d'une sauvegarde : le choisir, le donner. */
import { useState, type ReactNode } from 'react';
import type { Picked } from '../coeur/bridge';
import { VAULT_MAX, VAULT_MIN, vaultProblem } from '../coeur/coffre';
import { Form, Secret } from './Security';
import { mana } from './store';

/** Choisir le mot de passe d'une sauvegarde. Sans « children », il ne sert qu'à ce fichier et n'est gardé nulle part. */
export function VaultWord({ label = 'Mot de passe de la sauvegarde', done, cancel, children }: { label?: string; done: (word: string) => void; cancel: () => void; children?: ReactNode }) {
  const [word, setWord] = useState(''), [again, setAgain] = useState(''), [problem, setProblem] = useState(''), edit = (f: (v: string) => void) => (v: string) => { f(v); setProblem(''); };
  return (
    <Form send={() => { const p = vaultProblem(word, again); if (p) setProblem(p); else done(word); }} yes="Continuer" ready={!!word && !!again} problem={problem} busy={false} cancel={cancel}>
      <Secret id="vword" label={label} value={word} set={edit(setWord)} focus max={VAULT_MAX} hint={`Au moins ${VAULT_MIN} caractères.`} />
      <Secret id="vagain" label="Retapez ce mot de passe" value={again} set={edit(setAgain)} max={VAULT_MAX} />
      {children ?? <p><strong>Notez-le dans un endroit sûr.</strong> Sans lui, cette sauvegarde sera perdue : personne ne pourra l’ouvrir, pas même nous.</p>}
    </Form>
  );
}
export function VaultOpen({ token, name, done, cancel }: { token: string; name: string; done: (p: Picked) => void; cancel: () => void }) {
  const [word, setWord] = useState(''), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try { const p = await mana.unlockBackup(token, word); if (p) { done(p); return; } setProblem('Ce n’est pas le bon mot de passe. Vérifiez les majuscules.'); } catch { setProblem('Ce fichier ne peut pas être ouvert. Choisissez-le à nouveau.'); }
    setBusy(false);
  };
  return <Form send={() => void send()} yes="Ouvrir" ready={!!word} problem={problem} busy={busy} cancel={cancel}><p className="mut" style={{ overflowWrap: 'anywhere' }}>{name}</p><Secret id="vopen" label="Mot de passe de la sauvegarde" value={word} set={(v) => { setWord(v); setProblem(''); }} focus max={VAULT_MAX} /></Form>;
}
