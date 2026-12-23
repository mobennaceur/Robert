import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import type { RideView } from '../../../core/api/lib.ts';
import type { PriceDetail } from '../../../core/domain/pricing.ts';
import type { Status } from '../../../core/domain/ride.ts';
import { Icon } from '../../design/icons.tsx';
import { RouteLine } from '../../design/ribbon.tsx';
import { Link, Sheet } from '../../design/ui.tsx';
import { ENERGY, euros, km, minutes, phone, place, time, town, when } from '../../format.ts';
import { Portrait } from './screen.tsx';

/** Mots et couleur de chaque état. Orange : en attente. Magenta : confirmée. Cyan : en cours. */
export const STATUS: Record<Status, { text: string; tone: string; stage: number }> = {
  requested: { text: 'En attente', tone: 'orange', stage: 0 },
  confirmed: { text: 'Confirmée', tone: 'magenta', stage: 1 },
  approaching: { text: 'En approche', tone: 'cyan', stage: 2 },
  arrived: { text: 'Sur place', tone: 'cyan', stage: 2 },
  onboard: { text: 'En cours', tone: 'cyan', stage: 3 },
  completed: { text: 'Terminée', tone: 'doux', stage: 4 },
  cancelled: { text: 'Annulée', tone: 'faible', stage: 0 },
  noshow: { text: 'Client absent', tone: 'faible', stage: 2 },
  unassigned: { text: 'À résoudre', tone: 'orange', stage: 0 },
  taxi: { text: 'Taxi', tone: 'doux', stage: 1 },
};

export const RideCard = ({ ride, href, end }: { ride: RideView; href: string; end?: ComponentChildren }) => {
  const s = STATUS[ride.status];
  const driver = ride.driver ? ride.driver.name : ride.asked ? `Demandé à ${ride.asked.name}` : '';
  // Une course réservée pour quelqu'un d'autre se reconnaît à son passager.
  const passenger = ride.viewer === 'client' && ride.bookedBy !== ride.passenger.name ? ride.passenger.name : '';
  return (
    <a class="bloc course" href={href}>
      <span class="rang entre">
        <span class="fort chiffres">{when(ride.pickupAt, true)}</span>
        <span class={`petit ${s.tone}`} style={{ fontWeight: 600 }}>
          {s.text}
        </span>
      </span>
      <RouteLine
        from={place(ride.from.label)}
        to={place(ride.to.label)}
        dim={['cancelled', 'noshow'].includes(ride.status)}
        cool={ride.viewer === 'driver'}
      />
      <span class="rang entre petit doux">
        <span>{end ?? [passenger, driver].filter(Boolean).join(', ')}</span>
        <span class="chiffres" style={{ color: 'var(--texte)', fontWeight: 600 }}>
          {euros(ride.price)}
        </span>
      </span>
    </a>
  );
};

export const Places = ({
  ride,
}: {
  ride: Pick<RideView, 'from' | 'to' | 'pickupAt' | 'durationS' | 'distanceM' | 'estimated' | 'viewer'>;
}) => (
  <>
    <RouteLine
      from={place(ride.from.label)}
      fromHint={
        <>
          {town(ride.from.label)}
          <br />
          Départ {when(ride.pickupAt).toLowerCase()}
        </>
      }
      to={place(ride.to.label)}
      toHint={
        <>
          {town(ride.to.label)}
          <br />
          Arrivée vers {time(new Date(Date.parse(ride.pickupAt) + ride.durationS * 1000).toISOString())}
        </>
      }
      cool={ride.viewer === 'driver'}
    />
    <p class="petit doux" style={{ marginTop: 14 }}>
      {km(ride.distanceM)}, environ {minutes(ride.durationS)} avec la circulation habituelle.
      {ride.estimated && ' Distance estimée : le service d’itinéraires ne répondait pas.'}
    </p>
  </>
);

