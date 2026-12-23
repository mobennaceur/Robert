import type { RideView } from '../../../core/api/lib.ts';
import { isOpen } from '../../../core/domain/ride.ts';
import { local } from '../../../core/domain/time.ts';
import { amount, csv } from '../../csv.ts';
import { Button, Loading, Row } from '../../design/ui.tsx';
import { euros, month, plainDate } from '../../format.ts';
import { saveFile } from '../../platform/native.ts';
import { me, useData } from '../../platform/session.ts';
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
            {me.value?.client?.kind === 'company' && rides.some((r) => r.status === 'completed') && <Statement month={m} />}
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

/** Relevé d'un mois pour une entreprise : chaque chauffeur émet ses factures, le comptable les règle en une fois. */
function Statement({ month: m }: { month: string }) {
  const { data } = useData('rides.statement', { month: m });
  if (!data?.lines.length) return null;
  const save = () =>
    saveFile(
      `releve-${m}.csv`,
      'text/csv',
      csv([
        ['Date', 'Passager', 'Départ', 'Arrivée', 'Chauffeur à régler', 'SIREN', 'Facture', 'Montant TTC', 'Réglée'],
        ...data.lines.map((l) => [
          plainDate(local(l.pickupAt).date),
          l.passenger,
          l.from,
          l.to,
          l.seller,
          l.siren,
          l.invoice,
          amount(l.amount),
          l.paid ? 'oui' : 'non',
        ]),
      ]),
    );
  return (
    <Row
      icon="download"
      title="Relevé du mois"
      text={data.due ? `${euros(data.total)}, dont ${euros(data.due)} à régler` : `${euros(data.total)}, tout est réglé`}
      onClick={save}
    />
  );
}
