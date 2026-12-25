import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { RideView } from '../../../core/api/lib.ts';
import { NAME } from '../../design/brand.tsx';
import { RideMap } from '../../design/map.tsx';
import { StatusRibbon } from '../../design/ribbon.tsx';
import { Button, confirm, Field, Loading, Notice, Row, Sheet, toast } from '../../design/ui.tsx';
import { euros, gco2, place, time, when } from '../../format.ts';
import { gains, POINT } from '../../live/ui/names.ts';
import { sentence } from '../../live/ui/words.ts';
import { useApproach } from '../../platform/approach.ts';
import { saveFile, share } from '../../platform/native.ts';
import { call, follow, me, mode, now, useData } from '../../platform/session.ts';
import { linkTo } from '../../router.ts';
import { ProofSheet } from '../common/proof.tsx';
import { DriverBlock, energyText, MoneyLine, optionsText, Places, PriceSheet, STATUS } from '../common/ride-parts.tsx';
import { Screen } from '../common/screen.tsx';
import { Around } from './around.tsx';
import { calendarFile } from './calendar.ts';
import { RemoteRequest } from './remote-request.tsx';

export function Trip({ id }: { id: string }) {
  const { data: ride, error } = useData('rides.get', { id });
  return <TripView ride={ride} error={error} parent="trajets" />;
}

/** Suivi par lien secret, sans compte. */
export function FollowTrip({ token }: { token: string }) {
  const { data: ride, error, reload } = useData('public.ride', { token });
  useEffect(() => follow(token), [token]);
  useEffect(() => {
    // En secours, si le flux du serveur est coupé.
    const timer = setInterval(reload, 30_000);
    return () => clearInterval(timer);
  }, [token]);
  return <TripView ride={ride} error={error} parent="" guest />;
}

function heading(r: RideView, eta: number | null): { title: ComponentChildren; sub?: ComponentChildren } {
  const name = (r.driver?.name ?? r.asked?.name ?? r.declinedBy)?.split(' ')[0] ?? 'Votre chauffeur';
  switch (r.status) {
    case 'requested':
      if (r.remote)
        return { title: `Votre demande à ${name}`, sub: 'Elle part par message. Sa réponse arrivera de la même façon.' };
      return {
        title: r.asked ? `Demande envoyée à ${name}` : 'Demande envoyée',
        sub: r.asked
          ? `Réponse attendue avant ${time(r.asked.until)}.${r.relayAsked ? ' Le prix reste le même.' : ''}`
          : undefined,
      };
    case 'confirmed':
      return { title: `${name} vient vous chercher`, sub: when(r.pickupAt) };
    case 'approaching':
      return {
        title: eta ? `${name} arrive dans ${eta}\u00a0min` : `${name} est en route`,
        sub: `Rendez-vous à ${time(r.pickupAt)}, ${place(r.from.label)}`,
      };
    case 'arrived':
      return { title: `${name} vous attend`, sub: `Au ${place(r.from.label)}. Cherchez la plaque ${r.driver?.plate ?? ''}.` };
    case 'onboard':
      return {
        title: `En route vers ${place(r.to.label)}`,
        sub: eta ? `Arrivée vers ${time(new Date(Date.parse(now()) + eta * 60_000).toISOString())}` : undefined,
      };
    case 'completed':
      return { title: 'Course terminée', sub: when(r.times.completed ?? r.pickupAt) };
    case 'cancelled':
      return { title: 'Course annulée', sub: r.reason ?? when(r.times.cancelled ?? r.pickupAt) };
    case 'noshow':
      return { title: 'Le chauffeur est reparti', sub: 'Il a attendu 15 minutes après l’heure prévue.' };
    case 'taxi':
      return {
        title: 'Un taxi vous prend en charge',
        sub: `${NAME} paie l’écart de prix, dans la limite de 20 €. Gardez votre reçu.`,
      };
    default:
      return r.remote
        ? { title: `${name} n’est pas disponible`, sub: 'Choisissez un autre chauffeur ou une autre heure.' }
        : {
            title: 'Nous cherchons une solution',
            sub: `Aucun chauffeur n’est libre à cette heure. ${NAME} vous répond avant le départ.`,
          };
  }
}

