/** « Soutenir Todo Mana » (vue « don ») : inviter à un don, sans insister. Absente tant que la page des dons n'existe pas. Mêmes phrases que sur Windows : src/coeur/dons.ts. */
import { GIVE } from '../coeur/dons';
import { mana, useApp } from '../interface/store';
import type { Place } from './nav';
import { Body, Head, I } from './parts';

export function GivePage({ place }: { place: Place }) {
  const { cloud: c } = useApp();
  return (<>
    <Head place={place} title={GIVE.title} />
    <Body place={place} className="col end">
      <p className="mut">{GIVE.lead}</p>
      <section className="accbox offer"><div style={{ display: 'flex', gap: 14 }}><I n="heart" size={28} /><div className="grow" style={{ display: 'grid', gap: 8 }}><p><strong>{GIVE.why}</strong></p><p>{GIVE.how}</p></div></div><button type="button" className="btn full" onClick={() => mana.openLink(c.don)}>{GIVE.button}</button></section>
      <section className="card pad"><p>{GIVE.same}</p><p className="mut small" style={{ marginTop: 6 }}>{GIVE.out}</p></section>
      {c.code && <section className="card pad"><h2 style={{ fontSize: 17 }}>{GIVE.open}</h2><p className="mut small" style={{ margin: '4px 0 12px' }}>{GIVE.free}</p><button type="button" className="btn alt full" onClick={() => mana.openLink(c.code)}>{GIVE.look}</button></section>}
    </Body>
  </>);
}
