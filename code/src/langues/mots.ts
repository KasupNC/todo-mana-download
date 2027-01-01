/**
 * Les mots qui se combinent (jours, mois, durées, répétition, colonnes du tableau CSV), dans chaque langue. Un tableau écrit dans une langue se relit dans une autre :
 * tout est donc ici, et non dans les catalogues. « read » : comment relire une phrase de répétition, sans accents ni majuscules.
 */
import { lang, type Lang } from './langue.ts';

type Unit = 'jour' | 'semaine' | 'mois' | 'an';
export interface Words {
  week: string[]; short: string[]; letters: string[]; months: string[]; nth: [number, string][];
  repeats: Record<string, string>; units: Record<Unit, [one: string, many: string]>; times: string; and: string;
  first: string; date: (d: number, m: string, y: number) => string;
  onNth: (nth: string, day: string) => string; onDay: (d: number) => string; onDate: (d: number, m: string) => string;
  left: (n: number) => string; until: (date: string) => string; after: (n: number, unit: string) => string; every: (n: number, unit: string, u: Unit) => string; each: string; the: string; daily: string;
  read: { last: RegExp; left: RegExp; until: RegExp; order: [d: number, m: number, y: number]; after: RegExp; every: RegExp; nth: RegExp; the: RegExp; and: RegExp; each: RegExp; daily: string };
  minute: [string, string]; second: [string, string]; hour: [string, string]; /** « 1 heure 30 » */ half: (m: string) => string; pace: (what: string) => string;
  head: string[]; yes: string; no: string; levels: string[]; tasks: string;
  /** Un jour, en une lettre : « 1 j ». */ d: string; dayMonth: (d: number, m: string) => string; /** Du premier au dernier jour d'une semaine : jour, mois, année. */ week7: (a: [number, string, number], b: [number, string, number]) => string;
}
const th = (n: number) => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');

