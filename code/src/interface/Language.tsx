/** Paramètres, partie « Langues » : une ligne par langue, avec son drapeau, écrite dans sa langue pour s'y retrouver depuis n'importe laquelle. L'installateur la demande déjà : rien à la première ouverture (2026-12-30). */
import { useState, type ReactNode } from 'react';
import { lang, LANGS, type Lang } from '../langues/langue';
import { Dialog } from './Dialog';
import { Icon } from './icons';
import { mana, useApp } from './store';

/** Windows n'affiche pas les émojis de drapeaux : ils sont dessinés ici. */
export const FLAGS: Record<Lang, ReactNode> = {
  fr: <><path fill="#fff" d="M0 0h36v24H0z" /><path fill="#0A3A8C" d="M0 0h12v24H0z" /><path fill="#E1303C" d="M24 0h12v24H24z" /></>,
  en: <><path fill="#0B2A6B" d="M0 0h36v24H0z" /><path stroke="#fff" strokeWidth="4.800" d="M0 0l36 24M36 0L0 24" /><path stroke="#CE1B33" strokeWidth="1.800" d="M0 0l36 24M36 0L0 24" /><path stroke="#fff" strokeWidth="8" d="M18 0v24M0 12h36" /><path stroke="#CE1B33" strokeWidth="4.600" d="M18 0v24M0 12h36" /></>,
  es: <><path fill="#C6202C" d="M0 0h36v24H0z" /><path fill="#FFC72C" d="M0 6h36v12H0z" /></>,
};
export function LanguageSettings() {
  const { lock } = useApp(), [to, setTo] = useState<Lang | null>(null); if (!mana.setLanguage) return null;
  return <>
    <div className="box" role="group" aria-label="Langue de Todo Mana">{LANGS.map(([l, name]) => <button key={l} type="button" lang={l} className="set hov lng" aria-pressed={lang() === l} onClick={() => { if (l !== lang()) setTo(l); }}>
      <svg aria-hidden="true" width="36" height="24" viewBox="0 0 36 24" fill="none">{FLAGS[l]}</svg><span className="grow">{name}</span>{lang() === l && <span className="good"><Icon n="check" size={21} w={2.6} /></span>}</button>)}</div>
    {lang() !== 'fr' && <div className="box"><div className="set" style={{ flexWrap: 'wrap' }}><span style={{ flex: '1 1 260px' }}>Un texte mal traduit ?<small>Dites-nous où il se trouve, nous le corrigerons.</small></span><button type="button" className="btn line" onClick={() => mana.openMain('support')}>Signaler une erreur de traduction</button></div></div>}
    {to && <Dialog title={`Passer à « ${LANGS.find(([l]) => l === to)![1]} » ?`} close={() => setTo(null)}>
      <p style={{ marginTop: 8, lineHeight: 1.5 }}>Todo Mana se ferme, puis se rouvre dans cette langue. Vos tâches, vos notes et vos listes gardent leur texte.{lock.kind && ' Votre code vous sera demandé.'}</p>
      <div className="wrap acts" style={{ marginTop: 18 }}><button type="button" className="btn line" onClick={() => setTo(null)}>Annuler</button><button type="button" className="btn" autoFocus onClick={() => mana.setLanguage?.(to)}>Changer de langue</button></div>
    </Dialog>}
  </>;
}
