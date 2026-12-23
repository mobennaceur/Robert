import type { ComponentChildren } from 'preact';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { textScale } from './text-size.ts';

/** Largeur réelle d'un élément, suivie quand l'écran tourne ou que la fenêtre change. */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const seen = new ResizeObserver(() => setWidth(el.clientWidth));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  return [ref, width] as const;
}

export const Warm = ({ id, x1 = 0, y1 = 0, x2, y2 }: { id: string; x1?: number; y1?: number; x2: number; y2: number }) => (
  <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={x1} y1={y1} x2={x2} y2={y2}>
    <stop style="stop-color:var(--ruban-chaud-1)" />
    <stop offset=".35" style="stop-color:var(--ruban-chaud-2)" />
    <stop offset=".65" style="stop-color:var(--ruban-chaud-3)" />
    <stop offset="1" style="stop-color:var(--ruban-chaud-4)" />
  </linearGradient>
);
export const Cool = ({ id, x1 = 0, y1 = 0, x2, y2 }: { id: string; x1?: number; y1?: number; x2: number; y2: number }) => (
  <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={x1} y1={y1} x2={x2} y2={y2}>
    <stop style="stop-color:var(--ruban-froid-3)" />
    <stop offset=".55" style="stop-color:var(--ruban-froid-2)" />
    <stop offset="1" style="stop-color:var(--ruban-froid-1)" />
  </linearGradient>
);

export type Step = {
  label: string;
  value: string | null;
  empty: string;
  hint?: ComponentChildren;
  onClick: () => void;
  error?: boolean;
};

/**
 * Formulaire de réservation en ruban : quatre étapes posées sur une seule route qui s'allume à mesure qu'elles sont remplies.
 * Chaque étape est un vrai bouton ; le tracé n'est qu'un repère visuel.
 */
export function RibbonForm({ steps }: { steps: Step[] }) {
  // Un texte agrandi écarte les étapes ; le virage reste un demi-cercle.
  const ROW = Math.round(88 * textScale.value ** 1.1);
  const R = ROW / 2;
  const [ref, w] = useWidth<HTMLDivElement>();
  const id = useId();
  const path = useRef<SVGPathElement>(null);
  const [total, setTotal] = useState(0);
  const right = Math.max(120, w - R);
  const segments = steps.map((_, i) => {
    const y = ROW * (i + 1);
    return i % 2 === 0 ? (i === 0 ? `M0 ${y}H${right}` : `H${right}`) : `H${R}`;
  });
  let d = segments[0];
  const ends: string[] = [segments[0]];
  for (let i = 1; i < steps.length; i++) {
    const y = ROW * i;
    // Virage à droite après une étape paire, à gauche après une étape impaire.
    d += i % 2 === 1 ? `A${R} ${R} 0 0 1 ${right} ${y + ROW}` : `A${R} ${R} 0 0 0 ${R} ${y + ROW}`;
    d += i === steps.length - 1 ? (i % 2 === 1 ? 'H0' : `H${w}`) : segments[i];
    ends.push(d);
  }
  const done = steps.findIndex((s) => !s.value);
  const lit = done === -1 ? steps.length : done;
  useEffect(() => {
    if (path.current && w) setTotal(path.current.getTotalLength());
  }, [w, ROW, steps.length]);
  // Longueur allumée : jusqu'à la fin de la dernière étape remplie, puis le virage qui mène à la suivante.
  const [reach, setReach] = useState(0);
  useEffect(() => {
    if (!w || !path.current) return;
    if (lit === steps.length) return setReach(path.current.getTotalLength());
    if (lit === 0) return setReach(0);
    const probe = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    probe.setAttribute('d', ends[lit - 1]);
    setReach(probe.getTotalLength() + Math.PI * R * 0.5);
  }, [w, ROW, lit, steps.length]);
  return (
    <div class="serpent" ref={ref} style={{ height: ROW * steps.length + 8 }}>
      {w > 0 && (
        <svg width={w} height={ROW * steps.length + 8} fill="none" stroke-width="9" aria-hidden="true">
          <defs>
            <Warm id={id} y1={70} x2={w} y2={ROW * steps.length} />
          </defs>
          <path d={d} ref={path} style="stroke:var(--ruban-eteint)" />
          {total > 0 && <path class="trace" d={d} stroke={`url(#${id})`} stroke-dasharray={`${reach} ${total + 10}`} />}
        </svg>
      )}
      {steps.map((s, i) => (
        <button
          key={s.label}
          type="button"
          class={`etape${i % 2 ? ' virage-droit' : i ? ' virage-gauche' : ''}${s.error ? ' fautive' : ''}`}
          style={{ top: ROW * i + 4, height: ROW - 8 }}
          onClick={s.onClick}
        >
          <span class="repere">{s.label}</span>
          <span class={s.value ? 'valeur' : 'valeur vide-valeur'}>{s.value ?? s.empty}</span>
          {s.hint && <span class="petit doux coupe">{s.hint}</span>}
        </button>
      ))}
    </div>
  );
}