function TripView({
  ride: r,
  error,
  parent,
  guest,
}: {
  ride: RideView | undefined;
  error: { message: string } | null;
  parent: string;
  guest?: boolean;
}) {
  const { line: approach, minutes: eta } = useApproach(r);
  const [proof, setProof] = useState(false);
  const [report, setReport] = useState(false);
  if (!r)
    return (
      <Screen cap="Trajet" parent={parent} right={<span />}>
        {error ? <p class="vide">{error.message}</p> : <Loading />}
      </Screen>
    );
  const s = STATUS[r.status];
  const h = heading(r, eta);
  const over = ['cancelled', 'noshow', 'unassigned', 'taxi'].includes(r.status);
  const done = r.status === 'completed';
  const cancel = async () => {
    const fee = r.cancel.fee;
    const ok = await confirm({
      title: 'Annuler cette course ?',
      text: fee
        ? `Le départ est dans moins de 4 heures : ${euros(fee)} sont dus au chauffeur, qui a réservé ce créneau.`
        : 'L’annulation est gratuite.',
      yes: fee ? `Annuler et payer ${euros(fee)}` : 'Annuler la course',
    });
    if (!ok) return;
    if (guest) await call('public.cancel', { token: r.token as string });
    else await call('rides.cancel', { id: r.id });
    toast('La course est annulée.');
  };
  const send = async () => {
    const url = linkTo(`suivi/${r.token}`);
    if (
      await share({
        title: 'Mon trajet',
        text: `Suivez mon trajet vers ${place(r.to.label)}, ${when(r.pickupAt).toLowerCase()}.`,
        url,
      })
    )
      toast('Le lien de suivi est copié.');
  };
  return (
    <Screen cap={`Trajet ${r.number}`} parent={parent} right={<span />} title={h.title} sub={h.sub}>
      {!over && (
        <div style={{ marginTop: 20 }}>
          <StatusRibbon stage={s.stage} label={r.status === 'arrived' ? 'Sur place' : undefined} />
        </div>
      )}
      {r.remote && mode.value === 'local' && <RemoteRequest ride={r} />}
      {!['cancelled', 'noshow', 'taxi'].includes(r.status) && (
        <div style={{ marginTop: 16 }}>
          <RideMap
            line={r.line}
            approach={r.status === 'approaching' ? approach : null}
            car={done ? null : r.position}
            label={`Carte du trajet, de ${place(r.from.label)} à ${place(r.to.label)}`}
          />
        </div>
      )}
      {r.driver && (
        <div class="section">
          <DriverBlock driver={r.driver} />
        </div>
      )}
      <div class="section">
        <Places ride={r} />
      </div>
      <div class="section">
        {done || r.cancelFee > 0 ? (
          <div class="ligne-suite">
            {done && <MoneyLine label="Course" value={euros(r.price)} />}
            {r.waitingFee > 0 && <MoneyLine label={`Attente, ${r.waitedMin}\u00a0min constatées`} value={euros(r.waitingFee)} />}
            {r.cancelFee > 0 && <MoneyLine label="Frais d’annulation" value={euros(r.cancelFee)} />}
            {r.fundCredit > 0 && <MoneyLine label="Pris en charge par votre bon" value={euros(-r.fundCredit)} />}
            <MoneyLine label={r.paid ? 'Payé' : 'À payer'} value={euros(r.due)} strong />
          </div>
        ) : (
          <div class="prix-bloc">
            <div>
              <div class="repere" style={{ marginBottom: 9 }}>
                Prix ferme
              </div>
              <div class="prix">{euros(r.price)}</div>
            </div>
            <PriceSheet detail={r.detail} distanceM={r.distanceM} durationS={r.durationS} price={r.price} />
          </div>
        )}
        {!r.paid &&
          r.payMethod === 'link' &&
          r.driver?.payLink &&
          ['confirmed', 'approaching', 'arrived', 'onboard', 'completed'].includes(r.status) && (
            <div style={{ marginTop: 14 }}>
              <Button kind="calme" icon="wallet" href={r.driver.payLink}>
                Payer {r.driver.name.split(' ')[0]} par lien
              </Button>
            </div>
          )}
      </div>
      {done && r.split && !guest && <Earned ride={r} />}
      {!guest && !over && <Around ride={r} />}
      <div class="section">
        <span class="repere">Détails</span>
        <p class="doux">
          {optionsText(r.options)}.{' '}
          {r.payMethod === 'invoice'
            ? 'Sur facture, en fin de mois'
            : r.payMethod === 'link'
              ? 'Paiement par lien'
              : 'Paiement à bord'}
          .{r.driver?.energy && r.driver.energy !== 'electric' && ` Véhicule ${energyText(r.driver.energy)}.`}
        </p>
        {r.options.note && <p style={{ marginTop: 8 }}>« {r.options.note} »</p>}
        <div style={{ marginTop: 10 }}>
          {!over && !done && (
            <Row
              icon="calendar"
              title="Ajouter à mon calendrier"
              onClick={() => saveFile(`trajet-${r.number}.ics`, 'text/calendar', calendarFile(r))}
            />
          )}
          {!over && !done && mode.value === 'remote' && (
            <Row icon="share" title="Partager le suivi" text="Un proche voit la voiture avancer, sans compte" onClick={send} />
          )}
          {r.driver && (
            <Row
              icon="shield"
              title="Preuve de réservation"
              text="À présenter en cas de contrôle"
              onClick={() => setProof(true)}
            />
          )}
          {done && !r.remote && <Row icon="doc" title="Facture" href={guest ? `#/facture/t/${r.token}` : `#/facture/${r.id}`} />}
          {!guest && <Row icon="alert" title="Signaler un problème" onClick={() => setReport(true)} />}
        </div>
      </div>
      {r.cancel.allowed && (
        <div class="section">
          <Button kind="retire" onClick={cancel}>
            Annuler la course
          </Button>
          <p class="petit doux" style={{ textAlign: 'center' }}>
            {r.cancel.fee ? `Frais d’annulation : ${euros(r.cancel.fee)}` : 'Gratuit pour le moment'}
          </p>
        </div>
      )}
      {r.driver && <ProofSheet ride={r} open={proof} onClose={() => setProof(false)} />}
      <ReportSheet rideId={r.id} open={report} onClose={() => setReport(false)} />
    </Screen>
  );
}

