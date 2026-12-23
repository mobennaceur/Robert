import { addDays, local } from '../core/domain/time.ts';
import { now } from './platform/session.ts';

/** Mise en forme française des montants, des dates et des distances. */
export const euros = (cents: number, options: { round?: boolean; sign?: boolean } = {}) => {
  const digits = options.round && cents % 100 === 0 ? 0 : 2;
  const text = (Math.abs(cents) / 100).toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const sign = cents < 0 ? '−' : options.sign && cents > 0 ? '+' : '';
  return `${sign}${text}\u00a0€`;
};
const DAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];
const SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
export const DAY_NAMES = DAYS;

export const time = (at: string) => {
  const l = local(at);
  return `${String(l.hour).padStart(2, '0')}:${String(l.minute).padStart(2, '0')}`;
};
export const clock = (minuteOfDay: number) =>
  `${String(Math.floor(minuteOfDay / 60) % 24).padStart(2, '0')}:${String(minuteOfDay % 60).padStart(2, '0')}`;

/** « Aujourd'hui », « Demain » ou « Jeudi 24 décembre ». */
/** Nom court d'un jour pour un bandeau : « Auj. », « Jeu. ». */
export const shortDay = (date: string) => {
  if (date === local(now()).date) return 'Auj.';
  const name = DAYS[local(`${date}T12:00:00Z`).weekday];
  return `${name[0].toUpperCase()}${name.slice(1, 3)}.`;
};
export function day(date: string, options: { short?: boolean } = {}): string {
  const today = local(now()).date;
  if (date === today) return 'Aujourd’hui';
  if (date === addDays(today, 1)) return 'Demain';
  if (date === addDays(today, -1)) return 'Hier';
  const l = local(`${date}T12:00:00Z`);
  const number = Number(date.slice(8));
  const name = DAYS[l.weekday];
  const month = MONTHS[Number(date.slice(5, 7)) - 1];
  const text = options.short
    ? `${name.slice(0, 3)}. ${number === 1 ? '1er' : number} ${SHORT[Number(date.slice(5, 7)) - 1]}`
    : `${name} ${number === 1 ? '1er' : number} ${month}`;
  return text[0].toUpperCase() + text.slice(1);
}
export const when = (at: string, short = false) => `${day(local(at).date, { short })}, ${time(at)}`;
export const month = (m: string) => {
  const name = MONTHS[Number(m.slice(5, 7)) - 1];
  return `${name[0].toUpperCase()}${name.slice(1)} ${m.slice(0, 4)}`;
};
export const plainDate = (date: string) => date.slice(0, 10).split('-').reverse().join('/');
export const km = (meters: number) =>
  `${(meters / 1000).toLocaleString('fr-FR', { maximumFractionDigits: meters < 100_000 ? 1 : 0 })}\u00a0km`;
export const minutes = (seconds: number) => {
  const m = Math.max(1, Math.round(seconds / 60));
  return m < 60 ? `${m}\u00a0min` : `${Math.floor(m / 60)}\u00a0h\u00a0${String(m % 60).padStart(2, '0')}`;
};
export const phone = (p: string | null) => (p?.startsWith('+33') ? `0${p.slice(3)}`.replace(/(\d\d)(?=\d)/g, '$1 ') : (p ?? ''));
/** Première partie d'une adresse : le nom du lieu ou la rue. */
export const place = (label: string) => label.split(',')[0];
export const town = (label: string) => label.split(',').slice(1).join(',').trim();
export const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString('fr-FR')}\u00a0${Math.abs(n) >= 2 ? many : one}`;
export const percent = (rate: number) => `${Math.round(rate * 100)}\u00a0%`;
export const gco2 = (grams: number) =>
  grams >= 1_000 ? `${(grams / 1_000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })}\u00a0kg` : `${grams}\u00a0g`;
export const ENERGY: Record<string, string> = {
  electric: 'électrique',
  hybrid: 'hybride',
  plugin: 'hybride rechargeable',
  thermal: 'thermique',
};
