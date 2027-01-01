/** L'onglet « Options » : ses pages Paramètres et Release Notes. « Sauvegarder » est dans Backup.tsx. */
import { useEffect, useState, type ReactNode } from 'react';
import notes from '../../NOTES-ANDROID.md?raw';
import { canStore } from '../coeur/cloud';
import { ACCENTS, inkOn } from '../coeur/colors';
import { GIVE } from '../coeur/dons';
import type { Settings } from '../coeur/settings';
import { supportNews } from '../coeur/support';
import { readVersions, type Version } from '../coeur/versions';
import { FLAGS } from '../interface/Language';
import { Kasup } from '../interface/Kasup';
import { mana, save, useApp } from '../interface/store';
import { dateText, lang, LANGS } from '../langues/langue';
import { DATA } from './Account';
import { DataPart } from './Data';
import { natif } from './natif';
import { comeBack, go, useLook, usePhone, type Place } from './nav';
import { Body, choose, Head, I, Line, Text, Toggle, type Sign } from './parts';
import { phone } from './pont';
import { ComingNews, UpdateCard, UpdateSettings, waiting } from './Updates';

/** Dans l'ordre de Windows, où « Gestion du compte » est en haut du menu (2027-01-01). Rien à « organiser » ici : toutes les lignes se voient. */
export function OptionsPage({ place }: { place: Place }) {
  const { state, cloud, settings, version, update } = useApp(), news = supportNews(state), fresh = news.replies + news.notices;
  const rows: (readonly [string, Sign, string, string, string?] | false)[] = [
    cloud.open && ['sync', 'user', 'Gestion du compte', 'Ce qui est gardé en ligne, vos appareils et votre mot de passe.'], ['settings', 'set', 'Paramètres', 'Thème, couleurs, langue, fonctionnalités, suppressions et mises à jour.'], ['backup', 'save', 'Sauvegarder', 'Enregistre ou restaure un fichier.'],
    (cloud.feedback || Object.keys(state.feedback).length > 0) && ['feedback', 'feed', 'Support technique', 'Vos messages et nos réponses.', !fresh ? '' : news.notices ? (fresh > 1 ? `${fresh} nouveaux` : '1 avis') : fresh > 1 ? `${fresh} réponses` : '1 réponse'],
    ['help', 'book', 'Manuel d’utilisation', 'Premiers pas, icônes et conseils.'], ['versions', 'news', 'Release Notes', 'Les nouveautés de chaque version.', waiting(update) ? 'Mise à jour' : settings.seenVersion !== version ? 'Nouveau' : ''],
    !!cloud.don && ['don', 'heart', GIVE.menu, 'Soutenir Todo Mana, si vous le voulez.'],
  ];
  return <><Head place={place} title="Options" /><Body place={place} className="col"><UpdateCard /><div className="card">{rows.filter((r) => r !== false).map(([v, icon, label, more, tag]) => <button key={v} type="button" className="row tall" onClick={() => go(v)}><I n={icon} /><span className="grow"><b className="block" style={{ fontWeight: 700 }}>{label}</b><small>{more}</small></span>{tag && <span className="pill" style={{ background: 'var(--acc)', color: 'var(--accink)' }}>{tag}</span>}</button>)}</div></Body></>;
}

// ---------------------------------------------------------------- paramètres

