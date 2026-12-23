import { signal } from '@preact/signals';
import { Host, type Wire } from '../../../core/live/host.ts';
import { Network } from '../../../core/live/network.ts';
import type { Display, Place } from '../../../core/live/protocol.ts';
import { Simulation } from '../../../core/live/simulation.ts';
import type { OpenPipe } from './session.ts';

let loading: Promise<Network> | null = null;
/** Rues de Paris, livrées avec l'application. Elles servent à la simulation et de carte de secours. */
export function streets(): Promise<Network> {
  loading ??= fetch(new URL('reseau/paris.bin', document.baseURI))
    .then((r) => {
      if (!r.ok) throw new Error(`réseau de rues, statut ${r.status}`);
      return r.arrayBuffer();
    })
    .then((data) => new Network(data));
  loading.catch(() => {
    loading = null;
  });
  return loading;
}

/** Lieux partenaires inventés. Ils n'existent que dans la simulation. */
const PLACES: Place[] = [
  {
    id: 'halle',
    name: 'La Halle aux Gourmands',
    what: 'restaurant',
    at: [2.3556, 48.8313],
    amount: 800,
    label: 'Place d’Italie',
  },
  {
    id: 'comptoir',
    name: 'Le Comptoir du Canal',
    what: 'restaurant',
    at: [2.3655, 48.8716],
    amount: 600,
    label: 'Canal Saint-Martin',
  },
  {
    id: 'atelier',
    name: 'Théâtre de l’Atelier bleu',
    what: 'théâtre',
    at: [2.3324, 48.8339],
    amount: 500,
    label: 'Denfert-Rochereau',
  },
];

/** Ville de simulation ouverte dans ce téléphone. Aucun de ses messages ne sort de l'appareil. */
export class CitySim {
  readonly sim: Simulation;
  readonly host: Host;
  readonly speed = signal(1);
  /** Position du personnage joué : ce que donnerait le GPS de son téléphone. */
  readonly gps = signal<[lon: number, lat: number] | null>(null);
  player = '';
  private timer: ReturnType<typeof setInterval>;
  private last = performance.now();

  constructor(network: Network, display: Display, pace: number) {
    this.sim = new Simulation(network, { display, places: PLACES, seed: 7 });
    this.sim.pace = pace;
    this.host = new Host(this.sim.world, { now: () => this.sim.now, route: this.sim.route });
    this.timer = setInterval(this.beat, 1000);
  }
  private beat = () => {
    const t = performance.now();
    // Au retour d'une mise en veille, la ville reprend où elle en était.
    const elapsed = Math.min(2, (t - this.last) / 1000);
    this.last = t;
    if (document.hidden) return;
    this.speed.value = this.sim.speed;
    this.host.beat(this.sim.step(elapsed));
    const at = this.sim.world.people.get(this.player)?.at;
    if (at) this.gps.value = [at.lon, at.lat];
  };
  pipe: OpenPipe = (hear) => {
    let wire: Wire | null = this.host.connect({
      send: (m) => {
        if (m.t === 'welcome') {
          this.player = m.id;
          this.sim.adopt(m.id);
        }
        hear.message(m);
      },
      close: () => hear.lost(),
    });
    hear.open();
    return {
      send: (m) => void wire?.receive(m).then(() => (this.speed.value = this.sim.speed)),
      close: () => {
        wire?.close();
        wire = null;
      },
    };
  };
  close() {
    clearInterval(this.timer);
  }
}
