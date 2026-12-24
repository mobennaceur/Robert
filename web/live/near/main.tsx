import { signal } from '@preact/signals';
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { LngLat } from '../../../core/live/grid.ts';
import { beaconTopics, readBeacon, Seal } from '../../../core/safe/beacon.ts';
import type { FromRelative, Snapshot } from '../../../core/safe/share.ts';
import { Monogram, NAME } from '../../design/brand.tsx';
import '../../design/units.ts';
import type { City } from '../map/city.ts';
import type { Picture } from '../map/overlay.ts';
import { openMqtt } from '../state/mqtt.ts';
import { isDay } from '../state/sun.ts';
import { dockSize } from '../ui/dock.tsx';
import { RelativePanel } from './view.tsx';

/**
 * Page d'un proche. Elle s'ouvre par un lien, sans compte ni installation, et ne garde rien.
 * Deux chemins : un suivi chiffré relayé d'un téléphone à l'autre, ou un partage lu sur le serveur du service.
 */
const shot = signal<Snapshot | null>(null);
const at = signal(0);
const trouble = signal<string | null>(null);
const seen = signal(false);
let answer: (m: FromRelative) => void = () => undefined;
const me = 'Votre proche';

const take = (s: Snapshot) => {
  if (s.over?.state === 'cut') {
    // Plus rien de la course ne reste à l'écran.
    shot.value = null;
    trouble.value = `${s.who} a arrêté le partage.`;
    return;
  }
  // Une alerte nouvelle demande une nouvelle confirmation.
  if (s.alarm && s.alarm.at !== shot.peek()?.alarm?.at) seen.value = false;
  if (s.alarm && !shot.peek()?.alarm) navigator.vibrate?.([200, 100, 200]);
  shot.value = s;
  at.value = Date.now();
  trouble.value = null;
};

function relayed(text: string) {
  const b = readBeacon(text);
  if (!b) {
    trouble.value = 'Ce lien est incomplet. Demandez-le à nouveau.';
    return;
  }
  const seal = new Seal(b);
  const topics = beaconTopics(b.room);
  const open = () => {
    let hello: ReturnType<typeof setInterval> | undefined;
    const relay = openMqtt(b.relay, topics.view, {
      open: () => {
        answer = (m) => void seal.close(m, 'back').then((data) => relay.publish(topics.back, data));
        answer({ t: 'hello', name: me });
        hello = setInterval(() => answer({ t: 'hello', name: me }), 20_000);
      },
      message: (_, data) => void seal.open<Snapshot>(data, 'view').then((s) => s && take(s)),
      lost: () => {
        clearInterval(hello);
        if (!shot.peek()) trouble.value = 'Le relais ne répond pas. Nouvel essai…';
        setTimeout(open, 3_000);
      },
    });
  };
  open();
}
function served(token: string, server: string) {
  const base = `${server.replace(/\/+$/, '')}/v1/public/shares/${encodeURIComponent(token)}`;
  answer = (m) => {
    if (m.t === 'seen') void fetch(`${base}/seen`, { method: 'POST' }).catch(() => undefined);
  };
  const read = async () => {
    try {
      const r = await fetch(base);
      if (r.status === 404) {
        shot.value = null;
        trouble.value = 'Ce partage est terminé.';
        return;
      }
      const body = (await r.json()) as { now: Snapshot | null; ended: string | null; who: string };
      if (body.now) take(body.now);
      else if (body.ended) {
        const old = shot.peek();
        if (old)
          take({ ...old, check: null, over: { state: body.ended === 'completed' ? 'done' : 'cancelled', at: Date.now() } });
        else trouble.value = `Le trajet de ${body.who} est terminé.`;
      }
    } catch {
      if (!shot.peek()) trouble.value = 'Connexion impossible. Nouvel essai…';
    }
    setTimeout(read, 3_000);
  };
  void fetch(`${base}/seen`, { method: 'POST' }).catch(() => undefined);
  void read();
}

const picture = (): Picture => {
  const s = shot.value;
  const none: Picture = { ribbons: [], cars: [], heads: [], zones: [], dots: [], link: null };
  if (!s) return none;
  const line = s.guide ?? s.plan;
  return {
    ...none,
    ribbons: [
      ...(s.guide ? [{ id: 'prevu', line: s.plan, tone: 'union' as const, width: 6, alpha: 0.45, still: true }] : []),
      { id: 'trajet', line, tone: s.alarm || s.guide ? ('alerte' as const) : ('union' as const), width: 13, start: s.car?.at },
    ],
    heads: s.car
      ? [
          {
            id: 'voiture',
            at: s.car.at,
            ahead: s.car.ahead,
            letter: s.who[0] ?? '?',
            tone: s.alarm ? 'alerte' : 'union',
            size: 22,
          },
        ]
      : [],
    dots: [{ id: 'arrivee', at: s.goal, kind: 'arrivee' }],
  };
};

function Follow() {
  const host = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    let map: City | null = null;
    let moved = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    import('../map/city.ts').then(({ City }) => {
      const el = host.current as HTMLDivElement;
      const dark = !isDay(new Date());
      map = new City(el, { theme: dark ? 'nuit' : 'jour', network: null, center: [2.3505, 48.8605], zoom: 11.6, pitch: 20 });
      map.overlay.picture = picture;
      el.addEventListener('pointermove', (e) => {
        if (e.buttons) moved = true;
      });
      const look = () => {
        const s = shot.value;
        if (!s || moved || !map) return;
        const points = [...((s.guide ?? s.plan) as LngLat[]), s.goal, ...(s.car ? [s.car.at] : [])];
        map.frame(points, { top: 90, bottom: dockSize.value + 40, left: 50, right: 50 }, { pitch: 20, ms: 900 });
      };
      timer = setInterval(look, 4_000);
      setTimeout(look, 600);
    });
    return () => {
      clearInterval(timer);
      map?.destroy();
    };
  }, []);
  const s = shot.value;
  return (
    <>
      <div class="ville" ref={host} />
      <header class="haut">
        <span class="marque">
          <Monogram size={40} title={NAME} />
        </span>
        {s && s.realm !== 'real' && <span class="monde">{s.realm === 'simulation' ? 'Simulation' : 'Essai'}</span>}
      </header>
      {s ? (
        <RelativePanel
          s={s}
          late={Math.max(0, (now - at.value) / 1000 - 3)}
          seen={seen.value}
          onSeen={() => {
            seen.value = true;
            answer({ t: 'seen', name: me });
          }}
        />
      ) : (
        <p class="phrase" role="status">
          {trouble.value ?? 'Recherche du trajet partagé…'}
        </p>
      )}
    </>
  );
}

document.documentElement.dataset.lumiere = isDay(new Date()) ? 'jour' : 'nuit';
const [, kind, rest = ''] = /^#\/([st])\/(.+)$/.exec(location.hash) ?? [];
if (kind === 's') relayed(rest);
else if (kind === 't') {
  const [token, server] = rest.split('@');
  served(token, server ? decodeURIComponent(server) : location.origin);
} else trouble.value = 'Ce lien ne montre aucun trajet.';
render(<Follow />, document.getElementById('scene') as HTMLElement);
document.documentElement.dataset.pret = 'oui';
