import { RAMP, type Tone } from '../map/overlay.ts';

/** Chiffres dessinés comme le monogramme : un ruban d'épaisseur constante. Réservés au nombre le plus important de l'écran. */
const SHAPE: Record<string, [width: number, path: string]> = {
  '0': [60, 'M30 5A25 25 0 0 1 55 30V60A25 25 0 0 1 5 60V30A25 25 0 0 1 30 5Z'],
  '1': [36, 'M5 5H16A13 13 0 0 1 29 18V85'],
  '2': [60, 'M6 5H33A20 20 0 0 1 33 45H29A24 24 0 0 0 5 69V80H57'],
  '3': [58, 'M5 5H33A20 20 0 0 1 33 45H18M33 45A20 20 0 0 1 33 85H5'],
  '4': [62, 'M10 5V42A14 14 0 0 0 24 56H60M45 30V85'],
  '5': [59, 'M53 5H12V41H32A22 22 0 0 1 32 85H5'],
  '6': [60, 'M48 5H36A31 31 0 0 0 5 36V60A25 25 0 0 0 55 60A23 23 0 0 0 32 37H6'],
  '7': [58, 'M4 5H41A12 12 0 0 1 52 21L28 85'],
  '8': [60, 'M30 5A20 20 0 1 1 29.9 5ZM30 45A20 20 0 1 1 29.9 45Z'],
  '9': [60, 'M12 85H24A31 31 0 0 0 55 54V30A25 25 0 0 0 5 30A23 23 0 0 0 28 53H54'],
  ',': [22, 'M15 78V84A16 16 0 0 1 5 99'],
  ':': [24, 'M12 28V38M12 62V72'],
  '+': [58, 'M4 48H50M27 25V71'],
  '−': [52, 'M4 48H46'],
  ' ': [22, ''],
};

export function Figures({ value, height, tone, label }: { value: string; height: number; tone: Tone; label?: string }) {
  let x = 0;
  const glyphs = [...value].map((c) => {
    const [w, d] = SHAPE[c] ?? SHAPE[' '];
    const at = x;
    x += w + 8;
    return { at, d };
  });
  const total = Math.max(1, x - 8);
  const id = `chiffres-${tone}-${value.replace(/\W/g, '_')}`;
  return (
    <svg
      class="chiffres"
      viewBox={`0 -2 ${total} ${value.includes(',') ? 106 : 92}`}
      height={height}
      fill="none"
      stroke-width="10"
      role="img"
      aria-label={label ?? value}
    >
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="90" x2={Math.max(total, 120)} y2="0">
          {RAMP[tone].map((c, i) => (
            <stop key={c} offset={i / 3} stop-color={c} />
          ))}
        </linearGradient>
      </defs>
      {glyphs.map((g, i) => (
        <path key={i} d={g.d} stroke={`url(#${id})`} transform={`translate(${g.at} 0)`} />
      ))}
    </svg>
  );
}
