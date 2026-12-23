import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Network } from '../../../core/live/network.ts';
import { Monogram } from '../../design/brand.tsx';
import { City } from '../map/city.ts';
import type { Theme } from '../map/style.ts';
import { Face } from '../ui/dock.tsx';
import { SCENES, type Tag, World } from './scenes.tsx';

const params = new URLSearchParams(location.search);
const read = () => SCENES.find((s) => s.id === location.hash.slice(1)) ?? SCENES[0];

function Tags({ city, tags }: { city: City; tags: Tag[] }) {
  const refs = useRef<(HTMLElement | null)[]>([]);
  useEffect(() => {
    const place = () =>
      tags.forEach((t, i) => {
        const el = refs.current[i];
        if (!el) return;
        const p = city.map.project(t.at);
        const w = el.offsetWidth;
        const x = t.anchor === 'gauche' ? p.x - w - 16 : t.anchor === 'haut' ? p.x - w / 2 : p.x + 16;
        const limit = document.getElementById('scene')!.clientWidth - w - 8;
        const y = t.anchor === 'haut' ? p.y - 52 : p.y - 14;
        el.style.transform = `translate(${Math.round(Math.max(8, Math.min(limit, x)))}px, ${Math.round(Math.max(96, y))}px)`;
        // Une étiquette sans son lieu à l'écran ne dirait rien.
        el.style.opacity = p.x < -30 || p.x > limit + w + 40 || p.y < 40 ? '0' : '1';
      });
    place();
    city.map.on('render', place);
    return () => {
      city.map.off('render', place);
    };
  }, [city, tags]);
  return (
    <>
      {tags.map((t, i) => (
        <span
          key={i}
          class={`etiquette ${t.warm ? 'chaud' : ''}`}
          ref={(el) => {
            refs.current[i] = el;
          }}
        >
          {t.text}
        </span>
      ))}
    </>
  );
}

function Stage({ city, world }: { city: City; world: World }) {
  const [scene, setScene] = useState(read);
  useEffect(() => {
    const change = () => setScene(read());
    addEventListener('hashchange', change);
    return () => removeEventListener('hashchange', change);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.nu = scene.bare ? 'oui' : 'non';
    const began = performance.now();
    const fixed = params.get('instant');
    city.overlay.picture = () => scene.picture(world, fixed ? Number(fixed) : 30 + (performance.now() - began) / 1000);
    const t = setTimeout(() => scene.view(city, world), 60);
    return () => clearTimeout(t);
  }, [scene]);
  const index = SCENES.indexOf(scene);
  return (
    <>
      {scene.tags && <Tags key={scene.id} city={city} tags={scene.tags(world)} />}
      {scene.phrase && <p class="phrase">{scene.phrase}</p>}
      {scene.ui}
      {!scene.bare && (
        <header class="haut">
          <a href={`#${SCENES[(index + SCENES.length - 1) % SCENES.length].id}`} aria-label="Écran précédent">
            <Monogram size={40} />
          </a>
          <a class="monde" href={`#${SCENES[(index + 1) % SCENES.length].id}`}>
            Simulation
          </a>
          <span class="moi">
            <Face letter={scene.side === 'client' ? 'C' : 'N'} tone={scene.side === 'client' ? 'chaud' : 'froid'} />
          </span>
        </header>
      )}
      {scene.bare && (
        <a class="suite" href={`#${SCENES[index + 1].id}`}>
          Écran suivant
        </a>
      )}
    </>
  );
}

async function start() {
  const light = (params.get('lumiere') as Theme) || 'nuit';
  document.documentElement.dataset.lumiere = light;
  const data = await fetch(new URL('reseau/paris.bin', document.baseURI)).then((r) => r.arrayBuffer());
  const network = new Network(data);
  await Promise.all(['600 20px "Red Hat Display"', '500 16px "Figtree"'].map((f) => document.fonts.load(f)));
  const world = new World(network);
  const host = document.getElementById('ville')!;
  const city = new City(host, { theme: light, network, center: [2.3505, 48.8605], zoom: 12, pitch: 30 });
  render(<Stage city={city} world={world} />, document.getElementById('facade')!);
  city.overlay.still = params.has('instant');
  await city.ready;
  document.documentElement.dataset.pret = 'oui';
}
start();
