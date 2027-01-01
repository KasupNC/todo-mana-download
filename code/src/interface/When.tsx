/** Choisir un jour ou une heure : le champ s'écrit au clavier, son bouton ouvre un calendrier ou des heures au style de l'application. */
import { clock, dateText } from '../langues/langue';
import { words } from '../langues/mots';
import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type FocusEvent, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { addDays, fromIso, isDay, isoDay, longDay } from '../coeur/dates';
import { hm, mins } from '../coeur/horaire';
import { Icon, IconButton } from './icons';

/** Petit panneau sous un champ, ou au-dessus s'il n'y a pas la place. Il se ferme au clic ailleurs ou avec Échap, et rend le clavier à son bouton. */
export function Panel({ at, label, className, close, children }: { at: RefObject<HTMLElement | null>; label: string; className: string; close: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), shut = useRef(close); shut.current = close;
  useLayoutEffect(() => {
    const b = box.current!, r = at.current!.getBoundingClientRect(), under = r.bottom + 6 + b.offsetHeight <= innerHeight - 8;
    b.style.left = Math.max(8, Math.min(r.left, innerWidth - b.offsetWidth - 8)) + 'px'; b.style.top = Math.max(8, under ? r.bottom + 6 : r.top - b.offsetHeight - 6) + 'px';
  }, [at]);
  useEffect(() => {
    const out = (e: Event) => { const n = e.target as Node; if (!box.current?.contains(n) && !at.current?.contains(n)) shut.current(); }, gone = () => shut.current();
    window.addEventListener('pointerdown', out, true); window.addEventListener('resize', gone); window.addEventListener('blur', gone);
    return () => { window.removeEventListener('pointerdown', out, true); window.removeEventListener('resize', gone); window.removeEventListener('blur', gone); };
  }, [at]);
  return <div ref={box} className={'when ' + className} role="dialog" aria-label={label} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); at.current?.querySelector('button')?.focus(); } }}>{children}</div>;
}

/**
 * Un champ lié à d'autres, comme la fin d'une tâche : ce qu'on y tape n'est pris que s'il est complet et accepté (« change » ne rend pas « false »).
 * Sinon il reste écrit le temps de finir : « 14 » commence par « 01 ». En quittant le champ, il montre de nouveau la valeur enregistrée.
 */
function useTyped(value: string, change: (v: string) => boolean | void, ready: (v: string) => boolean) {
  const [typed, setTyped] = useState<string | null>(null);
  return { value: typed ?? value, onChange: (e: ChangeEvent<HTMLInputElement>) => { const v = e.target.value; setTyped(v && ready(v) && change(v) !== false ? null : v); }, onBlur: (e: FocusEvent<HTMLInputElement>) => { if (typed === '' && !e.target.validity.badInput) change(''); setTyped(null); } };
}
export function DayField({ label, id, value, today, change, strict }: { label: string; id?: string; value: string; today: string; change: (day: string) => boolean | void; /** Voir « useTyped ». */ strict?: boolean }) {
  const [open, setOpen] = useState(false), at = useRef<HTMLSpanElement>(null), typed = useTyped(value, change, (v) => isDay(v) && v >= '1970');
  return <span className="date" ref={at}><input id={id} type="date" aria-label={id && !strict ? undefined : label} {...(strict ? typed : { value, onChange: (e: ChangeEvent<HTMLInputElement>) => { change(e.target.value); } })} /><IconButton className="s" label={`${label} : ouvrir le calendrier`} n="plan" size={17} onClick={() => setOpen(!open)} />
    {open && <Panel at={at} label={label} className="cal" close={() => setOpen(false)}><Month value={value} today={today} pick={(d) => { setOpen(false); change(d); at.current?.querySelector('button')?.focus(); }} /></Panel>}</span>;
}
/** Un mois, du lundi au dimanche. Flèches : jour ou semaine ; Page précédente et suivante : mois. */
export function Month({ value, today, pick }: { value: string; today: string; pick: (d: string) => void }) {
  const [here, setHere] = useState(value || today), grid = useRef<HTMLDivElement>(null), keys = useRef(true), month = here.slice(0, 7), first = month + '-01', start = addDays(first, -((fromIso(first).getDay() + 6) % 7));
  const title = dateText(fromIso(first), { month: 'long', year: 'numeric' });
  /** Même jour, « n » mois plus loin, sans dépasser la fin du mois. */
  const move = (n: number) => { const d = fromIso(first), last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0, 12); setHere(isoDay(new Date(last.getFullYear(), last.getMonth(), Math.min(Number(here.slice(8)), last.getDate()), 12))); };
  useEffect(() => { if (keys.current) grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus(); keys.current = false; }, [here]);
  const key = (e: KeyboardEvent) => {
    const n = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key], m = { PageUp: -1, PageDown: 1 }[e.key];
    if (n === undefined && m === undefined) return;
    e.preventDefault(); keys.current = true; if (m) move(m); else setHere(addDays(here, n!));
  };
  return (<>
    <div className="row" style={{ gap: 2, padding: '0 2px 6px 8px' }}><strong className="grow" aria-live="polite">{title[0]!.toUpperCase() + title.slice(1)}</strong><IconButton className="s" label="Mois précédent" n="up" size={17} onClick={() => move(-1)} /><IconButton className="s" label="Mois suivant" n="down" size={17} onClick={() => move(1)} /></div>
    <div className="days mut" aria-hidden="true">{words().letters.map((d, i) => <span key={i}>{d}</span>)}</div>
    <div className="days" ref={grid} onKeyDown={key}>{Array.from({ length: 42 }, (_, i) => addDays(start, i)).map((d) => <button key={d} type="button" className={'hov' + (d === value ? ' on' : '') + (d === today ? ' now' : '') + (d.slice(0, 7) === month ? '' : ' far')} tabIndex={d === here ? 0 : -1} aria-label={longDay(d)} aria-pressed={d === value} aria-current={d === today ? 'date' : undefined} onClick={() => pick(d)}>{Number(d.slice(8))}</button>)}</div>
    <div className="row" style={{ gap: 6, paddingTop: 8 }}>{([['Aujourd’hui', today], ['Demain', addDays(today, 1)]] as const).map(([n, d]) => <button key={n} type="button" className="chip grow" onClick={() => pick(d)}>{n}</button>)}</div></>);
}

