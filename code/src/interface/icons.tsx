import type { CSSProperties, ReactNode } from 'react';
import { listEdge, listPaper, type Accent } from '../coeur/colors';
import { ME } from '../coeur/identite';

export const ICON = {
  update: 'M19.500 11.500A7.600 7.600 0 0 0 6 7.200L4.500 9M4.500 4.800V9h4.200M4.500 12.500A7.600 7.600 0 0 0 18 16.800l1.500-1.800M19.500 19.200V15h-4.200',
  day: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4',
  star: 'M12 3.3l2.7 5.5 6 .9-4.35 4.25 1 6L12 17.1l-5.4 2.85 1-6L3.3 9.7l6-.9z',
  plan: 'M5 5.5h14a1 1 0 0 1 1 1V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6.500a1 1 0 0 1 1-1zM4 10h16M8 3.500v4M16 3.500v4',
  cal: 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM9.300 5v15M14.700 5v15M4 12.500h5.300M9.300 9.500h5.400M9.300 15.500h5.400M14.700 13h5.300',
  all: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  done: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM8 12.2l2.8 2.8L16 9.5',
  inbox: 'M4 13l2.500-8h11L20 13v6H4zM4 13h5l1.500 2.500h3L15 13h5',
  note: 'M6 3.500h8.500L19 8v12.500H6zM14 3.500V8.500h5M9 12.500h7M9 16h5',
  pin: 'M5 4h14a1 1 0 0 1 1 1v9l-6 6H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM20 14h-5a1 1 0 0 0-1 1v5',
  set: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.800a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400zM9 14.800a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400z',
  save: 'M7 18.500a4.500 4.500 0 0 1-.6-8.960A6 6 0 0 1 18 9.500a4.500 4.500 0 0 1 0 9M12 20v-8M9 14.500l3-3 3 3',
  sub: 'M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM3 10h18M7 14.500h4',
  feed: 'M5 4.500h14A1.500 1.500 0 0 1 20.500 6v9a1.500 1.500 0 0 1-1.500 1.500h-6.500L8 20.500v-4H5A1.500 1.500 0 0 1 3.500 15V6A1.500 1.500 0 0 1 5 4.500zM8 9h8M8 12.500h5',
  news: 'M12 3.500l1.900 5.100 5.100 1.900-5.100 1.900L12 17.500l-1.900-5.100L5 10.500l5.100-1.900zM18.500 15.500v5M16 18h5',
  info: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM12 11.200v5M12 7.800h.01',
  help: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM9.400 9.600a2.600 2.600 0 1 1 3.800 2.300c-.8.5-1.200 1-1.200 1.900M12 16.600h.01',
  deskOn: 'M4 4.500h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1zM12 16.500V20M8 20h8M12 7.700v5.600M9.200 10.500h5.600',
  deskOff: 'M4 4.500h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1zM12 16.500V20M8 20h8M9.200 10.500h5.600',
  pencil: 'M4.500 19.500l.8-3.800L15.800 5.200a2.100 2.100 0 0 1 3 3L8.300 18.700zM13.800 7.200l3 3',
  synced: 'M7 18.500a4.500 4.500 0 0 1-.6-8.960A6 6 0 0 1 18 9.500a4.500 4.500 0 0 1 0 9zM9 14l2.200 2.200 4-4.200',
  cloud: 'M7 18.500a4.500 4.500 0 0 1-.6-8.960A6 6 0 0 1 18 9.500a4.500 4.500 0 0 1 0 9z',
  waiting: 'M7 18.500a4.500 4.500 0 0 1-.6-8.960A6 6 0 0 1 18 9.500a4.500 4.500 0 0 1 0 9zM8.800 14h.01M12 14h.01M15.200 14h.01',
  halted: 'M7 18.500a4.500 4.500 0 0 1-.6-8.960A6 6 0 0 1 18 9.500a4.500 4.500 0 0 1 0 9zM12 10.300v3M12 15.900h.01',
  pc: 'M4 4.500h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1zM12 16.500V20M8 20h8',
  board: 'M4.500 4h6v8h-6zM13.500 4h6v4.500h-6zM4.500 15.500h6V20h-6zM13.500 12h6v8h-6z', mods: 'M4 4.500h6.500V11H4zM13.500 4.500H20V11h-6.500zM4 14h6.500v6.500H4zM16.750 14v6.500M13.500 17.250H20', open: 'M13.500 4.500H20V11M20 4.500l-8.500 8.500M10 5.500H5v13.500h13.500V14',
  off: 'M14 5H6a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h8M10.500 12h10M17 8.500l3.500 3.500-3.500 3.500',
  tel: 'M8 3h8a1.500 1.500 0 0 1 1.500 1.500v15A1.500 1.500 0 0 1 16 21H8a1.500 1.500 0 0 1-1.500-1.500v-15A1.500 1.500 0 0 1 8 3zM11 18h2',
  bell: 'M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15zM10 20.500h4', up: 'M6 14.500l6-6 6 6',
  send: 'M4 11.500L20.500 4 14 20.500l-3-7zM11 13.500L20.500 4', plus: 'M12 5v14M5 12h14', menu: 'M4 7h16M4 12h16M4 17h16', search: 'M11 4.500a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM16 16l4.500 4.500', down: 'M6 9.500l6 6 6-6', right: 'M9.500 6l6 6-6 6', left: 'M14.500 6l-6 6 6 6',
  group: 'M3.500 18.500v-12h6l2 2.500h9v9.500zM12 11.500v4.500M9.750 13.750h4.500', close: 'M6 6l12 12M18 6L6 18',
  palette: 'M12 3.500a8.500 8.500 0 1 0 0 17c1.500 0 2-1 1.600-2.200-.5-1.500.4-2.800 2-2.800h1.900a3 3 0 0 0 3-3C20.500 7.300 16.700 3.500 12 3.500zM7.800 12.500h.01M9.500 8.300h.01M14.200 7.800h.01',
  alert: 'M12 4.200l8.800 15.300H3.200zM12 10v4.500M12 17h.01',
  lock: 'M6.500 11h11a1 1 0 0 1 1 1v7.500a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1V12a1 1 0 0 1 1-1zM8.500 11V8a3.500 3.500 0 0 1 7 0v3M12 14.800v2.200',
  key: 'M8 11a4.200 4.200 0 1 0 0 8.400A4.200 4.200 0 0 0 8 11zM11 12.200L19.500 3.700M16 7.200l2.800 2.800M13.200 10l1.800 1.800',
  mouse: 'M12 3.500a5.500 5.500 0 0 1 5.500 5.500v6a5.500 5.500 0 0 1-11 0V9A5.500 5.500 0 0 1 12 3.500zM12 3.500v6M6.500 9.500h11', dots: 'M5.500 12h.01M12 12h.01M18.500 12h.01', check: 'M5 12.500l4.500 4.500L19 7.500',
  heart: 'M12 20S4 15.200 4 9.500A4.300 4.300 0 0 1 12 7.300 4.300 4.300 0 0 1 20 9.500C20 15.200 12 20 12 20z',
  clock: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM12 7.500V12l3 2',
  book: 'M12 6.500C10 5 7 4.500 4 5v13.500c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500V5c-3-.5-6 0-8 1.500zM12 6.500V20', tiles: 'M4 5h4.500v6H4zM9.750 5h4.500v6h-4.500zM15.500 5H20v6h-4.500zM4 14.500h4.500M9.750 14.500h4.500M15.500 14.500H20', sort: 'M7 5v14M3.500 15.500L7 19l3.500-3.500M17 19V5M13.500 8.500L17 5l3.500 3.500', shield: 'M12 3.300l7.200 2.700v5.300c0 4.600-3 7.800-7.200 9.400-4.200-1.600-7.200-4.800-7.200-9.400V6zM12 8.200v4.600M12 16h.01',
  keys: 'M4 6.500h16a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zM6.500 10h.01M10 10h.01M14 10h.01M17.500 10h.01M8.500 14h7',
  swap: 'M4.500 8.500h14M15 5l3.500 3.500L15 12M19.500 15.500h-14M9 12l-3.500 3.500L9 19',
  print: 'M7 8.500V4h10v4.500M7 17H4.500a1 1 0 0 1-1-1V9.500a1 1 0 0 1 1-1h15a1 1 0 0 1 1 1V16a1 1 0 0 1-1 1H17M7 14h10v6.500H7zM17 11.300h.01',
  pdf: 'M6 3.500h8.500L19 8v12.500H6zM14 3.500V8.500h5M12.500 11v6M10 14.700l2.500 2.500 2.500-2.500',
  undo: 'M8.500 5L4.500 9l4 4M4.500 9H14a5.250 5.250 0 0 1 0 10.500h-3.500', cut: 'M6.500 14a2.750 2.750 0 1 0 0 5.500 2.750 2.750 0 0 0 0-5.500zM17.500 14a2.750 2.750 0 1 0 0 5.500 2.750 2.750 0 0 0 0-5.500zM8 14.400L16 4M16 14.400L8 4',
  copy: 'M9.500 8.500h9a1 1 0 0 1 1 1v9.500a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V9.500a1 1 0 0 1 1-1zM15.500 8.500V5a1 1 0 0 0-1-1h-9a1 1 0 0 0-1 1v9.500a1 1 0 0 0 1 1h3', paste: 'M8.500 5H6a1 1 0 0 0-1 1v13.500a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2.500M9.500 3.500h5a1 1 0 0 1 1 1v2h-7v-2a1 1 0 0 1 1-1zM9 12h6M9 15.500h4',
  pick: 'M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M20 17v2a1 1 0 0 1-1 1h-2M7 20H5a1 1 0 0 1-1-1v-2M8 9.500h8M8 14.500h5',
  trash: 'M4.500 7h15M9.500 7V4.500h5V7M6.500 7l1 13h9l1-13M10 11v5.500M14 11v5.500', top: 'M9 4h6l-1 6 3.500 3.500h-11L10 10zM12 13.500V20', drop: 'M12 3.500s6 6.200 6 10.500a6 6 0 0 1-12 0c0-4.300 6-10.500 6-10.500z',
  image: 'M4.500 5h15a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM4 16.500l4.500-4.500 3.500 3.500 2.500-2.500 5.500 5M15 9h.01', clip: 'M19 11.500l-7.300 7.300a4.500 4.500 0 0 1-6.400-6.400l7.600-7.600a3 3 0 0 1 4.300 4.300l-7.600 7.500a1.500 1.500 0 0 1-2.100-2.100l6.800-6.800',
  globe: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM3.500 12h17M12 3.500c-5.300 5-5.300 12 0 17M12 3.500c5.300 5 5.300 12 0 17', play: 'M8 5.500v13l10.500-6.500z', halt: 'M7 7h10v10H7z',
  link: 'M10 14a4 4 0 0 0 5.700.1l3-3a4 4 0 0 0-5.700-5.700l-1.300 1.300M14 10a4 4 0 0 0-5.700-.1l-3 3a4 4 0 0 0 5.700 5.700l1.300-1.300', numbers: 'M10 6h10M10 12h10M10 18h10M4 4.500h1.500V8.500M4 8.500h3M4 14.200c.2-1 2.700-1 2.700.3 0 1-2.700 2-2.700 3.200h2.900',
  code: 'M8.500 7L3.500 12l5 5M15.500 7l5 5-5 5M13.500 5l-3 14',
  ink: 'M6.500 15.500L11.200 4.500h1.600l4.700 11M8.200 11.700h7.600', glow: 'M9.500 13.500L16.500 4.500l4 3.200-7 9zM9.500 13.500l-2 3 1.500 1.200 4.500-1M7.500 16.500L4 18.500',
  tag: 'M4 4.500h7.500l8.500 8.500-7 7L4.500 11.500zM8.300 8.300h.01', flag: 'M6 21V4.500M6 5c4-2.500 7.500 2 12.500-.5v9C13.500 16 10 11.500 6 14',
} as const;
export type IconName = keyof typeof ICON;
/** Les guillemets et la ponctuation double ne passent jamais seuls à la ligne suivante. */
export const tie = (t: string) => t.replace(/« /g, '«\u00a0').replace(/ ([»:;!?])/g, '\u00a0$1');

