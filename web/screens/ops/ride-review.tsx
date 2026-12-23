import { NAME } from '../../design/brand.tsx';
import { Button, confirm, Loading, Row } from '../../design/ui.tsx';
import { euros, when } from '../../format.ts';
import { call, useData } from '../../platform/session.ts';
import { Contact, DriverBlock, optionsText, Places, STATUS } from '../common/ride-parts.tsx';
import { Portrait, Screen } from '../common/screen.tsx';

const STEPS: Record<string, string> = {
  requested: 'Demandée',
  confirmed: 'Confirmée',
  approaching: 'Chauffeur en route',
  arrived: 'Chauffeur arrivé',
  onboard: 'Client à bord',
  completed: 'Terminée',
  cancelled: 'Annulée',
  released: 'Chauffeur retiré',
  unassigned: 'Sans solution',
  noshow: 'Client absent',
  taxi: 'Taxi',
};

export function RideReview({ id }: { id: string }) {
  const { data: r, error } = useData('ops.ride', { id });
  if (!r)
    return (
      <Screen cap="Course" parent="pilotage" right={<span />}>
        {error ? <p class="vide">{error.message}</p> : <Loading />}
      </Screen>
    );
  const over = ['completed', 'cancelled', 'noshow', 'taxi'].includes(r.status);
  const cancel = async (waive: boolean) => {
    if (
      !(await confirm({
        title: 'Annuler la course ?',
        text: waive ? 'Aucun frais pour le client.' : `Frais dus par le client : ${euros(r.cancel.fee)}.`,
        yes: 'Annuler la course',
      }))
    )
      return;
    await call('ops.cancel', { id: r.id, reason: `Annulée par l’équipe ${NAME}`, waive });
  };
  return (
    <Screen cap={`Course ${r.number}`} parent="pilotage" right={<span />} title={STATUS[r.status].text} sub={when(r.pickupAt)}>
      <div class="section">
        <Places ride={r} />
      </div>
      <div class="section rang">
        <Portrait name={r.passenger.name} warm />
        <div class="plein">
          <div class="fort">{r.passenger.name}</div>
          <div class="petit doux">{optionsText(r.options)}</div>
        </div>
        {r.passenger.phone && <Contact phone={r.passenger.phone} name={r.passenger.name} />}
      </div>
      {r.driver && (
        <div class="section">
          <DriverBlock driver={r.driver} />
        </div>
      )}
      <div class="section">
        <span class="repere">Déroulé</span>
        {Object.entries(r.times)
          .filter(([k]) => STEPS[k])
          .sort((a, b) => a[1].localeCompare(b[1]))
          .map(([k, at]) => (
            <Row key={k} title={STEPS[k]} text={when(at)} />
          ))}
      </div>
      {!over && (
        <div class="section pile">
          {r.cancel.fee > 0 && (
            <Button kind="calme" onClick={() => cancel(false)}>
              Annuler avec frais
            </Button>
          )}
          <Button kind="retire" onClick={() => cancel(true)}>
            Annuler sans frais
          </Button>
        </div>
      )}
    </Screen>
  );
}
