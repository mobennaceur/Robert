import type { RideView } from '../../../core/live/protocol.ts';
import { client, driver, meeting, send } from '../state/app.ts';
import { car } from '../ui/words.ts';

/** Six signaux, distincts à vingt mètres : le sens du virage et l'ordre des couleurs changent. Les deux téléphones montrent le même. */
const RIBBONS = [
  'M40 580V200A150 150 0 0 1 190 50H470',
  'M134 580V224A80 80 0 0 1 214 144H470',
  'M228 580V290A52 52 0 0 1 280 238H470',
];
const ORDER = [
  ['chaud', 'froid', 'chaud'],
  ['froid', 'chaud', 'froid'],
  ['chaud', 'chaud', 'froid'],
];
function Pattern({ n }: { n: number }) {
  const colors = ORDER[n % 3];
  return (
    <svg class="fond" viewBox="0 0 402 560" preserveAspectRatio="xMidYMax slice" fill="none" stroke-width="46" aria-hidden="true">
      <defs>
        <linearGradient id="s-chaud" x1="0" y1="1" x2="1" y2="0">
          <stop stop-color="#FFB02E" />
          <stop offset=".5" stop-color="#FE7C4C" />
          <stop offset="1" stop-color="#FC08C6" />
        </linearGradient>
        <linearGradient id="s-froid" x1="0" y1="1" x2="1" y2="0">
          <stop stop-color="#5B50E6" />
          <stop offset=".5" stop-color="#2F8BF5" />
          <stop offset="1" stop-color="#1FC2FF" />
        </linearGradient>
      </defs>
      <g transform={n >= 3 ? 'translate(402 0) scale(-1 1)' : undefined}>
        {RIBBONS.map((d, i) => (
          <path key={d} d={d} stroke={`url(#s-${colors[i]})`} class={`onde o${i}`} />
        ))}
      </g>
    </svg>
  );
}

export function Meeting() {
  const c = client.value?.ride;
  const d = driver.value?.ride;
  const r: RideView | null | undefined = c ?? d;
  if (!meeting.value || r?.state !== 'arrived') return null;
  const { other } = r;
  const close = () => {
    meeting.value = false;
  };
  const go = async () => {
    if (await send({ kind: c ? 'aboard' : 'start' })) close();
  };
  return (
    <div class="signal" role="dialog" aria-modal="true" aria-label="Signal de rencontre">
      <Pattern n={r.signal} />
      <p>Levez votre téléphone. {other.name} voit le même signal sur le sien.</p>
      <p class="plaque">{c ? other.car?.plate : other.name}</p>
      <h2>{c && other.car ? car(other.car) : r.from.label.split(',')[0]}</h2>
      <button type="button" class="agir union" onClick={go}>
        <span>{c ? 'Je suis à bord' : `${other.name} est à bord`}</span>
      </button>
      <button type="button" class="calme centre" onClick={close}>
        Revenir à la carte
      </button>
    </div>
  );
}