export function Icon({ n, size = 20, w = 1.8, fill = 'none', style }: { n: IconName; size?: number; w?: number; fill?: string; style?: CSSProperties }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none', ...style }}><path d={ICON[n]} /></svg>;
}
/** Signe d'une liste : son émoji, ou une petite feuille de sa couleur. */
export function ListSign({ emoji, color, accent, edge = listEdge(color, accent) }: { emoji: string; color: string | null | undefined; accent: Accent; edge?: string }) {
  return emoji ? <span className="e" aria-hidden="true">{emoji}</span> : <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" style={{ flex: 'none' }}><path d="M5 4h14a1 1 0 0 1 1 1v10l-5 5H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" fill={listPaper(color, accent)} stroke={edge} strokeWidth="1.2" /><path d="M20 15h-4a1 1 0 0 0-1 1v4z" fill={edge} /></svg>;
}
export function Logo({ size = 22 }: { size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" style={{ flex: 'none' }}><path d="M4 3h16a1 1 0 0 1 1 1v11l-6 6H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" fill={ME.logo.sheet} /><path d="M21 15h-5a1 1 0 0 0-1 1v5z" fill={ME.logo.fold} /><path d="M7 11.5l3.200 3.200L17 7.800" fill="none" stroke={ME.logo.mark} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
export function Check({ on, size = 22, plain = false }: { on: boolean; size?: number; plain?: boolean }) {
  const line = plain ? 'currentColor' : on ? 'var(--accedge)' : 'var(--mut)';
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ flex: 'none' }}><rect x="2.5" y="2.5" width="19" height="19" rx="5" fill={on && !plain ? 'var(--acc)' : 'transparent'} stroke={line} strokeWidth="2.1" />{on && <path d="M7 12.500l3.500 3.500L17.500 8.500" stroke={plain ? 'currentColor' : 'var(--accink)'} strokeWidth="2.600" strokeLinecap="round" strokeLinejoin="round" />}</svg>;
}
export function Dots({ size = 20 }: { size?: number }) { return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" style={{ flex: 'none' }}>{[5, 12, 19].map((x) => <circle key={x} cx={x} cy="12" r="2" />)}</svg>; }
/** La poignée qu'on glisse pour déplacer. */
export function Grip() { return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor">{[8.5, 15.5].flatMap((x) => [6, 12, 18].map((y) => <circle key={x + '-' + y} cx={x} cy={y} r="1.9" />))}</svg>; }
export function IconButton({ label, n, onClick, className = '', size, children }: { label: string; n?: IconName; onClick: () => void; className?: string; size?: number; children?: ReactNode }) {
  return <button type="button" className={'ib ' + className} aria-label={label} data-tip={label} onClick={onClick}>{n ? <Icon n={n} size={size} /> : children}</button>;
}
