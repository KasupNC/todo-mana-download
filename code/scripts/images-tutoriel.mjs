/**
 * Fabrique les images du tutoriel (src/interface/images/tutoriel-*.webp), claires et sombres, à partir de la vraie application et d'exemples inventés.
 * À relancer quand un de ces écrans change : npm run build, puis « DISPLAY=:81 node scripts/images-tutoriel.mjs », et la même chose avec « en » et « es » à la fin. Il faut un écran d'au moins 2000 x 1300 : les images sont au double de leur taille.
 */
import fs from 'node:fs';
import { launch, publique, wait } from '../tests/app/outils.mjs';
import { catalog } from './langues.mjs';

const W = 264, H = 220, LANG = process.argv[2] ?? 'fr', OUT = 'src/interface/images' + (LANG === 'fr' ? '' : '/' + LANG), book = LANG === 'fr' ? {} : catalog(LANG);
/** Les exemples, traduits ici ; ceux que cite le texte du tutoriel doivent rester les mêmes que dans src/langues. */
const OWN = {
  en: { Courses: 'Groceries', Voyage: 'Trip', Jardin: 'Garden', 'Appeler le garage': 'Call the garage', 'Arroser les plantes': 'Water the plants', 'Rendre les livres': 'Return the books', 'Curry de légumes': 'Vegetable curry', 'Un oignon et trois carottes.\nUne courgette.\n\nLaisser mijoter vingt minutes.': 'One onion and three carrots.\nOne zucchini.\n\nSimmer for twenty minutes.', 'Idées de cadeaux': 'Gift ideas', 'Un livre de cuisine': 'A cookbook', Marché: 'Market', 'Samedi matin,\nplace du village': 'Saturday morning,\nvillage square', 'Acheter du pain': 'Buy bread', Cuisine: 'Kitchen', Maison: 'Home' },
  es: { Courses: 'Compras', Voyage: 'Viaje', Jardin: 'Jardín', 'Appeler le garage': 'Llamar al taller', 'Arroser les plantes': 'Regar las plantas', 'Rendre les livres': 'Devolver los libros', 'Curry de légumes': 'Curry de verduras', 'Un oignon et trois carottes.\nUne courgette.\n\nLaisser mijoter vingt minutes.': 'Una cebolla y tres zanahorias.\nUn calabacín.\n\nCocer a fuego lento veinte minutos.', 'Idées de cadeaux': 'Ideas de regalos', 'Un livre de cuisine': 'Un libro de cocina', Marché: 'Mercado', 'Samedi matin,\nplace du village': 'Sábado por la mañana,\nplaza del pueblo', 'Acheter du pain': 'Comprar pan', Cuisine: 'Cocina', Maison: 'Casa' },
}[LANG] ?? {};
const say = (k) => OWN[k] ?? book[k] ?? k;
const list = (id, name, emoji, color, position, group_id = null) => ({ table: 'lists', id, set: { name, emoji, color, position, group_id } });
const task = (id, list_id, title, position, more = {}) => ({ table: 'tasks', id, set: { list_id, title, position, ...more } });
const DATA = [
  list('courses', say('Courses'), '🛒', 'menthe', 1), list('voyage', say('Voyage'), '🧳', 'ciel', 2), list('jardin', say('Jardin'), '🌱', 'jaune', 3),
  task('a', 'tasks', say('Appeler le garage'), 1), task('b', 'tasks', say('Arroser les plantes'), 2), task('c', 'tasks', say('Rendre les livres'), 3),
  { table: 'notes', id: 'n1', set: { title: say('Curry de légumes'), body: say('Un oignon et trois carottes.\nUne courgette.\n\nLaisser mijoter vingt minutes.'), position: 1 } }, { table: 'notes', id: 'n2', set: { title: say('Idées de cadeaux'), body: say('Un livre de cuisine'), position: 2 } },
  { table: 'pins', id: 'p1', set: { kind: 'text', title: say('Marché'), text: say('Samedi matin,\nplace du village'), color: '#FFD94A', position: 1 } }, { table: 'pin_windows', id: 'p1', set: { x: null, y: null, w: 262, h: 260, shown: false, top: false } },
];

