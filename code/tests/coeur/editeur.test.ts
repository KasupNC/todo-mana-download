/** 0.4.5.4 : mise en forme des notes, fichiers joints aux notes, catégories et criticité. */
import { describe, expect, it } from 'vitest';
import { deleteNote, filesOf, toggleTask } from '../../src/coeur/actions';
import { addCategory, categoriesOf, categoryNamed, deleteCategory, flipCategory } from '../../src/coeur/categories';
import { readBackup, restoreOps, writeBackup, type Format } from '../../src/coeur/formats';
import { bodyOf, lettersLabel, linesOf, linkOf, save, type Line, htmlOf, htmlProblem } from '../../src/coeur/notes';
import { applyOps, checkOps, DEFAULT_LIST, emptyState, inverseOps, stamp, type Op, type State } from '../../src/coeur/schema';
import { DEFAULTS } from '../../src/coeur/settings';
import { buildView } from '../../src/coeur/views';

const go = (s: State, ops: Op[]) => { checkOps(ops); return applyOps(s, stamp(s, ops)); };
const RICH: Line[] = [{ k: 'h1', r: [['Curry']] }, { k: 'p', r: [['Couper '], ['très fin', { b: 1, c: 'rouge' }], [' l’oignon']] }, { k: 'ul', r: [['Coco', { h: 'jaune' }]] }, { k: 'ul', r: [['Riz']] }, { k: 'ol', r: [['Cuire']] }, { k: 'ol', r: [['Voir '], ['la vidéo', { a: 'https://exemple.fr/v' }]] }];
const body = 'Curry\nCouper très fin l’oignon\n• Coco\n• Riz\n1. Cuire\n2. Voir la vidéo';

describe('mise en forme d’une note', () => {
  it('garde le texte seul à côté, et rien de plus pour une note simple', () => {
    const n = save(RICH); expect(n.body).toBe(body); expect(linesOf(n)).toEqual(RICH); expect(lettersLabel(n)).toBe('54 caractères');
    expect(save(linesOf({ body: 'Un\n\ndeux', rich: '' }))).toEqual({ body: 'Un\n\ndeux', rich: '' }); expect(linesOf({ body: '• tel quel', rich: '' })[0]!.k).toBe('p');
  });
  it('un texte modifié ailleurs garde la forme des lignes intactes', () => {
    const n = save(RICH), edit = (b: string) => linesOf({ body: b, rich: n.rich });
    const one = edit(body.replace('très fin', 'très très fin')); expect(one[1]!.r).toEqual([['Couper '], ['très très fin', { b: 1, c: 'rouge' }], [' l’oignon']]); expect(one.filter((_, i) => i !== 1)).toEqual(RICH.filter((_, i) => i !== 1));
    const more = edit(body.replace('• Riz', '• Riz\n• Citron\nEau')); expect(more.map((l) => l.k)).toEqual(['h1', 'p', 'ul', 'ul', 'ul', 'p', 'ol', 'ol']); expect(bodyOf(more)).toContain('• Citron\nEau\n1. Cuire');
    expect(edit('')).toEqual([{ k: 'p', r: [] }]); expect(edit(body.replace('• Coco', 'Coco'))[2]).toEqual({ k: 'p', r: [['Coco', { h: 'jaune' }]] });
    // Rien n'est jamais perdu : le texte montré est toujours celui de « body », aux numéros près.
    for (const b of ['x\n' + body, body + '\n', body.replace('Curry\n', ''), body.replace('1. Cuire\n', ''), '• Riz\nCurry', '1. a\n2. b']) expect(bodyOf(edit(b)).replace(/^\d+\. /gm, '')).toBe(b.replace(/^\d+\. /gm, ''));
  });
  it('une forme abîmée ou inconnue ne casse rien', () => {
    for (const rich of ['x', '{}', '[null,3]', '[{"k":"img","r":[["a",{"c":"url(x)","a":"javascript:alert(1)","b":1}],[3]]}]']) expect(bodyOf(linesOf({ body: 'a', rich }))).toBe('a');
    expect(linesOf({ body: 'a', rich: '[{"k":"img","r":[["a",{"c":"url(x)","a":"javascript:alert(1)","b":1}]]}]' })).toEqual([{ k: 'p', r: [['a', { b: 1 }]] }]);
  });
  it('un lien ouvre une page ou un e-mail, rien d’autre', () => {
    expect(['exemple.fr', 'https://exemple.fr/a?b=1#c', 'camille@exemple.fr', 'mailto:camille@exemple.fr', 'localhost:8080/x'].map(linkOf)).toEqual(['https://exemple.fr/', 'https://exemple.fr/a?b=1#c', 'mailto:camille@exemple.fr', 'mailto:camille@exemple.fr', 'https://localhost:8080/x']);
    for (const v of ['', 'bonjour', 'un mot', 'javascript:alert(1)', 'file:///c:/x', 'C:\\Windows', 'ms-settings:x', 'data:text/html,x']) expect(linkOf(v), v).toBe('');
  });
});

