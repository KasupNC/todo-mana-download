/** Couleurs de l'application, reprises de la maquette. */
export const INK = '#1E1A36';
export const PAPER: Record<string, string> = { jaune: '#FFD94A', corail: '#FFA08B', menthe: '#93DDBB', ciel: '#93CCF7', lilas: '#C9B6F5' };
export const EDGE: Record<string, string> = { jaune: '#B98F00', corail: '#C4553C', menthe: '#2F8F66', ciel: '#2E7DB5', lilas: '#7A5CC4' };
const LIGHT: Record<string, string> = { jaune: '#FFE27A', corail: '#FFC4B6', menthe: '#BFECD7', ciel: '#C2E2FA', lilas: '#DED2FB' };
const NIGHT: Record<string, string> = { jaune: '#3D330F', corail: '#56262A', menthe: '#143A2B', ciel: '#14344A', lilas: '#322851' };
export const LIST_COLORS: [string, string][] = [['jaune', 'Jaune'], ['corail', 'Corail'], ['menthe', 'Menthe'], ['ciel', 'Ciel'], ['lilas', 'Lilas']];
export const ACCENTS: [string, string, string][] = [
  ['jaune', 'Jaune', '#FFD94A'], ['orange', 'Orange', '#FF9F43'], ['corail', 'Corail', '#FF8A73'], ['rose', 'Rose', '#F78FB8'], ['framboise', 'Framboise', '#D6336C'], ['lilas', 'Lilas', '#C9B6F5'],
  ['violet', 'Violet', '#7A5CF0'], ['bleu', 'Bleu', '#2F6FDE'], ['ciel', 'Ciel', '#7CC4F7'], ['turquoise', 'Turquoise', '#17A2A2'], ['vert', 'Vert', '#3DAA6D'], ['ardoise', 'Ardoise', '#66728C'],
];

export function rgb(h: string): number[] { return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); }
export function hex(a: number[]): string { return '#' + a.map((n) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0')).join('').toUpperCase(); }
export function isHex(v: unknown): v is string { return typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v); }
export function mix(a: string, b: string, t: number): string { const x = rgb(a), y = rgb(b); return hex(x.map((n, i) => n + (y[i]! - n) * t)); }
export function lum(h: string): number { const c = rgb(h).map((n) => { n /= 255; return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; }); return c[0]! * 0.2126 + c[1]! * 0.7152 + c[2]! * 0.0722; }
export function ratio(a: string, b: string): number { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
/** Couleur d'écriture lisible sur un fond donné. */
export function inkOn(c: string): string { return ratio(c, INK) >= 4.5 ? INK : ratio(c, '#FFFFFF') >= 4.5 ? '#FFFFFF' : '#000000'; }
function tint(c: string, to: string, text: string, t: number): string { while (t < 0.94 && ratio(mix(c, to, t), text) < 4.6) t += 0.04; return mix(c, to, t); }

export function toHsv(h: string): { h: number; s: number; v: number } {
  const [r, g, b] = rgb(h).map((n) => n / 255) as [number, number, number], v = Math.max(r, g, b), d = v - Math.min(r, g, b);
  const k = !d ? 0 : v === r ? ((g - b) / d + 6) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: Math.round(k * 60) % 360, s: v ? d / v : 0, v };
}
export function fromHsv(h: number, s: number, v: number): string {
  const f = (n: number) => { const k = (n + h / 60) % 6; return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))); };
  return hex([f(5), f(3), f(1)]);
}

export interface Accent { id: string; name: string; c: string; ink: string; edge: string; line: string; tint: string; btn: string; btnInk: string; main: string; mainInk: string }
export function accentOf(id: string, dark: boolean): Accent {
  const a = ACCENTS.find((x) => x[0] === id) ?? ACCENTS[0]!, c = a[2], ink = inkOn(c), white = ink === '#FFFFFF';
  return {
    id: a[0], name: a[1], c, ink, edge: mix(c, '#000000', 0.28), line: dark ? (lum(c) < 0.3 ? mix(c, '#FFFFFF', 0.35) : c) : mix(c, '#000000', lum(c) > 0.4 ? 0.42 : 0.1),
    tint: mix(c, '#FFFFFF', 0.75), btn: white ? '#FFFFFF' : INK, btnInk: white ? INK : '#FFFFFF', main: dark ? c : INK, mainInk: dark ? ink : '#FFFFFF',
  };
}
/** Couleur du papier, du bord et du fond de page d'une liste ; sans couleur, elle suit la couleur principale. */
export function listPaper(color: string | null | undefined, accent: Accent): string { return (color && PAPER[color]) || accent.c; }
export function listEdge(color: string | null | undefined, accent: Accent): string { return (color && EDGE[color]) || mix(accent.c, '#000000', 0.35); }
export function listSheet(color: string | null | undefined, accent: Accent, dark: boolean): string {
  const k = color && PAPER[color] ? color : accent.id === 'jaune' ? 'jaune' : null;
  if (k) return (dark ? NIGHT : LIGHT)[k]!;
  return dark ? tint(accent.c, '#0E0C14', '#B8B3CF', 0.74) : tint(accent.c, '#FFFFFF', '#5A5573', 0.45);
}
/** Couleur du prochain pense-bête libre : on fait tourner les cinq papiers. */
export function nextPaper(last: string | undefined): string { const k = Object.values(PAPER); return k[(k.indexOf(last ?? '') + 1) % k.length]!; }
