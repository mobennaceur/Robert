import { PARAMS } from './params.ts';

export type PilotFacts = {
  clientsPerDriver: number[];
  paidRides: number;
  averagePrice: number;
  relayAsked: number;
  relayFound: number;
  companies: number;
  /** Revenu net par heure mobilisée sur ROBERT, puis chez le même chauffeur sur ses applications habituelles. */
  hourly: { robert: number; usual: number }[];
  commitments: number;
};
export type Check = { id: string; value: number; target: number; unit: 'count' | 'rate' | 'cents'; ok: boolean; stop: boolean };

/** Les six conditions de la porte 0. Sous la moitié d'une cible, la règle demande d'arrêter ou de changer de modèle. */
export function gateZero(f: PilotFacts): Check[] {
  const p = PARAMS.pilot;
  const check = (id: string, value: number, target: number, unit: Check['unit']): Check => ({
    id,
    value,
    target,
    unit,
    ok: value >= target,
    stop: value < target / 2,
  });
  const better = f.hourly.filter((h) => h.usual > 0 && h.robert > h.usual).length;
  const measured = f.hourly.filter((h) => h.usual > 0).length;
  return [
    check('clients', f.clientsPerDriver.filter((n) => n >= p.clientsPerDriver).length, p.driversWithClients, 'count'),
    check('rides', f.paidRides, p.paidRides, 'count'),
    check('price', f.averagePrice, p.averagePrice, 'cents'),
    check('relay', f.relayAsked ? f.relayFound / f.relayAsked : 0, p.relayRate, 'rate'),
    check('companies', f.companies, p.companies, 'count'),
    {
      id: 'hourly',
      value: measured ? better / measured : 0,
      target: 1,
      unit: 'rate',
      ok: measured > 0 && better === measured,
      stop: measured > 0 && better / measured < 0.5,
    },
    check('commitments', f.commitments, p.commitments, 'count'),
  ];
}