describe('catégories et criticité', () => {
  const base = () => { let s = go(emptyState(), [{ table: 'tasks', id: 't', set: { list_id: DEFAULT_LIST, title: 'Affiches', due: '2027-01-05', repeat: 'semaine', level: 'haute', position: 1 } }, { table: 'steps', id: 'e', set: { task_id: 't', text: 'Imprimer', position: 1 } }]); const a = addCategory(s, ' Vide-grenier '); s = go(s, a.ops); const b = addCategory(s, 'Urgent, dehors'); s = go(s, b.ops); return { s: go(go(s, flipCategory(s, 'tasks', 't', b.id)), []), a: a.id, b: b.id }; };
  it('une tâche en a plusieurs, dans l’ordre de la personne', () => {
    const { s, a, b } = base(), t = go(s, flipCategory(s, 'tasks', 't', a)); expect(categoriesOf(t, t.tasks.t!).map((c) => c.name)).toEqual(['Vide-grenier', 'Urgent, dehors']); expect(t.categories[a]!.color).not.toBe(t.categories[b]!.color);
    expect(go(t, flipCategory(t, 'tasks', 't', a)).tasks.t!.categories).toBe(b); expect(categoryNamed(t, 'VIDE-GRENIER')!.id).toBe(a);
  });
  it('supprimer une catégorie la retire partout, et s’annule', () => {
    const { s, b } = base(), t = go(s, flipCategory(s, 'steps', 'e', b)), ops = deleteCategory(t, b), gone = go(t, ops); expect(gone.tasks.t!.categories).toBe(''); expect(gone.steps.e!.categories).toBe(''); expect(gone.categories[b]).toBeUndefined();
    const back = applyOps(gone, inverseOps(t, ops)); expect(back.steps.e!.categories).toBe(b); expect(back.categories[b]!.name).toBe('Urgent, dehors');
  });
  it('la recherche les trouve, et une tâche répétée les garde', () => {
    const { s, b } = base(), t = go(s, flipCategory(s, 'steps', 'e', b)), find = (q: string) => buildView(t, 'all', q, DEFAULTS, '2027-01-01').groups.flatMap((g) => g.tasks).length; expect(find('dehors')).toBe(1); expect(find('haute')).toBe(1); expect(find('basse')).toBe(0);
    const r = go(t, toggleTask(t, 't', '2027-01-05')), next = Object.values(r.tasks).find((x) => !x.done)!; expect(next).toMatchObject({ level: 'haute', categories: b }); expect(Object.values(r.steps).find((x) => x.task_id === next.id)!.categories).toBe(b);
  });
  it('une sauvegarde les rend, et n’ajoute pas deux fois la même catégorie', () => {
    const { s: first, b } = base(), s = go(first, [...flipCategory(first, 'steps', 'e', b), { table: 'notes', id: 'n', set: { title: 'Recette', ...save(RICH), position: 1 } }, { table: 'files', id: 'f', set: { kind: 'note', task_id: 'n', name: 'plan.pdf', size: 3, position: 1 } }]), files = { f: new Uint8Array([1, 2, 3]) };
    for (const format of ['todomana', 'json', 'csv'] as Format[]) {
      const back = readBackup(format, writeBackup(s, format, files)), t = go(emptyState(), restoreOps(emptyState(), back, 'swap')), task = Object.values(t.tasks)[0]!;
      expect(task.level, format).toBe('haute'); expect(categoriesOf(t, task).map((c) => c.name)).toEqual(['Urgent, dehors']);
      if (format !== 'csv') { expect(linesOf(t.notes.n!)).toEqual(RICH); expect(t.steps.e!.categories).toBe(b); expect(t.categories[b]!.color).toBe(s.categories[b]!.color); }
      expect(filesOf(t, 'n').map((f) => f.kind)).toEqual(format === 'todomana' ? ['note'] : []);
      // Sur un autre PC, la même catégorie porte un autre identifiant : on la retrouve par son nom.
      const mine = go(emptyState(), [{ table: 'categories', id: 'k', set: { name: 'urgent, dehors', color: '#123456', position: 1 } }]), both = go(mine, restoreOps(mine, back, 'add')); expect(Object.values(both.tasks)[0]!.categories).toBe('k'); expect(both.categories.k!.color).toBe('#123456');
    }
    const gone = go(s, deleteNote(s, 'n')); expect(filesOf(gone, 'n')).toEqual([]);
  });
});

describe('la note en HTML', () => {
  it('écrit une ligne par paragraphe, et protège le texte', () => {
    expect(htmlOf(linesOf({ body: 'a < b & "c"', rich: '' }))).toBe('<p>a &lt; b &amp; "c"</p>'); expect(htmlOf([])).toBe('');
    expect(htmlOf([{ k: 'h1', r: [['Titre']] }, { k: 'ol', r: [['un', { b: 1, a: 'https://exemple.fr/?a=1&b=2' }]] }, { k: 'ol', r: [] }, { k: 'ul', r: [['x', { c: 'rouge', h: 'jaune' }]] }])).toBe('<h1>Titre</h1>\n<ol>\n  <li><a href="https://exemple.fr/?a=1&amp;b=2"><strong>un</strong></a></li>\n  <li></li>\n</ol>\n<ul>\n  <li><span data-ink="rouge"><mark data-glow="jaune">x</mark></span></li>\n</ul>');
  });
  it('signale une balise coupée ou mal fermée', () => {
    for (const v of ['', 'texte', '3 < 5 > 2', '<p>a</p>', '<p>a<br>b<img src="x>y"></p>', '<P>a</p>', '<!-- <b> -->', '<i/>']) expect(htmlProblem(v), v).toBe('');
    for (const [v, w] of [['<p>a', '<p> n’est pas fermée'], ['a</p>', '</p> ne ferme rien'], ['<b><i></b></i>', '<i> doit être fermée avant </b>'], ['<a href="x', 'pas terminée'], ['<b', 'pas terminée'], ['a<', 'pas terminée'], ['<!-- a', 'commentaire']] as const) expect(htmlProblem(v), v).toContain(w);
    const long = '<p ' + 'a="'.repeat(20000); const at = Date.now(); htmlProblem(long); expect(Date.now() - at).toBeLessThan(500);
  });
});
