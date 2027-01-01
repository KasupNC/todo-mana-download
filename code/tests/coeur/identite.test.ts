import fs from 'node:fs';
import { expect, test } from 'vitest';
import { identity } from '../../src/coeur/identite';

const pub = identity(false), trial = identity(true), nsh = fs.readFileSync('installateur/installateur.nsh', 'utf8'), yml = fs.readFileSync('electron-builder.yml', 'utf8');
test('la version d’essai ne partage rien avec la version publique', () => { for (const k of ['name', 'short', 'id', 'toast'] as const) expect(trial[k]).not.toBe(pub[k]); });
test('la version publique garde le nom et les numéros de la 0.4.3, sinon les mises à jour ne la trouveraient plus', () => {
  expect([pub.name, pub.short, pub.id, pub.toast]).toEqual(['Todo Mana', 'todo-mana', 'com.todomana.app', '{6B0E3C52-6D0C-4B0B-9A3D-7C1D5F2E8A41}']);
  expect(yml).toContain(`appId: ${pub.id}\nproductName: ${pub.name}\n`);
  const { name, productName } = JSON.parse(fs.readFileSync('package.json', 'utf8')) as Record<string, string>; expect([name, productName]).toEqual([pub.short, pub.name]);
});
test('l’installateur connaît les mêmes numéros', () => { expect(nsh).toMatch(new RegExp(`"${trial.name}"\\n[^\\n]*${trial.toast.replace(/[{}]/g, '\\$&')}"\\n!else\\n[^\\n]*${pub.toast.replace(/[{}]/g, '\\$&')}`)); });
