/**
 * Règles économiques et opérationnelles de ROBERT.
 *
 * Toutes ces valeurs sont des hypothèses de travail retenues en phase 1 (docs/BUSINESS_MODEL.md, ADR 0002).
 * Le test terrain doit les confirmer. Montants en centimes, taux exprimés TTC sauf mention contraire.
 */
export const PARAMS = {
  /** Part prélevée sur le chauffeur, selon la personne qui a amené le client. */
  fees: {
    technical: 0.04,
    peerCommission: 0.11,
    robertCommission: 0.16,
    /** Commission mensuelle maximale par chauffeur, hors frais techniques. */
    monthlyCap: 24_900,
    /** Droit d'apport versé au chauffeur qui a amené le client, prélevé sur la commission. */
    introducerShare: 0.03,
    introducerMonths: 24,
    /** Frais de gestion payés par les entreprises, HT. */
    companyFee: 0.06,
    vat: 0.2,
    transportVat: 0.1,
  },
  /** Minimums du secteur, nets de commission : par course, par heure de course et par kilomètre. */
  floors: { perRide: 900, perHour: 3_000, perKm: 100 },
  /** Grille proposée quand le client n'a pas encore de chauffeur attitré. */
  defaultTariff: {
    base: 800,
    perKm: 160,
    perMin: 35,
    minimum: 2_000,
    nightRate: 0.15,
    waitingPerMin: 60,
    freeWaitingMin: 10,
  },
  /**
   * Le service d'itinéraires donne une durée sans circulation. Ces coefficients la corrigent aux heures chargées ;
   * le test terrain mesure les durées réelles et doit les ajuster.
   */
  traffic: { rush: 1.35, busy: 1.15 },
  booking: {
    /** Délai minimal entre la réservation et le départ. */
    minNoticeMin: 120,
    maxDaysAhead: 30,
    /** Fenêtre ouverte aux clients fidèles. */
    maxDaysAheadLoyal: 60,
    freeCancelMin: 240,
    regretMin: 15,
    lateCancelRate: 0.5,
    /** Un départ ne se signale pas plus tôt : la position serait partagée des heures pour rien. */
    leaveWithinMin: 180,
  },
  dispatch: {
    minAnswerMin: 10,
    maxAnswerMin: 60,
    maxRelays: 5,
    /** Temps gardé entre deux courses, en plus de l'approche. */
    bufferMin: 10,
    /** Vitesse retenue pour estimer une approche en ville. */
    approachKmh: 22,
    /** Complément pris en charge quand un taxi remplace le chauffeur. */
    taxiGuarantee: 2_000,
  },
  loyalty: {
    /** Part du revenu net de ROBERT versée à la cagnotte commune. Rien n'est promis au-delà. */
    fundShare: 0.1,
    validityMonths: 12,
    electricBonus: 0.2,
    /** Magenta ouvre la réservation 60 jours à l'avance. Cyan réduit le prix des bons en kilomètres. */
    levels: [
      { id: 'orange', from: 0 },
      { id: 'magenta', from: 100 },
      { id: 'cyan', from: 300 },
    ],
    cyanDiscount: 0.25,
    vouchers: {
      waiting: { km: 200, cap: 500, months: 6 },
      cancellation: { km: 600, cap: 1_500, months: 6 },
    },
  },
  partners: { visitFee: 200, driverShare: 0.5, radiusM: 1_500 },
  /** Émissions sur le cycle de vie, en grammes de CO2 équivalent par kilomètre (ICCT, juillet 2025, Union européenne). */
  co2: { thermal: 235, hybrid: 188, plugin: 163, electric: 63 },
  /** Conditions de poursuite fixées pour le test terrain. */
  pilot: {
    drivers: 10,
    driversWithClients: 6,
    clientsPerDriver: 8,
    paidRides: 130,
    averagePrice: 4_000,
    relayRate: 0.8,
    companies: 3,
    commitments: 5,
  },
} as const;

/** Réglages d'un compte neuf. Rien n'est partagé tant que la personne ne l'a pas demandé. */
export const PREFERENCES = { music: 'none', talk: 'any', temperature: 21, notes: '' };
export const CONSENTS = { offers: false, sights: false, at: null as string | null };

export type Energy = keyof typeof PARAMS.co2;
export type Tariff = {
  base: number;
  perKm: number;
  perMin: number;
  minimum: number;
  nightRate: number;
  waitingPerMin: number;
  freeWaitingMin: number;
};
