import type { ComponentChildren } from 'preact';
import type { Network } from '../../../core/live/network.ts';
import type { City } from '../map/city.ts';
import type { Head, Picture, Ribbon } from '../map/overlay.ts';
import { Act, Dock, Face } from '../ui/dock.tsx';
import { Figures } from '../ui/figures.tsx';
import { hive, type Track, Traffic, track } from './actors.ts';

type P = [number, number];
export type Tag = { at: P; text: ComponentChildren; warm?: boolean; anchor?: 'droite' | 'gauche' | 'haut' };
export type Scene = {
  id: string;
  title: string;
  side: 'client' | 'chauffeur';
  dusk?: 'jour';
  view: (city: City, w: World) => void;
  picture: (w: World, seconds: number) => Picture;
  tags?: (w: World) => Tag[];
  phrase?: ComponentChildren;
  ui: ComponentChildren;
  bare?: boolean;
};

const PLACE = {
  martyrs: [2.3402, 48.8799],
  italie: [2.3556, 48.8313],
  nord: [2.3553, 48.8809],
  ivry: [2.3672, 48.8197],
  republique: [2.3636, 48.8674],
  est: [2.3585, 48.8765],
} satisfies Record<string, P>;
const GATES: [string, P, P][] = [
  ['Montreuil', [2.338, 48.8606], [2.4118, 48.8534]],
  ['Saint-Denis', [2.3265, 48.8762], [2.3594, 48.8985]],
  ['Boulogne', [2.3195, 48.8421], [2.2572, 48.8384]],
  ['Vincennes', [2.3708, 48.8531], [2.4128, 48.8471]],
  ['Clichy', [2.3318, 48.8724], [2.3126, 48.8949]],
  ['Montrouge', [2.3412, 48.8462], [2.3256, 48.8226]],
];

export class World {
  readonly traffic: Traffic;
  readonly ride: Track;
  readonly toMe: Track;
  readonly home: Track;
  readonly back: Track;
  readonly returns: { name: string; track: Track }[];
  readonly asks: { track: Track; gain: string }[];
  readonly toStop: Track;
  constructor(n: Network) {
    const go = (a: P, b: P) => track(n.route({ lon: a[0], lat: a[1] }, { lon: b[0], lat: b[1] }));
    this.traffic = new Traffic(n, 34, 7);
    this.ride = go(PLACE.martyrs, PLACE.italie);
    this.toMe = go(PLACE.nord, PLACE.martyrs);
    this.home = go(PLACE.italie, PLACE.ivry);
    this.back = go(PLACE.nord, PLACE.ivry);
    this.returns = GATES.map(([name, a, b]) => ({ name, track: go(a, b) }));
    this.asks = [
      { track: this.ride, gain: '+19 €' },
      { track: go([2.3474, 48.8719], [2.3951, 48.8484]), gain: '+14 €' },
      { track: go([2.3719, 48.8702], [2.3306, 48.8443]), gain: '+16 €' },
    ];
    this.toStop = go(PLACE.est, [2.3492, 48.8625]);
  }
}

const back = (w: World, alpha: (name: string) => number): Ribbon[] =>
  w.returns.map((r) => ({
    id: `retour-${r.name}`,
    line: r.track.line,
    tone: 'froid',
    fuzzy: true,
    alpha: alpha(r.name),
    width: 8,
  }));
const nadia = (t: Track, m: number, extra: Partial<Head> = {}): Head => ({
  id: 'nadia',
  at: t.at(m),
  ahead: t.at(m + 40),
  letter: 'N',
  tone: 'froid',
  electric: true,
  ...extra,
});
const none: Picture = { ribbons: [], cars: [], heads: [], zones: [], dots: [], link: null };
const low = { top: 120, bottom: 330, left: 46, right: 62 };

