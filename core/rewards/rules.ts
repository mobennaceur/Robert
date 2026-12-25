import type { DriveClass } from '../drive/score.ts';
import type { GreenLevel } from '../green/levels.ts';

/**
 * Programme de points, le même moteur pour le client et pour le chauffeur.
 * Un point n'est pas de l'argent : il ne s'achète pas, ne se vend pas, ne se transmet pas et ne se rembourse pas.
 * Il donne droit à un avantage, que la cagnotte commune a déjà financé quand il est remis.
 */
export type Side = 'client' | 'driver';
/** Raisons des points d'une course. */
export type Reason = 'distance' | 'zero' | 'low' | 'shared' | 'smooth' | 'service' | 'safety';
/** Écritures du portefeuille. Une course tient sur une ligne, avec le détail de ses raisons. */
export type Move = 'ride' | 'mission' | 'challenge' | 'reward' | 'opening';

/** Points par kilomètre avec client, puis bonus. Au plus 60 points par course et par personne. */
export const EARN = {
  perKm: 1,
  /** Sans émission à l'échappement. */
  zeroKm: 1,
  /** Voiture sous 130 g de CO2e par kilomètre, énergie produite comprise. */
  lowKm: 0.4,
  lowGrams: 130,
  /** Retour partagé : la voiture aurait fait cette route à vide. */
  sharedKm: 0.5,
  /** Conduite, pour le chauffeur, selon la classe prouvée de son score. */
  drive: { safe: 0, advanced: 0.2, expert: 0.4, elite: 0.6 } satisfies Record<DriveClass, number>,
  /** Qualité de service : le chauffeur arrive à l'heure annoncée, le client est prêt quand la voiture est là. */
  onTime: 2,
  ready: 1,
  /** Sécurité : répondre à une vérification du trajet, puis confirmer que la porte s'est refermée. */
  answered: 2,
  home: 1,
  maxPerRide: 60,
  months: 12,
} as const;

export type Line = { reason: Reason; points: number };
export type RideFacts = {
  paidM: number;
  /** Grammes par kilomètre roulé, à l'échappement puis au total. */
  directPerKm: number;
  totalPerKm: number;
  shared: boolean;
  /** Classe de conduite du chauffeur, prouvée avant cette course. */
  drive: DriveClass | null;
  care?: Care | null;
};
/** Service et sécurité, lus dans l'horaire de la course : des faits datés, jamais un avis donné par quelqu'un. */
export type Care = {
  onTime: boolean;
  ready: boolean;
  /** Qui a répondu à une vérification du trajet. */
  answered: { client: boolean; driver: boolean };
  home: boolean;
};
/** Marges : deux minutes sur l'heure annoncée par la carte, trois pour rejoindre la voiture. */
export const CARE = { lateMin: 2, readyMin: 3 } as const;

/** Points d'une course, ligne par ligne. Chaque ligne s'affiche telle quelle : la personne sait d'où vient chaque point. */
export function earn(side: Side, f: RideFacts): Line[] {
  const km = f.paidM / 1000;
  const lines: Line[] = [{ reason: 'distance', points: km * EARN.perKm }];
  if (f.directPerKm === 0) lines.push({ reason: 'zero', points: km * EARN.zeroKm });
  else if (f.totalPerKm <= EARN.lowGrams) lines.push({ reason: 'low', points: km * EARN.lowKm });
  if (f.shared) lines.push({ reason: 'shared', points: km * EARN.sharedKm });
  if (side === 'driver' && f.drive && EARN.drive[f.drive]) lines.push({ reason: 'smooth', points: km * EARN.drive[f.drive] });
  if (f.care) {
    const { onTime, ready, answered, home } = f.care;
    lines.push({ reason: 'service', points: side === 'driver' ? (onTime ? EARN.onTime : 0) : ready ? EARN.ready : 0 });
    // La porte se referme parce que l'un a attendu et que l'autre a confirmé : le point va aux deux.
    lines.push({ reason: 'safety', points: (answered[side] ? EARN.answered : 0) + (home ? EARN.home : 0) });
  }
  const out = lines.map((l) => ({ ...l, points: Math.round(l.points) })).filter((l) => l.points > 0);
  const total = out.reduce((t, l) => t + l.points, 0);
  if (total <= EARN.maxPerRide) return out;
  // Au plafond, chaque ligne est réduite dans la même proportion, sans jamais dépasser le total.
  let left: number = EARN.maxPerRide;
  return out
    .map((l, i) => {
      const points = i === out.length - 1 ? left : Math.min(left, Math.round((l.points * EARN.maxPerRide) / total));
      left -= points;
      return { ...l, points };
    })
    .filter((l) => l.points > 0);
}
export const total = (lines: Line[]) => lines.reduce((t, l) => t + l.points, 0);

