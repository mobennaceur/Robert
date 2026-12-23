import { useEffect, useState } from 'preact/hooks';
import type { RideView } from '../../../core/api/lib.ts';
import { PARAMS } from '../../../core/domain/params.ts';
import { waitingFee } from '../../../core/domain/pricing.ts';
import { waitedMin } from '../../../core/domain/ride.ts';
import { addMin, local } from '../../../core/domain/time.ts';
import { NAME } from '../../design/brand.tsx';
import { RideMap } from '../../design/map.tsx';
import { StatusRibbon } from '../../design/ribbon.tsx';
import { Button, Choice, confirm, Field, Loading, Notice, Row, Sheet, Switch, toast } from '../../design/ui.tsx';
import { day, euros, place, time, when } from '../../format.ts';
import { useApproach } from '../../platform/approach.ts';
import { buzz, guides, track } from '../../platform/native.ts';
import { call, me, mode, now, useData } from '../../platform/session.ts';
import { ReportSheet } from '../client/trip.tsx';
import { ProofSheet } from '../common/proof.tsx';
import { Contact, MoneyLine, optionsText, Places, STATUS } from '../common/ride-parts.tsx';
import { Portrait, Screen } from '../common/screen.tsx';
import { AnswerPanel } from './answer.tsx';

const NEXT = {
  confirmed: { to: 'approaching', text: 'Je pars chercher le client' },
  approaching: { to: 'arrived', text: 'Je suis arrivé' },
  arrived: { to: 'onboard', text: 'Le client est à bord' },
} as const;

export function DriverRide({ id }: { id: string }) {
  const { data: r, error } = useData('rides.get', { id });
  const { line: approach, minutes: eta } = useApproach(r);
  const [end, setEnd] = useState(false);
  const [proof, setProof] = useState(false);
  const [report, setReport] = useState(false);
  const [leave, setLeave] = useState(false);
  const gps = useSharing(r);
  if (!r)
    return (
      <Screen cap="Course" parent="agenda" right={<span />}>
        {error ? <p class="vide">{error.message}</p> : <Loading />}
      </Screen>
    );
  const step = NEXT[r.status as keyof typeof NEXT];
  const opens = addMin(r.pickupAt, -PARAMS.booking.leaveWithinMin);
  const early = r.status === 'confirmed' && now() < opens;
  const live = ['approaching', 'arrived', 'onboard'].includes(r.status);
  const goal = r.status === 'onboard' ? r.to : r.from;
  const first = r.passenger.name.split(' ')[0];
  const advance = async (to: 'approaching' | 'arrived' | 'onboard') => {
    await call('driver.advance', { id: r.id, to });
    buzz();
  };
  const titles: Partial<Record<RideView['status'], string>> = {
    requested: 'Demande reçue',
    confirmed: when(r.pickupAt),
    approaching: eta ? `Départ dans ${eta}\u00a0min de route` : `Vers ${place(r.from.label)}`,
    arrived: `${first} vous rejoint`,
    onboard: `Vers ${place(r.to.label)}`,
    completed: 'Course terminée',
    cancelled: 'Course annulée',
    noshow: 'Client absent',
  };
  return (
    <Screen
      cap={`Course ${r.number}`}
      parent="agenda"
      right={<span />}
      title={titles[r.status] ?? STATUS[r.status].text}
      sub={r.status === 'arrived' ? <Waiting ride={r} /> : (r.reason ?? undefined)}
    >
      {!['cancelled', 'noshow'].includes(r.status) && (
        <div style={{ marginTop: 20 }}>
          <StatusRibbon stage={STATUS[r.status].stage} label={r.status === 'arrived' ? 'Sur place' : undefined} />
        </div>
      )}
      {r.remote && mode.value === 'local' && <AnswerPanel ride={r} />}
      {r.status === 'requested' && (
        <div class="section" style={{ marginTop: 20 }}>
          <Button href="#/demandes">Répondre à la demande</Button>
        </div>
      )}
      {step && early && (
        <p class="doux" style={{ marginTop: 18 }}>
          Vous pourrez signaler votre départ à partir de {time(opens)}
          {local(opens).date === local(now()).date ? '' : `, ${day(local(opens).date).toLowerCase()}`}.
        </p>
      )}
      {step && !early && (
        <div class="section pile" style={{ marginTop: 20 }}>
          <Button onClick={() => advance(step.to)}>{step.text}</Button>
          {r.status === 'approaching' && <Guide goal={goal} />}
        </div>
      )}
      {r.status === 'onboard' && (
        <div class="section pile" style={{ marginTop: 20 }}>
          <Button onClick={() => setEnd(true)}>Terminer la course</Button>
          <Guide goal={goal} />
        </div>
      )}
      {gps && (
        <p class="petit doux" style={{ marginTop: 12 }}>
          {gps}
        </p>
      )}
      {(live || r.status === 'confirmed') && (
        <div style={{ marginTop: 18 }}>
          <RideMap
            line={r.line}
            approach={r.status === 'approaching' ? approach : null}
            car={r.position}
            height={240}
            label={`Carte, de ${place(r.from.label)} à ${place(r.to.label)}`}
          />
        </div>
      )}
      <div class="section">
        <div class="rang">
          <Portrait name={r.passenger.name} warm />
          <div class="plein">
            <div class="fort">{r.passenger.name}</div>
            <div class="petit doux">
              {r.originKind === 'own' ? 'Votre client' : r.originKind === 'peer' ? 'Client d’un confrère' : `Client ${NAME}`}
            </div>
          </div>
          {r.passenger.phone && <Contact phone={r.passenger.phone} name={first} />}
        </div>
        <Wishes ride={r} />
      </div>
      <div class="section">
        <Places ride={r} />
      </div>
      <Money ride={r} />
      <div class="section">
        <Row icon="shield" title="Preuve de réservation" text="À présenter lors d’un contrôle" onClick={() => setProof(true)} />
        {r.status === 'completed' && <Row icon="doc" title="Facture" href={`#/facture/${r.id}`} />}
        <Row icon="alert" title="Signaler un problème" onClick={() => setReport(true)} />
        {r.status === 'arrived' && <NoShow ride={r} />}
        {['confirmed', 'approaching'].includes(r.status) && (
          <Button kind="retire" onClick={() => setLeave(true)}>
            Je ne peux plus assurer cette course
          </Button>
        )}
      </div>
      <EndSheet ride={r} open={end} onClose={() => setEnd(false)} />
      <ReleaseSheet ride={r} open={leave} onClose={() => setLeave(false)} />
      <ProofSheet ride={r} open={proof} onClose={() => setProof(false)} />
      <ReportSheet rideId={r.id} open={report} onClose={() => setReport(false)} />
    </Screen>
  );
}

