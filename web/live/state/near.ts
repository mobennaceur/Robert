import { effect, signal } from '@preact/signals';
import { RELAYS } from '../../../core/live/room.ts';
import { forRelative, forRescue, forSharing, type Situation, smsLink, whatsappLink } from '../../../core/safe/alarm.ts';
import { type Beacon, beaconText, beaconTopics, newBeacon, Seal } from '../../../core/safe/beacon.ts';
import { type FromRelative, snapshotOf } from '../../../core/safe/share.ts';
import { pocket } from '../../platform/storage.ts';
import { clock } from '../ui/words.ts';
import { client, driver, kind, me, profile, say, send, server, session } from './app.ts';
import { act } from './desk.ts';
import { type Mqtt, openMqtt } from './mqtt.ts';
import { ownRelay } from './room.ts';

/** Proches, partage de la course et textes d'alerte. Les numéros restent dans ce téléphone : aucun serveur ne les reçoit. */
export type Relative = { id: string; name: string; phone: string; fictional?: boolean };
type Guard = { relatives: Relative[]; auto: boolean; code: string };
const SOFIA: Relative = { id: 'sofia', name: 'Sofia', phone: '', fictional: true };
const BLANK: Guard = { relatives: [], auto: false, code: '' };

const read = (key: string, empty: Guard): Guard => {
  try {
    return { ...empty, ...JSON.parse(pocket.get(key) ?? '{}') };
  } catch {
    return empty;
  }
};
/** Dans la simulation, une proche inventée répond ; les vrais proches et le vrai code n'y entrent pas. */
const played = signal<Guard>(read('garde.essai', { relatives: [SOFIA], auto: true, code: '2580' }));
const real = signal<Guard>(read('garde', BLANK));
effect(() => pocket.set('garde.essai', JSON.stringify(played.value)));
effect(() => pocket.set('garde', JSON.stringify(real.value)));
export const guard = () => (kind.value === 'simulation' ? played.value : real.value);
export const setGuard = (change: Partial<Guard>) => {
  const s = kind.value === 'simulation' ? played : real;
  s.value = { ...s.value, ...change };
};

// Partage en cours

export type Follower = { name: string; openedAt: number | null; alarmSeenAt: number | null };
/** `local` : la proche inventée suit la course sans qu'aucun message ne quitte le téléphone. Le relais ne s'ouvre qu'à la demande. */
export type Sharing = {
  rideId: string;
  link: string | null;
  followers: Follower[];
  state: 'local' | 'opening' | 'ready' | 'failed';
};
export const sharing = signal<Sharing | null>(null);
const SEND_MS = 3_000;

let relay: Mqtt | null = null;
let seal: Seal | null = null;
let beacon: Beacon | null = null;
let timer: ReturnType<typeof setInterval> | undefined;

const rideNow = () => (client.value ?? driver.value)?.ride ?? null;
const alarmNow = () => (client.value ?? driver.value)?.alarm ?? null;
/** Photographie de la course. Une alerte levée sous contrainte reste vraie pour les proches. */
let forced: { level: 'watch' | 'danger'; at: number } | null = null;
export const keepAlarm = (a: typeof forced) => {
  forced = a;
};
export function snapshot() {
  const ride = rideNow();
  if (!ride) return null;
  const a = alarmNow();
  const alarm = a ? { ...a, duress: false } : forced ? { id: '', seen: [], ...forced, duress: true } : null;
  const realm = kind.value === 'simulation' ? 'simulation' : kind.value === 'room' ? 'room' : 'real';
  return snapshotOf({ realm, now: session.value?.now() ?? Date.now(), ride, alarm, profile: profile.value });
}

/** Dernier proche qui a ouvert un lien : la preuve du partage, gardée le temps de la visite. */
export const lastFollower = signal<{ name: string; at: number } | null>(null);
const heard = (m: FromRelative) => {
  const s = sharing.value;
  if (!s) return;
  const now = Date.now();
  const old = s.followers.find((f) => f.name === m.name);
  const f: Follower = {
    name: m.name,
    openedAt: old?.openedAt ?? now,
    alarmSeenAt: m.t === 'seen' ? now : (old?.alarmSeenAt ?? null),
  };
  sharing.value = { ...s, followers: [...s.followers.filter((x) => x.name !== m.name), f] };
  if (!old) {
    lastFollower.value = { name: m.name, at: session.value?.now() ?? now };
    say(`${m.name} suit votre trajet.`);
  }
  if (m.t === 'seen' && !old?.alarmSeenAt) {
    say(`${m.name} a vu votre alerte.`);
    if (alarmNow() || forced) void send({ kind: 'noted', name: m.name });
  }
};

/** Dernière photographie, renvoyée quelque temps après l'arrivée pour que le proche voie la fin. */
let last: ReturnType<typeof snapshot> = null;
async function publish() {
  const now = snapshot();
  if (now) last = now;
  else if (last && !last.over) {
    const end = me.value?.last;
    last = { ...last, now: session.value?.now() ?? Date.now(), over: { state: end?.state ?? 'done', at: end?.at ?? Date.now() } };
  }
  if (last && seal && beacon && relay) relay.publish(beaconTopics(beacon.room).view, await seal.close(last, 'view'));
}

