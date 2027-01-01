/**
 * La version publique d'Android se met à jour depuis GitHub, au même endroit que celle de Windows : chaque version y est une « Release » marquée « android-v0.5 », avec un seul fichier, Todo-Mana.apk.
 * Elles sont publiées comme « pre-release » : Windows et le site lisent la dernière « Release » ordinaire, qui reste donc la leur.
 */
import { fr, langOf, locale, type Lang } from '../langues/langue';
import { compareVersions, isPublic, isVersion, newerThan, type Version } from './versions';

export const APK = fr('Todo-Mana.apk'), tagOf = (version: string): string => `android-v${version}`;
export interface AndroidRelease { version: string; url: string; /** Version d'essai : la branche où elle est déposée, à la place de l'adresse. */ ref?: number; size: number; sha256: string; /** Toutes les versions que la personne n'a pas encore. */ notes: Version[] }

/** Les lignes d'une langue dans le texte d'une « Release » : « **Français** : », « **English**: », « **Español**: », chacun suivi de ses tirets. */
export function releaseItems(body: string, l: Lang): string[] {
  const title = { fr: 'Français', en: 'English', es: 'Español' }[l], parts = body.split(/^(?=\*\*(?:Français|English|Español)\*\*)/m), mine = parts.find((p) => p.startsWith(`**${title}**`)) ?? (parts.length > 1 ? '' : body);
  return [...mine.matchAll(/^[-*] (.+?)\s*$/gm)].map((m) => m[1]!.replace(/\*\*/g, '')).slice(0, 40);
}
/** La plus récente des versions publiées après « installed ». Une version sans fichier complet, ou sans empreinte, est ignorée. */
export function newestAndroid(list: unknown, installed: string): AndroidRelease | null {
  if (!Array.isArray(list)) return null;
  const l = langOf(locale()) ?? 'fr', all = list.flatMap((r: { tag_name?: unknown; draft?: unknown; body?: unknown; published_at?: unknown; assets?: unknown }) => {
    const version = typeof r?.tag_name === 'string' && r.tag_name.startsWith('android-v') ? r.tag_name.slice(9) : ''; if (r?.draft || !isPublic(version) || compareVersions(version, installed) <= 0 || !Array.isArray(r.assets)) return [];
    const a = r.assets.find((x: { name?: unknown }) => x?.name === APK) as { browser_download_url?: unknown; size?: unknown; digest?: unknown } | undefined, sha256 = /^sha256:([0-9a-f]{64})$/.exec(String(a?.digest))?.[1];
    if (!a || !sha256 || typeof a.size !== 'number' || a.browser_download_url !== `https://github.com/KasupNC/todo-mana-download/releases/download/${r.tag_name as string}/${APK}`) return [];
    const items = releaseItems(typeof r.body === 'string' ? r.body : '', l);
    return [{ version, url: a.browser_download_url as string, size: a.size, sha256, note: { version, date: String(r.published_at ?? '').slice(0, 10), parts: items.length ? [{ title: '', items }] : [] } }];
  }).sort((a, b) => compareVersions(b.version, a.version));
  const top = all[0]; return top ? { version: top.version, url: top.url, size: top.size, sha256: top.sha256, notes: all.map((x) => x.note).filter((n) => n.parts.length) } : null;
}

// ---------------------------------------------------------------- versions d'essai (2027-01-01 : « directement depuis l'application »)

/**
 * Une version d'essai est un simple fichier dans un dépôt privé, décrit par essai.json (scripts/depot-essai.mjs). Comme sur Windows, la personne crée une clé GitHub limitée à ce dépôt.
 * « code » : le numéro qu'Android compare, différent à chaque fichier fabriqué.
 */
export interface TrialFile { version: string; code: number; size: number; sha256: string; notes: Record<Lang, Version[]> }
/** Page de création de la clé, déjà remplie. GitHub ne permet pas de choisir le dépôt d'avance, et refuse deux clés du même nom : celle de Windows s'appelle autrement. */
export function androidKeyPage(place: string): string {
  const [owner = '', repo = ''] = place.split('/');
  return `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({ name: fr('Todo Mana Android, mises à jour'), description: fr(`Lecture seule de ${repo}`), target_name: owner, expires_in: '366', contents: 'read' })}`;
}
const text = (v: unknown): v is string => typeof v === 'string' && v.length < 5000, whole = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;
const isNote = (v: unknown): v is Version => { const n = v as Version | null; return !!n && text(n.version) && isVersion(n.version) && text(n.date) && Array.isArray(n.parts) && n.parts.every((p) => text(p?.title) && Array.isArray(p.items) && p.items.every(text)); };
/** La plus récente des versions d'essai déposées, si elle est plus récente que celle-ci. « installed », « code » : le numéro et le fichier installés. */
export function newestTrial(list: unknown, installed: string, code: number): AndroidRelease | null {
  if (!Array.isArray(list)) return null;
  const top = list.filter((x: { ref?: unknown; file?: Partial<TrialFile> } | null) => Number.isSafeInteger(x?.ref) && text(x?.file?.version) && isVersion(x.file.version) && whole(x.file.code) && x.file.code > code && whole(x.file.size) && /^[0-9a-f]{64}$/.test(String(x.file.sha256))).sort((a: { file: TrialFile }, b: { file: TrialFile }) => b.file.code - a.file.code)[0] as { ref: number; file: TrialFile } | undefined;
  if (!top) return null;
  const notes: unknown = top.file.notes?.[langOf(locale()) ?? 'fr'];
  return { version: top.file.version, url: '', ref: top.ref, size: top.file.size, sha256: top.file.sha256, notes: newerThan(Array.isArray(notes) ? notes.filter(isNote) : [], installed) };
}