/** Départ et arrivée reliés par un ruban vertical. */
export const RouteLine = (p: {
  from: ComponentChildren;
  to: ComponentChildren;
  fromHint?: ComponentChildren;
  toHint?: ComponentChildren;
  cool?: boolean;
  dim?: boolean;
}) => {
  const id = useId();
  return (
    <div class="trajet">
      <svg width="20" height="100%" viewBox="0 0 20 100" preserveAspectRatio="none" fill="none" aria-hidden="true">
        <defs>{p.cool ? <Cool id={id} x2={0} y2={100} /> : <Warm id={id} x2={0} y2={100} />}</defs>
        <path
          d="M10 0V100"
          stroke-width="9"
          vector-effect="non-scaling-stroke"
          style={p.dim ? 'stroke:var(--ruban-eteint)' : undefined}
          stroke={p.dim ? undefined : `url(#${id})`}
        />
      </svg>
      <div>
        <div class="fort">{p.from}</div>
        {p.fromHint && <div class="petit doux">{p.fromHint}</div>}
      </div>
      <div>
        <div class="fort">{p.to}</div>
        {p.toHint && <div class="petit doux">{p.toHint}</div>}
      </div>
    </div>
  );
};

const STAGES = ['Demandée', 'Confirmée', 'En approche', 'À bord', 'Arrivée'];
/** État de la course sur deux rubans : celui du client avance depuis la demande, celui du chauffeur le rejoint à la confirmation. */
export function StatusRibbon({ stage, label }: { stage: number; label?: string }) {
  const names = STAGES.map((t, i) => (i === stage && label ? label : t));
  const [ref, w] = useWidth<HTMLDivElement>();
  const id = useId();
  const at = (i: number) => 4 + ((w - 8) * i) / (STAGES.length - 1);
  const end = Math.max(at(stage), 26);
  return (
    <div ref={ref} class="etat" role="img" aria-label={`Étape : ${names[Math.min(stage, 4)]}`}>
      {w > 0 && (
        <svg width={w} height={36 + Math.round(22 * textScale.value)} fill="none" stroke-width="9" aria-hidden="true">
          <defs>
            <Warm id={`${id}w`} x2={w} y2={0} />
            <Cool id={`${id}c`} x1={at(1)} x2={w} y2={0} />
          </defs>
          <path d={`M0 6H${w}`} style="stroke:var(--ruban-eteint)" />
          <path d={`M${at(1)} 24H${w}`} style="stroke:var(--ruban-eteint)" />
          <path class="trace" d={`M0 6H${end}`} stroke={`url(#${id}w)`} />
          {stage >= 1 && <path class="trace" d={`M${at(1) - 1} 24H${Math.max(end, at(1) + 22)}`} stroke={`url(#${id}c)`} />}
          <g class="reperes">
            {names.map((t, i) =>
              i === stage || (i === 0 && stage > 1) || (i === 4 && stage < 3) ? (
                <text
                  key={t}
                  x={i === 0 ? 0 : i === 4 ? w : Math.min(Math.max(at(i), 34), w - 34)}
                  y={36 + Math.round(14 * textScale.value)}
                  text-anchor={i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}
                  class={i === stage ? 'actif' : ''}
                >
                  {t}
                </text>
              ) : null,
            )}
          </g>
        </svg>
      )}
    </div>
  );
}

/** Jauge en ruban, pour un plafond, un compteur ou une mission. */
export function Gauge({
  value,
  max,
  cool,
  label,
  height = 9,
}: {
  value: number;
  max: number;
  cool?: boolean;
  label: string;
  height?: number;
}) {
  const id = useId();
  const part = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <svg
      class="jauge"
      width="100%"
      height={height}
      viewBox={`0 0 100 ${height}`}
      preserveAspectRatio="none"
      fill="none"
      role="img"
      aria-label={label}
    >
      <defs>{cool ? <Cool id={id} x2={100} y2={0} /> : <Warm id={id} x2={100} y2={0} />}</defs>
      <path d={`M0 ${height / 2}H100`} stroke-width={height} style="stroke:var(--ruban-eteint)" />
      {part > 0 && (
        <path class="trace" d={`M0 ${height / 2}H${Math.max(1.5, part * 100)}`} stroke-width={height} stroke={`url(#${id})`} />
      )}
    </svg>
  );
}
