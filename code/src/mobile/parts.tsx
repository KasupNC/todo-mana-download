/** Les pièces communes aux pages du téléphone : l'en-tête, les lignes, les panneaux du bas et les champs. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type CSSProperties, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { ICON, Icon, type IconName } from '../interface/icons';
import { mana } from '../interface/store';
import { low } from '../langues/langue';
import { back, sheet, shut, TABS, useNav, type Place, type Sheet } from './nav';
import { phone } from './pont';

/** Les icônes propres au téléphone. */
const MORE = {
  gear: 'M10.44 5.28L10.75 2.68L13.25 2.68L13.56 5.28L15.65 6.15L17.70 4.53L19.47 6.30L17.85 8.35L18.72 10.44L21.32 10.75L21.32 13.25L18.72 13.56L17.85 15.65L19.47 17.70L17.70 19.47L15.65 17.85L13.56 18.72L13.25 21.32L10.75 21.32L10.44 18.72L8.35 17.85L6.30 19.47L4.53 17.70L6.15 15.65L5.28 13.56L2.68 13.25L2.68 10.75L5.28 10.44L6.15 8.35L4.53 6.30L6.30 4.53L8.35 6.15zM9 12a3 3 0 1 0 6 0 3 3 0 0 0-6 0z',
  home: 'M4 11l8-7 8 7M6 9.500V20h12V9.500M12 11.500v5M9.500 14h5', homeDone: 'M4 11l8-7 8 7M6 9.500V20h12V9.500M9.300 14.300l2 2 3.600-3.800',
  user: 'M12 4a4 4 0 1 1 0 8a4 4 0 0 1 0-8zM4.500 20c.7-3.400 3.800-5.200 7.500-5.200s6.800 1.800 7.500 5.200', back: 'M15 5l-7 7 7 7', more: 'M12 5.500h.01M12 12h.01M12 18.500h.01', loop: 'M4.500 11V9.500a3 3 0 0 1 3-3H18M15 3.500l3 3-3 3M19.500 13v1.500a3 3 0 0 1-3 3H6M9 20.500l-3-3 3-3', raise: 'M12 19V5M6 11l6-6 6 6', lower: 'M12 5v14M6 13l6 6 6-6', wide: 'M3.500 12h17M7.500 8l-4 4 4 4M16.500 8l4 4-4 4', gift: 'M12 4v10.500M7.500 10.500l4.500 4.500 4.500-4.500M5 19.500h14', square: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z',
} as const;
export type Sign = IconName | keyof typeof MORE;
export function I({ n, size = 24, w = 1.8, style }: { n: Sign; size?: number; w?: number; style?: CSSProperties }) {
  return n in ICON ? <Icon n={n as IconName} size={size} w={w} style={style} /> : <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" style={style}><path d={MORE[n as keyof typeof MORE]} /></svg>;
}
export const T = (label: string): string => label[0]!.toUpperCase() + label.slice(1);

