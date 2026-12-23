import { PARAMS } from './params.ts';
import { local } from './time.ts';

export type VoucherKind = keyof typeof PARAMS.loyalty.vouchers;
export type Level = (typeof PARAMS.loyalty.levels)[number]['id'];

/** Kilomètres crédités pour une course terminée. L'électrique compte davantage. */
export const kmFor = (distanceM: number, electric: boolean) =>
  Math.round((distanceM / 1000) * (electric ? 1 + PARAMS.loyalty.electricBonus : 1));

export function level(kmOverYear: number): { id: Level; next: { id: Level; missing: number } | null } {
  const { levels } = PARAMS.loyalty;
  let i = 0;
  while (i + 1 < levels.length && kmOverYear >= levels[i + 1].from) i++;
  const next = levels[i + 1];
  return { id: levels[i].id, next: next ? { id: next.id, missing: next.from - kmOverYear } : null };
}

/** Prix d'un bon en kilomètres, selon le niveau atteint sur 12 mois. */
export const voucherKm = (kind: VoucherKind, kmOverYear: number) =>
  Math.round(PARAMS.loyalty.vouchers[kind].km * (level(kmOverYear).id === 'cyan' ? 1 - PARAMS.loyalty.cyanDiscount : 1));

export type KmEntry = { id: string; km: number; expiresAt: string; at: string };

/** Solde utilisable : les dépenses consomment d'abord les kilomètres qui expirent le plus tôt. */
export function balance(entries: KmEntry[], now: string): number {
  const gains = entries.filter((e) => e.km > 0).sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));
  const left = gains.map((g) => g.km);
  for (const spend of entries.filter((e) => e.km < 0).sort((a, b) => a.at.localeCompare(b.at))) {
    let need = -spend.km;
    for (let i = 0; i < gains.length && need > 0; i++) {
      if (gains[i].at > spend.at || gains[i].expiresAt <= spend.at) continue;
      const used = Math.min(left[i], need);
      left[i] -= used;
      need -= used;
    }
  }
  return gains.reduce((sum, g, i) => sum + (g.expiresAt > now ? left[i] : 0), 0);
}

/**
 * La cagnotte commune borne la dépense : un bon n'est délivré que si elle couvre son coût maximal,
 * en plus de tous les bons déjà délivrés et non utilisés.
 */
export const fundCovers = (fund: number, outstandingCaps: number, cap: number) => fund - outstandingCaps >= cap;

export type MissionId = 'electric' | 'early' | 'offpeak';
export const MISSIONS: { id: MissionId; target: number; km: number }[] = [
  { id: 'electric', target: 2, km: 20 },
  { id: 'early', target: 1, km: 10 },
  { id: 'offpeak', target: 1, km: 10 },
];

export type DoneRide = { pickupAt: string; bookedAt: string; energy: string };

/** Avancement des missions du mois. Chacune sert un besoin réel du réseau : quota électrique, agenda, heures creuses. */
export function missions(rides: DoneRide[], month: string): { id: MissionId; done: number; target: number; km: number }[] {
  const inMonth = rides.filter((r) => local(r.pickupAt).month === month);
  const count: Record<MissionId, (r: DoneRide) => boolean> = {
    electric: (r) => r.energy === 'electric',
    early: (r) => Date.parse(r.pickupAt) - Date.parse(r.bookedAt) >= 48 * 3_600_000,
    offpeak: (r) => {
      const { hour } = local(r.pickupAt);
      return hour >= 10 && hour < 16;
    },
  };
  return MISSIONS.map((m) => ({ ...m, done: Math.min(m.target, inMonth.filter(count[m.id]).length) }));
}

/** CO2 évité par rapport à une voiture thermique, en grammes. */
export const co2Saved = (distanceM: number, energy: string) =>
  Math.max(
    0,
    Math.round((distanceM / 1000) * (PARAMS.co2.thermal - (PARAMS.co2[energy as keyof typeof PARAMS.co2] ?? PARAMS.co2.thermal))),
  );
