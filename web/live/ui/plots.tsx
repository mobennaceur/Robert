import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';

/** Figures des tableaux de bord. Une seule échelle par figure, des valeurs écrites, et le même contenu lisible sans la couleur. */

export type Bar = { key: string; label: string; value: number; ghost?: number; text: string; note?: string };
/** Barres par période. `ghost` : la même période dans le scénario de comparaison, en contour. */
export function Bars({ list, unit, legend }: { list: Bar[]; unit: string; legend?: [string, string] }) {
  const [on, setOn] = useState<string | null>(null);
  const top = Math.max(1, ...list.map((b) => Math.max(b.value, b.ghost ?? 0)));
  const pick = list.find((b) => b.key === on) ?? list[list.length - 1];
  return (
    <figure class="barres">
      <div class="plot" role="group" aria-label={unit}>
        {list.map((b) => (
          <button
            key={b.key}
            type="button"
            aria-pressed={pick?.key === b.key}
            aria-label={`${b.label} : ${b.text}`}
            onClick={() => setOn(b.key)}
          >
            <span class="pile">
              {b.ghost !== undefined && <i class="ombre" style={{ height: `${(100 * b.ghost) / top}%` }} />}
              <i class="pleine" style={{ height: `${Math.max(b.value ? 1.5 : 0, (100 * b.value) / top)}%` }} />
            </span>
            <small>{b.label}</small>
          </button>
        ))}
      </div>
      {pick && (
        <figcaption>
          <b>{pick.text}</b>
          {pick.note && <span>{pick.note}</span>}
          <span class="quand">{pick.label}</span>
        </figcaption>
      )}
      {legend && (
        <p class="legende">
          <span class="cle">{legend[0]}</span>
          <span class="cle vide">{legend[1]}</span>
        </p>
      )}
    </figure>
  );
}

export type Point = { key: string; label: string; value: number; low: number; high: number };
/** Évolution d'une note sur 100, avec sa fourchette. L'échelle se resserre autour des valeurs, et ses bornes sont écrites. */
export function Evolution({ list }: { list: Point[] }) {
  const [on, setOn] = useState<string | null>(null);
  const W = 330;
  const H = 128;
  const floor = Math.max(0, Math.floor((Math.min(...list.map((p) => p.low)) - 4) / 10) * 10);
  const x = (i: number) => (list.length > 1 ? 12 + (i * (W - 24)) / (list.length - 1) : W / 2);
  const y = (v: number) => H - 6 - ((v - floor) / (100 - floor)) * (H - 14);
  const band = [...list.map((p, i) => `${x(i)},${y(p.high)}`), ...list.map((p, i) => `${x(i)},${y(p.low)}`).reverse()].join(' ');
  const line = list.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p.value)}`).join('');
  const pick = list.find((p) => p.key === on) ?? list[list.length - 1];
  const at = list.indexOf(pick);
  return (
    <figure class="evolution">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={list.map((p) => `${p.label} ${p.value}`).join(', ')}>
        {[floor, (100 + floor) / 2, 100].map((v) => (
          <g key={v} class="grille">
            <path d={`M0 ${y(v)}H${W}`} />
            <text x={W} y={y(v) - 3} text-anchor="end">
              {Math.round(v)}
            </text>
          </g>
        ))}
        <polygon points={band} class="marge" />
        <path d={line} class="trait" />
        {list.map((p, i) => (
          <circle key={p.key} cx={x(i)} cy={y(p.value)} r={i === at ? 6 : 4} class={i === at ? 'choisi' : ''} />
        ))}
      </svg>
      <div class="prises">
        {list.map((p) => (
          <button
            key={p.key}
            type="button"
            aria-pressed={p === pick}
            aria-label={`${p.label} : ${p.value} sur 100`}
            onClick={() => setOn(p.key)}
            onPointerEnter={() => setOn(p.key)}
          />
        ))}
      </div>
      <figcaption>
        <b>
          {pick.value} sur 100, {pick.label}
        </b>
        <span>
          entre {pick.low} et {pick.high}
        </span>
      </figcaption>
    </figure>
  );
}

/** Ruban gradué : une part d'un tout, avec sa valeur écrite. */
export const Meter = ({
  part,
  label,
  value,
  note,
  tone,
}: {
  part: number;
  label: ComponentChildren;
  value: ComponentChildren;
  note?: ComponentChildren;
  /** `gris` : une référence, à côté de ce que la personne regarde. */
  tone?: 'vert' | 'froid' | 'chaud' | 'union' | 'gris';
}) => (
  <div class={`jauge ${tone ?? 'froid'}`}>
    <span class="ligne">
      <span>{label}</span>
      <b>{value}</b>
    </span>
    <span class="piste">
      <i style={{ width: `${Math.round(100 * Math.max(0, Math.min(1, part)))}%` }} />
    </span>
    {note && <small>{note}</small>}
  </div>
);

export type Slice = { label: string; amount: number; text: string; kind: 'in' | 'out' | 'left' };
/** Du prix payé à ce qui reste : chaque retenue part de l'endroit où la précédente s'arrête. */
export function Cascade({ list }: { list: Slice[] }) {
  const top = Math.max(1, list.find((s) => s.kind === 'in')?.amount ?? 1);
  let at = top;
  return (
    <ul class="cascade">
      {list.map((s) => {
        const from = s.kind === 'out' ? at - s.amount : 0;
        if (s.kind === 'out') at -= s.amount;
        return (
          <li key={s.label} class={s.kind}>
            <span>{s.label}</span>
            <span class="piste">
              <i style={{ left: `${(100 * Math.max(0, from)) / top}%`, width: `${(100 * Math.max(0, s.amount)) / top}%` }} />
            </span>
            <b>{s.text}</b>
          </li>
        );
      })}
    </ul>
  );
}

/** Une ligne de tableau de bord : ce que c'est, combien, et une précision. */
export const Row = ({
  what,
  value,
  note,
  onClick,
  mark,
}: {
  what: ComponentChildren;
  value?: ComponentChildren;
  note?: ComponentChildren;
  onClick?: () => void;
  mark?: 'ok' | 'soon' | 'late' | 'wait';
}) => {
  const body = (
    <>
      {mark && <i class={`etat ${mark}`} aria-hidden="true" />}
      <span class="quoi">
        {what}
        {note && <small>{note}</small>}
      </span>
      {value !== undefined && <b>{value}</b>}
    </>
  );
  return onClick ? (
    <button type="button" class="rang" onClick={onClick}>
      {body}
    </button>
  ) : (
    <div class="rang">{body}</div>
  );
};
export const Part = ({ title, children, id }: { title: string; children: ComponentChildren; id?: string }) => (
  <section class="partie" id={id}>
    <h2>{title}</h2>
    {children}
  </section>
);