export interface Act { label: string; icon: Sign; go: () => void; /** Le bouton principal de la page. */ main?: boolean; draw?: ReactNode; on?: boolean }
export function Head({ place, title, sub, emoji, acts = [], edit }: { place: Place; title?: string; sub?: string; emoji?: string; acts?: (Act | false)[]; /** Titre qui s'écrit, à la place de « title ». */ edit?: ReactNode }) {
  const root = TABS.includes(place.view);
  return (
    <header className={'head' + (root ? ' root' : '')}>
      {!root && <button type="button" className="ib" aria-label="Retour" onClick={back}><I n="back" /></button>}
      <div>{edit ?? <h1>{emoji && <span aria-hidden="true">{emoji} </span>}{title}</h1>}{sub && <p>{sub}</p>}</div>
      {acts.filter((a) => a !== false).map((a) => <button key={a.label} type="button" className={'ib' + (a.main ? ' main' : '')} aria-label={a.label} aria-pressed={a.on} onClick={a.go}>{a.draw ?? <I n={a.icon} w={a.main ? 2.2 : a.icon === 'more' ? 3.2 : 1.8} />}</button>)}
    </header>
  );
}
/** Le corps d'une page. Il retrouve sa hauteur quand on y revient. */
export function Body({ place, children, className = '', label }: { place: Place; children: ReactNode; className?: string; label?: string }) {
  const box = useRef<HTMLElement>(null);
  useLayoutEffect(() => { if (place.y) box.current!.scrollTop = place.y; }, [place]);
  return <main ref={box} aria-label={label} className={'scr ' + className} onScroll={(e) => { place.y = e.currentTarget.scrollTop; }}>{children}</main>;
}
export function Ck({ on, small }: { on: boolean; small?: boolean }) { return <span className={'ck' + (on ? ' on' : '') + (small ? ' s' : '')}>{on && <I n="check" size={small ? 16 : 18} w={3} />}</span>; }
/** « off » : grisé. Il garde son réglage, et reprend quand il redevient utile. */
export function Toggle({ on, off, label, more, set }: { on: boolean; off?: boolean; label: string; more?: string; set: (on: boolean) => void }) {
  return <button type="button" className="row" role="switch" aria-checked={on} disabled={off} onClick={() => set(!on)}><span className="grow"><b className="block">{label}</b>{more && <small>{more}</small>}</span><span className="sw"><i /></span></button>;
}
export function Line({ label, more, value, icon, go, tall, red }: { label: string; more?: string; value?: string; icon?: Sign; go: () => void; tall?: boolean; red?: boolean }) {
  return <button type="button" className={'row' + (tall ? ' tall' : '')} onClick={go}>{icon && <I n={icon} />}<span className="grow"><b className={'block' + (red ? ' late' : '')}>{label}</b>{more && <small>{more}</small>}</span>{value && <span className="val">{value}</span>}</button>;
}
/** Un réglage d'une tâche : son nom, sa valeur, et de quoi l'enlever. « remove » : ce que dit ce bouton, quand il enlève plus que cette ligne. */
export function Fact({ icon, label, value, none, go: open, clear, remove }: { icon: Sign; label: string; value: ReactNode; none: string; go: () => void; clear?: () => void; remove?: string }) {
  return <div className="fact"><button type="button" onClick={open}><I n={icon} /><span className="grow"><small>{label}</small><b className={value ? '' : 'none'}>{value || none}</b></span></button>{value && clear && <button type="button" className="ib" aria-label={remove ?? 'Retirer : ' + low(label)} onClick={clear}><I n="close" size={20} /></button>}</div>;
}

/** Un lien dans une phrase : une page du site, qu'Android ouvre dans le navigateur, ou une page de l'application. */
export function Out({ to, children }: { to: string | (() => void); children: ReactNode }) {
  const url = typeof to === 'string' ? to : '#';
  return <a className="link" href={url} onClick={(e) => { e.preventDefault(); if (typeof to === 'string') mana.openLink(to); else to(); }}>{children}</a>;
}

// ---------------------------------------------------------------- panneaux du bas

