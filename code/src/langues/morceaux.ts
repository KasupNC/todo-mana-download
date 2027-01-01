/** Une phrase avec des éléments au milieu (gras, bouton, icône) : ils prennent la place voulue par chaque langue. */
import { createElement, Fragment, type ReactNode } from 'react';
import { pattern } from './texte.ts';

export function tx(key: string, ...nodes: ReactNode[]): ReactNode { return createElement(Fragment, null, ...pattern(key).split(/(\{\d+\})/).map((p) => { const m = /^\{(\d+)\}$/.exec(p); return m ? nodes[Number(m[1])] : p; })); }