export const WORDS: Record<Lang, Words> = {
  fr: {
    week: ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'], short: ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'], letters: ['L', 'M', 'M', 'J', 'V', 'S', 'D'],
    months: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'], nth: [[1, 'premier'], [2, 'deuxième'], [3, 'troisième'], [4, 'quatrième'], [-1, 'dernier']],
    repeats: { jour: 'Chaque jour', ouvres: 'Du lundi au vendredi', semaine: 'Chaque semaine', mois: 'Chaque mois', an: 'Chaque année' }, units: { jour: ['jour', 'jours'], semaine: ['semaine', 'semaines'], mois: ['mois', 'mois'], an: ['an', 'ans'] }, times: 'fois', and: ' et ',
    first: '1er', date: (d, m, y) => `${d === 1 ? '1er' : d} ${m} ${y}`,
    onNth: (n, d) => `, le ${n} ${d}`, onDay: (d) => `, le ${d === 1 ? '1er' : d}`, onDate: (d, m) => `, le ${d === 1 ? '1er' : d} ${m}`,
    left: (n) => (n === 1 ? ', une dernière fois' : `, encore ${n} fois`), until: (d) => `, jusqu’au ${d}`, after: (n, u) => `${n} ${u} après l’avoir terminée`, every: (n, w, u) => `${u === 'semaine' ? 'Toutes' : 'Tous'} les ${n} ${w}`, each: 'Chaque ', the: 'le ', daily: 'tous les jours',
    read: { last: /, une derniere fois$/, left: /, encore (\d+) fois$/, until: /, jusqu'au (\d+)(?:er)? ([a-z]+) (\d{4})$/, order: [1, 2, 3], after: /^(\d+) ([a-z]+) apres l'avoir terminee$/, every: /^(?:tou(?:te)?s les (\d+) (jours|semaines|mois|ans)|chaque mois)(?:, (.+))?$/, nth: /^le ([a-z]+) ([a-z]+)$/, the: /^le /, and: /, | et /, each: /^chaque /, daily: 'tous les jours' },
    minute: ['minute', 'minutes'], second: ['seconde', 'secondes'], hour: ['heure', 'heures'], half: (m) => ' ' + m, pace: (w) => `toutes les ${w}`,
    head: ['Liste', 'Tâche', 'Terminée', 'Importante', 'Ma journée', 'Échéance', 'Rappel', 'Répétition', 'Étapes', 'Note', 'Criticité', 'Catégories', 'Début', 'Fin'], yes: 'oui', no: 'non', levels: ['haute', 'moyenne', 'basse'], tasks: 'Tâches',
    d: 'j', dayMonth: (d, m) => `${d === 1 ? '1er' : d} ${m}`, week7: ([d, m, y], [d2, m2, y2]) => `${d === 1 ? '1er' : d}${m === m2 ? '' : ' ' + m}${y === y2 ? '' : ' ' + y} au ${d2 === 1 ? '1er' : d2} ${m2} ${y2}`,
  },
  en: {
    week: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], short: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], letters: ['M', 'T', 'W', 'T', 'F', 'S', 'S'],
    months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], nth: [[1, 'first'], [2, 'second'], [3, 'third'], [4, 'fourth'], [-1, 'last']],
    repeats: { jour: 'Every day', ouvres: 'Monday to Friday', semaine: 'Every week', mois: 'Every month', an: 'Every year' }, units: { jour: ['day', 'days'], semaine: ['week', 'weeks'], mois: ['month', 'months'], an: ['year', 'years'] }, times: 'times', and: ' and ',
    first: '1', date: (d, m, y) => `${m} ${d}, ${y}`,
    onNth: (n, d) => `, on the ${n} ${d}`, onDay: (d) => `, on the ${th(d)}`, onDate: (d, m) => `, on ${m} ${d}`,
    left: (n) => (n === 1 ? ', one last time' : `, ${n} more times`), until: (d) => `, until ${d}`, after: (n, u) => `${n} ${u} after completing it`, every: (n, w) => `Every ${n} ${w}`, each: 'Every ', the: 'on ', daily: 'every day',
    read: { last: /, one last time$/, left: /, (\d+) more times$/, until: /, until ([a-z]+) (\d+), (\d{4})$/, order: [2, 1, 3], after: /^(\d+) ([a-z]+) after completing it$/, every: /^(?:every (\d+) (days|weeks|months|years)|every month)(?:, (.+))?$/, nth: /^on the ([a-z]+) ([a-z]+)$/, the: /^on /, and: /, | and /, each: /^every /, daily: 'every day' },
    minute: ['minute', 'minutes'], second: ['second', 'seconds'], hour: ['hour', 'hours'], half: (m) => ` ${Number(m)} min`, pace: (w) => `every ${w}`,
    head: ['List', 'Task', 'Completed', 'Important', 'My Day', 'Due date', 'Reminder', 'Repeat', 'Steps', 'Note', 'Priority', 'Categories', 'Start', 'End'], yes: 'yes', no: 'no', levels: ['high', 'medium', 'low'], tasks: 'Tasks',
    d: 'd', dayMonth: (d, m) => `${m} ${d}`, week7: ([d, m, y], [d2, m2, y2]) => `${m} ${d}${y === y2 ? '' : ', ' + y} – ${m === m2 ? '' : m2 + ' '}${d2}, ${y2}`,
  },
  es: {
    week: ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'], short: ['lun.', 'mar.', 'mié.', 'jue.', 'vie.', 'sáb.', 'dom.'], letters: ['L', 'M', 'X', 'J', 'V', 'S', 'D'],
    months: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'], nth: [[1, 'primer'], [2, 'segundo'], [3, 'tercer'], [4, 'cuarto'], [-1, 'último']],
    repeats: { jour: 'Cada día', ouvres: 'De lunes a viernes', semaine: 'Cada semana', mois: 'Cada mes', an: 'Cada año' }, units: { jour: ['día', 'días'], semaine: ['semana', 'semanas'], mois: ['mes', 'meses'], an: ['año', 'años'] }, times: 'veces', and: ' y ',
    first: '1', date: (d, m, y) => `${d} de ${m} de ${y}`,
    onNth: (n, d) => `, el ${n} ${d}`, onDay: (d) => `, el día ${d}`, onDate: (d, m) => `, el ${d} de ${m}`,
    left: (n) => (n === 1 ? ', una última vez' : `, ${n} veces más`), until: (d) => `, hasta el ${d}`, after: (n, u) => `${n} ${u} después de completarla`, every: (n, w) => `Cada ${n} ${w}`, each: 'Cada ', the: 'el ', daily: 'todos los días',
    read: { last: /, una ultima vez$/, left: /, (\d+) veces mas$/, until: /, hasta el (\d+) de ([a-z]+) de (\d{4})$/, order: [1, 2, 3], after: /^(\d+) ([a-z]+) despues de completarla$/, every: /^(?:cada (\d+) (dias|semanas|meses|anos)|cada mes)(?:, (.+))?$/, nth: /^el ([a-z]+) ([a-z]+)$/, the: /^el /, and: /, | y /, each: /^cada /, daily: 'todos los dias' },
    minute: ['minuto', 'minutos'], second: ['segundo', 'segundos'], hour: ['hora', 'horas'], half: (m) => ` ${Number(m)} min`, pace: (w) => `cada ${w}`,
    head: ['Lista', 'Tarea', 'Completada', 'Importante', 'Mi día', 'Fecha límite', 'Recordatorio', 'Repetición', 'Pasos', 'Nota', 'Prioridad', 'Categorías', 'Inicio', 'Fin'], yes: 'sí', no: 'no', levels: ['alta', 'media', 'baja'], tasks: 'Tareas',
    d: 'd', dayMonth: (d, m) => `${d} de ${m}`, week7: ([d, m, y], [d2, m2, y2]) => `${d}${m === m2 ? '' : ' de ' + m}${y === y2 ? '' : ' de ' + y} al ${d2} de ${m2} de ${y2}`,
  },
};
export const words = (l: Lang = lang()): Words => WORDS[l];
/** Toutes les langues, celle de l'application d'abord. */
export const everyLang = (): Lang[] => [lang(), ...(['fr', 'en', 'es'] as const).filter((l) => l !== lang())];
