import '@fontsource-variable/figtree';
import '@fontsource/kalam/latin-400.css';
import '@fontsource/kalam/latin-700.css';
import '@fontsource/kalam/latin-ext-400.css';
import '@fontsource/kalam/latin-ext-700.css';
import './styles.css';
import { locale } from '../langues/langue';
import { createRoot } from 'react-dom/client';
import { EditMenu, TrayWindow } from './EditMenu';
import { MainApp } from './MainApp';
import { NoteWindow } from './NoteWindow';
import { PickerWindow, PinWindow, ShutPin } from './PinWindow';
import { PrintHost } from './Print';
import { QuickWindow } from './Quick';
import { LockScreen } from './Security';
import { boot, useApp } from './store';
import { cssVars, useAccent } from './theme';
import { Tips } from './Tip';

/** Ce qui flotte au-dessus de chaque fenêtre, avec la couleur choisie par la personne. */
function Floats() { return <div style={{ display: 'contents', ...cssVars(useAccent()) }}><EditMenu /><Tips /><PrintHost /></div>; }

/** Après le bon code, la fenêtre se recharge avec les données : elle ne passe jamais d'un écran à l'autre toute seule. */
function Main() { return useApp().lock.shut ? <LockScreen forgot={q.get('view') === 'lost'} /> : <MainApp view={q.get('view')} task={q.get('task')} />; }

const q = new URLSearchParams(location.search), role = q.get('role') ?? 'main', id = q.get('id') ?? '', /** Pense-bête verrouillé : la couleur de son papier, tout ce qu'il a le droit de savoir. */ paper = q.get('paper');
document.documentElement.dataset.role = role; document.documentElement.lang = locale();
void boot().then(() => createRoot(document.getElementById('root')!).render(role === 'tray' ? <TrayWindow /> : <>{role === 'code' ? <LockScreen small /> : role === 'pin' ? paper ? <ShutPin id={id} color={paper} /> : <PinWindow id={id} /> : role === 'note' ? <NoteWindow id={id} /> : role === 'quick' ? <QuickWindow /> : role === 'picker' ? <PickerWindow id={id} /> : <Main />}<Floats /></>));
