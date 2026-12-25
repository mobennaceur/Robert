import { distanceM, type Point } from '../domain/geo.ts';

/**
 * Veille d'une course. Elle compare le trajet qui se fait à celui qui était prévu et repère ce qui sort de l'ordinaire.
 * Elle ne conclut jamais : un écart produit une question au passager, puis une seconde, puis une information au proche qui suit.
 * Aucun appel aux secours n'est automatique.
 */
export type Anomaly = 'stop' | 'detour' | 'still' | 'silence' | 'elsewhere';

/** Seuils, en mètres et en secondes. Un bouchon parisien dure souvent trois minutes : la question vient après. */
export const WATCH = {
  /** Immobile dans ce rayon pendant ce temps, loin du départ et de l'arrivée. */
  stop: { withinM: 45, seconds: 240, nearM: 160 },
  /** Loin du trajet prévu assez longtemps, avec un vrai rallongement. */
  detour: { offM: 220, seconds: 40, extraM: 700 },
  /** La voiture roule mais ne se rapproche plus de l'arrivée. */
  still: { seconds: 420, gainM: 200 },
  /** Plus aucune position reçue. */
  silence: { seconds: 120 },
  /** Descente loin de la destination prévue. */
  elsewhere: { offM: 350 },
  /** Temps laissé pour répondre à une question, puis à son rappel. */
  answerS: 75,
  /** La même question ne revient pas avant ce délai. */
  againS: 720,
} as const;

/** Ce que chacun peut répondre. Le chauffeur explique, le passager confirme ou s'inquiète. */
export const REASONS = ['jam', 'works', 'asked', 'pause', 'route', 'signal', 'other'] as const;
export type Reason = (typeof REASONS)[number];
export type ClientSays = 'fine' | 'worried';

export type CheckStage = 'asked' | 'again' | 'silent' | 'cleared' | 'worried';
export type Check = {
  id: string;
  kind: Anomaly;
  since: number;
  stage: CheckStage;
  /** Fin du délai de réponse en cours. */
  until: number | null;
  client: ClientSays | null;
  driver: Reason | null;
  extraM: number;
  minutes: number;
};
export type Fact = {
  t: number;
  what: 'asked' | 'again' | 'silent' | 'cleared' | 'worried' | 'explained' | 'over';
  kind: Anomaly;
  note?: string;
};

type Plan = { from: Point; to: Point; meters: number };
export type Seen = {
  now: number;
  /** Dernière position reçue, et son âge. */
  at: Point | null;
  ageS: number;
  /** Écart au trajet prévu, distance restante par les rues, distance faite avec le passager. */
  offM: number;
  leftM: number;
  drivenM: number;
};

export class Watch {
  readonly plan: Plan;
  check: Check | null = null;
  /** Histoire de la veille, jointe au dossier si un incident est déclaré. */
  readonly facts: Fact[] = [];
  extraM = 0;
  private anchor: { at: Point; t: number } | null = null;
  private offSince: number | null = null;
  private best: { m: number; t: number } | null = null;
  private quiet = new Map<Anomaly, number>();
  /** Rallongement que le passager a déjà accepté : la question ne revient que si le trajet s'allonge encore. */
  private agreed = 0;
  private count = 0;

  constructor(plan: Plan) {
    this.plan = plan;
  }

  /** À appeler à chaque battement tant que le passager est à bord. Rend vrai quand quelque chose a changé pour lui. */
  see(s: Seen): boolean {
    const { now, at } = s;
    const extra = Math.max(0, s.drivenM + s.leftM - this.plan.meters);
    const before = this.check?.stage;
    if (at && s.ageS < WATCH.silence.seconds) {
      this.extraM = Math.round(extra / 50) * 50;
      if (!this.anchor || distanceM(this.anchor.at, at) > WATCH.stop.withinM)
        this.anchor = { at: { lon: at.lon, lat: at.lat }, t: now };
      if (s.offM > WATCH.detour.offM) this.offSince ??= now;
      else this.offSince = null;
      if (!this.best || s.leftM < this.best.m - WATCH.still.gainM) this.best = { m: s.leftM, t: now };
    }
    const found = this.find(s, extra);
    if (found && !this.check && (this.quiet.get(found) ?? 0) <= now) this.ask(found, now, extra);
    else if (this.check) this.wait(now, found);
    return this.check?.stage !== before;
  }