fs.mkdirSync(OUT, { recursive: true });
const x = await launch(undefined, { env: { ...publique(false).env, LANGUAGE: LANG }, before: ['--force-device-scale-factor=2'] }), p = x.page;
const high = (h) => x.app.evaluate(({ BrowserWindow }, v) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('role=main')).setContentSize(1000, v), h);
await high(814);
await p.mouse.move(700, 5);
await p.evaluate((ops) => window.mana.apply(ops), DATA);
await p.reload(); await p.waitForSelector('nav');
// Ni barre de défilement, ni curseur de saisie qui clignote, ni contour du clavier : seulement l'anneau violet autour de ce qu'il faut toucher. Le titre d'une page se rapproche de son bouton, et le papier tient dans l'image.
const tidy = () => p.addStyleTag({ content: '*{caret-color:transparent!important;scrollbar-width:none!important}:focus-visible{outline:none!important}.ici{outline:3px solid #7A5CF0!important;outline-offset:2px!important}.task .c.ici{border-radius:9px;outline-offset:-8px!important}.court .head{width:264px;padding-left:18px;padding-right:18px;flex-wrap:nowrap}.court .head .sub{display:none}.court .head>div{flex:1 1 0!important}.court .head h1{font-size:25px}.court .pc{height:196px;min-height:0}' });
await tidy();

