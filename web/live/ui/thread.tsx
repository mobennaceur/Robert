/**
 * Fil du trajet : la route prévue en fond, la route faite par-dessus. Un détour se voit comme une boucle,
 * avec la distance qu'il ajoute.
 */
export function Thread({ part, extraM, offM, tone }: { part: number; extraM: number; offM: number; tone: 'union' | 'alerte' }) {
  const W = 330;
  const p = 6 + Math.max(0, Math.min(1, part)) * (W - 12);
  const off = extraM >= 300 || offM > 150;
  const from = Math.max(6, p - 74);
  const lift = Math.min(20, 8 + extraM / 130);
  const base = 30;
  const done = off
    ? `M6 ${base}H${from}C${from + 16} ${base} ${from + 14} ${base - lift} ${from + 32} ${base - lift}H${p - (offM > 150 ? 0 : 26)}${offM > 150 ? '' : `C${p - 12} ${base - lift} ${p - 14} ${base} ${p} ${base}`}`
    : `M6 ${base}H${p}`;
  const y = off && offM > 150 ? base - lift : base;
  return (
    <svg class={`fil ${tone}`} viewBox={`0 0 ${W} 42`} aria-hidden="true">
      <path d={`M6 ${base}H${W - 6}`} class="prevu" />
      <path d={done} class="fait" />
      <circle cx={W - 6} cy={base} r={5} class="but" />
      <circle cx={p} cy={y} r={8} class="voiture" />
    </svg>
  );
}
