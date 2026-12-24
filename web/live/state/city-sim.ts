import { signal } from '@preact/signals';
import type { Happening } from '../../../core/life/position.ts';
import { Host, type Wire } from '../../../core/live/host.ts';
import { Network } from '../../../core/live/network.ts';
import type { Display, Place } from '../../../core/live/protocol.ts';
import { type Gauge, Simulation } from '../../../core/live/simulation.ts';
import type { Cast } from '../../../core/local/past.ts';
import type { Town } from '../../../core/local/town.ts';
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

/** Sorties de spectacle et arrivées de train inventées, autour de l'heure d'ouverture : elles remplissent vraiment la rue. */
const outings = (start: number): Happening[] => {
  const spots: [name: string, kind: Happening['kind'], lon: number, lat: number, people: number][] = [
    ['Fin de spectacle, salle des Passerelles', 'show', 2.342, 48.8716, 1_500],
    ['Arrivée d’un train, gare de Lyon', 'train', 2.3739, 48.8447, 700],
    ['Fin de concert, salle du Quai Neuf', 'show', 2.3692, 48.8531, 1_900],
    ['Arrivée d’un train, gare du Nord', 'train', 2.3553, 48.8809, 800],
    ['Fin de match, stade du Parc', 'show', 2.2963, 48.8475, 2_400],
  ];
  return Array.from({ length: 24 }, (_, i) => {
    const [name, kind, lon, lat, people] = spots[i % spots.length];
    const from = start + (5 + i * 19) * 60_000;
    return { id: `sortie-${i}`, kind, name, at: { lon, lat }, from, to: from + 34 * 60_000, people, source: 'simulation' };
  });
};

/** Ville de simulation ouverte dans ce téléphone. Aucun de ses messages ne sort de l'appareil. */
export class CitySim {
  readonly sim: Simulation;
  readonly host: Host;
  /**
   * Registre de la ville : la plateforme entière, en mémoire, avec le passé des deux personnages. Il se charge après la carte :
   * les bilans, les points et le score sortent des mêmes opérations que sur un serveur.
   */
  readonly town: Promise<Town>;
  /** Change à chaque écriture au registre. */
  readonly changes = signal(0);
  readonly speed = signal(1);
  readonly gauge = signal<Gauge | null>(null);
  /** Position du personnage joué : ce que donnerait le GPS de son téléphone. */
  readonly gps = signal<[lon: number, lat: number] | null>(null);
  player = '';
  private timer: ReturnType<typeof setInterval>;
  private last = performance.now();
  private beats = 0;

  constructor(network: Network, display: Display, pace: number, cast: Cast) {
    this.sim = new Simulation(network, { display, places: PLACES, seed: 7, happenings: outings(Date.now()) });
    this.sim.pace = pace;
    // Les courses commencées avant l'ouverture n'entrent pas au registre : personne ne les a vues partir.
    this.sim.world.journal();
    this.sim.world.signals();
    this.town = import('./town.ts').then(({ openTown }) => openTown(this.sim, cast, () => this.changes.value++));
    this.town.catch((error) => console.error('registre de la ville', error));
    this.sim.onDrive = (id, drive, rideId) => void this.town.then((t) => t.drove(id, drive, rideId));
    this.host = new Host(this.sim.world, {
      now: () => this.sim.now,
      route: this.sim.route,
      identify: ({ profile }) => ({ id: cast[profile.role].id, profile }),
      // Le registre écrit derrière la carte : elle n'attend jamais son chargement.
      save: async (steps, signals) => {
        void this.town.then((t) => t.save(steps, signals)).catch((error) => console.error('registre', error));
      },
      call: async (id, name, input) => (await this.town).call(id, name, input),
    });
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
    this.gauge.value = this.sim.gauge;
    const at = this.sim.world.people.get(this.player)?.at;
    if (at) this.gps.value = [at.lon, at.lat];
    // Défi collectif, missions du mois : le travail périodique du serveur, toutes les vingt secondes.
    if (++this.beats % 20 === 0) void this.town.then((town) => town.tick());
    if (this.beats % 4 === 0) void Promise.all([this.town, import('./town.ts')]).then(([t, { crewTurn }]) => crewTurn(t));
  };
  pipe: OpenPipe = (hear) => {
    let wire: Wire | null = this.host.connect({
      send: (m) => {
        if (m.t === 'welcome') {
          this.player = m.id;
          this.sim.adopt(m.id);
          void this.introduce(m.id);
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
  /** Le personnage arrive avec son passé : ses points, son score, l'ancienneté de son compte. */
  private async introduce(id: string) {
    const town = await this.town;
    const person = this.sim.world.people.get(id);
    if (!person) return;
    const known = await town.introduce(id, person.profile);
    if (known.role === person.role) person.profile = known;
    this.changes.value++;
  }
  close() {
    clearInterval(this.timer);
  }
}
