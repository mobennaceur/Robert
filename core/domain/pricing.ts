import { PARAMS, type Tariff } from './params.ts';
import { isNight } from './time.ts';

export type PriceDetail = {
  base: number;
  distance: number;
  duration: number;
  night: number;
  /** Complément ajouté pour atteindre le minimum du chauffeur ou celui du secteur. */
  floor: number;
  total: number;
};

/** Arrondit aux 50 centimes supérieurs : un prix annoncé doit rester lisible. */
const roundUp = (cents: number) => Math.ceil(cents / 50) * 50;

/** Plus bas prix qui laisse au chauffeur les minimums du secteur, une fois le prélèvement retiré. */
export function sectorFloor(distanceM: number, durationS: number, takeRate: number): number {
  const { perRide, perHour, perKm } = PARAMS.floors;
  const net = Math.max(perRide, (durationS / 3600) * perHour, (distanceM / 1000) * perKm);
  return net / (1 - takeRate);
}

/** Prix ferme d'une course. Le même calcul sert au chauffeur, au client et au serveur. */
export function price(input: {
  tariff: Tariff;
  distanceM: number;
  durationS: number;
  pickupAt: string;
  takeRate: number;
}): PriceDetail {
  const { tariff, distanceM, durationS, pickupAt, takeRate } = input;
  const distance = Math.round((distanceM / 1000) * tariff.perKm);
  const duration = Math.round((durationS / 60) * tariff.perMin);
  const night = isNight(pickupAt) ? Math.round((tariff.base + distance + duration) * tariff.nightRate) : 0;
  const computed = tariff.base + distance + duration + night;
  const total = roundUp(Math.max(computed, tariff.minimum, sectorFloor(distanceM, durationS, takeRate)));
  return { base: tariff.base, distance, duration, night, floor: total - computed, total };
}

export const waitingFee = (tariff: Tariff, waitedMin: number, extraFreeMin = 0) =>
  Math.max(0, Math.ceil(waitedMin) - tariff.freeWaitingMin - extraFreeMin) * tariff.waitingPerMin;

export type Origin = 'own' | 'peer' | 'robert';

export type Split = {
  origin: Origin;
  price: number;
  technicalFee: number;
  commission: number;
  /** Commission abandonnée parce que le plafond mensuel est atteint. */
  waived: number;
  driverNet: number;
  introducer: number;
  /** Frais de gestion facturés à l'entreprise cliente, HT. */
  companyFee: number;
  /** Revenu de ROBERT, HT, avant ses propres coûts. */
  robertNet: number;
  /** Versement à la cagnotte de fidélité. */
  fund: number;
};

export const takeRate = (origin: Origin) =>
  PARAMS.fees.technical +
  (origin === 'peer' ? PARAMS.fees.peerCommission : origin === 'robert' ? PARAMS.fees.robertCommission : 0);

/** Partage du prix entre le chauffeur, le confrère qui a amené le client et ROBERT. */
export function split(input: {
  price: number;
  origin: Origin;
  capUsed: number;
  introducerActive: boolean;
  company: boolean;
}): Split {
  const { fees, loyalty } = PARAMS;
  const { price: total, origin, capUsed, introducerActive, company } = input;
  const technicalFee = Math.round(total * fees.technical);
  const rate = origin === 'peer' ? fees.peerCommission : origin === 'robert' ? fees.robertCommission : 0;
  const full = Math.round(total * rate);
  const commission = Math.min(full, Math.max(0, fees.monthlyCap - capUsed));
  const introducer = origin === 'peer' && introducerActive ? Math.round(total * fees.introducerShare) : 0;
  const companyFee = company && origin === 'robert' ? Math.round(total * fees.companyFee) : 0;
  const robertNet = Math.round((technicalFee + commission) / (1 + fees.vat)) + companyFee - introducer;
  return {
    origin,
    price: total,
    technicalFee,
    commission,
    waived: full - commission,
    driverNet: total - technicalFee - commission,
    introducer,
    companyFee,
    robertNet,
    fund: Math.max(0, Math.round((robertNet - companyFee) * loyalty.fundShare)),
  };
}