// Missions

export type MissionId = 'electric' | 'early' | 'offpeak' | 'shared' | 'zeroKm' | 'empty' | 'smooth' | 'lowCarbon' | 'rest';
export type Mission = {
  id: MissionId;
  side: Side;
  target: number;
  points: number;
  /** Ce que la mission apporte au réseau : une mission qui ne sert à rien n'existe pas. */
  serves: string;
};
export const MISSIONS: Mission[] = [
  { id: 'electric', side: 'client', target: 2, points: 20, serves: 'Deux trajets en voiture électrique dans le mois' },
  { id: 'lowCarbon', side: 'client', target: 30, points: 30, serves: 'Trente kilomètres sans émission à l’échappement' },
  { id: 'shared', side: 'client', target: 1, points: 20, serves: 'Un retour partagé : la voiture ne roule pas à vide' },
  { id: 'early', side: 'client', target: 1, points: 10, serves: 'Une réservation deux jours à l’avance' },
  { id: 'offpeak', side: 'client', target: 1, points: 10, serves: 'Un trajet entre 10 h et 16 h' },
  { id: 'zeroKm', side: 'driver', target: 500, points: 60, serves: 'Cinq cents kilomètres sans émission à l’échappement' },
  { id: 'empty', side: 'driver', target: 5, points: 50, serves: 'Cinq retours vendus au lieu de rouler à vide' },
  { id: 'smooth', side: 'driver', target: 85, points: 60, serves: 'Un score de conduite de 85 à la fin du mois' },
  {
    id: 'rest',
    side: 'driver',
    target: 5,
    points: 40,
    serves: 'Cinq longs services, avec une vraie pause toutes les deux heures',
  },
];

/** Défi collectif du mois : toute la communauté avance ensemble, chacun est récompensé si l'objectif est atteint. */
export const CHALLENGE = { points: 25, minKm: 5 } as const;

// Avantages

export type RewardId = 'waiting' | 'cancellation' | 'ride' | 'commission' | 'wash' | 'charge' | 'checkup';
export type Reward = {
  id: RewardId;
  side: Side;
  points: number;
  /** Valeur maximale en centimes, et qui la paie. Un avantage payé par un partenaire n'existe que si le partenaire a signé. */
  cap: number;
  paidBy: 'fund' | 'partner';
  months: number;
  /** Délai entre deux échanges, en jours. */
  everyDays?: number;
  label: string;
  what: string;
  /** Niveau exigé. La conduite et l'écologie ouvrent des avantages, jamais l'accès aux courses. */
  green?: GreenLevel;
  drive?: DriveClass;
};
/** Règle du catalogue : un avantage payé par la cagnotte coûte au moins un point par centime de sa valeur maximale. */
export const REWARDS: Reward[] = [
  {
    id: 'waiting',
    side: 'client',
    points: 500,
    cap: 500,
    paidBy: 'fund',
    months: 6,
    label: 'Attente offerte',
    what: 'Jusqu’à 5 € d’attente pris en charge.',
  },
  {
    id: 'ride',
    side: 'client',
    points: 300,
    cap: 300,
    paidBy: 'fund',
    months: 6,
    label: '3 € sur un trajet électrique',
    what: 'Votre chauffeur touche son prix entier, la cagnotte paie la différence.',
  },
  {
    id: 'cancellation',
    side: 'client',
    points: 1_500,
    cap: 1_500,
    paidBy: 'fund',
    months: 6,
    label: 'Annulation tardive couverte',
    what: 'Jusqu’à 15 € de frais pris en charge, une fois.',
  },
  {
    id: 'commission',
    side: 'driver',
    points: 500,
    cap: 400,
    paidBy: 'fund',
    months: 3,
    everyDays: 7,
    label: '4 € de prélèvement rendus',
    what: 'Ajoutés à vos revenus dès l’échange, une fois par semaine.',
  },
  {
    id: 'charge',
    side: 'driver',
    points: 300,
    cap: 1_000,
    paidBy: 'partner',
    months: 3,
    label: 'Recharge à tarif négocié',
    what: '20 kWh au tarif du partenaire.',
    green: 'gold',
  },
  {
    id: 'wash',
    side: 'driver',
    points: 250,
    cap: 1_500,
    paidBy: 'partner',
    months: 3,
    label: 'Lavage intérieur',
    what: 'Chez un partenaire, sur présentation du code.',
  },
  {
    id: 'checkup',
    side: 'driver',
    points: 600,
    cap: 5_000,
    paidBy: 'partner',
    months: 6,
    label: 'Remise sur l’entretien',
    what: 'Pour une conduite prouvée souple, chez un garage partenaire.',
    drive: 'expert',
  },
];
