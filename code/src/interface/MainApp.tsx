import { useCallback, useEffect, useRef, useState } from 'react';
import { ME } from '../coeur/identite';
import { DEFAULT_LIST } from '../coeur/schema';
import { SMART } from '../coeur/views';
import { AskDialog } from './AskDialog';
import { BinPage } from './Bin';
import { BoardPage } from './Board';
import { CalendarPage } from './Calendar';
import { Detail } from './Detail';
import { Edge, usePanes } from './Edge';
import { Icon, Logo } from './icons';
import { ManualPage } from './Manual';
import { GivePage } from './Don';
import { BackupPage, NotesPage, SettingsPage } from './Pages';
import { PinsPage } from './Pins';
import { Sidebar } from './Sidebar';
import { SealLock } from './Security';
import { SupportPage } from './Support';
import { SyncPage } from './Sync';
import { ask as question, hush, mana, save, say, undoLast, useApp } from './store';
import { TasksPage } from './Tasks';
import { UpdateBanner, VersionsPage } from './Updates';
import { cssVars, useAccent, useNarrow } from './theme';
import { Questions, Tour } from './Welcome';

export function MainApp({ view: v0, task: t0 }: { view: string | null; task: string | null }) {
  const { state, settings: o, toast, ask, covered, cloud, lock } = useApp(), accent = useAccent(), narrow = useNarrow(), panes = usePanes();
  // « settings:lock » ouvre Paramètres à la partie Sécurité, « sync:word » ouvre Gestion du compte et le changement de mot de passe.
  const [at, setView] = useState(v0 ?? 'day'), [sel, setSel] = useState<string | null>(t0), [note, setNote] = useState<string | null>(null), [q, setQ] = useState(''), [drawer, setDrawer] = useState(false), [cz, setCz] = useState<string | null>(null), [view = at, part] = /^(settings|sync|backup|sub):/.test(at) ? at.split(':') : [];
  // Une fenêtre s'accroche à l'application : elle attend que celle-ci soit dessinée.
  const [up, setUp] = useState(false), [sealing, setSealing] = useState(lock.offer);
  useEffect(() => setUp(true), []);
  const go = useCallback((v: string) => { setView(v); setSel(null); setQ(''); setDrawer(false); setCz(null); }, []);
  const customize = (list: string) => { go('l:' + list); setCz('general'); };
  useEffect(() => mana.onGo((to) => { question(null); go(to.view ?? 'day'); if (to.task) setSel(to.task); }), [go]);
  // Les raccourcis de « Paramètres », partie « Raccourcis ». Une fenêtre ouverte par-dessus les arrête.
  const fast = useRef<(e: KeyboardEvent) => boolean>(() => false);
  fast.current = (e) => {
    if (ask || covered || e.altKey || e.metaKey || e.repeat) return false;
    const k = e.key.toLowerCase(), press = (label: string) => setTimeout(() => document.querySelector<HTMLElement>(`.main [data-new="${label}"]`)?.click());
    if (k === 'f1' && !e.ctrlKey && !e.shiftKey) { go('help'); return true; }
    if (!e.ctrlKey) return false;
    if (e.shiftKey) { if (k === 'n' && o.useNotes) { go('notes'); press('note'); return true; } if (k === 'p' && o.usePins) { go('pins'); press('pin'); return true; } return false; }
    if (k === 'l' && lock.kind) { mana.lockNow?.(); return true; }
    if (k === 'p') { if (!document.querySelector('[data-print]')) say('Ouvrez une liste, une note ou le « Calendrier » pour imprimer.'); return true; }
    if (k === ',') { go('settings'); return true; }
    // Dans un texte, Ctrl + Z reste celui du texte.
    if (k === 'z') { const t = e.target as HTMLElement; return !(t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement ? t.value : t.isContentEditable) && undoLast(); }
    const n = /^Digit([1-9])$/.exec(e.code), to = n && [...document.querySelectorAll<HTMLElement>('.nav [data-page]:not([data-page=bin])')][Number(n[1]) - 1]?.dataset.page; if (to) { go(to); return true; }
    return false;
  };
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => fast.current(e);
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f') { e.preventDefault(); setDrawer(true); const find = () => document.getElementById('find'); if (find()) find()!.focus(); else setTimeout(() => find()?.focus()); }
      else if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'n') { e.preventDefault(); if (!document.getElementById('add')) go('l:' + DEFAULT_LIST); setTimeout(() => { const add = document.getElementById('add'); if (add instanceof HTMLButtonElement) add.click(); else add?.focus(); }); }
      else if (shortcut(e)) e.preventDefault();
      else if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('select:open')) { setDrawer(false); setSel(null); }
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, [go]);
  // Une liste supprimée (ici, sur un autre écran ou par une restauration), une fonction éteinte ou absente de cette version ne laisse pas un écran vide.
  const list = view.startsWith('l:') ? view.slice(2) : null, shown = list && list !== DEFAULT_LIST && !state.lists[list] ? 'l:' + DEFAULT_LIST : view === 'cal' && !o.useCalendar || view === 'notes' && !o.useNotes || view === 'pins' && !o.usePins || view === 'feedback' && !cloud.feedback && !Object.keys(state.feedback).length ? 'day' : view === 'sync' && !cloud.open || view === 'don' && !cloud.don ? 'settings' : view, searching = !!q.trim();
  const tasks = searching || shown.startsWith('l:') || SMART.includes(shown), t = (tasks || shown === 'cal') && sel ? state.tasks[sel] : undefined;
  return (
    <div className={'app' + (narrow ? ' narrow' : '')} style={cssVars(accent)}>
      <header className="bar">{narrow && <button type="button" className="hov" aria-label="Ouvrir le menu" style={{ width: 44, height: 40, marginLeft: -8, borderRadius: 8, display: 'grid', placeItems: 'center' }} onClick={() => setDrawer(!drawer)}><Icon n="menu" w={2} /></button>}<Logo /><span className="grow">{ME.name}</span></header>
      {shown !== 'versions' && <UpdateBanner go={go} />}
      <div className="body" inert={!!ask || covered}>
        {narrow && drawer && <button type="button" className="veil" aria-label="Fermer le menu" tabIndex={-1} onClick={() => setDrawer(false)} />}
        {(!narrow || drawer) && <Sidebar view={shown} go={go} customize={customize} q={q} setQ={(x) => { setQ(x); setSel(null); }} style={narrow ? undefined : { width: panes.side }} edge={!narrow && <Edge {...panes.edge('sideWidth')} />} />}
        {shown === 'board' && !searching ? <BoardPage go={go} open={(v, task) => { go(v); setSel(task); }} openNote={(id) => { go('notes'); setNote(id); }} customize={customize} />
          : tasks ? <TasksPage key={searching ? 'q' : shown} view={shown} q={q} sel={sel} pick={setSel} openNote={(id) => { go('notes'); setNote(id); }} cz={cz} setCz={setCz} />
          : shown === 'cal' ? <CalendarPage sel={sel} pick={setSel} go={go} /> : shown === 'notes' ? <NotesPage sel={note} setSel={setNote} go={go} /> : shown === 'pins' ? <PinsPage /> : shown === 'bin' ? <BinPage /> : shown === 'settings' ? <SettingsPage key={at} go={go} start={part} /> : shown === 'backup' ? <BackupPage key={at} go={go} start={part} /> : shown === 'don' ? <GivePage /> : shown === 'sync' ? <SyncPage key={at} go={go} start={part} /> : shown === 'help' ? <ManualPage go={go} /> : shown === 'versions' ? <VersionsPage /> : <SupportPage sel={sel} pick={setSel} />}
        {t && <Detail key={t.id} t={t} close={() => setSel(null)} go={go} style={narrow ? undefined : { width: panes.det }} edge={!narrow && <Edge {...panes.edge('detWidth')} />} />}
      </div>
      {up && o.welcome === 'tutoriel' && <Tour first close={() => save('welcome', 'questions')} />}
      {up && o.welcome === 'questions' && <Questions go={go} />}
      {up && !o.welcome && sealing && <SealLock close={() => setSealing(false)} later={() => { setSealing(false); mana.sealLater(); }} />}
      {ask && <AskDialog q={ask} />}
      {toast && <div className="toast" role="status">{toast.text}{toast.undo && <button type="button" onClick={() => { const f = toast.undo!; hush(); f(); }}>Annuler</button>}</div>}
    </div>
  );
}