const HOURS = Array.from({ length: 48 }, (_, i) => `${String(i >> 1).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
interface HourProps {
  label: string; value: string; change: (hour: string) => boolean | void; /** Voir « useTyped ». */ strict?: boolean;
  /** « Sans heure », en tête de la liste. */ none?: string; /** Seulement les heures après celle-ci. */ after?: string; /** Écrit à droite de chaque heure : la durée qu'elle donne. */ more?: (hour: string) => string;
}
export function HourField({ label, value, change, strict, none, after, more }: HourProps) {
  const [open, setOpen] = useState(false), at = useRef<HTMLSpanElement>(null), list = useRef<HTMLDivElement>(null), typed = useTyped(value, change, () => true);
  // Après 09:10, la liste commence à 09:25 : un quart d'heure plus tard, puis les demi-heures.
  const soon = after ? mins(after) + 15 : 1440, hours = !after ? HOURS : [...(soon < 1440 && !HOURS.includes(hm(soon)) ? [hm(soon)] : []), ...HOURS.filter((h) => h > after)];
  /** La demi-heure choisie, ou celle qui vient. */
  const near = hours.find((h) => h >= (value || new Date().toTimeString().slice(0, 5))) ?? hours[0];
  useEffect(() => { if (open) { const b = list.current?.querySelector<HTMLElement>('[tabindex="0"]'); b?.focus({ preventScroll: true }); b?.scrollIntoView({ block: 'center' }); } }, [open]);
  const key = (e: KeyboardEvent) => { const l = [...list.current!.children] as HTMLElement[], n = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (n) { e.preventDefault(); l.at((l.indexOf(document.activeElement as HTMLElement) + n) % l.length)?.focus(); } };
  const pick = (h: string) => { setOpen(false); change(h); at.current?.querySelector('button')?.focus(); };
  return <span className="date" ref={at}><input type="time" aria-label={label} {...(strict ? typed : { value, onChange: (e: ChangeEvent<HTMLInputElement>) => { if (e.target.value) change(e.target.value); } })} /><IconButton className="s" label={`${label} : choisir une heure`} n="clock" size={17} onClick={() => setOpen(!open)} />
    {open && <Panel at={at} label={label} className={'hours' + (more ? ' long' : '')} close={() => setOpen(false)}><div className="scr" ref={list} onKeyDown={key}>{none && value && <button type="button" className="hov" tabIndex={-1} onClick={() => pick('')}>{none}</button>}{hours.map((h) => <button key={h} type="button" className={'hov' + (h === value ? ' on' : '')} tabIndex={h === near ? 0 : -1} aria-pressed={h === value} onClick={() => pick(h)}>{clock(h)}{more && <span className="mut">{more(h)}</span>}{h === value && <Icon n="check" size={17} w={2.8} />}</button>)}</div></Panel>}</span>;
}
