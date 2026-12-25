import { effect, signal } from '@preact/signals';
import type { Limit } from '../../../core/drive/limits.ts';
import { Recorder, timeOf } from '../../../core/drive/recorder.ts';
import type { Drive } from '../../../core/drive/session.ts';
import type { DriverView } from '../../../core/live/protocol.ts';
import type { Session } from './session.ts';

/** Vitesse mesurée par ce téléphone, et limitation de la rue quand elle est connue. */
export type Speed = { kmh: number; limit: Pick<Limit, 'kmh' | 'sure'> | null };
export const speed = signal<Speed | null>(null);
/** Capteur de mouvement : un iPhone demande l'accord de la personne, par un geste. Sans lui, la conduite se mesure au GPS seul. */
export const motion = signal<'ready' | 'ask' | 'refused' | 'missing'>(
  typeof DeviceMotionEvent === 'undefined' ? 'missing' : 'requestPermission' in DeviceMotionEvent ? 'ask' : 'ready',
);
type Asking = { requestPermission(): Promise<'granted' | 'denied'> };
/** À appeler pendant un geste de la personne : ailleurs, le téléphone refuse sans rien demander. */
export async function allowMotion(): Promise<void> {
  if (motion.value !== 'ask') return;
  try {
    motion.value = (await (DeviceMotionEvent as unknown as Asking).requestPermission()) === 'granted' ? 'ready' : 'refused';
  } catch {
    motion.value = 'refused';
  }
}

/** Ordre d'enregistrement : le résumé seul part, avec la course à laquelle il appartient. */
async function keep(session: Session, drive: Drive, rideId: string) {
  const input = {
    rideId,
    startedAt: new Date(drive.startedAt).toISOString(),
    endedAt: new Date(drive.endedAt).toISOString(),
    exposure: drive.exposure,
    events: drive.events
      .slice(0, 400)
      .map((e) => ({ ...e, status: e.status === 'spared' ? ('spared' as const) : ('counted' as const) })),
  };
  // La course peut finir pendant une coupure : le résumé est renvoyé quand le lien revient.
  for (const wait of [0, 4, 15, 60]) {
    if (wait) await new Promise((ok) => setTimeout(ok, wait * 1000));
    try {
      return await session.call('drive.record', input);
    } catch (e) {
      const { code } = e as { code?: string };
      if (code !== 'late' && code !== 'busy' && code !== 'internal') return null;
    }
  }
  return null;
}

/**
 * Mesure la conduite pendant une vraie course, de l'acceptation à l'arrivée. Rend ce que le suivi GPS doit appeler à chaque mesure,
 * et de quoi tout arrêter.
 */
export function measure(session: Session, done: () => void): { fix(p: GeolocationPosition): void; stop(): void } {
  const r = new Recorder();
  let rideId: string | null = null;
  let asked: unknown = null;
  const ride = () => {
    const me = session.me.peek();
    return me?.role === 'driver' ? (me as DriverView).ride : null;
  };
  const shake = (e: DeviceMotionEvent) => {
    const [a, g] = [e.acceleration, e.accelerationIncludingGravity];
    if (!rideId || a?.x == null || a.y == null || a.z == null || g?.x == null || g.y == null || g.z == null) return;
    r.shake(Date.now(), { x: a.x, y: a.y, z: a.z }, { x: g.x, y: g.y, z: g.z });
  };
  const touch = () => rideId && r.touch(Date.now());
  addEventListener('pointerdown', touch, { capture: true, passive: true });
  const offMotion = effect(() => {
    if (motion.value !== 'ready') return;
    addEventListener('devicemotion', shake);
    return () => removeEventListener('devicemotion', shake);
  });
  const end = async () => {
    const id = rideId;
    rideId = null;
    speed.value = null;
    const drive = r.finish();
    if (drive && id && (await keep(session, drive, id))) done();
  };
  const off = effect(() => {
    const me = session.me.value;
    const now = me?.role === 'driver' ? (me as DriverView).ride : null;
    const rolling = now && (now.state === 'approach' || now.state === 'arrived' || now.state === 'onboard') ? now : null;
    if (rideId && rolling?.id !== rideId) void end();
    if (!rolling) return;
    rideId = rolling.id;
    // Un nouveau trajet à suivre, un nouveau relevé des limitations. Sans service relié, la vitesse n'est pas jugée.
    const road = rolling.state === 'approach' ? rolling.approach?.line : (rolling.guide ?? rolling.route).line;
    if (!road || road === asked) return;
    asked = road;
    session
      .call('drive.limits', {})
      .then((got) => {
        const limits = got.kmh.map((kmh) => (kmh ? { kmh, sure: 'documented' as const, source: got.source ?? '' } : null));
        if (ride()) r.along(got.line, limits);
      })
      .catch(() => undefined);
  });
  return {
    fix(p) {
      const { longitude: lon, latitude: lat, speed: v, accuracy, heading } = p.coords;
      const still = v === null || !Number.isFinite(v) || v < 0;
      if (rideId)
        r.sample({
          t: timeOf(p.timestamp, Date.now()),
          lon,
          lat,
          v: still ? null : v,
          acc: accuracy,
          h: heading !== null && Number.isFinite(heading) ? heading : null,
        });
      speed.value = still ? null : { kmh: Math.round(v * 3.6), limit: rideId && r.limit ? r.limit : null };
    },
    stop() {
      off();
      offMotion();
      removeEventListener('pointerdown', touch, { capture: true });
      speed.value = null;
    },
  };
}
