import { useSyncExternalStore } from 'react';
import { accentOf, type Accent } from '../coeur/colors';
import { useApp } from './store';

const mq = window.matchMedia('(prefers-color-scheme: dark)');
export function useDark(): boolean { return useSyncExternalStore((f) => { mq.addEventListener('change', f); return () => mq.removeEventListener('change', f); }, () => mq.matches); }
const onResize = (f: () => void) => { window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); };
export function useNarrow(): boolean { return useSyncExternalStore(onResize, () => window.innerWidth < 960); }
export function useWidth(): number { return useSyncExternalStore(onResize, () => window.innerWidth); }
export function useAccent(): Accent { return accentOf(useApp().settings.accent, useDark()); }
export function cssVars(a: Accent): Record<string, string> {
  return { '--acc': a.c, '--accink': a.ink, '--accedge': a.edge, '--accline': a.line, '--acctint': a.tint, '--accbtn': a.btn, '--accbtnink': a.btnInk, '--btn': a.main, '--btnink': a.mainInk };
}
