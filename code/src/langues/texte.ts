/** Les textes traduits. scripts/langues.mjs écrit les appels à « t » et « tx » à la fabrication ; personne ne les écrit à la main. */
import en from './en.json';
import es from './es.json';
import { lang } from './langue.ts';

const BOOK = { fr: null, en, es } as Record<string, Record<string, string> | null>;
/** « Fichier.tsx|texte » : une traduction propre à un fichier, quand le même mot français en demande deux. */
export const pattern = (key: string): string => BOOK[lang()]?.[key] ?? key.replace(/^(?:mobile\/)?[\w.]+\.tsx?\|/, '');
export function t(key: string, ...args: unknown[]): string { const p = pattern(key); return args.length ? p.replace(/\{(\d+)\}/g, (_, i: string) => String(args[Number(i)])) : p; }
