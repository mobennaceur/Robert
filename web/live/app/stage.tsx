import { effect } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { type LngLat, tilesIn } from '../../../core/live/grid.ts';
import type { City } from '../map/city.ts';
import { since } from '../map/path.ts';
import { at, client, driver, goTo, here, network, role, say, session, show, theme, view, world } from '../state/app.ts';
import { inParis, nameOf } from '../state/where.ts';
import { dockSize } from '../ui/dock.tsx';
import {
  carNow,
  cleanSeen,
  clientPicture,
  clientTags,
  driverPicture,
  driverTags,
  openRequest,
  type Tag,
  waysSeen,
} from './picture.ts';

export let map: City | null = null;
/** La carte suit la situation tant que la personne ne l'a pas déplacée. */
let held = false;
const watchers = new Set<(held: boolean) => void>();
const hold = (on: boolean) => {
  held = on;
  for (const w of watchers) w(on);
};

/** Premier point libre sous l'en-tête, qui descend plus bas sur un iPhone à cause de l'encoche. */
const roof = () => (document.querySelector('.haut')?.getBoundingClientRect().bottom ?? 58) + 10;

/** Cadre la carte sur ce qui compte dans la situation en cours. */
export function look(ms = 1000) {
  const c = map;
  if (!c || view.value?.name === 'pick') return;
  hold(false);
  const top = roof();
  const room = { top: top + 56, bottom: Math.min(dockSize.value + 34, innerHeight * 0.68), left: 48, right: 64 };
  const v = view.value?.name;
  const ride = client.value?.ride ?? driver.value?.ride;
  const mine = here.value ? at(here.value) : null;
  if (ride) {
    const car = carNow(ride)?.at;
    if (ride.state === 'approach' && ride.approach) {
      // Tout ce qui reste à parcourir, et pas seulement les deux bouts : la route fait parfois un détour.
      const left = car ? since(ride.approach.line, car) : ride.approach.line;
      return c.frame(
        [...(left as LngLat[]), at(ride.from)],
        { ...room, top: top + 102, left: 84, right: 84 },
        { pitch: 42, maxZoom: 15.6, ms },
      );
    }
    if (ride.state === 'onboard' && car) return follow(ms);
    return c.go(at(ride.state === 'arrived' ? ride.from : ride.to), {
      zoom: 16.4,
      pitch: 50,
      bearing: -20,
      room: { bottom: room.bottom },
      ms,
    });
  }
  const s = client.value?.search;
  if (s) return c.frame([...s.route.line, at(s.from), at(s.to)], room, { pitch: 26, ms });
  if (v === 'where') return;
  const d = driver.value;
  const r = openRequest();
  if (r && d) {
    if (mine)
      return c.frame([...r.line, mine, ...(d.direction ? [at(d.direction.to)] : [])] as LngLat[], room, { pitch: 26, ms });
  }
  if (d?.direction?.line && mine) return c.frame([mine, ...(d.direction.line as LngLat[])], room, { pitch: 30, ms });
  if (mine)
    c.go(mine, {
      zoom: role.value === 'driver' ? 12.4 : 12.5,
      pitch: 36,
      bearing: role.value === 'driver' ? 0 : -10,
      room: { top: top - 8, bottom: room.bottom },
      ms,
    });
}
/** À bord, la carte se place derrière la voiture et tourne avec elle. */
function follow(ms: number) {
  const ride = client.value?.ride ?? driver.value?.ride;
  const car = ride && carNow(ride);
  if (!car || !map) return;
  const [a, b] = [car.at, car.ahead];
  const bearing = (Math.atan2((b[0] - a[0]) * 0.658, b[1] - a[1]) * 180) / Math.PI;
  // La voiture se tient dans le bas de la partie visible : la route devant elle occupe le reste.
  const ahead = (innerHeight - dockSize.value) * 0.42;
  map.go(a, { zoom: 15.6, pitch: 56, bearing, room: { bottom: dockSize.value - 20 }, ahead, ms, steady: ms < 1200 });
}

/** Tuiles visibles, demandées au monde quand la carte s'arrête. */
function watchFrame(c: City) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const ask = () => {
    clearTimeout(timer);
    timer = setTimeout(() => session.value?.frame(tilesIn(c.box())), 250);
  };
  ask();
  return c.onMove(ask);
}

