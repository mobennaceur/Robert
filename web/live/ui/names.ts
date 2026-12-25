import type { DriveKind } from '../../../core/drive/events.ts';
import type { DriveClass, PartId } from '../../../core/drive/score.ts';
import { tenths } from '../../../core/green/carbon.ts';
import type { GreenLevel } from '../../../core/green/levels.ts';
import type { Reason as Gain, Move } from '../../../core/rewards/rules.ts';
import type { Anomaly, Reason } from '../../../core/safe/watch.ts';

/** Mots des piliers, au même endroit pour la carte et pour les tableaux de bord. */
export const LEVEL: Record<GreenLevel, string> = { starter: 'Starter', silver: 'Silver', gold: 'Gold', elite: 'Elite' };
export const CLASS: Record<DriveClass, string> = {
  safe: 'Safe Driver',
  advanced: 'Advanced Driver',
  expert: 'Expert Driver',
  elite: 'Elite Driver',
};
export const PART: Record<PartId, string> = {
  speed: 'Vitesse',
  braking: 'Freinage',
  smooth: 'Démarrages et virages',
  steady: 'Régularité',
  focus: 'Attention',
};
export const KIND: Record<DriveKind, string> = {
  brake: 'Freinage marqué',
  start: 'Démarrage marqué',
  turn: 'Virage serré',
  speed: 'Au-dessus de la limitation',
};
/** Ce que la veille a remarqué, dit au passager. */
export const NOTICED: Record<Anomaly, (minutes: number, km: string) => string> = {
  stop: (m) => `La voiture est arrêtée depuis ${m} minutes`,
  detour: (_, km) => `Le trajet n’est plus celui qui était prévu : ${km} de plus`,
  still: (m) => `La voiture roule mais n’approche plus de l’arrivée depuis ${m} minutes`,
  silence: (m) => `Plus aucune nouvelle de la voiture depuis ${m} minutes`,
  elsewhere: () => 'La course s’arrête loin de la destination',
};
/** La même question, posée au chauffeur sans rien supposer. */
export const ASKED: Record<Anomaly, string> = {
  stop: 'Votre voiture est arrêtée. Que se passe-t-il ?',
  detour: 'Vous avez quitté le trajet prévu. Pour quelle raison ?',
  still: 'Vous n’approchez plus de l’arrivée. Que se passe-t-il ?',
  silence: 'Votre téléphone ne donnait plus de nouvelles. Que s’est-il passé ?',
  elsewhere: 'La course s’est arrêtée avant la destination. Pour quelle raison ?',
};
export const WHY: Record<Reason, string> = {
  jam: 'Un bouchon',
  works: 'Des travaux ou une rue fermée',
  asked: 'À la demande du passager',
  pause: 'Une pause nécessaire',
  route: 'Un itinéraire plus rapide',
  signal: 'Plus de réseau',
  other: 'Autre chose',
};
export const POINT: Record<Move, string> = {
  ride: 'Course',
  mission: 'Mission réussie',
  challenge: 'Défi collectif',
  reward: 'Avantage échangé',
  opening: 'Solde repris',
};
/** Raisons des points d'une course, dans l'ordre où elles se lisent : la route d'abord, puis la façon de la faire. */
const GAIN: [Gain, string][] = [
  ['distance', 'distance'],
  ['zero', 'sans échappement'],
  ['low', 'faibles émissions'],
  ['shared', 'retour partagé'],
  ['smooth', 'conduite'],
  ['service', 'ponctualité'],
  ['safety', 'sécurité'],
];
/** « distance 5, sans échappement 5, ponctualité 1 » : le détail des points d'une course. */
export const gains = (list: { reason: string; points: number }[]) =>
  GAIN.flatMap(([id, label]) => list.filter((l) => l.reason === id).map((l) => `${label} ${l.points}`)).join(', ');
const nb = '\u00a0';
/** Émissions : en grammes sous un kilo, en kilos au-delà. */
export const carbon = (g: number) =>
  Math.abs(g) < 1000 ? `${Math.round(g)}${nb}g` : `${(g / 1000).toFixed(Math.abs(g) < 99_500 ? 1 : 0).replace('.', ',')}${nb}kg`;
/** Le même nombre en deux morceaux, pour l'écrire en grand. */
export const carbonParts = (g: number): [string, string] =>
  Math.abs(g) < 1000 ? [String(Math.round(g)), 'grammes'] : [(g / 1000).toFixed(1).replace('.', ','), 'kilos'];
export const comma = (v: number, digits = 1) => v.toFixed(digits).replace('.', ',');
/** Avant la course : une prévision au dixième de kilo, dans la même unité pour toutes les voitures. */
export const forecast = (g: number) => (tenths(g) ? `${comma(tenths(g) / 10)}${nb}kg` : `moins de 0,1${nb}kg`);
/** Au centième, sans zéro de trop : les nombres d'un calcul que la personne peut refaire. */
export const hundredth = (v: number) => Math.round(v * 100) / 100;
export const exact = (v: number) => String(hundredth(v)).replace('.', ',');
export const percent = (v: number) => `${Math.round(100 * v)}${nb}%`;
