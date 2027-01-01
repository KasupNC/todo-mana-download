/** Todo Mana sur un téléphone : les pages, la barre du bas, et ce qui s'affiche par-dessus. */
import '@fontsource-variable/figtree';
import '@fontsource/kalam/latin-400.css';
import '@fontsource/kalam/latin-700.css';
import '@fontsource/kalam/latin-ext-400.css';
import '@fontsource/kalam/latin-ext-700.css';
import './styles.css';
import { SystemBars, SystemBarsStyle, SystemBarType } from '@capacitor/core';
import { useEffect, useRef, type CSSProperties, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { supportNews } from '../coeur/support';
import { SMART } from '../coeur/views';
import { phone } from './pont'; // avant store.ts, qui lit window.mana
import { AskDialog } from '../interface/AskDialog';
import { images } from '../interface/fonds';
import { PrintHost } from '../interface/Print';
import { boot, hush, save, say, useApp } from '../interface/store';
import { cssVars } from '../interface/theme';
import { lang } from '../langues/langue';
import { SyncPage } from './Account';
import { BinPage } from './Bin';
import { BoardPage } from './Board';
import { CalendarPage } from './Calendar';
import { CustomizePage } from './Customize';
import { GivePage } from './Don';
import { HelloPage } from './Hello';
import { TourPage } from './Tour';
import { ListsPage } from './Lists';
import { keptStep, LoginPage } from './Login';
import { ManualPage } from './Manual';
import { natif } from './natif';
import { cameBack, leave, open, setAsking, setRoot, tab, useLook, useNav, type Place } from './nav';
import { NotePage, NotesPage } from './Notes';
import { BackupPage } from './Backup';
import { LicencesPage, NewsPage, OptionsPage, PartPage, SettingsPage } from './Options';
import { I, Sheets, useKeyboard, type Sign } from './parts';
import { ChoicePage, PinsPage } from './Pins';
import { PasswordPage, RescuePage, TwoStepPage } from './Security';
import { SupportPage } from './Support';
import { waiting } from './Updates';
import { lookOf, TaskPage, TasksPage } from './Tasks';

const PAGES: Record<string, (x: { place: Place }) => ReactElement> = { lists: ListsPage, board: BoardPage, cal: CalendarPage, bin: BinPage, task: TaskPage, notes: NotesPage, note: NotePage, pins: PinsPage, opts: OptionsPage, settings: SettingsPage, part: PartPage, backup: BackupPage, versions: NewsPage, help: ManualPage, tour: TourPage, feedback: SupportPage, don: GivePage, licences: LicencesPage, login: LoginPage, sync: SyncPage, password: PasswordPage, twostep: TwoStepPage, rescue: RescuePage, cz: CustomizePage, choix: ChoicePage };
const isTasks = (v: string) => SMART.includes(v) || v.startsWith('l:');

function App() {
  const { state, settings: o, ask, toast, version, update } = useApp(), { stack, sheets, picking } = useNav(), { dark, accent } = useLook(), keyboard = useKeyboard(), place = stack.at(-1)!, view = place.view, hello = view === 'hello';
  const Page = PAGES[view] ?? TasksPage, look = isTasks(view) ? lookOf(view, state, accent, dark) : null, white = hello ? false : look?.white ?? dark;
  const tabs = ([['day', 'Ma journée', 'day'], ['lists', 'Listes', 'all'], o.useNotes && ['notes', 'Notes', 'note'], o.usePins && ['pins', 'Pense-bêtes', 'pin'], ['opts', 'Options', 'gear']] as ([string, string, Sign] | false)[]).filter((x) => x !== false);
  const bar = !hello && !picking && (isTasks(view) || view === 'board' || view === 'cal' || view === 'bin' || tabs.some((t) => t[0] === view)), at = tabs.some((t) => t[0] === view) ? view : 'lists', news = supportNews(state), box = useRef<HTMLDivElement>(null);
  // Les barres d'Android suivent la page : écriture blanche sur un fond sombre.
  useEffect(() => { const style = (on: boolean) => (on ? SystemBarsStyle.Dark : SystemBarsStyle.Light), quiet = () => {}; void SystemBars.setStyle({ style: style(white && !ask), bar: SystemBarType.StatusBar }).catch(quiet); void SystemBars.setStyle({ style: style(dark), bar: SystemBarType.NavigationBar }).catch(quiet); }, [white, dark, !!ask]);
  useEffect(() => setAsking(!!ask), [ask]);
  useEffect(() => { if (view === 'versions' && o.seenVersion !== version) save('seenVersion', version); }, [view]);
  // Une nouvelle version : dite une fois, puis un point rouge sur « Options » la rappelle.
  useEffect(() => { if (update.phase === 'available' && o.updateTold !== update.version) { save('updateTold', update.version); if (view !== 'part' && view !== 'opts') say(`Todo Mana ${update.version} est disponible, dans « Options ».`); } }, [update.phase]);
  // Une page éteinte dans Paramètres, ou une liste supprimée sur un autre appareil : on revient où l'on peut.
  useEffect(() => { if ((view === 'notes' && !o.useNotes) || (view === 'pins' && !o.usePins)) tab('day'); else if (view === 'cal' && !o.useCalendar) leave(place.n); else if (view.startsWith('l:') && view !== 'l:tasks' && !state.lists[view.slice(2)]) leave(place.n); });
  // Le lecteur d'écran repart du haut de la nouvelle page.
  useEffect(() => { if (!document.activeElement || document.activeElement === document.body) box.current?.focus({ preventScroll: true }); }, [place.n]);
  const low = hello ? 24 : keyboard ? 12 : picking ? 108 : bar ? (isTasks(view) && view !== 'done' ? 164 : 92) : view === 'task' ? 84 : 24;
  return (
    <div className="tm" data-mode={dark ? 'dark' : 'light'} style={cssVars(accent) as CSSProperties}>
      <div ref={box} className="page" tabIndex={-1} inert={sheets.length > 0 || !!ask} style={look?.style}>{hello ? <HelloPage /> : <Page key={place.n} place={place} />}
        {bar && !keyboard && <nav className="nav" aria-label="Pages principales">{tabs.map(([v, label, icon]) => <button key={v} type="button" aria-current={at === v ? 'page' : undefined} onClick={() => tab(v)}><span><I n={icon} />{v === 'opts' && (news.replies + news.notices > 0 ? <em role="img" aria-label="Réponse du support" /> : waiting(update) && <em role="img" aria-label="Mise à jour disponible" />)}</span>{label}</button>)}</nav>}</div>
      <Sheets /><PrintHost />
      {ask && <AskDialog key={ask.title + ask.name} q={ask} />}
      {toast && <div className="toast" role="status" style={sheets.length ? { top: 'calc(var(--top) + 12px)' } : { bottom: `calc(var(--bot) + ${low}px)` }}><span>{toast.text}</span>{toast.undo && <button type="button" onClick={() => { const undo = toast.undo!; hush(); undo(); }}>Annuler</button>}</div>}
    </div>
  );
}

images.url = phone.imageUrl; phone.say = say; document.documentElement.lang = lang();
void boot().then(() => {
  const { role } = phone.info, go = cameBack() ?? phone.info.go;
  if (role === 'choix') setRoot('choix'); else if (phone.newcomer) tab('hello');
  createRoot(document.getElementById('root')!).render(<App />);
  // Android a pu fermer Todo Mana pendant que la personne lisait le code reçu par e-mail : elle retrouve son étape.
  const step = role === 'main' && !phone.newcomer ? go ?? keptStep() : null; if (step) open(step);
  // Deux images : la page est vraiment à l'écran quand l'image de démarrage s'en va.
  requestAnimationFrame(() => requestAnimationFrame(() => { void natif.ready(); if (role === 'main') void import('./nuage').catch((e: unknown) => console.error(e)); }));
});
