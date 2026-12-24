import type { Limit } from './limits.ts';
import type { Shake, Step } from './trace.ts';

/**
 * Seuils de détection, en m/s². Une mesure par seconde lisse les pointes : ces seuils sont donc plus bas que ceux des boîtiers
 * branchés sur la voiture, souvent placés autour de 0,45 g. Le test terrain doit les régler.
 */
export const HARSH = { brake: 3, start: 3, turn: 3.6, strong: 4.5 } as const;
/** Excès compté au-delà de cette marge, qui couvre l'erreur du GPS et celle d'un compteur. */
export const TOLERANCE_KMH = 5;
/** Un freinage fort et isolé ressemble à un piéton qui surgit : il est montré, jamais compté. */
const ALONE_S = 120;

export type DriveKind = 'brake' | 'start' | 'turn' | 'speed';
/**
 * `counted` : pris en compte. `spared` : écarté par la règle du freinage d'urgence. `contested` : écarté dès que le chauffeur
 * le conteste, en attendant une réponse. `removed` : retiré après examen. `kept` : maintenu après examen, par une personne.
 */
export type EventStatus = 'counted' | 'spared' | 'contested' | 'removed' | 'kept';
export type DriveEvent = {
  kind: DriveKind;
  t: number;
  lon: number;
  lat: number;
  /** Pointe en m/s², ou dépassement en km/h pour un excès de vitesse. */
  peak: number;
  seconds: number;
  /** Poids dans le calcul : un événement fort compte double. */
  weight: number;
  /** Vitesse au début, en km/h, et limitation retenue s'il y en a une. */
  from: number;
  limit: number | null;
  /** Confirmé par le capteur de mouvement, en plus du GPS. */
  sure: boolean;
  status: EventStatus;
};

const kmh = (v: number) => v * 3.6;
const bands: [over: number, weight: number][] = [
  [30, 6],
  [20, 3],
  [0, 1],
];
/** Poids d'une seconde passée au-dessus de la limitation. Trente km/h de trop pèsent six fois cinq km/h de trop. */
export const speedWeight = (over: number) => (bands.find(([from]) => over > from) as [number, number])[1];

/** Repère les événements d'une trace. `limits[i]` accompagne `steps[i]` ; une limitation supposée ne produit jamais d'excès. */
export function detect(steps: Step[], limits: (Limit | null)[] = [], shakes: Shake[] = []): DriveEvent[] {
  const out: DriveEvent[] = [];
  const confirmed = (t: number, peak: number) => shakes.some((s) => Math.abs(s.t - t) <= 1500 && s.g >= peak * 0.6);
  const run = (kind: 'brake' | 'start' | 'turn', value: (s: Step) => number, from: number) => {
    for (let i = 0; i < steps.length; i++) {
      if (value(steps[i]) < from) continue;
      const first = i;
      let top = i;
      while (i + 1 < steps.length && value(steps[i + 1]) >= from && steps[i + 1].t - steps[i].t < 3200) {
        i++;
        if (value(steps[i]) > value(steps[top])) top = i;
      }
      const peak = value(steps[top]);
      const limit = limits[top];
      out.push({
        kind,
        t: steps[top].t,
        lon: steps[top].at[0],
        lat: steps[top].at[1],
        peak: Math.round(peak * 10) / 10,
        seconds: Math.round((steps[i].t - steps[first].t) / 1000 + steps[first].dt),
        weight: peak >= HARSH.strong ? 2 : 1,
        from: Math.round(kmh(first ? steps[first - 1].v : steps[first].v)),
        limit: limit?.sure === 'documented' ? limit.kmh : null,
        sure: confirmed(steps[top].t, peak),
        status: 'counted',
      });
    }
  };
  run('brake', (s) => -s.a, HARSH.brake);
  run('start', (s) => s.a, HARSH.start);
  run('turn', (s) => s.side, HARSH.turn);

  // Excès de vitesse : seulement là où la limitation est documentée.
  const over = (i: number) => {
    const l = limits[i];
    return l?.sure === 'documented' ? kmh(steps[i].v) - l.kmh - TOLERANCE_KMH : -1;
  };
  for (let i = 0; i < steps.length; i++) {
    if (over(i) <= 0) continue;
    let top = i;
    let seconds = 0;
    let weight = 0;
    const first = i;
    for (; i < steps.length && over(i) > 0; i++) {
      seconds += steps[i].dt;
      weight += steps[i].dt * speedWeight(over(i) + TOLERANCE_KMH);
      if (over(i) > over(top)) top = i;
    }
    // Une ou deux secondes peuvent venir d'une seule mesure fausse.
    if (seconds < 3) continue;
    out.push({
      kind: 'speed',
      t: steps[first].t,
      lon: steps[top].at[0],
      lat: steps[top].at[1],
      peak: Math.round(over(top) + TOLERANCE_KMH),
      seconds: Math.round(seconds),
      weight: Math.round(weight),
      from: Math.round(kmh(steps[top].v)),
      limit: (limits[top] as Limit).kmh,
      sure: true,
      status: 'counted',
    });
  }
  out.sort((a, b) => a.t - b.t);
  for (const e of out) {
    if (e.kind !== 'brake' || e.peak < HARSH.strong) continue;
    const calm = !out.some((o) => o !== e && o.t <= e.t && e.t - o.t < ALONE_S * 1000);
    if (calm) e.status = 'spared';
  }
  return out;
}
/** Un événement écarté, contesté ou retiré ne pèse rien. */
export const counts = (e: Pick<DriveEvent, 'status'>) => e.status === 'counted' || e.status === 'kept';
