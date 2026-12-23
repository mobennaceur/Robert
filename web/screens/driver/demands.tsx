import { useEffect, useState } from 'preact/hooks';
import type { Output } from '../../../core/api/index.ts';
import { NAME } from '../../design/brand.tsx';
import { Gauge, RouteLine } from '../../design/ribbon.tsx';
import { Button, confirm, Loading, Sheet, toast } from '../../design/ui.tsx';
import { euros, km, minutes, place, time, town, when } from '../../format.ts';
import { buzz } from '../../platform/native.ts';
import { call, mode, now, useData } from '../../platform/session.ts';
import { go } from '../../router.ts';
import { MoneyLine, optionsText } from '../common/ride-parts.tsx';
import { Screen } from '../common/screen.tsx';
import { PasteLink } from '../public/paste.tsx';

type Demand = Output<'driver.proposals'>[number];

export function Demands() {
  const { data } = useData('driver.proposals');
  return (
    <Screen cap="Demandes" title={data?.length ? (data.length > 1 ? `${data.length} demandes` : 'Une demande') : 'Demandes'}>
      {!data ? (
        <Loading />
      ) : data.length ? (
        <div class="pile pile-5" style={{ marginTop: 20 }}>
          {data.map((d) => (
            <DemandCard key={d.id} d={d} />
          ))}
        </div>
      ) : (
        <p class="vide">
          Rien en attente. Une demande de vos clients, d’un confrère ou du réseau s’affiche ici avec votre revenu net, avant toute
          réponse.
        </p>
      )}
      {mode.value === 'local' && (
        <div class="section pile pile-2">
          <PasteLink label="Coller le lien reçu" hint="Pour une demande reçue par SMS ou WhatsApp." />
        </div>
      )}
    </Screen>
  );
}

function why(d: Demand) {
  if (d.reason === 'relay') return `Relais de ${d.by ?? 'un confrère'}`;
  if (d.origin === 'own') return 'Votre client';
  if (d.reason === 'chosen') return 'Un client vous a choisi';
  return `Réseau ${NAME}`;
}
const RULE: Record<string, string> = {
  chosen: 'Le client a demandé votre nom.',
  relay: 'Votre confrère n’est pas libre et vous a désigné comme relais.',
  network:
    'Vous êtes le chauffeur disponible le plus proche du départ. À distance comparable, la demande va à celui qui a attendu le plus longtemps. Ni note ni refus passé n’entrent dans ce choix.',
  operator: `L’équipe ${NAME} vous propose cette course.`,
};

function DemandCard({ d }: { d: Demand }) {
  const [open, setOpen] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 5_000);
    return () => clearInterval(timer);
  }, []);
  const r = d.ride;
  const left = Math.max(0, (Date.parse(d.expiresAt) - Date.parse(now())) / 60_000);
  const accept = async () => {
    const ride = await call('proposals.accept', { id: d.id });
    buzz();
    if (r.remote) go(`course/${ride.id}`);
    else toast(`Course confirmée, ${when(r.pickupAt).toLowerCase()}.`, { href: `#/course/${ride.id}` });
  };
  const decline = async () => {
    if (
      !(await confirm({
        title: 'Refuser cette course ?',
        text: 'Un refus n’a aucune conséquence sur les demandes suivantes.',
        yes: 'Refuser',
      }))
    )
      return;
    const { rideId } = await call('proposals.decline', { id: d.id });
    if (r.remote) go(`course/${rideId}`);
  };
  return (
    <article class="demande">
      <div class="rang entre haut">
        <div>
          <div class={`petit ${d.origin === 'own' ? 'orange' : 'cyan'}`} style={{ fontWeight: 650 }}>
            {why(d)}
          </div>
          <div class="t3" style={{ marginTop: 4 }}>
            {when(r.pickupAt)}
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div class="net" data-test="net">
            {euros(d.net)}
          </div>
          <button type="button" class="lien petit" style={{ minHeight: 32 }} onClick={() => setOpen(true)}>
            nets pour vous
          </button>
        </div>
      </div>
      <RouteLine cool from={place(r.from.label)} fromHint={town(r.from.label)} to={place(r.to.label)} toHint={town(r.to.label)} />
      <p class="petit doux">
        {km(r.distanceM)}, {minutes(r.durationS)}.{' '}
        {d.approachKm > 0 && `Approche de ${d.approachKm.toLocaleString('fr-FR')}\u00a0km. `}
        {optionsText(r.options)}.{r.options.note && ` « ${r.options.note} »`}
      </p>
      {!r.remote && (
        <div>
          <Gauge cool value={left} max={60} height={5} label={`${Math.ceil(left)}\u00a0minutes pour répondre`} />
          <p class="petit doux" style={{ marginTop: 8 }}>
            Répondez avant {time(d.expiresAt)}, sinon la demande passe au suivant.
          </p>
        </div>
      )}
      <div class="duo">
        <Button kind="calme" onClick={decline}>
          Refuser
        </Button>
        <Button onClick={accept}>Accepter</Button>
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title="Votre revenu">
        <div class="ligne-suite">
          <MoneyLine label="Prix payé par le client" value={euros(r.price)} />
          <MoneyLine label="Frais techniques, 4 %" value={euros(-d.technical)} />
          {d.commission > 0 && (
            <MoneyLine
              label={d.origin === 'peer' ? 'Commission de relais, 11 %' : `Commission ${NAME}, 16 %`}
              value={euros(-d.commission)}
            />
          )}
          {d.origin !== 'own' && d.commission === 0 && <MoneyLine label="Commission, plafond du mois atteint" value={euros(0)} />}
          <MoneyLine label="Net pour vous" value={euros(d.net)} strong />
        </div>
        <p class="petit doux" style={{ marginTop: 14 }}>
          Avant vos propres charges : véhicule, énergie, cotisations. Pendant l’essai, ces prélèvements sont calculés mais
          personne ne les encaisse.
        </p>
        <h3 class="fort" style={{ marginTop: 22 }}>
          Pourquoi vous
        </h3>
        <p class="doux" style={{ marginTop: 6 }}>
          {RULE[d.reason]}
        </p>
      </Sheet>
    </article>
  );
}
