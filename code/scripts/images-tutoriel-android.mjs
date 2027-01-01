/**
 * Fabrique les images du tutoriel du téléphone (src/mobile/images/tuto-*.webp), claires et sombres, à partir de la vraie interface et d'exemples inventés.
 * Une langue à la fois : « en » et « es » vont dans src/mobile/images/en et es.
 * À relancer quand un de ces écrans change : « node scripts/android.mjs », puis « node scripts/images-tutoriel-android.mjs [en|es] », puis à nouveau « node scripts/android.mjs ».
 */
import fs from 'node:fs';
import { start, stop, Telephone, VERSION } from '../tests/mobile/outils.mjs';
import { catalog, phoneCatalog } from './langues.mjs';

const LANG = process.argv[2] ?? 'fr', OUT = 'src/mobile/images' + (LANG === 'fr' ? '' : '/' + LANG), W = 412, day = '2026-12-26', book = LANG === 'fr' ? {} : { ...catalog(LANG), ...phoneCatalog(LANG) };
/** Les exemples, traduits ici ; ceux que cite le texte du tutoriel doivent rester les mêmes que dans src/langues. */
const OWN = {
  en: { Courses: 'Groceries', Voyage: 'Trip', 'Appeler le garage': 'Call the garage', 'Arroser les plantes': 'Water the plants', 'Curry de légumes': 'Vegetable curry', 'Un oignon et trois carottes.\nUne courgette.': 'One onion and three carrots.\nOne zucchini.', 'Idées de cadeaux': 'Gift ideas', 'Un livre de cuisine': 'A cookbook', Marché: 'Market', 'Samedi matin,\nplace du village': 'Saturday morning,\nvillage square', 'Acheter du pain': 'Buy bread', Cuisine: 'Kitchen', Maison: 'Home' },
  es: { Courses: 'Compras', Voyage: 'Viaje', 'Appeler le garage': 'Llamar al taller', 'Arroser les plantes': 'Regar las plantas', 'Curry de légumes': 'Curry de verduras', 'Un oignon et trois carottes.\nUne courgette.': 'Una cebolla y tres zanahorias.\nUn calabacín.', 'Idées de cadeaux': 'Ideas de regalos', 'Un livre de cuisine': 'Un libro de cocina', Marché: 'Mercado', 'Samedi matin,\nplace du village': 'Sábado por la mañana,\nplaza del pueblo', 'Acheter du pain': 'Comprar pan', Cuisine: 'Cocina', Maison: 'Casa' },
}[LANG] ?? {};
/** Un texte de l'interface dans la langue choisie : celui de la barre du bas peut avoir le sien. */
const say = (k, file) => OWN[k] ?? book[`${file}|${k}`] ?? book[k] ?? k;
const list = (id, name, emoji, color, position, group_id = null) => ({ table: 'lists', id, set: { name, emoji, color, position, group_id } }), task = (id, title, position) => ({ table: 'tasks', id, set: { list_id: 'tasks', title, position, my_day: day } });
const DATA = [
  { table: 'settings', id: 'seenVersion', set: { value: JSON.stringify(VERSION) } },
  list('courses', say('Courses'), '🛒', 'menthe', 1), list('voyage', say('Voyage'), '🧳', 'ciel', 2), task('a', say('Appeler le garage'), 1), task('b', say('Arroser les plantes'), 2),
  { table: 'notes', id: 'n1', set: { title: say('Curry de légumes'), body: say('Un oignon et trois carottes.\nUne courgette.'), position: 1 } }, { table: 'notes', id: 'n2', set: { title: say('Idées de cadeaux'), body: say('Un livre de cuisine'), position: 2 } },
  { table: 'pins', id: 'p1', set: { kind: 'text', title: say('Marché'), text: say('Samedi matin,\nplace du village'), color: '#FFD94A', position: 1 } }, { table: 'pin_windows', id: 'p1', set: { shown: false } }, { table: 'pins', id: 'p2', set: { kind: 'list', ref: 'courses', color: '#93DDBB', position: 2 } }, { table: 'pin_windows', id: 'p2', set: { shown: false } },
];
await start();
fs.mkdirSync(OUT, { recursive: true });
for (const tone of ['clair', 'sombre']) {
  const t = new Telephone({ marks: { device: 'moi' }, phone: { notifications: true, night: tone === 'sombre', canPin: true } }); t.change(DATA, null);
  const p = await t.open({ now: day + 'T04:00:00.000Z', scale: 2, height: 780, lang: LANG === 'fr' ? '' : { en: 'en-US', es: 'es-ES' }[LANG] }), id = (n) => p.locator('nav.nav').getByRole('button', { name: say(n, 'mobile/main.tsx'), exact: true });
  // Seulement l'anneau violet autour de ce qu'il faut toucher : ni curseur, ni contour du clavier, ni message du bas.
  await p.addStyleTag({ content: '*{caret-color:transparent!important;animation:none!important}:focus-visible{outline:none!important}.ici{outline:3px solid #7A5CF0!important;outline-offset:2px!important}.menu .ici{outline-offset:-4px!important}.task .ici{outline-offset:-8px!important}.toast{display:none!important}' });
  /** Une image large comme l'écran. « top », « h » : ce qu'elle prend, autour de « target ». */
  const shot = async (name, target, { h = 130, dy = 0.5, ring = target } = {}) => {
    await p.waitForTimeout(150); if (ring) await ring.first().evaluate((e) => e.classList.add('ici'));
    const b = await target.first().boundingBox(), y = Math.max(0, Math.min(780 - h, b.y + b.height / 2 - h * dy)), png = await p.screenshot({ clip: { x: 0, y, width: W, height: h } });
    if (ring) await ring.first().evaluate((e) => e.classList.remove('ici'));
    const webp = await p.evaluate(async (u) => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d').drawImage(i, 0, 0); return c.toDataURL('image/webp', 0.88).split(',')[1]; }, 'data:image/png;base64,' + png.toString('base64'));
    fs.writeFileSync(`${OUT}/tuto-${name}-${tone}.webp`, Buffer.from(webp, 'base64'));
  };
  const button = (n) => p.getByRole('button', { name: n.split(' + ').map((x) => say(x)).join(''), exact: true });
  await shot('taches-1', p.locator('.addbar button'), { h: 170, dy: 0.32 });
  await p.locator('.addbar button').click(); await p.getByRole('textbox', { name: say('Nouvelle tâche') }).fill(say('Acheter du pain')); await shot('taches-2', button('Ajouter'), { h: 290, dy: 0.86 }); await t.back();
  await p.getByRole('checkbox', { name: say('Terminer : ') + say('Appeler le garage') }).click(); const done = p.getByRole('checkbox', { name: say('Remettre à faire : ') + say('Appeler le garage') }); await done.waitFor(); await shot('taches-3', done, { h: 150 });
  await id('Listes').click(); await shot('listes-1', button('Liste'), { h: 150 }); await shot('groupes-1', button('Groupe'), { h: 150 });
  await button('Liste').click(); await p.getByLabel(say('Nom'), { exact: true }).fill(say('Cuisine')); await shot('listes-2', button('Créer la liste'), { h: 200, dy: 0.8 }); await t.back();
  await button('Actions pour la liste  + Voyage').click(); await shot('listes-3', button('Personnaliser'), { h: 190, dy: 0.62 }); await t.back();
  await button('Groupe').click(); await p.getByLabel(say('Nom'), { exact: true }).fill(say('Maison')); await shot('groupes-2', button('Créer le groupe'), { h: 200, dy: 0.8 }); await button('Créer le groupe').click();
  await button('Actions pour la liste  + Voyage').click(); await shot('groupes-3', button('Ranger dans un groupe'), { h: 170 }); await t.back();
  await id('Notes').click(); await shot('notes-1', id('Notes'), { h: 100 }); await shot('notes-2', button('Nouvelle note'), { h: 200, dy: 0.2 }); await p.getByText(say('Curry de légumes')).click(); await shot('notes-3', p.getByLabel(say('Titre de la note')), { h: 190, dy: 0.24, ring: null }); await t.back();
  await id('Pense-bêtes').click(); await shot('pense-betes-1', id('Pense-bêtes'), { h: 100 }); await shot('pense-betes-2', button('Nouveau pense-bête'), { h: 170, dy: 0.22 }); await shot('pense-betes-3', p.locator('.pin .place span'), { h: 230, dy: 0.84 });
  // La sauvegarde : une copie du jour, pour que rien ne s'écrive vraiment.
  await id('Options').click(); const save = p.locator('main button', { hasText: say('Sauvegarder') }).first(); await shot('sauvegarde-1', save, { h: 150 }); await save.click(); const line = (n) => p.locator('.card button.row', { hasText: say(n) }).first();
  await line('Fréquence').evaluate((e) => e.scrollIntoView({ block: 'center' })); await line('Fréquence').click(); await shot('sauvegarde-2', button('Tous les jours'), { h: 210, dy: 0.62 }); await t.back();
  t.change(Object.entries({ autoBackup: 'jour', autoFolder: say('Download/{0}/Sauvegardes automatiques').replace('{0}', 'Todo Mana'), autoLast: JSON.stringify({ at: day + 'T14:30', file: '', problem: '' }) }).map(([k, v]) => ({ table: 'settings', id: k, set: { value: JSON.stringify(v) } })));
  await line('Dossier').evaluate((e) => e.scrollIntoView({ block: 'center' })); await shot('sauvegarde-3', line('Dossier'), { h: 200, dy: 0.5 });
  if (t.errors.length) console.log(t.errors);
}
await stop();
console.log(fs.readdirSync(OUT).filter((f) => f.endsWith('.webp')).map((f) => `${f} ${Math.round(fs.statSync(`${OUT}/${f}`).size / 1024)} Ko`).join(', '));