/** Une image autour de « target », entourée d'un anneau. « dx », « dy » : où elle se trouve dans l'image, de 0 (à gauche, en haut) à 1. */
async function shot(name, target, { dx = 0.5, dy = 0.5, ring = target, left = null } = {}) {
  await p.mouse.move(700, 5); await wait(250);
  for (const tone of ['clair', 'sombre']) {
    await p.evaluate((t) => window.mana.apply([{ table: 'settings', id: 'theme', set: { value: JSON.stringify(t) } }]), tone); await wait(250);
    if (ring) await p.locator(ring).first().evaluate((e) => e.classList.add('ici'));
    const b = await p.locator(target).first().boundingBox(), [vw, vh] = await p.evaluate(() => [innerWidth, innerHeight]);
    const clip = { x: left ?? Math.max(0, Math.min(vw - W, b.x + b.width / 2 - W * dx)), y: Math.max(42, Math.min(vh - H, b.y + b.height / 2 - H * dy)), width: W, height: H };
    const png = await p.screenshot({ clip });
    if (ring) await p.locator(ring).first().evaluate((e) => e.classList.remove('ici'));
    const webp = await p.evaluate(async (u) => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d').drawImage(i, 0, 0); return c.toDataURL('image/webp', 0.9).split(',')[1]; }, 'data:image/png;base64,' + png.toString('base64'));
    fs.writeFileSync(`${OUT}/tutoriel-${name}-${tone}.webp`, Buffer.from(webp, 'base64'));
  }
}
const nav = (n) => `.nav .ni:has-text("${n}")`;
await p.click(nav(say('Tâches'))); await shot('taches-1', nav(say('Tâches')), { left: 0 });
await p.fill('#add', say('Acheter du pain')); await shot('taches-2', '#add', { left: 262, dy: 0.72, ring: '.add>div' });
await p.press('#add', 'Enter'); await p.click(`[aria-label="${say('Terminer : ') + say('Appeler le garage')}"]`); await p.waitForSelector(`[aria-label="${say('Rouvrir : ') + say('Appeler le garage')}"]`); await wait(5500);
await shot('taches-3', `[aria-label="${say('Rouvrir : ') + say('Appeler le garage')}"]`, { left: 262, dy: 0.74 });

await shot('listes-1', `[aria-label="${say('Nouvelle liste')}"]`, { left: 0, dy: 0.6 });
await p.click(`[aria-label="${say('Nouvelle liste')}"]`); await p.fill(`[aria-label="${say('Nom de la liste')}"]`, say('Cuisine')); await shot('listes-2', `[aria-label="${say('Nom de la liste')}"]`, { left: 0, dy: 0.6 });
await p.press(`[aria-label="${say('Nom de la liste')}"]`, 'Escape'); await p.click(nav(say('Voyage')), { button: 'right' }); await p.waitForSelector('.ctx'); await shot('listes-3', `.ctx >> text="${say('Personnalisation')}"`, { dx: 0.5, dy: 0.55, ring: `.ctx [role="menuitem"]:has-text("${say('Personnalisation')}")` });
await p.keyboard.press('Escape');

await shot('groupes-1', `[aria-label="${say('Nouveau groupe')}"]`, { left: 0, dy: 0.6 });
await p.click(`[aria-label="${say('Nouveau groupe')}"]`); await p.fill(`[aria-label="${say('Nom du groupe')}"]`, say('Maison')); await shot('groupes-2', `[aria-label="${say('Nom du groupe')}"]`, { left: 0, dy: 0.6 });
await p.press(`[aria-label="${say('Nom du groupe')}"]`, 'Escape'); await high(860);
await p.evaluate((name) => window.mana.apply([{ table: 'list_groups', id: 'g', set: { name, open: true, position: 1 } }, { table: 'lists', id: 'courses', set: { group_id: 'g' } }]), say('Maison')); await p.reload(); await p.waitForSelector('.gh');
await tidy();
// La liste en train d'être glissée : sa copie, un peu décalée, comme Windows la montre, avec la flèche de la souris.
await p.evaluate((name) => {
  const from = [...document.querySelectorAll('.own')].find((e) => e.textContent.includes(name)), to = document.querySelector('.gh').getBoundingClientRect(), c = from.cloneNode(true), r = from.getBoundingClientRect();
  Object.assign(c.style, { position: 'fixed', zIndex: 9, left: '58px', top: to.bottom - 6 + 'px', width: '168px', borderRadius: '8px', background: 'var(--card)', boxShadow: '0 8px 22px rgba(20,12,40,.4)' });
  from.style.opacity = '.4'; void r; document.querySelector('.side').append(c);
  const a = document.createElement('div'); a.innerHTML = '<svg width="22" height="28" viewBox="0 0 22 28"><path d="M2 2v20l5.200-4.600 3.500 8 4-1.800-3.500-7.800H18.500z" fill="#fff" stroke="#111" stroke-width="1.800" stroke-linejoin="round"/></svg>';
  Object.assign(a.style, { position: 'fixed', zIndex: 10, left: '150px', top: to.bottom + 8 + 'px' }); document.querySelector('.side').append(a);
}, say('Jardin'));
await shot('groupes-3', '.gh', { left: 0, dy: 0.45 });
await p.reload(); await p.waitForSelector('nav');
await tidy();

const short = (on) => p.evaluate((v) => document.body.classList.toggle('court', v), on);
await p.click(nav(say('Notes'))); await shot('notes-1', nav(say('Notes')), { left: 0 }); await short(true); await shot('notes-2', `[aria-label="${say('Nouvelle note')}"]`, { left: 258, dy: 0.3 }); await short(false);
await shot('notes-3', `[aria-label="${say('Titre de la note')}"]`, { left: 548, dy: 0.25, ring: null });
await p.click(nav(say('Pense-bêtes'))); await shot('pense-betes-1', nav(say('Pense-bêtes')), { left: 0 }); await short(true); await shot('pense-betes-2', `[aria-label="${say('Nouveau pense-bête')}"]`, { left: 258, dy: 0.3 });
await shot('pense-betes-3', '.pc', { left: 272, ring: `[aria-label="${say('Poser sur le bureau')}"]` });
// La sauvegarde : un disque et des dates inventés, et une copie du jour pour que rien ne s'écrive vraiment.
await p.evaluate(() => { const at = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16); window.mana.apply(Object.entries({ autoBackup: 'jour', autoFolder: 'D:\\Todo Mana', autoLast: JSON.stringify({ at, file: '', problem: '' }) }).map(([id, v]) => ({ table: 'settings', id, set: { value: JSON.stringify(v) } }))); });
await p.reload(); await p.waitForSelector('nav'); await tidy();
const save = `.low button:has-text("${say('Sauvegarder')}")`; await shot('sauvegarde-1', save, { left: 0, dy: 0.7 });
await p.click(save); await p.waitForSelector('.auto .box'); await p.locator('.auto').evaluate((e) => e.scrollIntoView({ block: 'center' }));
await shot('sauvegarde-2', `.auto .seg button:has-text("${say('Tous les jours')}")`, { dy: 0.6 }); await shot('sauvegarde-3', `.auto .btn:has-text("${say('Changer')}")`, { dx: 0.72, dy: 0.35 });
console.log(x.errors, fs.readdirSync(OUT).filter((f) => f.endsWith('.webp')).map((f) => `${f} ${Math.round(fs.statSync(`${OUT}/${f}`).size / 1024)} Ko`).join(', '));
await x.stop();