export function Sheets() {
  const { sheets } = useNav();
  return <>{sheets.map((s, i) => <One key={s.n} s={s} top={i === sheets.length - 1} />)}</>;
}
/** Un doigt est posé, ou vient de se lever. */
let touching = false;
addEventListener('pointerdown', () => { touching = true; }, true);
for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => setTimeout(() => { touching = false; }), true);
function One({ s, top }: { s: Sheet; top: boolean }) {
  // Un appui long ouvre ce panneau sous le doigt : son relâchement ne doit ni le fermer, ni choisir une ligne.
  const box = useRef<HTMLDivElement>(null), from = useRef<number | null>(null), ghost = useRef(touching);
  useEffect(() => { const before = document.activeElement as HTMLElement | null; if (!box.current!.contains(before)) box.current!.focus({ preventScroll: true }); return () => { if (before?.isConnected && !(before instanceof HTMLInputElement) && !(before instanceof HTMLTextAreaElement)) before.focus({ preventScroll: true }); }; }, []);
  // La poignée se tire vers le bas pour fermer.
  const pull = (y: number) => { box.current!.style.transform = y > 0 ? `translateY(${y}px)` : ''; };
  if (s.dialog) return <div className="ask" inert={!top}><section ref={box} role="alertdialog" aria-modal="true" aria-label={s.label} tabIndex={-1}>{s.body}</section></div>;
  return (
    <div className="over" inert={!top} onPointerDownCapture={() => { ghost.current = false; }} onClickCapture={(e) => { if (ghost.current && e.detail) { e.preventDefault(); e.stopPropagation(); } }}><button type="button" aria-label="Fermer" tabIndex={-1} onClick={() => shut(s.n)} />
      <div ref={box} className="sheet" role="dialog" aria-modal="true" aria-label={s.label} tabIndex={-1}
        onPointerDown={(e) => { const y = e.clientY - box.current!.getBoundingClientRect().top; if (y < 30) { from.current = e.clientY; box.current!.setPointerCapture(e.pointerId); } }} onPointerMove={(e) => { if (from.current !== null) pull(e.clientY - from.current); }}
        onPointerUp={(e) => { const y = from.current === null ? 0 : e.clientY - from.current; from.current = null; if (y > 70) shut(s.n); else pull(0); }} onPointerCancel={() => { from.current = null; pull(0); }}>{s.body}</div>
    </div>
  );
}
export interface Item { icon: Sign; label: string; go: () => void; red?: boolean }
/** Les actions d'une liste, d'un groupe ou d'un fichier : le menu du clic droit sur Windows. */
export function menu(title: string, items: (Item | false)[]): void {
  sheet(title, <><h2>{title}</h2><div className="menu scr">{items.filter((x) => x !== false).map((x) => <button key={x.label} type="button" className={x.red ? 'red' : ''} onClick={() => { shut(); x.go(); }}><I n={x.icon} />{x.label}</button>)}</div></>);
}
interface Choice<V> { title: string; note?: string; rows: readonly (readonly [V, string, string?])[]; now: V | null; pick: (v: V) => void; /** Une valeur à écrire soi-même. */ other?: { label: string; type: 'date' | 'datetime-local' | 'number'; value: string; done: (v: string) => void } }
export function choose<V>(x: Choice<V>): void { sheet(x.title, <Choose x={x as Choice<unknown>} />); }
function Choose({ x }: { x: Choice<unknown> }) {
  const [typed, setTyped] = useState(x.other?.value ?? ''), o = x.other;
  const type = (e: ChangeEvent<HTMLInputElement>) => { setTyped(e.target.value); if (o!.type !== 'number' && e.target.value) { shut(); o!.done(e.target.value); } };
  return (<><h2>{x.title}</h2><div className="scr">{x.note && <p className="mut small" style={{ padding: '0 12px 8px' }}>{x.note}</p>}
    {x.rows.map(([v, label, hint], i) => <button key={i} type="button" className="pick" aria-pressed={v === x.now} onClick={() => { shut(); x.pick(v); }}><span className="grow">{label}</span>{hint && <small>{hint}</small>}</button>)}
    {o && <form style={{ padding: '12px 12px 0' }} onSubmit={(e) => { e.preventDefault(); if (typed) { shut(); o.done(typed); } }}><label className="lab">{o.label}<input className="fld" type={o.type} inputMode={o.type === 'number' ? 'numeric' : undefined} min={o.type === 'number' ? 1 : undefined} value={typed} onChange={type} /></label>{o.type === 'number' && <button className="btn full" style={{ marginTop: 10 }} disabled={!typed}>Choisir</button>}</form>}</div></>);
}
/** Un nom à écrire : liste, groupe, appareil. */
export function askName(x: { title: string; yes: string; value: string; max?: number; done: (name: string) => void }): void { sheet(x.title, <Name {...x} />); }
function Name({ title, yes, value, max = 2000, done }: { title: string; yes: string; value: string; max?: number; done: (name: string) => void }) {
  const [v, setV] = useState(value), send = (e: FormEvent) => { e.preventDefault(); if (v.trim()) { shut(); done(v.trim()); } };
  return <form onSubmit={send}><h2>{title}</h2><input className="fld" autoFocus aria-label="Nom" placeholder="Nom" value={v} maxLength={max} enterKeyHint="done" onFocus={(e) => e.target.select()} onChange={(e) => setV(e.target.value)} /><button className="btn full" style={{ marginTop: 12 }} disabled={!v.trim()}>{yes}</button></form>;
}

