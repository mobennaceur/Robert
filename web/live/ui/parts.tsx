import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { Tone } from '../map/overlay.ts';
import { session } from '../state/app.ts';

/** Titre d'un écran ouvert dans le panneau, avec sa sortie. */
export const Head = ({ title, onClose }: { title: ComponentChildren; onClose: () => void }) => (
  <div class="ligne tete">
    <h1>{title}</h1>
    <button type="button" class="fermer" onClick={onClose} aria-label="Fermer">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6 6L18 18M18 6L6 18" />
      </svg>
    </button>
  </div>
);

/** Choix entre quelques valeurs. La valeur retenue prend la forme d'un ruban. */
export function Choice<T extends string | number>(p: {
  label: string;
  value: T;
  options: [T, string][];
  tone?: Tone;
  /** Le choix se comprend seul : son nom reste pour les lecteurs d'écran. */
  quiet?: boolean;
  onChange: (v: T) => void;
}) {
  return (
    <fieldset class={`choix ${p.tone ?? 'froid'}`}>
      <legend class={p.quiet ? 'lu' : undefined}>{p.label}</legend>
      {p.options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === p.value} onClick={() => p.onChange(v)}>
          {text}
        </button>
      ))}
    </fieldset>
  );
}

export function Slide(p: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  text: string;
  tone?: Tone;
  onChange: (v: number) => void;
}) {
  const k = (p.value - p.min) / (p.max - p.min);
  return (
    <label class={`glisser ${p.tone ?? 'froid'}`}>
      <span class="ligne">
        {p.label}
        <b>{p.text}</b>
      </span>
      <input
        type="range"
        min={p.min}
        max={p.max}
        step={p.step}
        value={p.value}
        style={{ '--part': `${k * 100}%` }}
        onInput={(e) => p.onChange(Number(e.currentTarget.value))}
      />
    </label>
  );
}

export const Switch = (p: { label: string; note?: string; on: boolean; onChange: (on: boolean) => void }) => (
  <label class="bascule">
    <span>
      {p.label}
      {p.note && <small>{p.note}</small>}
    </span>
    <input
      type="checkbox"
      role="switch"
      aria-checked={p.on}
      checked={p.on}
      onChange={(e) => p.onChange(e.currentTarget.checked)}
    />
  </label>
);

export const Text = (p: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  mode?: 'text' | 'tel' | 'url';
  max?: number;
  complete?: string;
}) => (
  <label class="saisie">
    {p.label}
    <input
      type="text"
      inputmode={p.mode ?? 'text'}
      value={p.value}
      maxLength={p.max ?? 40}
      placeholder={p.placeholder}
      autocomplete={p.complete ?? 'off'}
      onInput={(e) => p.onChange(e.currentTarget.value)}
    />
  </label>
);

/** Rappelle le composant à intervalle régulier, à l'heure du monde. */
export function useNow(every = 500): number {
  const read = () => session.value?.now() ?? Date.now();
  const [now, setNow] = useState(read);
  useEffect(() => {
    const t = setInterval(() => setNow(read()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}
export const secondsTo = (t: number, now: number) => Math.max(0, Math.ceil((t - now) / 1000));
