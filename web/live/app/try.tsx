import { EXPENSES } from '../../../core/life/costs.ts';
import type { Role } from '../../../core/live/protocol.ts';
import { client, driver, enterSimulation, role, say, searchRide, send, setPace, show } from '../state/app.ts';
import { useDesk } from '../state/desk.ts';
import { lastFollower } from '../state/near.ts';
import { Dock } from '../ui/dock.tsx';
import { carbon } from '../ui/names.ts';
import { Head } from '../ui/parts.tsx';
import { Part } from '../ui/plots.tsx';
import { clock, euros, kilometers } from '../ui/words.ts';
import { openLife } from './brief.tsx';
import { Troubles } from './safe.tsx';

/**
 * Parcours d'essai. Une ligne ne se coche pas d'elle-même : elle attend que le registre de la ville contienne la preuve,
 * et montre alors le fait enregistré.
 */
const FROM = { label: 'Rue des Martyrs', lat: 48.8799, lon: 2.3402 };
const TO = { label: 'Place d’Italie', lat: 48.8313, lon: 2.3556 };
const PAST = 's-passe';
type Step = { title: string; proof: string | null; hint: string; action: string; run: () => void };
function Line({ s, n }: { s: Step; n: number }) {
  return (
    <li class={s.proof ? 'fait' : ''}>
      <span class="rang-numero" aria-hidden="true">
        {s.proof ? '✓' : n}
      </span>
      <div>
        <b>{s.title}</b>
        <small>{s.proof ?? s.hint}</small>
        <button type="button" class="calme" onClick={s.run}>
          {s.action}
        </button>
      </div>
    </li>
  );
}
const swap = async (to: Role) => {
  if (role.value !== to) await enterSimulation({ role: to });
};

function ClientSteps() {
  const { data: green } = useDesk('green.client', {});
  const { data: safe } = useDesk('safe.overview', {});
  const { data: wallet } = useDesk('points.wallet', { side: 'client' });
  const c = client.value;
  const mine = green?.rides.filter((r) => !r.id.startsWith(PAST)) ?? [];
  const ride = mine.find((r) => r.energy === 'electric');
  const gained = wallet?.history.filter((h) => h.rideId && h.rideId === ride?.id) ?? [];
  const alarm = safe?.alarms[0];
  const go = async () => {
    if (c?.ride) return show(null);
    setPace(14);
    await searchRide(FROM, TO);
    await send({ kind: 'sort', by: 'green' });
    show(null);
  };
  const aboard = c?.ride?.state === 'onboard';
  const steps: Step[] = [
    {
      title: 'Un trajet en voiture électrique',
      proof: ride ? `${kilometers(ride.paidM)} parcourus sans échappement` : null,
      hint: 'Triez par émissions, choisissez une voiture à éclair, montez à bord.',
      action: c?.ride ? 'Revenir au trajet' : ride ? 'En refaire un' : 'Lancer le trajet',
      run: go,
    },
    {
      title: 'Le calcul de ses émissions',
      proof: ride ? `${carbon(ride.total)} de CO₂e estimés, contre ${carbon(ride.reference)} en voiture à essence` : null,
      hint: 'Le bilan s’écrit à l’arrivée, ligne par ligne.',
      action: 'Voir le calcul',
      run: () => (ride ? show({ name: 'carbon', ride: ride.id }) : show({ name: 'green' })),
    },
    {
      title: 'Des points pour ce choix',
      proof: gained.length ? `+${gained.reduce((t, h) => t + h.points, 0)} points, dont le bonus sans échappement` : null,
      hint: 'Deux fois plus de points au kilomètre dans une voiture sans échappement.',
      action: 'Voir mes points',
      run: () => show({ name: 'rewards' }),
    },
    {
      title: 'Le partage avec un proche',
      proof: lastFollower.value && `${lastFollower.value.name} a ouvert le lien à ${clock(lastFollower.value.at)}`,
      hint: 'Le lien fonctionne vraiment : ouvrez-le sur un autre téléphone pendant le trajet.',
      action: 'Partager le trajet',
      run: () => show({ name: 'share' }),
    },
    {
      title: 'Une alerte de sécurité',
      proof: alarm
        ? `Lancée à ${clock(Date.parse(alarm.openedAt))}${alarm.seen.length ? `, vue par ${alarm.seen[0].name}` : ''}`
        : null,
      hint: aboard ? 'Provoquez une situation, puis répondez que ça ne va pas.' : 'Montez d’abord à bord.',
      action: 'Demander de l’aide',
      run: () => show({ name: 'sos' }),
    },
  ];
  return (
    <>
      <ol class="essais">
        {steps.map((s, i) => (
          <Line key={s.title} s={s} n={i + 1} />
        ))}
      </ol>
      {aboard && (
        <Part title="Provoquer une situation">
          <Troubles />
        </Part>
      )}
    </>
  );
}

