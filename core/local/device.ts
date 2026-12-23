import type { Platform } from '../api/index.ts';

/** Ce dont le mode autonome a besoin dès l'ouverture : une horloge réglable et un compte de pilotage. */
export type Clock = { now(): string; set(at: string | null): void };
export const makeClock = (): Clock & { offsetMin: number } => {
  let fixed: string | null = null;
  const clock = {
    offsetMin: 0,
    now: () => fixed ?? new Date(Date.now() + clock.offsetMin * 60_000).toISOString(),
    set: (at: string | null) => {
      fixed = at;
    },
  };
  return clock;
};

/** Compte du pilotage. En mode autonome, le téléphone est sa propre plateforme : ce compte existe toujours. */
export async function operator(platform: Platform): Promise<string> {
  return platform.work(null, async (ctx) => {
    if (!(await ctx.tx.get('account', 'operator')))
      await ctx.tx.insert('account', {
        id: 'operator',
        email: null,
        phone: null,
        firstName: 'Pilotage',
        lastName: '',
        passwordHash: null,
        roles: ['operator'],
        status: 'active',
        fictional: false,
        createdAt: ctx.now,
      });
    return 'operator';
  });
}
