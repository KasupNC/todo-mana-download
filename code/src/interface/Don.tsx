/** « Soutenir Todo Mana » (vue « don ») : inviter à un don, sans insister. Absente tant que la page des dons n'existe pas. */
import { GIVE } from '../coeur/dons';
import { Icon } from './icons';
import { Page } from './Pages';
import { mana, useApp } from './store';

export function GivePage() {
  const { cloud: c } = useApp();
  return (
    <Page title="">
      <div><h1>{GIVE.title}</h1><p className="mut" style={{ marginTop: 6, fontSize: 16 }}>{GIVE.lead}</p></div>
      <section className="sec acc offer"><div className="row" style={{ gap: 14, alignItems: 'flex-start' }}><Icon n="heart" size={30} /><div><p style={{ fontWeight: 600 }}>{GIVE.why}</p><p style={{ marginTop: 8 }}>{GIVE.how}</p></div></div><button type="button" className="btn big on-acc" style={{ marginTop: 18 }} onClick={() => mana.openLink(c.don)}>{GIVE.button}</button></section>
      <section className="sec"><p>{GIVE.same}</p><p className="mut" style={{ marginTop: 6, fontSize: 14 }}>{GIVE.out}</p></section>
      {c.code && <section className="sec"><h2>{GIVE.open}</h2><p className="mut" style={{ margin: '6px 0 14px' }}>{GIVE.free}</p><button type="button" className="btn line" onClick={() => mana.openLink(c.code)}>{GIVE.look}</button></section>}
    </Page>
  );
}
