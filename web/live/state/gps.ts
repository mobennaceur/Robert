import { effect, signal } from '@preact/signals';
import { distanceM } from '../../../core/domain/geo.ts';
import { type Cadence, cadenceOf, worthSending } from '../../../core/live/cadence.ts';
import type { LngLat } from '../../../core/live/grid.ts';
import type { Session } from './session.ts';

/** Localisation du téléphone. Elle suit la situation : précise quand quelqu'un attend cette position, espacée sinon, éteinte hors service. */
export const gps = signal<'off' | 'asking' | 'ok' | 'refused' | 'missing'>('off');

const read = (precise: boolean) => ({ enableHighAccuracy: precise, timeout: 12_000, maximumAge: precise ? 2_000 : 30_000 });
const failed = (e: GeolocationPositionError) => {
  gps.value = e.code === 1 ? 'refused' : 'missing';
};

/** Une position, tout de suite. Vide si le téléphone la refuse ou ne la trouve pas. */
export function locate(precise = true): Promise<LngLat | null> {
  return new Promise((ok) => {
    if (!navigator.geolocation) {
      gps.value = 'missing';
      return ok(null);
    }
    if (gps.value !== 'ok') gps.value = 'asking';
    navigator.geolocation.getCurrentPosition(
      (p) => {
        gps.value = 'ok';
        ok([p.coords.longitude, p.coords.latitude]);
      },
      (e) => {
        failed(e);
        ok(null);
      },
      read(precise),
    );
  });
}

/** Envoie la position au rythme de la situation. `raw` reçoit chaque mesure, même celles qui ne partent pas. Rend la fonction qui arrête tout. */
export function follow(session: Session, seen: (at: LngLat) => void, raw: (p: GeolocationPosition) => void): () => void {
  let stop = () => {};
  let running = '';
  let last: { at: LngLat; t: number } | null = null;
  const take = (cadence: Cadence, at: LngLat, heading: number | null) => {
    gps.value = 'ok';
    seen(at);
    const t = Date.now();
    const moved = last ? distanceM({ lon: at[0], lat: at[1] }, { lon: last.at[0], lat: last.at[1] }) : Number.POSITIVE_INFINITY;
    if (!worthSending(cadence, last ? (t - last.t) / 1000 : 1e9, moved)) return;
    last = { at, t };
    session.position(at, heading);
  };
  const begin = (c: Cadence, watch: boolean) => {
    if (!navigator.geolocation) {
      gps.value = 'missing';
      return () => {};
    }
    const got = (p: GeolocationPosition) => {
      raw(p);
      take(c, [p.coords.longitude, p.coords.latitude], Number.isFinite(p.coords.heading) ? p.coords.heading : null);
    };
    if (watch) {
      const id = navigator.geolocation.watchPosition(got, failed, read(c.precise));
      // À l'arrêt, le téléphone ne donne plus de nouvelle position : la dernière est répétée pour rester visible.
      const still = setInterval(() => last && take(c, last.at, null), 5_000);
      return () => {
        navigator.geolocation.clearWatch(id);
        clearInterval(still);
      };
    }
    const ask = () => navigator.geolocation.getCurrentPosition(got, failed, read(false));
    ask();
    const timer = setInterval(ask, c.everyS * 1000);
    return () => clearInterval(timer);
  };
  const off = effect(() => {
    const me = session.me.value;
    const c = cadenceOf(me);
    const watch = c.precise || me?.role === 'driver';
    const key = `${c.everyS}|${c.precise}|${watch}`;
    if (key === running) return;
    running = key;
    stop();
    stop = c.everyS ? begin(c, watch) : () => {};
  });
  return () => {
    off();
    stop();
  };
}

/** Garde l'écran allumé pendant le service : une application web n'est plus suivie quand l'écran s'éteint. */
export function keepAwake(): () => void {
  let lock: { release(): Promise<void> } | null = null;
  const hold = async () => {
    try {
      lock = await (navigator as any).wakeLock?.request('screen');
    } catch {
      lock = null;
    }
  };
  const again = () => document.visibilityState === 'visible' && hold();
  hold();
  document.addEventListener('visibilitychange', again);
  return () => {
    document.removeEventListener('visibilitychange', again);
    lock?.release().catch(() => undefined);
  };
}
