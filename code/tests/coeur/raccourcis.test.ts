import { expect, it } from 'vitest';
import { isShortcut, keysOf, QUICK, shortcutOf } from '../../src/coeur/raccourcis';

const k = (keyCode: number, ...m: string[]) => shortcutOf({ ctrlKey: m.includes('c'), altKey: m.includes('a'), shiftKey: m.includes('s'), keyCode });
it('le raccourci de Windows demande deux touches parmi Ctrl, Alt et Maj, et une lettre, un chiffre ou une touche F', () => {
  expect(k(84, 'c', 'a')).toBe(QUICK); expect(k(49, 'c', 's')).toBe('Control+Shift+1'); expect(k(123, 'a', 's')).toBe('Alt+Shift+F12'); expect(k(65, 'c', 'a', 's')).toBe('Control+Alt+Shift+A');
  for (const x of [k(67, 'c'), k(67), k(17, 'c', 'a'), k(46, 'c', 'a'), k(115, 'a')]) expect(x).toBe('');
  for (const [c, m] of [[84, 'ca'], [49, 'cs'], [123, 'as'], [65, 'cas']] as const) expect(isShortcut(k(c, ...m))).toBe(true);
  for (const x of ['Control+C', 'T', 'Super+Alt+T', 'Control+Alt+Delete', '', null, 'Control+Alt+F13']) expect(isShortcut(x)).toBe(false);
  expect(keysOf('Control+Shift+1')).toEqual(['Ctrl', 'Maj', '1']);
});