  private find(s: Seen, extra: number): Anomaly | null {
    const { now, at } = s;
    if (s.ageS >= WATCH.silence.seconds) return 'silence';
    if (!at || !this.anchor) return null;
    const near = Math.min(distanceM(at, this.plan.from), distanceM(at, this.plan.to));
    const longer = extra - this.agreed >= WATCH.detour.extraM;
    if (longer && this.offSince !== null && now - this.offSince >= WATCH.detour.seconds * 1000) return 'detour';
    if (now - this.anchor.t >= WATCH.stop.seconds * 1000 && near > WATCH.stop.nearM) return 'stop';
    if (this.best && now - this.best.t >= WATCH.still.seconds * 1000 && near > WATCH.stop.nearM) return 'still';
    return null;
  }

  private ask(kind: Anomaly, now: number, extra = 0): void {
    const since = kind === 'stop' ? (this.anchor?.t ?? now) : kind === 'detour' ? (this.offSince ?? now) : now;
    this.check = {
      id: `v${++this.count}`,
      kind,
      since,
      stage: 'asked',
      until: now + WATCH.answerS * 1000,
      client: null,
      driver: null,
      extraM: Math.round(extra / 100) * 100,
      minutes: Math.max(1, Math.round((now - since) / 60_000)),
    };
    this.facts.push({ t: now, what: 'asked', kind });
  }

  /** Une question sans réponse est posée une seconde fois, puis le proche en est informé. Rien d'autre ne part tout seul. */
  private wait(now: number, found: Anomaly | null): void {
    const c = this.check as Check;
    c.minutes = Math.max(1, Math.round((now - c.since) / 60_000));
    const late = !!c.until && now >= c.until;
    // La voiture est repartie, ou revenue sur sa route, avant toute réponse : la question n'a plus d'objet.
    if (!found && (late || c.stage === 'silent')) this.end(now, 'over');
    if (!found || !late) return;
    c.stage = c.stage === 'asked' ? 'again' : 'silent';
    c.until = c.stage === 'again' ? now + WATCH.answerS * 1000 : null;
    this.facts.push({ t: now, what: c.stage, kind: c.kind });
  }

  private end(now: number, what: 'cleared' | 'over', note?: string): void {
    const c = this.check;
    if (!c) return;
    this.facts.push({ t: now, what, kind: c.kind, note });
    // Un arrêt et une absence de progrès racontent la même chose : une réponse vaut pour les deux.
    const same: Anomaly[] = c.kind === 'stop' || c.kind === 'still' ? ['stop', 'still'] : [c.kind];
    for (const kind of same) this.quiet.set(kind, now + WATCH.againS * 1000);
    this.check = null;
  }

  /** Réponse du passager. « Tout va bien » referme la question ; « Ça ne va pas » la laisse ouverte pour ses proches. */
  answer(id: string, says: ClientSays, now: number): boolean {
    const c = this.check;
    if (!c || c.id !== id) return false;
    if (says === 'fine') {
      if (c.kind === 'detour') {
        // La nouvelle route devient la référence : le chemin qui reste se mesure à partir d'ici.
        this.agreed = Math.max(this.agreed, this.extraM);
        this.best = null;
      }
      this.end(now, 'cleared');
    } else {
      c.client = 'worried';
      c.stage = 'worried';
      c.until = null;
      this.facts.push({ t: now, what: 'worried', kind: c.kind });
    }
    return true;
  }
  /** Explication du chauffeur. Le passager la lit ; elle ne referme pas la question à sa place. */
  explain(id: string, why: Reason, now: number): boolean {
    const c = this.check;
    if (!c || c.id !== id) return false;
    c.driver = why;
    this.facts.push({ t: now, what: 'explained', kind: c.kind, note: why });
    return true;
  }
  /** Fin de course. Une descente loin de la destination demande une confirmation. */
  arrive(at: Point | null, now: number): boolean {
    const away = at ? distanceM(at, this.plan.to) : 0;
    if (away <= WATCH.elsewhere.offM) return false;
    this.check = null;
    this.ask('elsewhere', now, away);
    return true;
  }
}
