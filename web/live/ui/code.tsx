import qr from 'qrcode-generator';

/** Code à photographier : des carrés pleins sur fond clair, lisibles par tous les appareils photo. */
export function Code({ text, size = 220 }: { text: string; size?: number }) {
  const code = qr(0, 'L');
  code.addData(text);
  code.make();
  const n = code.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (code.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return (
    <svg
      class="code"
      viewBox={`-3 -3 ${n + 6} ${n + 6}`}
      width={size}
      height={size}
      role="img"
      aria-label="Code d’invitation à photographier"
    >
      <rect x="-3" y="-3" width={n + 6} height={n + 6} fill="#fff" />
      <path d={d} fill="#0b0f24" />
    </svg>
  );
}
