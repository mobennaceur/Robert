import { type CostCard, perKm } from './costs.ts';

/**
 * Travail fait sur une autre plateforme, recopié par le chauffeur depuis son relevé. Un chauffeur en utilise souvent plusieurs :
 * sa rentabilité réelle ne se lit que toutes réunies, et la comparaison ne vaut que si chacune porte les mêmes coûts.
 */
export type Elsewhere = {
  platform: string;
  from: string;
  to: string;
  /** Prix payés par les clients, puis prélèvement de la plateforme, en centimes. */
  fares: number;
  fees: number;
  onlineS: number;
  /** Mètres roulés, à vide compris. */
  meters: number;
  rides: number;
};
export type Source = { name: string; mine: boolean; fares: number; fees: number; onlineS: number; meters: number; rides: number };
export type Rival = {
  name: string;
  /** Ce service, par opposition à une autre plateforme. */
  mine: boolean;
  /** Ce qui reste par heure en ligne, après prélèvement, énergie, entretien et cotisations. Les charges fixes ne dépendent d'aucune. */
  perHour: number | null;
  /** Part du prix payé que la plateforme garde. */
  taken: number | null;
  hours: number;
  rides: number;
};

const day = (d: string) => Date.parse(`${d}T12:00:00Z`) / 86_400_000;
/** Part d'un relevé qui tombe dans une période, au prorata des jours. */
export function share(e: Pick<Elsewhere, 'from' | 'to'>, from: string, to: string): number {
  const [a, b, x, y] = [day(e.from), day(e.to), day(from), day(to)];
  return Math.max(0, Math.min(b, y) - Math.max(a, x) + 1) / Math.max(1, b - a + 1);
}
export function during(list: Elsewhere[], from: string, to: string): Source[] {
  const out = new Map<string, Source>();
  for (const e of list) {
    const k = share(e, from, to);
    if (!k) continue;
    const s = out.get(e.platform) ?? { name: e.platform, mine: false, fares: 0, fees: 0, onlineS: 0, meters: 0, rides: 0 };
    for (const f of ['fares', 'fees', 'onlineS', 'meters', 'rides'] as const) s[f] += Math.round(e[f] * k);
    out.set(e.platform, s);
  }
  return [...out.values()];
}

/** Range les plateformes par ce qu'elles laissent vraiment. Moins de deux heures en ligne ne permettent pas de conclure. */
export function compare(list: Source[], c: CostCard): Rival[] {
  return list
    .map((s): Rival => {
      const hours = s.onlineS / 3600;
      const left = s.fares - s.fees - (s.meters / 1000) * perKm(c) - s.fares * c.social;
      return {
        name: s.name,
        mine: s.mine,
        perHour: hours >= 2 ? Math.round(left / hours) : null,
        taken: s.fares ? s.fees / s.fares : null,
        hours: Math.round(hours * 10) / 10,
        rides: s.rides,
      };
    })
    .sort((a, b) => (b.perHour ?? -1e9) - (a.perHour ?? -1e9));
}
