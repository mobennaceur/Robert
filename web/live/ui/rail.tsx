import { computed } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { openRequest } from '../app/picture.ts';
import { client, link, pending, role, show, stranger, type View, view } from '../state/app.ts';
import { railSize } from './dock.tsx';
import { type Glyph, Sign } from './glyphs.tsx';

/** Accès aux piliers, sous le pouce, sur tous les écrans où la personne n'est pas en train de saisir ou de répondre. */
type Tab = { name: Extract<View['name'], 'green' | 'safe' | 'score' | 'life' | 'rewards'> | null; text: string; sign: Glyph };
const TABS: Record<'client' | 'driver', Tab[]> = {
  client: [
    { name: null, text: 'Trajet', sign: 'ride' },
    { name: 'green', text: 'Green', sign: 'green' },
    { name: 'safe', text: 'Safe', sign: 'safe' },
    { name: 'rewards', text: 'Rewards', sign: 'rewards' },
  ],
  driver: [
    { name: null, text: 'Route', sign: 'ride' },
    { name: 'life', text: 'Life', sign: 'life' },
    { name: 'score', text: 'Score', sign: 'score' },
    { name: 'green', text: 'Green', sign: 'green' },
    { name: 'rewards', text: 'Rewards', sign: 'rewards' },
  ],
};
/** Écrans ouverts depuis un pilier : son onglet reste allumé. */
const UNDER: Partial<Record<View['name'], Tab['name']>> = {
  carbon: 'green',
  share: 'safe',
  incident: 'safe',
  day: 'life',
};
const HIDDEN: View['name'][] = ['where', 'pick', 'room', 'install', 'request', 'return', 'sos', 'world', 'try'];

/** Pendant un choix ou un compte à rebours, rien d'autre que la décision ne se trouve sous le pouce. */
const deciding = () => client.value?.state === 'search' || client.value?.state === 'request' || (!view.value && !!openRequest());
export const railShown = computed(
  () =>
    !pending.value && !stranger.value && link.value !== 'closed' && !(view.value ? HIDDEN.includes(view.value.name) : deciding()),
);
export const Rail = () => (railShown.value ? <Tabs /> : null);
function Tabs() {
  const box = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    const measure = () => {
      railSize.value = el.offsetHeight;
      document.documentElement.style.setProperty('--rail', `${el.offsetHeight}px`);
    };
    measure();
    // Comme le panneau : la mesure attend l'image suivante.
    let frame = 0;
    const eye = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    });
    eye.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      eye.disconnect();
      railSize.value = 0;
      document.documentElement.style.setProperty('--rail', '0px');
    };
  }, []);
  const v = view.value;
  const now = !v ? null : v.name === 'method' ? v.of : (UNDER[v.name] ?? v.name);
  return (
    <nav class={`rail ${role.value === 'client' ? 'chaud' : 'froid'}`} aria-label="Piliers" ref={box}>
      {TABS[role.value].map((t) => (
        <button
          key={t.text}
          type="button"
          data-pilier={t.name ?? 'trajet'}
          aria-current={now === t.name ? 'page' : undefined}
          onClick={() => show(t.name ? { name: t.name } : null)}
        >
          <Sign name={t.sign} />
          {t.text}
        </button>
      ))}
    </nav>
  );
}
