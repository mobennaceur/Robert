import { type DriveEvent, detect } from './events.ts';
import type { Limit } from './limits.ts';
import { type Exposure, exposure } from './score.ts';
import { clean, type Sample, type Shake } from './trace.ts';

/** Enregistrement d'une conduite, gardé dans le téléphone. `limits[i]` accompagne `samples[i]`. */
export type Recording = { samples: Sample[]; limits: (Limit | null)[]; shakes: Shake[]; touches: number };
export const blank = (): Recording => ({ samples: [], limits: [], shakes: [], touches: 0 });

/** Résumé d'une conduite : il quitte le téléphone, la trace n'en sort pas. */
export type Drive = { exposure: Exposure; events: DriveEvent[]; startedAt: number; endedAt: number };

export function analyse(r: Recording): Drive | null {
  const steps = clean(r.samples);
  if (steps.length < 20) return null;
  const at = new Map(r.samples.map((s, i) => [s.t, r.limits[i] ?? null]));
  const limits = steps.map((s) => at.get(s.t) ?? null);
  return {
    exposure: exposure(steps, limits, r.touches),
    events: detect(steps, limits, r.shakes),
    startedAt: r.samples[0].t,
    endedAt: r.samples[r.samples.length - 1].t,
  };
}
