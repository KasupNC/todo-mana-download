/**
 * Le peu que Todo Mana doit savoir avant le code, quand les données sont chiffrées : les couleurs, l'icône près de l'horloge, le son d'un rappel, l'heure des rappels à venir, et la place des pense-bêtes.
 * Jamais le texte d'un rappel ni celui d'un pense-bête. Les heures et les places sont chiffrées avec une petite clé à part, gardée par Windows : au démarrage du PC, un rappel sonne sans attendre le code.
 */
import fs from 'node:fs';
import type { Settings } from '../coeur/settings';
import { newKey, seal, unseal, type Key } from './chiffre';
import { writeSure } from './conversion';
import type { Guard } from './verrou';

const KEPT = ['theme', 'accent', 'tray', 'keepOpen', 'usePins', 'startWithWindows', 'notify', 'bounds', 'trayTip', 'sound', 'quickOn', 'quickKeys'] as const satisfies readonly (keyof Settings)[];
export type Face = Pick<Settings, (typeof KEPT)[number]>;
/** Un pense-bête du bureau, sans rien de ce qu'il dit : sa place, sa taille et la couleur du papier. */
export interface Paper { id: string; x: number | null; y: number | null; w: number; h: number; top: boolean; color: string }
export class Early {
  private key: Key | null = null; private box = ''; private last = '';
  face: Partial<Face> = {}; bells: string[] = []; /** Ils reviennent verrouillés au démarrage du PC. */ papers: Paper[] = []; /** Il y en avait sur le bureau. Une version d'avant la 0.4.8.2 ne disait pas où. */ pins = false;
  constructor(private file: string, private guard: Guard) {}
  /** À appeler une fois, avant tout le reste. Sans Windows pour ouvrir la petite clé, on en refait une. */
  async read(): Promise<this> {
    let s: { face?: Partial<Face>; pins?: boolean; key?: string; bells?: string; papers?: string } = {};
    try { s = JSON.parse(fs.readFileSync(this.file, 'utf8')) as typeof s; } catch { /* premier passage */ }
    this.face = Object.fromEntries(KEPT.filter((k) => s.face?.[k] !== undefined).map((k) => [k, s.face![k]]));
    this.pins = !!s.pins;
    try { this.key = Buffer.from(await this.guard.open(Buffer.from(s.key!, 'base64')), 'base64'); this.box = s.key!; this.bells = JSON.parse(unseal(this.key, Buffer.from(s.bells!, 'base64'), 'rappels')!.toString()) as string[]; }
    catch { this.key = newKey(); s.papers = undefined; this.box = (await this.guard.close(this.key.toString('base64'))).toString('base64'); this.bells = []; }
    try { if (s.papers) this.papers = JSON.parse(unseal(this.key, Buffer.from(s.papers, 'base64'), 'places')!.toString()) as Paper[]; } catch { /* le code sera demandé tout de suite */ }
    return this;
  }
  write(o: Settings, bells: string[], papers: Paper[]): void {
    this.papers = papers; this.pins = papers.length > 0;
    this.face = Object.fromEntries(KEPT.map((k) => [k, o[k]])); this.bells = bells; this.save();
  }
  /** Ces rappels ont sonné, sans leur texte. Ils sonneront à nouveau, en entier, une fois le code donné. */
  rang(now: string): string[] { const due = this.bells.filter((b) => b <= now); if (due.length) { this.bells = this.bells.filter((b) => b > now); this.save(); } return due; }
  private save(): void {
    if (!this.key) return;
    const same = JSON.stringify([this.face, this.pins, this.bells, this.papers]); if (same === this.last) return;
    writeSure(this.file, Buffer.from(JSON.stringify({ face: this.face, pins: this.pins, key: this.box, bells: seal(this.key, Buffer.from(JSON.stringify(this.bells)), 'rappels').toString('base64'), papers: seal(this.key, Buffer.from(JSON.stringify(this.papers)), 'places').toString('base64') }))); this.last = same;
  }
  clear(): void { fs.rmSync(this.file, { force: true }); this.last = ''; }
}