/** Appui long : le point touché devient la destination. Un doigt qui glisse déplace la carte, comme partout ailleurs. */
function onHold(el: HTMLElement, run: (at: [number, number]) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let from: [number, number] | null = null;
  const stop = () => {
    clearTimeout(timer);
    from = null;
  };
  el.addEventListener('pointerdown', (e) => {
    stop();
    if (!e.isPrimary) return;
    const point: [number, number] = [e.clientX, e.clientY];
    from = point;
    timer = setTimeout(() => from && run(point), 550);
  });
  el.addEventListener('pointermove', (e) => from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 9 && stop());
  for (const end of ['pointerup', 'pointercancel']) el.addEventListener(end, stop);
}
async function aimAt(c: City, point: [number, number]) {
  const free = role.value === 'client' && !view.value && (client.value?.state === 'present' || client.value?.state === 'search');
  if (!free) return;
  navigator.vibrate?.(12);
  const [lon, lat] = c.unproject(point);
  if (world.value === 'simulation' && !inParis({ lon, lat })) return say('La simulation ne connaît que les rues de Paris.');
  goTo(await nameOf({ lon, lat }));
}

function Tags({ city }: { city: City }) {
  const [tags, setTags] = useState<Tag[]>([]);
  const refs = useRef(new Map<string, HTMLElement>());
  useEffect(
    () =>
      effect(() => {
        const next = role.value === 'client' ? clientTags(goTo) : driverTags((id) => show({ name: 'request', id }));
        setTags(view.value && view.value.name !== 'request' ? [] : next.sort((a, b) => a.rank - b.rank).slice(0, 24));
      }),
    [],
  );
  useEffect(() => {
    /** Une étiquette déjà lue garde sa place : deux voisines ne se remplacent pas à chaque image. */
    const kept = new Set<string>();
    const weight = (t: Tag) => t.rank - (kept.has(t.id) ? 4 : 0);
    const place = () => {
      const taken: [number, number, number, number][] = [];
      const width = document.documentElement.clientWidth;
      // Les étiquettes commencent sous l'en-tête et laissent le « i » des sources à découvert.
      const top = roof();
      const sources = document.querySelector('.maplibregl-ctrl-attrib')?.getBoundingClientRect();
      if (sources?.width) taken.push([sources.left, sources.top, sources.width, sources.height]);
      // La phrase d'accueil occupe le bas de la carte : aucune étiquette ne passe dessous.
      const talk = document.querySelector('.phrase')?.getBoundingClientRect().top;
      const floor = talk ? talk - 50 : innerHeight - dockSize.value - 74;
      let ways = 0;
      let clean = 0;
      /** Dernière partie visible d'un ruban, en laissant la place d'écrire. */
      const along = (line: Tag['line']) => {
        if (!line) return null;
        const step = Math.max(1, Math.floor(line.length / 40));
        for (let i = line.length - 1; i >= 0; i -= step) {
          const p = city.project(line[i] as LngLat);
          if (p.x > 14 && p.x < width - 40 && p.y > top + 18 && p.y < floor) return p;
        }
        return null;
      };
      for (const t of [...tags].sort((a, b) => weight(a) - weight(b))) {
        const el = refs.current.get(t.id);
        if (!el) continue;
        const p = t.line ? along(t.line) : city.project(t.at);
        if (!p) {
          kept.delete(t.id);
          el.style.opacity = '0';
          el.style.visibility = 'hidden';
          continue;
        }
        if (t.line) ways++;
        if (t.line && t.clean) clean++;
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        const inside = p.x > -10 && p.x < width + 10 && p.y > top - 10 && p.y < floor + 60;
        const right = t.anchor !== 'gauche' && p.x + 16 + w < width - 8;
        const x = t.anchor === 'haut' ? p.x - w / 2 : right ? p.x + 16 : p.x - w - 16;
        const y = t.anchor === 'haut' ? p.y - 54 : p.y - h / 2;
        const box: [number, number, number, number] = [
          Math.max(8, x),
          Math.min(floor + (talk ? 12 : 66) - h, Math.max(top, y)),
          w,
          h,
        ];
        // Deux étiquettes ne se couvrent jamais : la moins utile s'efface.
        const free = !taken.some(
          ([a, b, c, d]) => box[0] < a + c + 6 && a < box[0] + w + 6 && box[1] < b + d + 5 && b < box[1] + h + 5,
        );
        const show = inside && free;
        if (show) taken.push(box);
        if (show) kept.add(t.id);
        else kept.delete(t.id);
        el.style.transform = `translate(${Math.round(box[0])}px, ${Math.round(box[1])}px)`;
        el.style.opacity = show ? '1' : '0';
        el.style.visibility = show ? 'visible' : 'hidden';
        el.style.pointerEvents = t.onClick ? 'auto' : 'none';
      }
      // Avant la première image de la ville, rien n'est annoncé.
      const known = !!session.value?.city.value.size;
      if (known && waysSeen.value !== ways) waysSeen.value = ways;
      if (known && cleanSeen.value !== clean) cleanSeen.value = clean;
    };
    place();
    const off = city.onMove(place);
    const eye = new ResizeObserver(place);
    eye.observe(document.documentElement);
    return () => {
      off();
      eye.disconnect();
    };
  }, [city, tags]);
  return (
    <div class="etiquettes">
      {tags.map((t) => (
        <button
          type="button"
          key={t.id}
          tabIndex={t.onClick ? 0 : -1}
          class={`etiquette ${t.warm ? 'chaud' : ''}`}
          onClick={t.onClick}
          ref={(el) => {
            if (el) refs.current.set(t.id, el);
            else refs.current.delete(t.id);
          }}
        >
          {t.text}
          {t.small && <small>{t.small}</small>}
        </button>
      ))}
    </div>
  );
}

