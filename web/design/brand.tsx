/** Nom de travail. Il n'existe qu'ici : en changer ne demande qu'une ligne, puis la nouvelle signature. */
export const NAME = 'ROBERT';

/**
 * Monogramme : deux rubans parallèles suivent la même route. Le ruban extérieur, chaud, est celui du client ;
 * le ruban intérieur, froid, est celui du chauffeur.
 */
export function Monogram({ size = 34, title }: { size?: number; title?: string }) {
  return (
    <svg
      viewBox="-5 -5 110 120"
      height={size}
      fill="none"
      stroke-width="10"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={!title}
    >
      <defs>
        <linearGradient id="c1" gradientUnits="userSpaceOnUse" x1="5" y1="110" x2="60" y2="5">
          <stop stop-color="#FFB02E" />
          <stop offset=".5" stop-color="#FE9C24" />
          <stop offset="1" stop-color="#FE7C4C" />
        </linearGradient>
        <linearGradient id="c2" gradientUnits="userSpaceOnUse" x1="0" y1="2" x2="0" y2="68">
          <stop stop-color="#FE7C4C" />
          <stop offset=".45" stop-color="#FD4A8C" />
          <stop offset="1" stop-color="#FC08C6" />
        </linearGradient>
        <linearGradient id="c3" gradientUnits="userSpaceOnUse" x1="45" y1="60" x2="95" y2="108">
          <stop stop-color="#7A0E8E" />
          <stop offset=".22" stop-color="#C413C9" />
          <stop offset=".6" stop-color="#9B2BD8" />
          <stop offset="1" stop-color="#6B2FD0" />
        </linearGradient>
        <linearGradient id="d1" gradientUnits="userSpaceOnUse" x1="25" y1="112" x2="60" y2="20">
          <stop stop-color="#5B3FD6" />
          <stop offset=".45" stop-color="#2F7BE6" />
          <stop offset="1" stop-color="#13AAF3" />
        </linearGradient>
        <linearGradient id="d2" gradientUnits="userSpaceOnUse" x1="45" y1="82" x2="72" y2="110">
          <stop stop-color="#13AAF3" />
          <stop offset="1" stop-color="#4C62DE" />
        </linearGradient>
      </defs>
      <path stroke="url(#c1)" d="M5 110V29A24 24 0 0 1 29 5H60.3" />
      <path stroke="url(#c2)" d="M60 5A30 30 0 0 1 60 65H45" />
      <path stroke="url(#d1)" d="M25 110V35A10 10 0 0 1 35 25H60A10 10 0 0 1 60 45H30" />
      <path stroke="url(#c3)" d="M45 65A45 45 0 0 1 90 110" />
      <path stroke="url(#d2)" d="M45 85A25 25 0 0 1 70 110" />
    </svg>
  );
}

export const Wordmark = ({ height = 26 }: { height?: number }) => (
  <svg viewBox="0 0 540 90" height={height} fill="none" stroke="currentColor" stroke-width="9.5" role="img" aria-label={NAME}>
    <path d="M5 90V5H36A21 21 0 0 1 36 47H21M21 47A39 39 0 0 1 60 86V90" />
    <rect x="93" y="5" width="66" height="80" rx="33" />
    <path d="M209 43H227A21 21 0 0 1 227 85H195V5H223A19 19 0 0 1 223 43" />
    <path d="M337 5H307A21 21 0 0 0 286 26V64A21 21 0 0 0 307 85H337M286 45H331" />
    <path d="M369 90V5H400A21 21 0 0 1 400 47H385M385 47A39 39 0 0 1 424 86V90" />
    <path d="M447 5H523M485 5V90" />
  </svg>
);
