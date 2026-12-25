import { useEffect, useId, useMemo, useRef, useState } from 'preact/hooks';
import type { Line, Point } from '../../core/domain/geo.ts';
import type { MapHandle } from './map-engine.ts';
import { Cool, useWidth, Warm } from './ribbon.tsx';
import { theme } from './theme.ts';

type Props = { line: Line; approach?: Line | null; car?: Point | null; height?: number; label: string };

/** Tracé du trajet sans fond de carte : affiché pendant le chargement et quand le réseau manque. */
function Schema({ line, approach, car, height }: Props & { height: number }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const id = useId();
  const shape = useMemo(() => {
    const all = [...line, ...(approach ?? []), ...(car ? [[car.lon, car.lat] as [number, number]] : [])];
    if (!w || all.length < 2) return null;
    const k = Math.cos((all[0][1] * Math.PI) / 180);
    const xs = all.map((p) => p[0] * k);
    const ys = all.map((p) => -p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const pad = 44;
    const scale = Math.min((w - 2 * pad) / (x1 - x0 || 1e-6), (height - 2 * pad) / (y1 - y0 || 1e-6));
    const ox = (w - (x1 - x0) * scale) / 2;
    const oy = (height - (y1 - y0) * scale) / 2;
    const at = (p: readonly [number, number]) => [ox + (p[0] * k - x0) * scale, oy + (-p[1] - y0) * scale] as const;
    const draw = (l: Line) =>
      l
        .map(
          (p, i) =>
            `${i ? 'L' : 'M'}${at(p)
              .map((v) => v.toFixed(1))
              .join(' ')}`,
        )
        .join('');
    return {
      ride: draw(line),
      way: approach && approach.length > 1 ? draw(approach) : null,
      a: at(line[0]),
      b: at(line[line.length - 1]),
      car: car ? at([car.lon, car.lat]) : null,
    };
  }, [w, height, line, approach, car?.lat, car?.lon]);
  return (
    <div ref={ref} class="schema">
      {shape && (
        <svg width={w} height={height} fill="none" stroke-width="8" stroke-linejoin="round" aria-hidden="true">
          <defs>
            <Warm id={`${id}w`} x1={shape.a[0]} y1={shape.a[1]} x2={shape.b[0]} y2={shape.b[1]} />
            <Cool id={`${id}c`} x2={w} y2={height} />
          </defs>
          {shape.way && <path d={shape.way} stroke={`url(#${id}c)`} />}
          <path d={shape.ride} stroke={`url(#${id}w)`} />
          <circle cx={shape.a[0]} cy={shape.a[1]} r="8" stroke="none" style="fill:var(--texte)" />
          <circle cx={shape.b[0]} cy={shape.b[1]} r="8" stroke-width="5" style="fill:var(--fond);stroke:var(--texte)" />
          {shape.car && (
            <circle cx={shape.car[0]} cy={shape.car[1]} r="12" fill="#13AAF3" stroke-width="4" style="stroke:var(--fond-carte)" />
          )}
        </svg>
      )}
    </div>
  );
}

export function RideMap(p: Props) {
  const height = p.height ?? 300;
  const box = useRef<HTMLDivElement>(null);
  const handle = useRef<MapHandle | null>(null);
  const [flat, setFlat] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const tries = useRef(0);
  const state = { line: p.line, approach: p.approach ?? null, car: p.car ?? null, theme: theme.value };
  const latest = useRef(state);
  latest.current = state;
  useEffect(() => {
    let gone = false;
    const stop = () => {
      handle.current?.destroy();
      handle.current = null;
    };
    // Le moteur de carte pèse un mégaoctet : il n'est chargé qu'à la première carte affichée.
    import('./map-engine.ts')
      .then(({ startMap }) => {
        if (gone || !box.current) return;
        handle.current = startMap(box.current, latest.current, () => {
          stop();
          setFlat(true);
        });
      })
      .catch(() => setFlat(true));
    return () => {
      gone = true;
      stop();
    };
  }, [attempt]);
  useEffect(() => {
    if (!flat) return;
    const again = () => {
      if (document.hidden) return;
      setFlat(false);
      setAttempt((n) => n + 1);
    };
    // À la sortie d'un tunnel ou au retour d'une autre application, le fond de carte revient sans quitter l'écran.
    const wake = () => {
      tries.current = 0;
      again();
    };
    // Le réseau peut revenir juste avant que l'échec soit constaté : aucun signal ne suivrait. Trois essais, de plus en plus espacés.
    const retry = tries.current < 3 ? setTimeout(again, 5_000 * 3 ** tries.current++) : undefined;
    addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      clearTimeout(retry);
      removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [flat]);
  useEffect(() => {
    handle.current?.update(state);
  }, [p.line, p.approach, p.car?.lat, p.car?.lon, theme.value]);
  return (
    <div class="carte" style={{ height }} role="group" aria-label={p.label}>
      <Schema {...p} height={height} />
      <div class="fond-de-carte" ref={box} hidden={flat} />
    </div>
  );
}