export function DriverBlock({ driver, note }: { driver: NonNullable<RideView['driver']>; note?: ComponentChildren }) {
  return (
    <div class="rang">
      <Portrait name={driver.name} />
      <div class="plein">
        <div class="fort">{driver.name}</div>
        <div class="petit doux">
          {driver.car} {driver.color.toLowerCase()}
          {driver.energy === 'electric' && ', électrique'}
        </div>
        {driver.plate && (
          <div class="chiffres" style={{ fontWeight: 700, letterSpacing: '.04em', marginTop: 2 }}>
            {driver.plate}
          </div>
        )}
        {note}
      </div>
      {driver.phone && <Contact phone={driver.phone} name={driver.name} />}
    </div>
  );
}

export const Contact = ({ phone: p, name }: { phone: string; name: string }) => (
  <span class="rang" style={{ gap: 8 }}>
    <a class="pastille" href={`sms:${p}`} aria-label={`Écrire à ${name}`}>
      <Icon name="message" />
    </a>
    <a class="pastille" href={`tel:${p}`} aria-label={`Appeler ${name}, ${phone(p)}`}>
      <Icon name="phone" />
    </a>
  </span>
);

const Line = ({ label, value, strong }: { label: ComponentChildren; value: string; strong?: boolean }) => (
  <div class={`rang entre${strong ? ' fort' : ''}`} style={{ minHeight: 40 }}>
    <span class={strong ? '' : 'doux'}>{label}</span>
    <span class="chiffres">{value}</span>
  </div>
);

export { Line as MoneyLine };

/** Calcul du prix, ligne par ligne, puis ce que touche le chauffeur. */
export function PriceSheet(p: {
  detail: PriceDetail;
  distanceM: number;
  durationS: number;
  price: number;
  driverNet?: number;
  driver?: string | null;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const agreed = p.price !== p.detail.total;
  return (
    <>
      <Link onClick={() => setOpen(true)}>{p.label ?? 'Voir le calcul'}</Link>
      <Sheet open={open} onClose={() => setOpen(false)} title="Calcul du prix">
        {agreed ? (
          <p class="doux">Prix convenu directement avec le chauffeur : {euros(p.price)}.</p>
        ) : (
          <div class="ligne-suite">
            <Line label="Prise en charge" value={euros(p.detail.base)} />
            <Line label={`Distance, ${km(p.distanceM)}`} value={euros(p.detail.distance)} />
            <Line label={`Durée, ${minutes(p.durationS)}`} value={euros(p.detail.duration)} />
            {p.detail.night > 0 && <Line label="Majoration de nuit" value={euros(p.detail.night)} />}
            {p.detail.floor > 0 && (
              <Line label={p.detail.floor <= 49 ? 'Arrondi' : 'Complément au prix minimal'} value={euros(p.detail.floor)} />
            )}
            <Line label="Prix TTC" value={euros(p.price)} strong />
          </div>
        )}
        {p.driverNet !== undefined && (
          <p class="bloc" style={{ marginTop: 18 }}>
            {p.driver ?? 'Votre chauffeur'} reçoit <b class="chiffres">{euros(p.driverNet)}</b>, soit{' '}
            {Math.round((p.driverNet / p.price) * 100)}&nbsp;% du prix.
          </p>
        )}
        <p class="petit doux" style={{ marginTop: 14 }}>
          Ce prix ne change pas, même si la circulation ralentit le trajet. Seule une attente au départ, au-delà de la durée
          incluse, s’ajoute.
        </p>
      </Sheet>
    </>
  );
}

export const optionsText = (o: RideView['options'] & { childSeat?: boolean; train?: string }) =>
  [
    `${o.passengers} passager${o.passengers > 1 ? 's' : ''}`,
    o.bags ? `${o.bags} bagage${o.bags > 1 ? 's' : ''}` : null,
    o.childSeat ? 'siège enfant' : null,
    o.electric ? 'véhicule électrique demandé' : null,
    o.train ? `arrivée ${o.train}` : null,
  ]
    .filter(Boolean)
    .join(', ');
export const energyText = (e: string) => ENERGY[e] ?? e;