const HEADS = [['rien', 'Rien'], ['type', 'Son type'], ['titre', 'Un titre']] as const;
const THEMES = [['clair', 'Clair', '#EEECF4', '#FFFFFF'], ['sombre', 'Sombre', '#1C1A28', '#3A3650'], ['windows', 'Téléphone', 'linear-gradient(115deg,#EEECF4 50%,#1C1A28 50.5%)', '#8D87A8']] as const;
/** Les parties de Windows, avec leurs noms et dans leur ordre (2027-01-01). Sans objet sur un téléphone : « Windows » et « Raccourcis ». « Sécurité » attend le code à l'ouverture, qui n'existe pas encore ici. La dernière colonne est aussi écrite en haut de la partie. */
const PARTS: (readonly [string, string, Sign, string])[] = [['look', 'Apparence', 'palette', 'Le thème et la couleur de Todo Mana.'], ['lang', 'Langues', 'globe', 'La langue de Todo Mana.'], ['features', 'Fonctionnalités', 'mods', 'Ce que vous n’utilisez pas peut disparaître du menu. Rien n’est effacé.'], ['tasks', 'Tâches et rappels', 'done', 'L’ordre de vos tâches et leurs notifications.'], ['pins', 'Pense-bêtes', 'pin', 'Les petits papiers de l’écran d’accueil.'], ['erase', 'Suppressions', 'trash', 'La question posée avant de supprimer.'], ['data', 'Données', 'cloud', DATA], ['updates', 'Mises à jour', 'update', 'Quand et comment recevoir les nouvelles versions.'], ['about', 'À propos de Kasup', 'heart', 'Notre équipe, notre site et un mot pour vous.']];
const VIEWS = [['simple', 'Simple'], ['expert', 'Expert']] as const;
export function SettingsPage({ place }: { place: Place }) {
  const { settings: o, version, cloud } = useApp(), simple = o.optionsView === 'simple';
  const part = (id: string, title: string, inside: ReactNode) => <section aria-labelledby={'part-' + id} className="bloc"><h2 id={'part-' + id}>{title}</h2>{inside}</section>;
  return (<>
    <Head place={place} title="Paramètres" />
    <Body place={place} className="col end">
      <div className="seg" role="group" aria-label="Options affichées">{VIEWS.map(([k, n]) => <button key={k} type="button" aria-pressed={o.optionsView === k} onClick={() => save('optionsView', k)}>{n}</button>)}</div>
      <p className="mut small" role="status">{simple ? 'Les options essentielles. Les autres gardent leur réglage.' : 'Toutes les options, rangées par parties.'}</p>
      {simple ? <>{part('look', 'Apparence', <Look />)}{part('lang', 'Langues', <Languages />)}{part('tasks', 'Rappels', <div className="card"><Ring /></div>)}{cloud.email && part('data', 'Données', <DataPart />)}{part('updates', 'Mises à jour', <UpdateSettings simple />)}
        <section className="card pad"><b className="block" style={{ fontWeight: 600 }}>D’autres options sont disponibles</b><p className="mut small" style={{ margin: '2px 0 12px' }}>{o.usePins ? 'Fonctionnalités, ordre des tâches, pense-bêtes et suppressions.' : 'Fonctionnalités, ordre des tâches et suppressions.'}</p><button type="button" className="btn alt full" onClick={() => save('optionsView', 'expert')}>Afficher toutes les options</button></section>{part('about', 'À propos de Kasup', <div className="card pad"><Kasup /></div>)}</>
        : <div className="card">{PARTS.filter(([k]) => (k !== 'pins' || o.usePins) && (k !== 'data' || cloud.email)).map(([k, label, icon, more]) => <Line key={k} tall icon={icon} label={label} more={more} value={k === 'lang' ? LANGS.find(([l]) => l === lang())?.[1] : undefined} go={() => go('part', k)} />)}</div>}
      <p className="mut small" style={{ marginTop: 8 }}>Todo Mana {version} pour Android. {canStore(cloud) ? 'Vos données sont sur ce téléphone et dans votre espace en ligne.' : 'Vos données restent sur ce téléphone.'}</p>
    </Body>
  </>);
}
function Look() {
  const { settings: o, cloud } = useApp(), { accent } = useLook();
  return (<>{!cloud.open && <><h3 className="h2">Votre nom</h3><Text label="Votre nom" className="fld" placeholder="Affiché en haut de « Listes »" max={60} value={o.name} save={(name) => save('name', name)} /></>}
    <h3 className="h2">Thème</h3>
    <div className="three">{THEMES.map(([k, name, bg, bar]) => <button key={k} type="button" className="card look ring" aria-pressed={o.theme === k} onClick={() => save('theme', k)}><span aria-hidden="true" style={{ background: bg }}><i /><i style={{ background: bar }} /><i style={{ background: bar }} /></span>{name}</button>)}</div>
    <p className="mut small">« Téléphone » suit le réglage clair ou sombre d’Android.</p>
    <h3 className="h2">Couleur principale <span className="mut" style={{ fontWeight: 500 }}>{accent.name}</span></h3>
    <div className="card accents">{ACCENTS.map(([k, name, c]) => <button key={k} type="button" className="ib" aria-label={name} aria-pressed={o.accent === k} onClick={() => save('accent', k)}><span style={{ background: c, color: inkOn(c) }}>{o.accent === k && <I n="check" size={18} w={3} />}</span></button>)}</div>
</>);
}
/** Paramètres, partie « Langues » (2027-01-01) : une ligne par langue, avec son drapeau, écrite dans sa langue pour s'y retrouver depuis n'importe laquelle. Aussi dans « Simple », à sa place, comme sur Windows. Rien à la première ouverture : Todo Mana suit d'abord la langue du téléphone (2026-12-30). */
function Languages() {
  return <>
    <div className="card" role="group" aria-label="Langue de Todo Mana">{LANGS.map(([l, name]) => <button key={l} type="button" lang={l} className="row lng" aria-pressed={lang() === l} onClick={() => { if (l !== lang()) { comeBack(); mana.setLanguage?.(l); } }}><svg aria-hidden="true" width="36" height="24" viewBox="0 0 36 24" fill="none">{FLAGS[l]}</svg><span className="grow">{name}</span>{lang() === l && <I n="check" w={2.6} />}</button>)}</div>
    {lang() !== 'fr' && <><p className="mut small">Un texte mal traduit ? Dites-nous où il se trouve, nous le corrigerons.</p><button type="button" className="btn alt" onClick={() => go('feedback')}>Signaler une erreur de traduction</button></>}</>;
}
function Ring() {
  const { settings: o } = useApp(), { notifications } = usePhone(), rings = o.notify && notifications;
  const ring = async (on: boolean) => { save('notify', on); if (on && !phone.state.notifications && !(await phone.askNotifications())) void natif.openSettings(); };
  return <><Toggle on={rings} label="Afficher les rappels dans les notifications du téléphone" more={rings ? 'Autorisés dans Android.' : o.notify ? 'Android ne les autorise pas : vos rappels restent silencieux.' : 'Vos rappels restent silencieux.'} set={(on) => void ring(on)} />{rings && <Line label="Son des rappels" more="Vous le choisissez dans les réglages d’Android." go={() => void natif.openSettings({ sound: true })} />}</>;
}
/** Les licences demandent que chacun puisse les lire : le texte est fabriqué avec l'application, par scripts/licences.mjs. */
export function LicencesPage({ place }: { place: Place }) {
  const [text, setText] = useState('');
  useEffect(() => { void fetch('./LICENCES.txt').then((r) => r.text()).then((x) => setText(x.replace(/={30,}/g, '='.repeat(30))), () => setText('Ce texte ne peut pas être lu.')); }, []);
  return <><Head place={place} title={GIVE.libs} /><Body place={place} className="end"><pre className="licences" lang="en">{text}</pre></Body></>;
}
/** Une partie de Paramètres, sur sa page. */
export function PartPage({ place }: { place: Place }) {
  const { state, settings: o } = useApp(), part = place.id, notes = Object.keys(state.notes).length, pins = Object.keys(state.pins).length;
  type Bool = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];
  const opt = (k: Bool, label: string, more?: string, off = false) => <Toggle key={k} on={!off && o[k]} off={off} label={label} more={more} set={(on) => save(k, on)} />;
  // Sans aucune question avant de supprimer, la phrase ne sert pas. Elle est gardée, et revient avec la première question remise (2026-12-30).
  const asks = o.askTask || (o.usePins && o.askPin) || (o.useNotes && o.askNote), [, title, , intro] = PARTS.find(([k]) => k === part) ?? PARTS[0]!;
  return (<>
    <Head place={place} title={title} />
    <Body place={place} className="col end">
      {part !== 'about' && part !== 'data' && <p className="mut small">{intro}</p>}
      {part === 'look' && <Look />}
      {part === 'lang' && <Languages />}
      {part === 'features' && <div className="card">{opt('useCalendar', 'Calendrier', o.useCalendar ? 'Vos tâches planifiées, par jour, par semaine ou par mois.' : 'Vos tâches gardent leur début et leur fin.')}{opt('useNotes', 'Notes', o.useNotes ? 'Vos textes plus longs, avec leur onglet.' : notes > 1 ? `Vos ${notes} notes sont gardées.` : notes ? 'Votre note est gardée.' : 'Rien n’est effacé.')}{opt('usePins', 'Pense-bêtes', o.usePins ? 'Les petits papiers de l’écran d’accueil.' : pins > 1 ? `Vos ${pins} pense-bêtes sont gardés.` : pins ? 'Votre pense-bête est gardé.' : 'Rien n’est effacé.')}</div>}
      {part === 'tasks' && <div className="card">{opt('starFirst', 'Placer les tâches importantes en premier')}{opt('newFirst', 'Ajouter les nouvelles tâches en haut de la liste')}{opt('doneCount', 'Afficher le nombre de tâches effectuées', 'À côté de « Effectuées », dans « Listes ».')}<Ring /></div>}
      {part === 'pins' && <div className="card"><Line label="En haut de chaque pense-bête" value={HEADS.find(([k]) => k === o.pinHead)?.[1]} go={() => choose({ title: 'En haut de chaque pense-bête', rows: HEADS, now: o.pinHead, pick: (v) => save('pinHead', v) })} /></div>}
      {part === 'data' && <DataPart place={place} />}
      {part === 'updates' && <UpdateSettings />}
      {part === 'about' && <section className="card pad"><Kasup /></section>}
      {part === 'erase' && <><div className="card">{opt('askTask', 'Demander avant de supprimer une tâche ou une liste')}{o.usePins && opt('askPin', 'Demander avant de supprimer un pense-bête')}{o.useNotes && opt('askNote', 'Demander avant de supprimer une note')}{opt('ownMsg', 'Écrire ma propre phrase de confirmation', asks ? 'Il faudra la retaper pour supprimer.' : 'Activez une des questions au-dessus pour l’utiliser.', !asks)}{opt('phraseBin', 'Demander ma phrase avant de vider la « Corbeille »', 'Sinon, Todo Mana pose seulement une question.')}</div>
        {((o.ownMsg && asks) || o.phraseBin) && <><label className="lab">Votre phrase de confirmation<Text label="Votre phrase de confirmation" className="fld" placeholder="Par exemple : je veux vraiment supprimer" max={200} value={o.askText} save={(v) => save('askText', v)} /></label><p className="mut small">{o.askText.trim() ? (o.ownMsg && asks ? 'Elle s’affichera avant chaque suppression, et il faudra la retaper à l’identique, avec les mêmes majuscules, accents et ponctuation.' : 'Elle s’affichera avant de vider la « Corbeille », et il faudra la retaper à l’identique, avec les mêmes majuscules, accents et ponctuation.') : 'Tant que cette case est vide, la question habituelle s’affiche.'}</p></>}</>}
    </Body>
  </>);
}

// ---------------------------------------------------------------- release notes

/** Lues quand la page s'ouvre : elles suivent la langue. */
let history: Version[] | undefined;
const tie = (t: string) => t.replace(/« /g, '«\u00a0').replace(/ ([»:;!?])/g, '\u00a0$1');
const longDate = (d: string) => (d ? dateText(new Date(d + 'T12:00')) : '');
export function NewsPage({ place }: { place: Place }) {
  return <><Head place={place} title="Release Notes" /><Body place={place} className="col end"><ComingNews tie={tie} />{(history ??= readVersions(notes)).map((v) => <section key={v.version} className="card wide text"><h2 style={{ fontSize: 19 }}>Version {v.version}</h2>{v.date && <p className="mut small">{longDate(v.date)}</p>}{v.parts.map((p, i) => <div key={i} style={{ marginTop: 12 }}>{p.title && <h3 style={{ marginBottom: 6, fontSize: 16 }}>{p.title}</h3>}<ul>{p.items.map((x) => <li key={x}>{tie(x)}</li>)}</ul></div>)}</section>)}</Body></>;
}