const Offer = ({
  letter,
  name,
  price,
  line,
  wait,
  on,
  electric,
}: {
  letter: string;
  name: string;
  price: string;
  line: string;
  wait: string;
  on?: boolean;
  electric?: boolean;
}) => (
  <li>
    <button type="button" class="offre" aria-pressed={!!on}>
      <Face letter={letter} tone="froid" electric={electric} />
      <span class="fort">{name}</span>
      <span class="prix">{price}</span>
      <small>{line}</small>
      <small>{wait}</small>
    </button>
  </li>
);

const HEAT = hive([2.3522, 48.8655], 520, [
  [0, 0, 3, 3],
  [1, 0, 2, 4],
  [-1, 0, 2, 2],
  [0, 1, 1, 9],
  [-1, 1, 2, 3],
  [-2, 1, 1, 6],
  [1, -1, 1, 7],
  [0, -1, 1, 5],
  [-2, 2, 3, 2],
  [-1, 2, 1, 8],
  [2, -1, 1, 6],
  [2, -2, 2, 2],
  [-3, 3, 1, 5],
  [1, 1, 1, 6],
]);

export const SCENES: Scene[] = [
  {
    id: 'accueil',
    title: 'La ville à l’ouverture',
    side: 'client',
    view: (c) => c.go([2.3505, 48.8605], { zoom: 12.35, pitch: 38, bearing: -14, room: { bottom: 230 } }),
    picture: (w, s) => ({
      ...none,
      cars: w.traffic.at(s),
      ribbons: [
        ...back(w, (n) => (n === 'Clichy' ? 0.45 : 0.95)),
        { id: 'nadia', line: w.back.line, tone: 'froid', fuzzy: true, width: 9 },
      ],
      dots: [{ id: 'moi', at: PLACE.martyrs, kind: 'moi' }],
    }),
    tags: (w) => [
      {
        at: w.back.at(w.back.meters),
        text: (
          <>
            Ivry<small>dans 7 min</small>
          </>
        ),
      },
      {
        at: w.returns[0].track.at(9e9),
        text: (
          <>
            Montreuil<small>12 min</small>
          </>
        ),
        anchor: 'gauche',
      },
      {
        at: w.returns[1].track.at(9e9),
        text: (
          <>
            Saint-Denis<small>4 min</small>
          </>
        ),
      },
      { at: w.returns[2].track.at(9e9), text: 'Boulogne' },
    ],
    phrase: (
      <>
        <b>34 voitures</b> en ville. <b>7 rentrent à vide</b> et peuvent vous prendre en chemin.
      </>
    ),
    ui: (
      <Dock tone="chaud" lit={0.1} label="Destination">
        <button type="button" class="question">
          Où allez-vous ?
        </button>
        <div class="lieux">
          {['Maison', 'Bureau', 'Gare de Lyon', 'Orly'].map((l) => (
            <button key={l} type="button" class="lieu">
              {l}
            </button>
          ))}
        </div>
      </Dock>
    ),
  },
  {
    id: 'offres',
    title: 'Destination choisie',
    side: 'client',
    view: (c, w) => c.frame([...w.ride.line, PLACE.nord, PLACE.ivry], { ...low, bottom: 400 }, { pitch: 30, bearing: -8 }),
    picture: (w, s) => ({
      ...none,
      cars: w.traffic.at(s).map((c) => ({ ...c, alpha: 0.35 })),
      ribbons: [
        ...back(w, () => 0.1),
        { id: 'approche', line: w.toMe.line, tone: 'froid', fuzzy: true, width: 8 },
        { id: 'suite', line: w.home.line, tone: 'froid', width: 8, alpha: 0.8 },
        { id: 'trajet', line: w.ride.line, tone: 'chaud', width: 11, side: 0.5 },
        { id: 'nadia', line: w.ride.line, tone: 'froid', width: 8, side: -0.62, alpha: 0.85 },
      ],
      dots: [
        { id: 'd', at: PLACE.martyrs, kind: 'depart' },
        { id: 'a', at: PLACE.italie, kind: 'arrivee' },
      ],
    }),
    tags: () => [
      { at: PLACE.italie, text: 'Place d’Italie, 18:41', warm: true },
      { at: PLACE.ivry, text: 'Nadia rentre à Ivry' },
    ],
    ui: (
      <Dock tone="chaud" lit={0.42} label="Offres">
        <ul class="offres">
          <Offer
            letter="N"
            name="Nadia est sur sa route"
            price="19,50 €"
            line="rentre à Ivry, Mégane électrique"
            wait="dans 7 min"
            on
            electric
          />
          <Offer letter="K" name="Karim vient pour vous" price="28 €" line="hybride, parle anglais" wait="dans 4 min" />
          <Offer
            letter="S"
            name="Sofia vient pour vous"
            price="31 €"
            line="Tesla, votre chauffeuse de mardi"
            wait="dans 9 min"
            electric
          />
        </ul>
        <Act tone="chaud" side="19,50 €">
          Monter avec Nadia
        </Act>
      </Dock>
    ),
  },
  {
    id: 'approche',
    title: 'Le chauffeur arrive',
    side: 'client',
    view: (c, w) =>
      c.frame(
        [...w.toMe.line, PLACE.martyrs],
        { ...low, top: 170, bottom: 400, left: 70, right: 70 },
        { pitch: 48, bearing: 18, maxZoom: 15.4 },
      ),
    picture: (w, s) => {
      const m = 420 + ((s * 16) % 700);
      return {
        ...none,
        ribbons: [
          { id: 'approche', line: w.toMe.line, tone: 'froid', from: m / w.toMe.meters, width: 12 },
          { id: 'trajet', line: w.ride.line, tone: 'chaud', width: 12 },
        ],
        heads: [nadia(w.toMe, m, { size: 22 })],
        dots: [{ id: 'moi', at: PLACE.martyrs, kind: 'moi' }],
      };
    },
    tags: () => [
      {
        at: PLACE.martyrs,
        text: (
          <>
            Vous<small>devant la boulangerie</small>
          </>
        ),
        warm: true,
        anchor: 'haut',
      },
    ],
    ui: (
      <Dock tone="froid" lit={0.55} label="Approche">
        <div class="ligne">
          <div class="mesure">
            <Figures value="4" height={74} tone="froid" label="4 minutes" />
            <span>
              minutes
              <br />
              avant Nadia
            </span>
          </div>
          <Face letter="N" tone="froid" electric />
        </div>
        <div>
          <h2>Mégane électrique bleue, GK-482-RB</h2>
          <p class="doux">Elle tourne rue de Maubeuge. Sortez dans 2 minutes.</p>
        </div>
        <div class="actions">
          {['Écrire', 'Appeler', 'Partager le trajet'].map((l) => (
            <button key={l} type="button" class="calme">
              {l}
            </button>
          ))}
        </div>
      </Dock>
    ),
  },
  {
    id: 'rendez-vous',
    title: 'Se reconnaître dans la rue',
    side: 'client',
    bare: true,
    view: () => undefined,
    picture: () => none,
    ui: (
      <div class="signal">
        <svg
          class="fond"
          viewBox="0 0 402 874"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
          stroke-width="46"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="s1" x1="0" y1="1" x2="1" y2="0">
              <stop stop-color="#FFB02E" />
              <stop offset=".5" stop-color="#FE7C4C" />
              <stop offset="1" stop-color="#FC08C6" />
            </linearGradient>
            <linearGradient id="s2" x1="0" y1="1" x2="1" y2="0">
              <stop stop-color="#5B50E6" />
              <stop offset=".5" stop-color="#2F8BF5" />
              <stop offset="1" stop-color="#1FC2FF" />
            </linearGradient>
          </defs>
          <path stroke="url(#s1)" d="M40 560V200A150 150 0 0 1 190 50H440" />
          <path stroke="url(#s2)" d="M134 560V224A80 80 0 0 1 214 144H440" />
          <path stroke="url(#s1)" d="M228 560V290A52 52 0 0 1 280 238H440" />
        </svg>
        <p>Levez votre téléphone. Nadia voit le même signal sur le sien.</p>
        <p class="plaque">GK-482-RB</p>
        <h2>Mégane électrique bleue, à 60 mètres sur votre droite</h2>
        <button type="button" class="agir union">
          <span>Je suis à bord</span>
        </button>
      </div>
    ),
  },
  {
    id: 'a-bord',
    title: 'À bord',
    side: 'client',
    view: (c, w) => {
      const at = w.ride.at(2650);
      const to = w.ride.at(2950);
      const b = (Math.atan2((to[0] - at[0]) * 0.658, to[1] - at[1]) * 180) / Math.PI;
      c.go(at, { zoom: 16.1, pitch: 62, bearing: b, room: { bottom: 200 } });
    },
    picture: (w, s) => {
      const m = 2650 + ((s * 9) % 240);
      return {
        ...none,
        ribbons: [{ id: 'trajet', line: w.ride.line, tone: 'union', from: m / w.ride.meters, width: 17 }],
        heads: [{ id: 'nous', at: w.ride.at(m), ahead: w.ride.at(m + 30), letter: 'N', tone: 'union', size: 24 }],
      };
    },
    ui: (
      <Dock tone="union" lit={0.74} label="À bord">
        <div class="ligne">
          <div class="mesure">
            <Figures value="18:41" height={56} tone="union" label="18 heures 41" />
            <span>
              à la Place
              <br />
              d’Italie
            </span>
          </div>
        </div>
        <div>
          <h2>À droite, l’Hôtel de Sens</h2>
          <p class="doux">Un boulet de canon tiré en juillet 1830 est resté planté dans sa façade.</p>
        </div>
        <div class="actions">
          {['Écouter', 'Ajouter un arrêt', 'Partager'].map((l) => (
            <button key={l} type="button" class="calme">
              {l}
            </button>
          ))}
        </div>
      </Dock>
    ),
  },
  {
    id: 'porte',
    title: 'Jusqu’à la porte',
    side: 'client',
    view: (c) => c.go(PLACE.italie, { zoom: 16.6, pitch: 50, bearing: -30, room: { bottom: 300 } }),
    picture: (w) => ({
      ...none,
      ribbons: [{ id: 'trajet', line: w.ride.line, tone: 'union', width: 15, still: true }],
      heads: [{ id: 'nadia', at: w.ride.at(w.ride.meters - 18), letter: 'N', tone: 'froid', size: 22 }],
      dots: [{ id: 'a', at: PLACE.italie, kind: 'arrivee' }],
    }),
    ui: (
      <Dock tone="union" lit={1} label="Arrivée">
        <div>
          <h1>Nadia attend que votre porte se ferme</h1>
          <p class="doux" style={{ marginTop: 8 }}>
            Elle repart quand vous confirmez, ou dans 2 minutes. Votre sœur est prévenue.
          </p>
        </div>
        <Act tone="union">Je suis rentrée</Act>
        <div class="ligne">
          <span>19,50 €, payés à Nadia</span>
          <button type="button" class="calme">
            Voir la facture
          </button>
        </div>
      </Dock>
    ),
  },
  {
    id: 'lieu',
    title: 'Un lieu paie une part du trajet',
    side: 'client',
    view: (c, w) => c.frame([...w.ride.line], { ...low, bottom: 380 }, { pitch: 34, bearing: -8 }),
    picture: (w, s) => ({
      ...none,
      cars: w.traffic.at(s).map((c) => ({ ...c, alpha: 0.3 })),
      ribbons: [{ id: 'trajet', line: w.ride.line, tone: 'chaud', width: 11 }],
      dots: [
        { id: 'd', at: PLACE.martyrs, kind: 'depart' },
        { id: 'a', at: PLACE.italie, kind: 'lieu' },
      ],
    }),
    tags: () => [{ at: PLACE.italie, text: 'Table à 20:00', warm: true }],
    ui: (
      <Dock tone="chaud" lit={0.5} label="Lieu partenaire">
        <div class="ligne">
          <h1>La Halle aux Gourmands prend 8 € sur votre trajet</h1>
        </div>
        <p class="doux">Table pour deux ce soir. Le restaurant ne paie que si vous venez. Nadia touche son prix entier.</p>
        <Act
          tone="chaud"
          side={
            <>
              <s style={{ opacity: 0.6, fontWeight: 500 }}>19,50</s> 11,50 €
            </>
          }
        >
          Y aller avec Nadia
        </Act>
      </Dock>
    ),
  },
  {
    id: 'chauffeur',
    title: 'La ville vue par le chauffeur',
    side: 'chauffeur',
    view: (c) => c.go([2.3486, 48.8668], { zoom: 12.85, pitch: 34, bearing: 0, room: { top: 60, bottom: 240 } }),
    picture: (w) => ({
      ...none,
      zones: HEAT,
      ribbons: w.asks.map((a, i) => ({ id: `d${i}`, line: a.track.line, tone: 'chaud', width: i ? 6 : 9, alpha: i ? 0.55 : 1 })),
      heads: [{ id: 'moi', at: PLACE.est, letter: 'N', tone: 'froid', size: 22, electric: true }],
    }),
    tags: (w) => [
      { at: w.asks[0].track.at(1500), text: '+19 €', warm: true, anchor: 'gauche' },
      { at: w.asks[1].track.at(2300), text: '+14 €', warm: true },
      { at: w.asks[2].track.at(3600), text: '+16 €', warm: true },
    ],
    ui: (
      <Dock tone="froid" lit={0.3} label="Autour de moi">
        <div class="trois">
          <button type="button" style={{ '--teinte': '#8f96cf' }}>
            <b>58</b>connectés
          </button>
          <button type="button" style={{ '--teinte': '#fd4a8c' }}>
            <b>13</b>cherchent
          </button>
          <button type="button" style={{ '--teinte': '#ffb02e' }}>
            <b>3</b>demandent
          </button>
          <button type="button" style={{ '--teinte': '#2b3264' }}>
            <b>9</b>en route
          </button>
        </div>
        <Act tone="froid" side="+19 €">
          Camille va vers chez vous
        </Act>
      </Dock>
    ),
  },
  {
    id: 'demande',
    title: 'Ce que la course rapporte vraiment',
    side: 'chauffeur',
    view: (c, w) => c.frame([...w.ride.line, PLACE.est, PLACE.ivry], { ...low, bottom: 430 }, { pitch: 30 }),
    picture: (w) => ({
      ...none,
      ribbons: [
        { id: 'approche', line: w.toMe.line, tone: 'froid', width: 8 },
        { id: 'trajet', line: w.ride.line, tone: 'chaud', width: 11 },
        { id: 'suite', line: w.home.line, tone: 'froid', width: 8 },
      ],
      heads: [{ id: 'moi', at: PLACE.nord, letter: 'N', tone: 'froid', size: 20, electric: true }],
      dots: [
        { id: 'd', at: PLACE.martyrs, kind: 'depart' },
        { id: 'a', at: PLACE.italie, kind: 'arrivee' },
      ],
    }),
    tags: () => [
      { at: PLACE.ivry, text: 'Chez vous' },
      { at: PLACE.martyrs, text: 'Secteur Martyrs', warm: true, anchor: 'gauche' },
    ],
    ui: (
      <Dock tone="froid" lit={0.62} label="Demande">
        <div class="ligne">
          <div class="mesure">
            <Figures value="+19" height={70} tone="froid" label="19 euros de plus" />
            <span>
              euros nets
              <br />
              sur votre retour
            </span>
          </div>
        </div>
        <p>
          Vous rentrez quand même, avec 9 minutes de détour. Votre heure passe de <b>27 €</b> à <b>41 €</b>, retour compris.
        </p>
        <Act tone="froid" side="28 s">
          Prendre Camille
        </Act>
        <button type="button" class="calme" style={{ justifySelf: 'center' }}>
          Passer, sans conséquence
        </button>
      </Dock>
    ),
  },
  {
    id: 'escale',
    title: 'Où attendre légalement',
    side: 'chauffeur',
    view: (c, w) =>
      c.frame(
        [...w.toStop.line],
        { ...low, top: 160, bottom: 380, left: 80, right: 80 },
        { pitch: 46, bearing: -16, maxZoom: 15.3 },
      ),
    picture: (w) => ({
      ...none,
      zones: hive([2.3492, 48.8625], 420, [
        [1, 0, 2, 4],
        [0, 1, 2, 3],
        [-1, 1, 1, 8],
        [1, -1, 3, 2],
      ]),
      ribbons: [{ id: 'escale', line: w.toStop.line, tone: 'froid', width: 11 }],
      heads: [{ id: 'moi', at: PLACE.est, letter: 'N', tone: 'froid', size: 21, electric: true }],
      dots: [{ id: 'e', at: w.toStop.at(9e9), kind: 'escale' }],
    }),
    tags: (w) => [
      {
        at: w.toStop.at(9e9),
        text: (
          <>
            Parking Beaubourg<small>4 min</small>
          </>
        ),
        anchor: 'gauche',
      },
    ],
    ui: (
      <Dock tone="froid" lit={0.4} label="Escale">
        <div>
          <h1>Attendez au parking Beaubourg, 9 personnes cherchent autour</h1>
          <p class="doux" style={{ marginTop: 8 }}>
            Hors de la rue, comme la loi le demande. Borne de 22 kW libre, 1 h offerte par le parking.
          </p>
        </div>
        <Act tone="froid" side="4 min">
          M’y guider
        </Act>
      </Dock>
    ),
  },
  {
    id: 'journee',
    title: 'La journée du chauffeur',
    side: 'chauffeur',
    view: (c) => c.go([2.3562, 48.8655], { zoom: 12.5, pitch: 20, room: { top: 70, bottom: 400 } }),
    picture: (w, s) => ({
      ...none,
      cars: w.traffic.at(s).map((c) => ({ ...c, alpha: 0.3 })),
      ribbons: [{ id: 'suite', line: w.back.line, tone: 'froid', width: 9 }],
      heads: [{ id: 'moi', at: PLACE.nord, letter: 'N', tone: 'froid', size: 20 }],
    }),
    ui: (
      <Dock tone="froid" lit={0.8} label="Ma journée">
        <div class="ligne">
          <div class="mesure">
            <Figures value="214" height={62} tone="froid" label="214 euros" />
            <span>
              euros nets
              <br />
              en 6 h 20
            </span>
          </div>
        </div>
        <div class="journee">
          <time>14:10</time>
          <i class="client" />
          <div>Orly, puis Bastille</div>
          <span class="prix">46 €</span>
          <time>15:05</time>
          <i />
          <div>Retour vendu, Bastille vers Nation</div>
          <span class="prix">+17 €</span>
          <time>15:32</time>
          <i class="vide" />
          <div class="doux">18 minutes à vide</div>
          <span class="doux">0 €</span>
          <time>15:50</time>
          <i class="client" />
          <div>Mme Arnaud, votre cliente du mercredi</div>
          <span class="prix">38 €</span>
        </div>
        <p class="doux">31 km à vide aujourd’hui, 22 de moins que mercredi dernier.</p>
      </Dock>
    ),
  },
];
