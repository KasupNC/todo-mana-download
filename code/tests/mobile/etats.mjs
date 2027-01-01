/** Les états du compte, avec des dates fictives. « NOW » : mercredi 3 février 2027, 10:20 à Nouméa. */
export const NOW = '2027-02-03T10:20:00+11:00';
const MO = 1048576, now = '2027-02-02T23:20:00Z', mail = { email: 'camille@exemple.fr', twoStep: false };
const ici = { id: 'ici', name: 'Téléphone de Camille', system: 'android', version: '0.5', last: '2027-02-03T09:12', here: true }, pc = { id: 'pc', name: 'PC du bureau', system: 'windows', version: '0.5', last: '2027-02-03T08:40', here: false };
const place = (x) => ({ files: 0, text: 400_000, total: 5 * MO, text_total: 5 * MO, ...x });
const ok = { sync: 'ok', last: '2027-02-03T09:12', maxDevices: 3, devices: [ici, pc], space: place(), online: { data: true, files: false }, access: { active: true, now } };
const service = (x) => ({ signup: true, data: true, files: true, paused: false, space: 5 * MO, file_max: MO, devices: 3, ...x });
export const E = {
  attente: { service: null }, ferme: { service: service({ signup: false, data: false, files: false }) }, sansFichiersEnLigne: { service: service({ files: false }) }, libre: {},
  expire: { problem: 'Votre session a expiré. Reconnectez-vous pour reprendre la synchronisation.' },
  // Le compte vient d'être créé : rien n'est activé.
  compte: { ...mail, access: { active: false, now }, online: { data: false, files: false } },
  premiere: { ...mail, ...ok, sync: 'first', last: '', devices: [ici], space: place({ text: 0 }) },
  seul: { ...mail, ...ok, devices: [ici] }, donnees: { ...mail, ...ok },
  tout: { ...mail, ...ok, online: { data: true, files: true }, space: place({ files: 2 * MO }) },
  rempli: { ...mail, ...ok, online: { data: true, files: true }, space: place({ files: 5 * MO }) }, textes: { ...mail, ...ok, space: place({ text: 5 * MO }) },
  eteint: { ...mail, access: { active: false, now, data_until: '2027-03-04T22:30:00Z' }, online: { data: false, files: false }, space: place({ files: MO }) },
  sansFichiers: { ...mail, ...ok, access: { active: true, now, files_until: '2027-03-04T22:30:00Z' }, space: place({ files: MO }) },
  cle: { ...mail, ...ok, online: { data: true, files: true }, access: { active: true, now, license: { tail: 'K7Q2M', ends_at: '2027-12-31T10:00:00Z', space: 50 * MO } }, space: place({ files: 2 * MO, total: 50 * MO }) },
  cleAVie: { ...mail, ...ok, access: { active: true, now, license: { tail: 'K7Q2M', ends_at: null, space: 50 * MO } }, space: place({ total: 50 * MO }) },
  plein: { ...mail, ...ok, sync: 'full', devices: [pc, { ...pc, id: 'p2', name: 'PC portable' }, { ...pc, id: 'p3', name: 'PC du salon' }] },
  panne: { ...mail, ...ok, sync: 'offline' }, arretee: { ...mail, ...ok, sync: 'stopped', problem: 'La synchronisation s’est arrêtée par sécurité.' },
  pause: { ...mail, access: { active: false, paused: true, now }, online: { data: true, files: false }, space: place(), service: service({ paused: true }) },
  suspendu: { ...mail, access: { active: false, suspended: true, now }, online: { data: true, files: false } },
};
/** Personne n'est connecté. À mettre avant un autre état, pour ne rien garder du précédent. */
export const PERSONNE = { email: '', twoStep: null, access: { active: false }, online: null, problem: '', devices: [], space: null, sync: 'off', last: '', service: service() };