/** Partage la position pendant l'approche et la course. Un compte fictif se déplace avec le banc d'essai. */
function useSharing(r: RideView | undefined): string | null {
  const [message, setMessage] = useState<string | null>(null);
  const live = !!r && ['approaching', 'arrived', 'onboard'].includes(r.status) && !me.value?.fictional;
  useEffect(() => {
    if (!live) return setMessage(null);
    let last = 0;
    setMessage('Votre client voit votre position tant que cette page reste à l’écran.');
    return track(
      (p) => {
        if (Date.now() - last < 5_000) return;
        last = Date.now();
        call('driver.position', { lat: p.lat, lon: p.lon, heading: p.heading ?? undefined }).catch(() => undefined);
      },
      (text) => setMessage(text),
    );
  }, [live, r?.id]);
  return message;
}

function Guide({ goal }: { goal: RideView['from'] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button kind="calme" icon="navigate" onClick={() => setOpen(true)}>
        Naviguer vers {place(goal.label)}
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Ouvrir avec">
        {guides(goal).map(([name, url]) => (
          <Row key={name} icon="navigate" title={name} href={url} />
        ))}
        <p class="petit doux" style={{ marginTop: 16 }}>
          Pendant le guidage, votre client ne voit plus votre voiture avancer. Revenez ici à votre arrivée pour le prévenir.
        </p>
      </Sheet>
    </>
  );
}

function Waiting({ ride: r }: { ride: RideView }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 10_000);
    return () => clearInterval(timer);
  }, []);
  const waited = Math.ceil(waitedMin(r.pickupAt, r.times.arrived ?? r.pickupAt, now()));
  const free = r.tariff.freeWaitingMin;
  const fee = waitingFee(r.tariff, waited);
  if (now() < r.pickupAt) return <>Vous êtes en avance. L’attente compte à partir de {time(r.pickupAt)}.</>;
  return (
    <>
      {fee
        ? `Attente : ${waited}\u00a0min, dont ${free} incluses. ${euros(fee)} s’ajoutent au prix.`
        : `Attente : ${waited}\u00a0min sur ${free} incluses.`}
    </>
  );
}

function Wishes({ ride: r }: { ride: RideView }) {
  return (
    <div style={{ marginTop: 14 }}>
      <p>{optionsText(r.options)}.</p>
      {r.options.note && <p style={{ marginTop: 6 }}>« {r.options.note} »</p>}
      {r.wishes && (
        <p class="petit doux" style={{ marginTop: 6 }}>
          {r.wishes}
        </p>
      )}
    </div>
  );
}

