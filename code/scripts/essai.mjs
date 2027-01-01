/**
 * Ce qui appartient à nos versions d'essai : le serveur d'essai et le dépôt de leurs mises à jour, dans « prive/essai.json ». Ce fichier n'est pas dans le code publié :
 * l'application fabriquée sans lui marche entièrement sur l'appareil, sans compte ni sauvegarde en ligne. Pour essayer avec votre propre serveur, créez-le :
 *   { "cloud": { "url": "https://….supabase.co", "key": "sb_publishable_…", "powersync": "https://….powersync.journeyapps.com" }, "depot": "compte/depot-prive", "branches": "main" }
 */
import fs from 'node:fs';
const FILE = new URL('../prive/essai.json', import.meta.url), EMPTY = { url: '', key: '', powersync: '' };
export const ESSAI = { cloud: EMPTY, depot: '', ...(fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {}) };
/** Un serveur qui n'existe pas, à une adresse que la page a le droit d'appeler : les essais des écrans du téléphone jouent ses réponses. */
const FAUX = { url: 'https://imitation.supabase.co', key: 'sb_publishable_imitation', powersync: 'https://imitation.powersync.journeyapps.com' };
/** Ce que la fabrication remplace dans le code. Une version publique ne reçoit rien du serveur d'essai. « imite » : pour les essais, quand « prive/essai.json » manque. */
export const canal = (publique, imite = false) => ({ __ESSAI__: String(!publique), __CLOUD_ESSAI__: JSON.stringify(publique ? EMPTY : ESSAI.cloud.url || !imite ? ESSAI.cloud : FAUX) });