/** Ouvre le suivi chez le premier relais qui répond. Vide si aucun ne répond : le message part alors sans lien. */
function openRelay(address: string): Promise<boolean> {
  return new Promise((ok) => {
    const b = newBeacon(address);
    const s = new Seal(b);
    const { back } = beaconTopics(b.room);
    const mine = openMqtt(address, back, {
      open: () => {
        [relay, seal, beacon] = [mine, s, b];
        ok(true);
      },
      message: (_, data) => void s.open<FromRelative>(data, 'back').then((m) => m && heard(m)),
      lost: () => {
        ok(false);
        // Le lien déjà envoyé doit continuer de fonctionner : même salon, même clé.
        if (relay === mine) again(b, s);
      },
    });
  });
}
function again(b: Beacon, s: Seal) {
  relay = null;
  setTimeout(() => {
    if (beacon !== b || !sharing.value) return;
    const mine = openMqtt(b.relay, beaconTopics(b.room).back, {
      open: () => {
        relay = mine;
        void publish();
      },
      message: (_, data) => void s.open<FromRelative>(data, 'back').then((m) => m && heard(m)),
      lost: () => (relay === mine || !relay) && again(b, s),
    });
  }, 2_500);
}
const page = (rest: string) => new URL(`proche.html#${rest}`, document.baseURI).href;

/** Prépare le lien de la course en cours, une seule fois par course. `reach` : ouvrir vraiment un chemin vers un autre téléphone. */
export async function openSharing(reach = true): Promise<void> {
  const ride = rideNow();
  if (!ride) return;
  const old = sharing.value?.rideId === ride.id ? sharing.value : null;
  if (old && (!reach || old.state === 'opening' || old.state === 'ready')) return;
  if (!old) closeSharing();
  const followers = old?.followers ?? [];
  sharing.value = { rideId: ride.id, link: null, followers, state: reach ? 'opening' : 'local' };
  if (!reach) return;
  let link: string | null = null;
  if (kind.value === 'server') {
    const made = await act('safe.share', { id: ride.id, name: 'Proche' });
    link = made && page(`/t/${made.id}${server && server !== location.origin ? `@${encodeURIComponent(server)}` : ''}`);
  } else
    for (const address of ownRelay.value ? [ownRelay.value] : RELAYS)
      if (await openRelay(address)) {
        link = page(`/s/${beaconText(beacon as Beacon)}`);
        break;
      }
  if (sharing.value?.rideId !== ride.id) return;
  sharing.value = { ...sharing.value, link, state: link ? 'ready' : 'failed' };
  if (link && beacon) {
    void publish();
    timer = setInterval(() => void publish(), SEND_MS);
  }
}
export function closeSharing() {
  clearInterval(timer);
  relay?.close();
  relay = null;
  beacon = null;
  seal = null;
  last = null;
  forced = null;
  sharing.value = null;
}
// Trente minutes après l'arrivée, le lien ne montre plus rien.
let ending: ReturnType<typeof setTimeout> | undefined;
effect(() => {
  const ride = (client.value ?? driver.value)?.ride ?? null;
  const s = sharing.value;
  clearTimeout(ending);
  if (!s) return;
  if (ride && ride.id !== s.rideId) return closeSharing();
  if (!ride) ending = setTimeout(closeSharing, 30 * 60_000);
});
// Un changement d'étape ou une alerte part tout de suite, sans attendre le prochain envoi.
effect(() => {
  const m = client.value ?? driver.value;
  void [m?.ride?.state, m?.ride?.safe.check?.stage, m?.alarm?.level];
  if (sharing.peek()?.link) void publish();
});

// Une nouvelle alerte attend de nouvelles réponses : avoir vu la précédente ne compte pas.
let alarmId = '';
effect(() => {
  const id = (client.value ?? driver.value)?.alarm?.id ?? '';
  if (!id || id === alarmId) return;
  alarmId = id;
  const s = sharing.peek();
  if (s) sharing.value = { ...s, followers: s.followers.map((f) => ({ ...f, alarmSeenAt: null })) };
});

/** La proche inventée de la simulation ouvre le lien, puis voit l'alerte. Un vrai proche, lui, répond depuis son téléphone. */
effect(() => {
  const s = sharing.value;
  if (kind.value !== 'simulation' || !s || !guard().relatives.some((r) => r.fictional)) return;
  const known = s.followers.find((f) => f.name === SOFIA.name);
  if (!known) setTimeout(() => sharing.value?.rideId === s.rideId && heard({ t: 'hello', name: SOFIA.name }), 5_000);
  const a = (client.value ?? driver.value)?.alarm;
  if (known && a && !known.alarmSeenAt) setTimeout(() => heard({ t: 'seen', name: SOFIA.name }), 6_000);
});
// Le partage automatique part dès que la voiture se met en route.
let offered = '';
effect(() => {
  const ride = client.value?.ride;
  if (!ride || offered === ride.id || !guard().auto || !guard().relatives.length) return;
  offered = ride.id;
  void openSharing(kind.value !== 'simulation');
});

// Textes

const MARK = { simulation: '[Simulation, ne pas s’inquiéter] ', room: '[Essai] ', server: '' } as const;
export function situation(): Situation {
  const ride = rideNow();
  const p = profile.value;
  const at = ride?.car?.at ?? null;
  return {
    name: p.name,
    role: p.role,
    at: at ? { lon: at[0], lat: at[1] } : null,
    near: null,
    to: ride ? ride.to.label.split(',')[0] : null,
    car: p.role === 'driver' ? p.car : (ride?.other.car ?? null),
    driver: p.role === 'driver' ? null : (ride?.other.name ?? null),
    mark: MARK[kind.value],
  };
}
export const rescueText = () => forRescue(situation());
export const alarmText = () => forRelative(situation(), sharing.value?.link ?? null);
export function sharingText() {
  const r = rideNow();
  const end =
    (session.value?.now() ?? Date.now()) + (r ? r.minutes * 60_000 + (r.state === 'onboard' ? 0 : r.route.seconds * 1000) : 0);
  return forSharing(situation(), sharing.value?.link ?? null, clock(end));
}
export const smsTo = (r: Relative, text: string) => smsLink([r.phone], text);
export const whatsappTo = (r: Relative | null, text: string) => whatsappLink(r?.phone || null, text);
