/** Sécurité : le code demandé à l'ouverture de l'application, le mot de passe du compte et la double authentification. */
import { words } from '../langues/mots';
import type { SupabaseClient } from '@supabase/supabase-js';
import { explain, MAIL_CODE, PASSWORD_MIN, type CloudReply } from './cloud';

// ---------------------------------------------------------------- à l'ouverture

export type LockKind = 'pin' | 'mot';
/** Ce que l'écran sait du verrou : jamais le code, ni son empreinte. */
export interface LockStatus {
  /** Null : rien n'est demandé à l'ouverture. */
  kind: LockKind | null;
  /** Cette fenêtre attend le code. Elle n'a alors reçu aucune donnée. */
  shut: boolean;
  /** Les données de ce PC sont chiffrées avec ce code. */
  sealed: boolean;
  /** Code choisi avant le chiffrement, et qui vient d'être donné : proposer de chiffrer les données. */
  offer: boolean;
  /** Secondes à attendre avant un nouvel essai. */
  wait: number;
}
export const NO_LOCK: LockStatus = { kind: null, shut: false, sealed: false, offer: false, wait: 0 };
export type LockReply = { ok: true; /** Code de secours, montré une seule fois, puis à retaper. */ rescue?: string; /** Le code de secours est bon : il faut maintenant choisir un nouveau code. */ renew?: boolean } | { ok: false; problem: string; wait: number; /** Windows ne sait plus ouvrir la clé : seul le code de secours peut servir. */ lost?: boolean };
export const LOCK_NAME: Record<LockKind, string> = { pin: 'code PIN', mot: 'mot de passe' };
export const PIN_MIN = 4, PIN_MAX = 12, WORD_MIN = 6, WORD_MAX = 72;
/** Ce qui ne va pas dans un code choisi, ou rien. */
export function lockProblem(kind: LockKind, code: string): string {
  if (kind === 'pin') return !/^\d*$/.test(code) ? 'Le code PIN contient seulement des chiffres.' : code.length < PIN_MIN || code.length > PIN_MAX ? `Choisissez un code de ${PIN_MIN} à ${PIN_MAX} chiffres.` : '';
  return code.length < WORD_MIN || code.length > WORD_MAX ? `Choisissez un mot de passe d’au moins ${WORD_MIN} caractères.` : '';
}
/** Secondes d'attente après des essais ratés à la suite : les quatre premiers sont libres. */
export const pause = (fails: number): number => (fails < 5 ? 0 : fails === 5 ? 30 : fails === 6 ? 60 : fails === 7 ? 300 : 900);
/** « 30 secondes », « 5 minutes » */
export const waitText = (s: number): string => (s < 60 ? `${s} ${words().second[s > 1 ? 1 : 0]}` : `${Math.ceil(s / 60)} ${words().minute[s > 60 ? 1 : 0]}`);
/** Sans 0, O, 1, I ni L : ce code se recopie à la main. */
const SIGNS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
/** Code de secours : quatre groupes de quatre signes. « bytes » : au moins seize octets tirés au sort. */
export const rescueCode = (bytes: Uint8Array): string => [...bytes.slice(0, 16)].map((b) => SIGNS[b % SIGNS.length]).join('').match(/.{4}/g)!.join('-');
/** Majuscules, espaces et tirets ne comptent pas à la saisie. */
export const cleanRescue = (typed: string): string => typed.toUpperCase().replace(/[^A-Z0-9]/g, '');

// ---------------------------------------------------------------- compte

/** Rend « code » quand le mot de passe est bon et que le compte demande en plus le code du téléphone. */
export type SignReply = CloudReply | { ok: false; code: true; problem: string };
/** Ce qu'il faut montrer pour relier l'application d'authentification : le QR code, et la clé à taper ou à garder. */
export type TwoStepStart = { ok: true; factor: string; qr: string; secret: string } | { ok: false; problem: string };
/** Six chiffres, avec ou sans espace. */
export const cleanCode = (typed: string, size = 6): string => typed.replace(/\D/g, '').slice(0, size);
const NAME = 'Todo Mana';

