import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { RAMP, type Tone } from '../map/overlay.ts';

const R = 44;
/** Hauteur du panneau en place : la carte se cadre au-dessus. */
export const dockSize = signal(240);
/** Hauteur du bandeau des piliers, posé sous le panneau. */
export const railSize = signal(0);

/**
 * Panneau unique de l'application. Son bord est un ruban : départ franc à gauche, grand virage à droite, comme le monogramme.
 * Le ruban s'allume avec l'avancement de la situation en cours.
 */
export function Dock({
  tone,
  lit = 0,
  children,
  label,
  tall,
}: {
  tone: Tone;
  lit?: number;
  children: ComponentChildren;
  label: string;
  /** Occupe presque tout l'écran : saisie, réglages, historique. */
  tall?: boolean;
}) {
  const box = useRef<HTMLElement>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  const rail = railSize.value;
  useLayoutEffect(() => {
    const el = box.current!;
    const measure = () => {
      const high = el.offsetHeight + rail;
      setSize([el.offsetWidth, el.offsetHeight]);
      document.documentElement.style.setProperty('--panneau', `${high}px`);
      dockSize.value = high;
    };
    measure();
    // La mesure attend l'image suivante : changer une taille pendant qu'elle est observée ferait boucler l'observateur.
    let frame = 0;
    const eye = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    });
    eye.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      eye.disconnect();
    };
  }, [rail]);
  const [w, h] = size;
  const d = `M0 3H${w - R}A${R - 3} ${R - 3} 0 0 1 ${w - 3} ${R}V${h}`;
  return (
    <section class={`panneau${tall ? ' haut-plein' : ''}`} ref={box} aria-label={label}>
      {w > 0 && (
        <svg class="bord" width={w} height={h} fill="none" stroke-width="6" aria-hidden="true">
          <defs>
            <linearGradient id="bord" x1="0" x2="1" y1="0" y2="0">
              {RAMP[tone].map((c, i) => (
                <stop key={c} offset={i / 3} stop-color={c} />
              ))}
            </linearGradient>
          </defs>
          <path d={d} class="eteint" />
          <path d={d} stroke="url(#bord)" pathLength={1} class="allume" style={{ strokeDasharray: `${lit} 2` }} />
        </svg>
      )}
      <div class={tall ? 'defile' : 'corps'}>{children}</div>
    </section>
  );
}

/** Action principale : franche au départ, ronde à l'arrivée. La forme donne le sens. */
export function Act({
  children,
  side,
  tone,
  onClick,
  held,
}: {
  children: ComponentChildren;
  side?: ComponentChildren;
  tone: Tone;
  /** Tant que l'action n'est pas confirmée, le bouton reste en attente : un double appui ne part pas deux fois. */
  onClick?: () => unknown;
  /** Le bouton vient d'apparaître sous le doigt : il n'accepte pas encore d'appui. */
  held?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (busy || held) return;
    setBusy(true);
    try {
      await onClick?.();
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" class={`agir ${tone}`} onClick={run} aria-busy={busy} aria-disabled={held}>
      <span>{children}</span>
      {side && <span class="cote">{side}</span>}
    </button>
  );
}

export function Face({ letter, tone, electric }: { letter: string; tone: Tone | 'sobre'; electric?: boolean }) {
  return (
    <span class={`visage ${tone}`} aria-hidden="true">
      {letter}
      {electric && (
        <svg viewBox="0 0 12 12" class="eclair">
          <path d="M7 1L2.5 7H6L5 11L9.5 5H6Z" />
        </svg>
      )}
    </span>
  );
}
