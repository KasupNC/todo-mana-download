/** Les licences des bibliothèques libres demandent d'être données avec l'application. « used » : les fichiers qui y sont entrés. */
import fs from 'node:fs';

export function licences(used, title) {
  const libs = new Map([...used].flatMap((id) => {
    const dir = /node_modules\/(?:.*node_modules\/)?(?:@[^/]+\/)?[^/?]+/.exec(id)?.[0];
    if (!dir) return [];
    const { name, version, license } = JSON.parse(fs.readFileSync(`${dir}/package.json`, 'utf8'));
    return [[`${name} ${version}`, { dir, license }]];
  }));
  const line = '='.repeat(80), texts = (dir) => fs.readdirSync(dir).filter((f) => /^(licen[cs]e|notice|copying)/i.test(f)).map((f) => fs.readFileSync(`${dir}/${f}`, 'utf8').trim());
  const own = `Todo Mana, © 2026-2027 Kasup.nc\nLogiciel libre sous licence GNU AGPL, version 3 ou suivante, fourni sans garantie. Son texte est à la fin. Code source : https://github.com/KasupNC/todo-mana-download\n`;
  return [own, `${title}\n`, ...[...libs].sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, { dir, license }]) => `${line}\n${name}, licence ${license ?? 'donnée ci-dessous'}\n${line}\n\n${texts(dir).join('\n\n')}\n`), `${line}\nTodo Mana, licence AGPL-3.0-or-later\n${line}\n\n${fs.readFileSync('LICENSE', 'utf8')}`].join('\n');
}