type Fault = { name?: string; code?: string; status?: number };
const why = (e: Fault): string => explain(e.name === 'AuthRetryableFetchError' ? 'reseau' : e.code);
const fail = (e: Fault): { ok: false; problem: string } => ({ ok: false, problem: why(e) });
const phone = (c: SupabaseClient) => c.auth.mfa.listFactors().then(({ data }) => data?.totp[0]?.id ?? null);

/** Vrai si cette session n'a donné que le mot de passe d'un compte qui demande aussi le code du téléphone. Lu dans la session, sans Internet. */
export async function needsCode(c: SupabaseClient): Promise<boolean> {
  const { data } = await c.auth.mfa.getAuthenticatorAssuranceLevel();
  return data?.nextLevel === 'aal2' && data.currentLevel !== 'aal2';
}
/** Le code du téléphone, après le mot de passe. */
export async function giveCode(c: SupabaseClient, typed: string): Promise<CloudReply> {
  const code = cleanCode(typed), factorId = await phone(c);
  if (code.length < 6) return { ok: false, problem: explain('code_forme') };
  if (!factorId) return { ok: false, problem: explain('reseau') };
  const { error } = await c.auth.mfa.challengeAndVerify({ factorId, code });
  return error ? fail(error) : { ok: true };
}
export const tooShort = (word: string) => (word.length < PASSWORD_MIN ? { ok: false as const, problem: `Choisissez un mot de passe d’au moins ${PASSWORD_MIN} caractères.` } : null);
/** Le code reçu par e-mail ouvre une session à part, « c », que l'appareil ne garde pas : un nouveau mot de passe refusé se corrige sans redemander de code. */
export async function mailCode(c: SupabaseClient, email: string, typed: string): Promise<CloudReply> {
  const token = typed.replace(/\D/g, '');
  if (token.length !== MAIL_CODE) return { ok: false, problem: explain('otp_expired') };
  const { error } = await c.auth.verifyOtp({ email, token, type: 'recovery' });
  return error ? fail(error) : { ok: true };
}
/** Le nouveau mot de passe, dans la session ouverte par « mailCode ». Le serveur ferme les autres appareils. */
export async function renewPassword(c: SupabaseClient, next: string): Promise<CloudReply> {
  const { error } = await c.auth.updateUser({ password: next });
  // Le même qu'avant : la personne s'en est souvenue, elle peut se connecter.
  return error && error.code !== 'same_password' ? fail(error) : { ok: true };
}
/** Supprime le compte tout de suite. « probe » : un client neuf ; le serveur n'accepte qu'une connexion qui vient de redonner le mot de passe, et le code du téléphone s'il y en a un. */
export async function deleteAccount(probe: SupabaseClient, email: string, password: string, code: string): Promise<CloudReply> {
  const { error } = await probe.auth.signInWithPassword({ email, password });
  if (error) return { ok: false, problem: error.code === 'invalid_credentials' ? explain('mot_de_passe') : why(error) };
  const close = () => probe.auth.signOut({ scope: 'local' }).catch(() => {});
  if (await needsCode(probe)) { const r = await giveCode(probe, code); if (!r.ok) { await close(); return r; } }
  const { data, error: refused } = await probe.rpc('account_delete'), x = data as { done?: true; error?: string } | null;
  if (!refused && x?.done) return { ok: true };
  await close();
  return { ok: false, problem: explain(refused ? (refused.code ? '' : 'reseau') : x?.error) };
}
/** Change le mot de passe du compte. L'ancien se vérifie à part, avec « fresh » : la session en cours n'est pas touchée. Le serveur ferme les autres appareils. */
export async function changePassword(c: SupabaseClient, fresh: () => SupabaseClient, email: string, old: string, next: string): Promise<CloudReply> {
  const short = tooShort(next); if (short) return short;
  if (next === old) return { ok: false, problem: explain('same_password') };
  const probe = fresh(), check = await probe.auth.signInWithPassword({ email, password: old });
  if (check.error) return { ok: false, problem: check.error.code === 'invalid_credentials' ? explain('mot_de_passe') : why(check.error) };
  await probe.auth.signOut({ scope: 'local' }).catch(() => {});
  const { error } = await c.auth.updateUser({ password: next, current_password: old });
  return error ? fail(error) : { ok: true };
}
/** Code de secours de la double authentification : le serveur le tire au sort, n'en garde que l'empreinte et le rend une seule fois. */
export type RescueReply = { ok: true; rescue: string } | { ok: false; problem: string };
/** Un nouveau code de secours, à la place de l'ancien. « typed » : le code du téléphone, ou null juste après l'activation, qui vient de le vérifier. */
export async function twoStepRescue(c: SupabaseClient, typed: string | null): Promise<RescueReply> {
  if (typed !== null) { const r = await giveCode(c, typed); if (!r.ok) return r as { ok: false; problem: string }; }
  const { data, error } = await c.rpc('two_step_rescue');
  return error ? { ok: false, problem: explain(error.code ? error.message : 'reseau') } : { ok: true, rescue: String(data) };
}
/** Téléphone perdu : avec le mot de passe déjà donné, ce code retire la double authentification et ferme les autres sessions. Il ne sert qu'une fois. */
export async function useRescue(c: SupabaseClient, typed: string): Promise<CloudReply> {
  if (cleanRescue(typed).length !== 16) return { ok: false, problem: explain('secours_forme') };
  const { data, error } = await c.rpc('two_step_rescue_use', { p_code: typed });
  if (error || data) return { ok: false, problem: explain(error ? (error.code ? error.message : 'reseau') : String(data)) };
  const { error: e } = await c.auth.refreshSession(); // la session oublie le téléphone retiré
  return e ? fail(e) : { ok: true };
}
/** Première étape : le serveur prépare une clé. Rien n'est actif tant que « twoStepConfirm » n'a pas reçu un premier code. */
export async function twoStepStart(c: SupabaseClient): Promise<TwoStepStart> {
  const { data: have, error: e } = await c.auth.mfa.listFactors();
  if (e) return fail(e);
  // Une mise en place abandonnée laisse une clé en attente, qui gênerait la suivante.
  for (const f of have.all) if (f.status === 'unverified') await c.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await c.auth.mfa.enroll({ factorType: 'totp', friendlyName: NAME, issuer: NAME });
  return error ? fail(error) : { ok: true, factor: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}
export async function twoStepConfirm(c: SupabaseClient, factorId: string, typed: string): Promise<CloudReply> {
  const code = cleanCode(typed);
  if (code.length < 6) return { ok: false, problem: explain('code_forme') };
  const { error } = await c.auth.mfa.challengeAndVerify({ factorId, code });
  return error ? fail(error) : { ok: true };
}
/** Un code est redemandé : quelqu'un qui trouve l'ordinateur ouvert ne peut pas retirer la protection. */
export async function twoStepOff(c: SupabaseClient, typed: string): Promise<CloudReply> {
  const factorId = await phone(c);
  if (!factorId) return { ok: false, problem: explain('reseau') };
  const r = await twoStepConfirm(c, factorId, typed);
  if (!r.ok) return r;
  const { error } = await c.auth.mfa.unenroll({ factorId });
  if (error) return fail(error);
  await c.auth.refreshSession(); // la session oublie le téléphone retiré
  return { ok: true };
}
/** La double authentification est-elle active ? Null si on ne le sait pas. */
export async function twoStepOn(c: SupabaseClient): Promise<boolean | null> {
  const { data } = await c.auth.getSession(), list = data.session?.user.factors;
  return data.session ? !!list?.some((f) => f.status === 'verified') : null;
}
