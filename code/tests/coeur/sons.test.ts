import { describe, expect, it } from 'vitest';
import { applyOps, emptyState, type Op } from '../../src/coeur/schema';
import { readBackup, restoreOps, writeBackup } from '../../src/coeur/formats';
import { ownSound, ownSounds, SOUNDS, soundOf, soundType } from '../../src/coeur/sons';
import { quietIn } from '../../src/windows/toast';

const file = (id: string, kind = 'sound', place = ''): Op => ({ table: 'files', id, set: { kind, name: id + '.mp3', mime: 'audio/mpeg', size: 3, place, position: 1 } });
describe('son des rappels', () => {
  it('un son inconnu ou supprimé laisse la place au son habituel', () => {
    const s = applyOps(emptyState(), [file('a'), file('b', 'image')]);
    expect(['rien', 'alarme3', 'fichier:a'].map((x) => soundOf(s, x))).toEqual(['rien', 'alarme3', 'fichier:a']);
    expect(['', 'x', 'fichier:b', 'fichier:z'].map((x) => soundOf(s, x))).toEqual(['defaut', 'defaut', 'defaut', 'defaut']);
    expect(ownSounds(s).map((f) => f.id)).toEqual(['a']); expect(ownSound(s, 'alarme1')).toBeNull();
  });
  it('seulement des sons que Windows accepte dans une notification', () => {
    expect(new Set(SOUNDS.map((s) => s.id)).size).toBe(24);
    for (const s of SOUNDS) expect(s.event).toMatch(/^Notification\.(Default|IM|Mail|Reminder|Looping\.(Alarm|Call)([2-9]|10)?)$/);
    expect(SOUNDS.find((s) => s.id === 'alarme1')).toMatchObject({ event: 'Notification.Looping.Alarm', file: 'Alarm01.wav' }); expect(new Set(SOUNDS.map((s) => s.name)).size).toBe(24); expect(SOUNDS.every((s) => s.name && !/\d/.test(s.name))).toBe(true); expect(SOUNDS.at(-1)).toMatchObject({ event: 'Notification.Looping.Call10', file: 'Ring10.wav' });
  });
  it('MP3 et WAV reconnus à leur contenu', () => {
    const b = (t: string) => new TextEncoder().encode(t);
    expect(soundType(b('RIFF1234WAVEfmt '))).toBe('audio/wav'); expect(soundType(b('ID3xx'))).toBe('audio/mpeg'); expect(soundType(Uint8Array.of(0xff, 0xfb, 0x90, 0))).toBe('audio/mpeg');
    expect([b('RIFF1234AVI '), b('MZ'), new Uint8Array(), Uint8Array.of(0xff, 0xf1), Uint8Array.of(0xff, 0xfe)].map(soundType)).toEqual(['', '', '', '', '']);
  });
  it('part avec une sauvegarde complète, et revient sur ce PC', () => {
    const s = applyOps(emptyState(), [file('a', 'sound', 'autre')]), b = readBackup('todomana', writeBackup(s, 'todomana', { a: Uint8Array.of(1, 2, 3) }));
    expect(applyOps(emptyState(), restoreOps(emptyState(), b, 'add', 'ici')).files.a).toMatchObject({ kind: 'sound', place: 'ici', size: 3 });
  });
});
describe('mode « Ne pas déranger »', () => {
  const blob = (profile: string, at: number) => { const n = Buffer.from('Microsoft.QuietHoursProfile.' + profile, 'utf16le'), h = Buffer.alloc(29); h[8] = 0x2a; h[9] = 0x06; for (let i = 0; i < 5; i++) h[10 + i] = Math.floor(at / 128 ** i) % 128 | (i < 4 ? 0x80 : 0); return Buffer.concat([h, n, Buffer.alloc(9)]); };
  it('le réglage le plus récent décide, et le doute laisse sonner', () => {
    expect(quietIn([blob('PriorityOnly', 1.8e9)])).toBe(true); expect(quietIn([blob('AlarmsOnly', 1.8e9)])).toBe(true); expect(quietIn([blob('Unrestricted', 1.8e9)])).toBe(false);
    expect(quietIn([blob('PriorityOnly', 1.7e9), blob('Unrestricted', 1.8e9)])).toBe(false); expect(quietIn([blob('Unrestricted', 1.7e9), blob('PriorityOnly', 1.8e9)])).toBe(true);
    expect(quietIn([])).toBe(false); expect(quietIn([Buffer.from('autre chose')])).toBe(false);
  });
});
