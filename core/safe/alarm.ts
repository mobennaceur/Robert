/**
 * Alerte lancée par une personne. Elle prévient ses proches et lui met les numéros d'urgence sous le doigt.
 * Aucun centre d'appel n'est derrière : l'application le dit, et n'appelle jamais les secours à la place de quelqu'un.
 */
export type Level = 'watch' | 'danger';
export type Closing = 'mistake' | 'safe' | 'duress';
export type Alarm = {
  id: string;
  level: Level;
  at: number;
  /** Proches qui ont vu l'alerte. */
  seen: { name: string; at: number }[];
  /** Levée sous contrainte : l'écran de la personne se referme, ses proches restent alertés. */
  duress: boolean;
};

/** Code d'arrêt : le bon code lève l'alerte. Le même code, dernier chiffre augmenté de un, la lève seulement en apparence. */
export function closing(typed: string, code: string): Closing | null {
  if (typed === code) return 'safe';
  const last = (Number(code.slice(-1)) + 1) % 10;
  return typed === code.slice(0, -1) + last ? 'duress' : null;
}

export type Emergency = { id: 'police' | 'europe' | 'sms' | 'samu'; number: string; what: string };
/** Numéros officiels. Le 114 reçoit les SMS, pour qui ne peut pas parler. */
export const EMERGENCY: Emergency[] = [
  { id: 'police', number: '17', what: 'Police secours' },
  { id: 'europe', number: '112', what: 'Urgences, partout en Europe' },
  { id: 'sms', number: '114', what: 'Par SMS, sans parler' },
  { id: 'samu', number: '15', what: 'Urgence médicale' },
];

export type Situation = {
  name: string;
  role: 'client' | 'driver';
  at: { lat: number; lon: number } | null;
  near: string | null;
  to: string | null;
  car: { model: string; color: string; plate: string } | null;
  driver: string | null;
  /** « [Simulation] » ou « [Essai] » en tête : un message d'essai ne doit inquiéter personne. */
  mark: string;
};
const spot = (s: Situation) =>
  s.at ? `${s.near ? `${s.near}, ` : ''}${s.at.lat.toFixed(5)}, ${s.at.lon.toFixed(5)}` : (s.near ?? 'position inconnue');
const car = (s: Situation) => (s.car ? `${s.car.model} ${s.car.color}, plaque ${s.car.plate}` : '');

/** Texte pour le 114 : où, quoi, dans quelle voiture. Court, sans lien. */
export const forRescue = (s: Situation) =>
  `${s.mark}Je suis ${s.role === 'client' ? 'passager' : 'chauffeur'} d’un VTC et je me sens en danger. Je ne peux pas parler. Position : ${spot(s)}.${s.car ? ` Voiture : ${car(s)}.` : ''}${s.to ? ` Direction : ${s.to}.` : ''}`;
/** Texte pour un proche : la consigne, puis le lien de suivi. */
export const forRelative = (s: Situation, link: string | null) =>
  `${s.mark}${s.name} vous demande de l’aide. Appelez, et sans réponse faites le 17 en donnant ces informations. Position : ${spot(s)}.${s.car ? ` Voiture : ${car(s)}${s.driver ? `, conduite par ${s.driver}` : ''}.` : ''}${link ? ` Suivi : ${link}` : ''}`;
/** Texte d'un simple partage, sans urgence. */
export const forSharing = (s: Situation, link: string | null, clock: string) =>
  `${s.mark}Je suis en route${s.to ? ` vers ${s.to}` : ''}${s.driver ? ` avec ${s.driver}` : ''}${s.car ? `, ${car(s)}` : ''}. Arrivée prévue à ${clock}.${link ? ` Suivez mon trajet : ${link}` : ''}`;

const digits = (phone: string) => phone.replace(/[^\d+]/g, '');
/** Numéro au format international, sans signe, comme WhatsApp le demande. Un numéro français commence par 33. */
export const abroad = (phone: string) => {
  const d = digits(phone).replace(/^\+/, '').replace(/^00/, '');
  return d.startsWith('0') ? `33${d.slice(1)}` : d;
};
/** Ouvre la messagerie avec le texte prêt. C'est la personne qui envoie : aucun message ne part à son insu. */
export const smsLink = (phones: string[], text: string) =>
  `sms:${phones.length > 1 ? `/open?addresses=${phones.map(digits).join(',')}&` : `${digits(phones[0] ?? '')}?&`}body=${encodeURIComponent(text)}`;
export const whatsappLink = (phone: string | null, text: string) =>
  `https://wa.me/${phone ? abroad(phone) : ''}?text=${encodeURIComponent(text)}`;