// ---------------------------------------------------------------- champs qui s'enregistrent pendant qu'on écrit

const waiting = new Set<() => void>();
/** Avant de quitter l'écran, ce qui vient d'être écrit est enregistré. */
export function keepDrafts(): void { waiting.forEach((f) => f()); }
phone.onPause = keepDrafts;
/** Le texte reste dans le champ, et part après un court silence : une lettre à la fois serait trop pour le téléphone et la synchronisation. */
export function useDraft(value: string, save: (v: string) => void): { value: string; set: (v: string) => void; keep: () => void } {
  const [text, setText] = useState(value), x = useRef({ text: value, dirty: false, save, timer: 0 }); x.current.save = save;
  const keep = useCallback(() => { const c = x.current; clearTimeout(c.timer); if (c.dirty) { c.dirty = false; c.save(c.text); } }, []);
  useEffect(() => { if (!x.current.dirty) { x.current.text = value; setText(value); } }, [value]);
  useEffect(() => { waiting.add(keep); return () => { waiting.delete(keep); keep(); }; }, [keep]);
  return { value: text, keep, set: (v) => { const c = x.current; c.text = v; c.dirty = true; setText(v); clearTimeout(c.timer); c.timer = window.setTimeout(keep, 400); } };
}
/** Enregistre aussi ce qui n'a pas encore été validé, quand la page se ferme ou passe à l'arrière-plan. */
export function useKeep(f: () => void): void { const x = useRef(f); x.current = f; useEffect(() => { const keep = () => x.current(); waiting.add(keep); return () => { waiting.delete(keep); keep(); }; }, []); }
/** Une ligne à ajouter : elle part avec « Entrée », en quittant la case, ou quand la page se ferme. Ces moments peuvent se suivre : elle ne part qu'une fois. */
export function useLine(send: (text: string) => void): { value: string; set: (v: string) => void; done: () => void } {
  const [value, show] = useState(''), text = useRef(''), set = (v: string) => { text.current = v; show(v); }, done = () => { const v = text.current.trim(); if (v) { set(''); send(v); } };
  useKeep(done);
  return { value, set, done };
}
/** La case prend la hauteur de son texte. */
function useSize(box: RefObject<HTMLTextAreaElement | null>, text: string, on = true): void {
  const size = () => { const b = box.current; if (b && on) { b.style.height = 'auto'; b.style.height = b.scrollHeight + 'px'; } };
  useLayoutEffect(size, [text]);
  useEffect(() => { window.addEventListener('resize', size); void document.fonts?.ready.then(size); return () => window.removeEventListener('resize', size); }, []);
}
/** Un texte sur une ou plusieurs lignes, dont la case grandit. « Entrée » termine la saisie. */
export function Grow({ label, value, save, empty, next, className, placeholder }: { label: string; value: string; save: (v: string) => void; /** Laissé vide : revenir à l'ancien texte, ou supprimer. */ empty?: () => void; /** « Entrée » mène ailleurs, au lieu de fermer le clavier. La touche ne s'appelle pas « Suivant » : Android changerait de champ lui-même. */ next?: () => void; className?: string; placeholder?: string }) {
  const box = useRef<HTMLTextAreaElement>(null), d = useDraft(value, (v) => { const t = v.trim(); if (t) save(t); });
  useSize(box, d.value);
  const enter = (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); if (next) next(); else box.current!.blur(); } };
  return <textarea ref={box} rows={1} aria-label={label} className={className} placeholder={placeholder} maxLength={2000} enterKeyHint={next ? 'enter' : 'done'} value={d.value} onChange={(e) => d.set(e.target.value.replace(/\n/g, ' '))} onKeyDown={enter} onBlur={() => { if (d.value.trim()) d.keep(); else if (empty) empty(); else { d.set(value); d.keep(); } }} />;
}
/** Un champ libre : titre d'une note, texte, nom. */
export function Text({ label, value, save, area, grow, next, enter, ...x }: { label: string; value: string; save: (v: string) => void; area?: boolean; /** « Entrée » mène au champ suivant. */ next?: boolean; /** Ce que fait « Entrée », sinon : fermer le clavier. */ enter?: () => void; /** La case grandit avec le texte. */ grow?: boolean; className?: string; placeholder?: string; max?: number; style?: CSSProperties; focus?: boolean }) {
  const d = useDraft(value, save), box = useRef<HTMLTextAreaElement>(null), all = { 'aria-label': label, className: x.className, placeholder: x.placeholder, maxLength: x.max, style: x.style, autoFocus: x.focus, value: d.value, onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => d.set(e.target.value), onBlur: d.keep };
  useSize(box, d.value, !!grow);
  return area ? <textarea ref={box} {...all} /> : <input {...all} enterKeyHint={enter ? 'enter' : next ? 'next' : 'done'} onKeyDown={(e) => { if (e.key !== 'Enter') return; if (enter) { e.preventDefault(); enter(); return; } const after = next && e.currentTarget.nextElementSibling; e.preventDefault(); if (after instanceof HTMLTextAreaElement) after.focus(); else e.currentTarget.blur(); }} />;
}