function Earned({ ride: r }: { ride: RideView }) {
  const c = r.carbon;
  const company = me.value?.client?.kind === 'company';
  const { data: wallet } = useData('points.wallet', { side: 'client' });
  if (!c) return null;
  const lines = company ? [] : (wallet?.history ?? []).filter((h) => h.rideId === r.id && h.points > 0);
  const points = lines.reduce((t, h) => t + h.points, 0);
  return (
    <div class="section">
      {points > 0 && (
        <Row
          icon="gift"
          tone="orange"
          title={`${points}\u00a0points ajoutés à votre portefeuille`}
          text={sentence(
            lines
              .map((h) => gains(h.lines) || `${POINT[h.kind as keyof typeof POINT] ?? h.kind} ${h.points}`.toLowerCase())
              .join(', '),
          )}
          href="#/avantages"
        />
      )}
      <Row
        icon="leaf"
        tone="orange"
        title={`${gco2(c.total)} de CO₂ émis, estimation à ${Math.round(c.margin * 100)}\u00a0% près`}
        text={
          c.avoided > 0
            ? `${gco2(c.avoided)} de moins que la même course dans une voiture à essence moyenne`
            : 'Autant ou plus qu’une voiture à essence moyenne'
        }
        href={company ? undefined : '#/avantages'}
      />
    </div>
  );
}

const SUBJECTS = ['Retard ou absence', 'Prix ou paiement', 'Conduite ou véhicule', 'Objet oublié', 'Autre'] as const;
export function ReportSheet({ rideId, open, onClose }: { rideId: string; open: boolean; onClose: () => void }) {
  const [subject, setSubject] = useState<string>(SUBJECTS[0]);
  const [message, setMessage] = useState('');
  const send = async () => {
    await call('rides.report', { id: rideId, subject, message });
    setMessage('');
    onClose();
    toast('Votre signalement est enregistré. La réponse arrivera dans vos notifications.');
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Que s’est-il passé ?"
      footer={
        <Button onClick={send} disabled={!message.trim()}>
          Envoyer
        </Button>
      }
    >
      <div class="pile pile-5">
        <Field label="Sujet" value={subject} onInput={setSubject} options={SUBJECTS.map((x) => [x, x] as const)} />
        <Field label="Message" lines value={message} onInput={setMessage} maxLength={1000} />
        <Notice>Un membre de l’équipe lit chaque message. En cas de danger, appelez le 17 ou le 112.</Notice>
      </div>
    </Sheet>
  );
}
