import type { RideView } from '../../../core/api/lib.ts';
import { isOpen } from '../../../core/domain/ride.ts';
import { local } from '../../../core/domain/time.ts';
import { Button, Loading } from '../../design/ui.tsx';
import { month } from '../../format.ts';
import { useData } from '../../platform/session.ts';
import { RideCard } from '../common/ride-parts.tsx';
import { Screen } from '../common/screen.tsx';

export function Trips() {
  const { data, loading } = useData('rides.list');
  const open = (data ?? []).filter((r) => isOpen(r.status)).reverse();
  const past = (data ?? []).filter((r) => !isOpen(r.status));
  const months = new Map<string, RideView[]>();
  for (const r of past) {
    const m = local(r.pickupAt).month;
    months.set(m, [...(months.get(m) ?? []), r]);
  }
  return (
    <Screen cap="Trajets" title={open.length ? 'À venir' : 'Vos trajets'}>
      {!data && loading && <Loading />}
      {data && !data.length && (
        <div class="vide">
          <p>Vos réservations apparaîtront ici, avec le suivi de la voiture et les reçus.</p>
          <div style={{ marginTop: 18 }}>
            <Button href="#/reserver">Réserver un trajet</Button>
          </div>
        </div>
      )}
      <ul class="liste" style={{ marginTop: 18 }}>
        {open.map((r) => (
          <li key={r.id}>
            <RideCard ride={r} href={`#/trajet/${r.id}`} />
          </li>
        ))}
        {[...months].map(([m, rides]) => (
          <li key={m}>
            <span class="repere">{month(m)}</span>
            <ul class="liste">
              {rides.map((r) => (
                <li key={r.id}>
                  <RideCard ride={r} href={`#/trajet/${r.id}`} />
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </Screen>
  );
}