function DriverSteps() {
  const { data: score } = useDesk('drive.score', {});
  const { data: wallet } = useDesk('points.wallet', { side: 'driver' });
  const { data: spent } = useDesk('life.expenses', {});
  const { data: other } = useDesk('life.elsewhere', {});
  const expense = spent?.list.find((e) => !e.id.startsWith(PAST));
  const statement = other?.find((e) => !e.id.startsWith(PAST));
  const d = driver.value;
  const drive = score?.last.find((t) => t.rideId);
  const used = wallet?.vouchers[0];
  const steps: Step[] = [
    {
      title: 'Le score de conduite évolue',
      proof:
        score && drive
          ? `${drive.score} sur 100 pour vos ${String(drive.km).replace('.', ',')} derniers km, ${score.score.value} sur deux mois`
          : null,
      hint: 'Prenez une course : votre voiture roule, freine et tourne, puis le score se recalcule.',
      action: d?.ride ? 'Revenir à la course' : drive ? 'Voir mon score' : 'Prendre la route',
      run: async () => {
        if (drive && !d?.ride) return show({ name: 'score' });
        if (d?.state === 'off') await send({ kind: 'online' });
        show(null);
      },
    },
    {
      title: 'Les avantages du chauffeur',
      proof: used ? `${used.label}${used.code ? `, code ${used.code}` : ''}` : null,
      hint: 'Échangez vos points, ou voyez ce que votre niveau vous ouvre.',
      action: used ? 'Voir mes avantages' : 'Échanger mes points',
      run: () => (used ? openLife('deals') : show({ name: 'rewards' })),
    },
    {
      title: 'Ce qu’il reste vraiment',
      proof: statement
        ? `${statement.platform} entre dans le calcul, avec ${euros(statement.fares)} payés par les clients`
        : expense
          ? `${EXPENSES[expense.kind as keyof typeof EXPENSES].label} : ${euros(expense.amount)} comptés dans votre revenu par heure`
          : null,
      hint: 'Notez une dépense, ou le relevé d’une autre plateforme : votre revenu par heure change aussitôt.',
      action: 'Voir mon heure réelle',
      run: () => openLife('profit'),
    },
  ];
  return (
    <ol class="essais">
      {steps.map((s, i) => (
        <Line key={s.title} s={s} n={i + 6} />
      ))}
    </ol>
  );
}
export function TrySheet() {
  const other: Role = role.value === 'client' ? 'driver' : 'client';
  return (
    <Dock tone={role.value === 'client' ? 'chaud' : 'froid'} lit={0.5} label="Parcours d’essai" tall>
      <Head title="Essayer les piliers" onClose={() => show(null)} />
      <p>Chaque ligne se valide quand la ville a enregistré le fait. Rien n’est coché d’avance.</p>
      {role.value === 'client' ? <ClientSteps /> : <DriverSteps />}
      <button
        type="button"
        class="calme"
        onClick={async () => {
          await swap(other);
          show({ name: 'try' });
          say(other === 'driver' ? 'Vous êtes Nadia, chauffeuse.' : 'Vous êtes Camille, cliente.');
        }}
      >
        {other === 'driver' ? 'Continuer comme chauffeur' : 'Continuer comme cliente'}
      </button>
    </Dock>
  );
}
