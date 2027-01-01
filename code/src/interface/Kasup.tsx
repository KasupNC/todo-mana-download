/** « À propos de Kasup », à la fin de « Paramètres » (2027-01-01). Commun à Windows et à Android : chacun n'ajoute que le titre et son style « .kasup ». */
import { lang } from '../langues/langue';
import { Icon } from './icons';
import { GIVE } from '../coeur/dons';
import { mana, useApp } from './store';

const SITE = 'todomana.kasup.nc';
export function Kasup() {
  const { cloud } = useApp();
  return (
    <div className="kasup">
      <p>Kasup.nc est une petite équipe de Nouvelle-Calédonie. Nous créons des applications simples, pour tous les jours. {cloud.open ? 'Todo Mana est gratuit, sans publicité, et vos données restent chez vous, sauf si vous choisissez de les garder en ligne.' : 'Todo Mana est gratuit, sans publicité, et vos données restent chez vous.'}</p>
      <div className="love"><h3><span>Merci, du fond du cœur</span><Icon n="heart" size={20} /></h3>
        <p>Merci de nous confier vos journées, vos idées et vos petits oublis. Chaque tâche cochée nous donne envie de faire mieux. Prenez soin de vous, Todo Mana s’occupe du reste.</p>
        <p className="by">L’équipe Kasup.nc</p></div>
      {cloud.don && <p>{GIVE.why} {GIVE.how} {GIVE.same}</p>}
      {cloud.code && <p>{GIVE.free}</p>}
      <p className="site">{cloud.don && <button type="button" className="btn" onClick={() => mana.openLink(cloud.don)}>{GIVE.menu}</button>}<button type="button" className="btn line" onClick={() => mana.openLink(`https://${SITE}/${lang() === 'fr' ? '' : lang()}`)}>Découvrir le site</button><span className="mut">{SITE}</span></p>
      {(cloud.code || mana.licences) && <p className="site" style={{ marginTop: 10 }}>{cloud.code && <button type="button" className="link" onClick={() => mana.openLink(cloud.code)}>{GIVE.look}</button>}{mana.licences && <button type="button" className="link" onClick={mana.licences}>{GIVE.libs}</button>}</p>}
    </div>
  );
}
