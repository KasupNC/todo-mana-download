/** Ce que partagent la réception des messages et le Support technique. */
import { hmac, secretKey } from './outils.ts';

export const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** L'adresse Internet de l'appareil. Cloudflare, devant Supabase, écrit lui-même « cf-connecting-ip » ; le début de « x-forwarded-for » peut venir de l'appelant. Un même accès en IPv6 a des milliards d'adresses : seule la partie du réseau compte. */
export function addressOf(h: Headers): string {
  const ip = (h.get('cf-connecting-ip') ?? (h.get('x-forwarded-for') ?? '').split(',')[0]!).trim().toLowerCase();
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.split('::') as [string, string?], a = head ? head.split(':') : [], b = tail ? tail.split(':') : [];
  return [...a, ...(tail === undefined ? [] : Array<string>(Math.max(0, 8 - a.length - b.length)).fill('0')), ...b].slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':');
}
/** Elle n'est pas gardée : seulement une empreinte, qui change chaque jour, pour limiter les envois en masse. */
export const senderOf = async (req: Request): Promise<string> => (await hmac(secretKey(), new Date().toISOString().slice(0, 10) + addressOf(req.headers))).slice(0, 24);

export interface Message { kind: string; part: string; device: string; importance: string; message: string; email: string; version: string }
export const messageOf = (b: Record<string, unknown>): Message => ({ kind: text(b.kind, 40), part: text(b.part, 80), device: text(b.device, 40), importance: text(b.importance, 40), message: text(b.message, 4000), email: text(b.email, 254), version: text(b.version, 40) });

/** Prévient l'équipe par Resend. Sans clé, le message reste simplement dans la liste. */
export async function email(r: Message): Promise<boolean> {
  const key = Deno.env.get('RESEND_API_KEY'), to = Deno.env.get('FEEDBACK_EMAIL');
  if (!key || !to) return false;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: 'Todo Mana <onboarding@resend.dev>', to: [to], subject: `Todo Mana, ${r.kind} : ${r.message.replace(/\s+/g, ' ').slice(0, 60)}`, ...(/^\S+@\S+\.\S+$/.test(r.email) ? { reply_to: r.email } : {}), text: `${r.message}\n\nPartie : ${r.part}\nAppareil : ${r.device}\n${r.importance ? `Importance : ${r.importance}\n` : ''}Version : ${r.version}\nRéponse souhaitée : ${r.email || 'non'}` }),
    });
    if (!res.ok) console.error('Resend', res.status, await res.text());
    return res.ok;
  } catch (e) { console.error(e); return false; }
}