function Money({ ride: r }: { ride: RideView }) {
  if (['cancelled', 'noshow'].includes(r.status))
    return r.cancelFee ? (
      <div class="section">
        <MoneyLine label="Frais dus par le client" value={euros(r.cancelFee)} strong />
      </div>
    ) : null;
  return (
    <div class="section ligne-suite">
      <MoneyLine label="Prix de la course" value={euros(r.price)} />
      {r.waitingFee > 0 && <MoneyLine label={`Attente, ${r.waitedMin}\u00a0min`} value={euros(r.waitingFee)} />}
      {r.split ? (
        <>
          <MoneyLine label={`Prélèvement ${NAME}`} value={euros(-(r.split.technicalFee + r.split.commission))} />
          {r.fundCredit > 0 && <MoneyLine label="Payé par la cagnotte commune" value={euros(r.fundCredit)} />}
          <MoneyLine label="Net pour vous" value={euros(r.split.driverNet + r.waitingFee)} strong />
          <div class="rang entre" style={{ minHeight: 48 }}>
            <span class={r.paid ? 'doux' : 'orange'}>{r.paid ? 'Payée' : `Reste à encaisser ${euros(r.due)}`}</span>
            {!r.paid && (
              <Button small kind="calme" onClick={() => call('driver.paid', { id: r.id })}>
                Marquer payée
              </Button>
            )}
          </div>
        </>
      ) : (
        <MoneyLine
          label="Paiement"
          value={r.payMethod === 'invoice' ? 'Sur facture, en fin de mois' : r.payMethod === 'link' ? 'Votre lien' : 'À bord'}
        />
      )}
    </div>
  );
}

function EndSheet({ ride: r, open, onClose }: { ride: RideView; open: boolean; onClose: () => void }) {
  const [method, setMethod] = useState<'card' | 'cash' | 'link'>('card');
  const [paid, setPaid] = useState(true);
  const [waive, setWaive] = useState(false);
  const invoice = r.payMethod === 'invoice';
  const waited = Math.ceil(waitedMin(r.pickupAt, r.times.arrived ?? r.pickupAt, r.times.onboard ?? r.pickupAt));
  const fee = waitingFee(r.tariff, waited);
  const total = r.price + (waive ? 0 : fee);
  const finish = async () => {
    await call('driver.complete', {
      id: r.id,
      method: invoice ? 'invoice' : method,
      paid: invoice ? false : paid,
      waiveWaiting: waive,
    });
    onClose();
    buzz();
    toast('Course terminée. La facture est prête.');
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`À encaisser : ${euros(total)}`}
      footer={<Button onClick={finish}>Terminer la course</Button>}
    >
      <div class="pile pile-5">
        {fee > 0 && (
          <Switch
            label={`Offrir l’attente (${euros(fee)})`}
            hint={`${waited}\u00a0minutes constatées au départ.`}
            on={waive}
            onChange={setWaive}
          />
        )}
        {invoice ? (
          <Notice>L’entreprise règle sur facture. La course restera « à encaisser » jusqu’à son paiement.</Notice>
        ) : (
          <>
            <Choice
              label="Moyen de paiement"
              value={method}
              onChange={setMethod}
              options={[
                ['card', 'Carte'],
                ['cash', 'Espèces'],
                ['link', 'Lien'],
              ]}
            />
            <Switch
              label="Paiement reçu"
              hint="Sinon, la course reste dans vos montants à encaisser."
              on={paid}
              onChange={setPaid}
            />
          </>
        )}
      </div>
    </Sheet>
  );
}

function NoShow({ ride: r }: { ride: RideView }) {
  const from = new Date(Date.parse(r.pickupAt) + 15 * 60_000).toISOString();
  const early = now() < from;
  return (
    <Row
      icon="close"
      title="Le client ne vient pas"
      text={
        early
          ? `Possible à partir de ${time(from)}, 15 minutes après l’heure prévue`
          : `La moitié du prix vous est due, soit ${euros(Math.round(r.price / 2))}`
      }
      onClick={async () => {
        if (early) return toast(`Appelez d’abord votre client. Vous pourrez signaler son absence à ${time(from)}.`);
        if (
          await confirm({
            title: 'Client absent ?',
            text: 'La course est close. Votre client en est informé.',
            yes: 'Confirmer l’absence',
          })
        )
          await call('driver.advance', { id: r.id, to: 'noshow' });
      }}
    />
  );
}

function ReleaseSheet({ ride: r, open, onClose }: { ride: RideView; open: boolean; onClose: () => void }) {
  const [reason, setReason] = useState('');
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Passer la course à un confrère"
      footer={
        <Button
          disabled={!reason.trim()}
          onClick={async () => {
            await call('driver.release', { id: r.id, reason });
            onClose();
            toast('Vos confrères sont prévenus, dans l’ordre que vous avez choisi.');
          }}
        >
          Chercher un remplaçant
        </Button>
      }
    >
      <div class="pile pile-5">
        <p class="doux">
          Votre client reçoit l’information tout de suite. Le prix ne change pas pour lui, et votre droit d’apport s’applique s’il
          est votre client.
        </p>
        <Field
          label="Motif, visible par le client"
          value={reason}
          onInput={setReason}
          placeholder="Panne du véhicule"
          maxLength={200}
        />
      </div>
    </Sheet>
  );
}