/** Branche la carte sur la situation. Rend la fonction qui la débranche. */
function animate(c: City, el: HTMLElement, setAway: (away: boolean) => void) {
  map = c;
  c.overlay.picture = () => (role.value === 'client' ? clientPicture() : driverPicture());
  // Un panneau ouvert en grand ne laisse voir qu'une bande de carte : elle bouge encore, et la batterie est ménagée.
  c.overlay.rhythm = () => (innerWidth < 760 && dockSize.peek() > innerHeight * 0.8 ? 200 : 30);
  el.addEventListener('pointermove', (e) => e.buttons && hold(true));
  el.addEventListener('wheel', () => hold(true), { passive: true });
  onHold(el, (point) => void aimAt(c, point));
  watchers.add(setAway);
  let last = '';
  let strayed = false;
  let framed = dockSize.peek();
  const stops = [
    effect(() => c.setTheme(theme.value)),
    watchFrame(c),
    effect(() => {
      if (session.value?.state.value === 'live') session.value.frame(tilesIn(c.box()));
    }),
    // Une nouvelle étape recadre la carte. Un simple changement de position ne la déplace pas.
    effect(() => {
      const ride = client.value?.ride ?? driver.value?.ride;
      const key = [
        role.value,
        ride?.state,
        client.value?.search?.to.label,
        driver.value?.direction?.to.label,
        !!driver.value?.direction?.line,
        openRequest()?.id,
        here.value?.label,
      ].join('|');
      if (key === last) return;
      last = key;
      setTimeout(() => look(), 40);
    }),
    // Choisir un point approche la carte de la rue : de retour à l'accueil, elle reprend son cadre.
    effect(() => {
      const name = view.value?.name;
      if (name === 'pick') strayed = true;
      else if (strayed && (!name || name === 'request')) {
        strayed = false;
        setTimeout(() => look(), 40);
      }
    }),
    // Le panneau grandit ou rétrécit : ce qui comptait à l'écran ne doit pas passer dessous.
    effect(() => {
      const h = dockSize.value;
      if (Math.abs(h - framed) < 24 || h > innerHeight * 0.7) return;
      framed = h;
      if (!held) setTimeout(() => !held && look(600), 60);
    }),
  ];
  let beats = 0;
  const chase = setInterval(() => {
    const ride = client.value?.ride ?? driver.value?.ride;
    if (held || document.hidden || !ride) return;
    if (ride.state === 'onboard') follow(1050);
    else if (ride.state === 'approach' && ++beats % 3 === 0) look(1500);
  }, 1000);
  return () => {
    for (const s of stops) s();
    clearInterval(chase);
    watchers.delete(setAway);
    map = null;
    c.destroy();
  };
}

export function Stage() {
  const host = useRef<HTMLDivElement>(null);
  const [city, setCity] = useState<City | null>(null);
  const [away, setAway] = useState(false);
  useEffect(() => {
    let off = () => {};
    let gone = false;
    // Le moteur de carte pèse plus que tout le reste : l'écran s'affiche sans l'attendre.
    import('../map/city.ts').then(({ City }) => {
      if (gone) return;
      const el = host.current as HTMLDivElement;
      const start = here.value ? at(here.value) : ([2.3505, 48.8605] as LngLat);
      const c = new City(el, { theme: theme.value, network: network.value, center: start, zoom: 12.6, pitch: 36 });
      setCity(c);
      off = animate(c, el, setAway);
    });
    return () => {
      gone = true;
      off();
    };
  }, []);
  return (
    <>
      <div class="ville" ref={host} />
      {city && <Tags city={city} />}
      {away && view.value?.name !== 'pick' && (
        <button type="button" class="recentrer" onClick={() => look()} aria-label="Recentrer la carte">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3L19 20L12 16L5 20Z" />
          </svg>
        </button>
      )}
    </>
  );
}