/** Appui long. Le doigt qui glisse ou se lève avant ne compte pas, et l'appui long ne déclenche pas le bouton. */
export function useHold(act: () => void): { onPointerDown: (e: { clientX: number; clientY: number }) => void; onPointerMove: (e: { clientX: number; clientY: number }) => void; onPointerUp: () => void; onPointerCancel: () => void; onContextMenu: (e: { preventDefault: () => void }) => void; onClickCapture: (e: { preventDefault: () => void; stopPropagation: () => void }) => void } {
  const x = useRef({ timer: 0, done: false, x: 0, y: 0 }), stop = () => clearTimeout(x.current.timer), fire = () => { stop(); if (!x.current.done) { x.current.done = true; act(); } };
  useEffect(() => stop, []);
  return {
    onPointerDown: (e) => { stop(); x.current = { timer: window.setTimeout(fire, 480), done: false, x: e.clientX, y: e.clientY }; }, onPointerMove: (e) => { if (Math.hypot(e.clientX - x.current.x, e.clientY - x.current.y) > 10) stop(); }, onPointerUp: stop, onPointerCancel: stop,
    onContextMenu: (e) => { e.preventDefault(); fire(); }, onClickCapture: (e) => { if (x.current.done) { x.current.done = false; e.preventDefault(); e.stopPropagation(); } },
  };
}
/** Le clavier est ouvert : la place manque, et la barre du bas se retire. */
export function useKeyboard(): boolean {
  const [on, setOn] = useState(false), most = useRef({ w: innerWidth, h: innerHeight });
  useEffect(() => { const f = () => { if (innerWidth !== most.current.w) most.current = { w: innerWidth, h: innerHeight }; most.current.h = Math.max(most.current.h, innerHeight); setOn(innerHeight < most.current.h - 140); }; window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  return on;
}
