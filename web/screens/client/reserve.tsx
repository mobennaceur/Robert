import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { type Address, distanceM } from '../../../core/domain/geo.ts';
import { PARAMS } from '../../../core/domain/params.ts';
import { addDays, addMin, fromLocal, local } from '../../../core/domain/time.ts';
import { NAME } from '../../design/brand.tsx';
import { Icon } from '../../design/icons.tsx';
import { Button, Field, Notice, Row, Sheet, toastError } from '../../design/ui.tsx';
import { place, plural, time } from '../../format.ts';
import { call, me, mode, now, useData } from '../../platform/session.ts';
import { go } from '../../router.ts';
import { Portrait, Screen } from '../common/screen.tsx';
import {
  BookingRibbon,
  draft,
  edit,
  FinePrint,
  OptionsSheet,
  PriceBlock,
  resetDraft,
  rideOptions,
  useQuote,
} from './booking.tsx';

export function Reserve() {
  const m = me.value;
  const d = draft.value;
  const [choosing, setChoosing] = useState(false);
  const company = m?.client?.kind === 'company';
  // Le chauffeur attitré est proposé d'office. Le client peut en changer à chaque trajet.
  useEffect(() => {
    if (!d.driver && m?.favorite) edit({ driver: { id: m.favorite.id, name: m.favorite.name } });
  }, [m?.favorite?.id]);
  const { quote, error, busy } = useQuote({ from: d.from, to: d.to, at: d.at, driverId: d.driver?.id });
  const first = d.driver?.name.split(' ')[0];
  // Le prix et le bouton arrivent d'un coup, parfois sous la barre d'onglets : l'écran avance juste assez pour les montrer.
  const action = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (quote) action.current?.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
  }, [!quote]);

  const book = async () => {
    if (!quote) return;
    if (d.other && !d.otherName.trim()) return toastError({ code: 'invalid', message: 'Indiquez le nom du passager.' });
    const ride = await call('rides.create', {
      quoteId: quote.id,
      options: rideOptions(d),
      passengerName: d.other ? d.otherName : undefined,
      passengerPhone: d.other && d.otherPhone ? d.otherPhone : undefined,
      payMethod: company ? 'invoice' : d.pay,
      relayAllowed: d.relay,
    });
    resetDraft();
    go(`trajet/${ride.id}`);
  };

  if (company && m?.client?.companyStatus !== 'accepted')
    return (
      <Screen
        cap="Réserver"
        title="Compte en cours de validation"
        sub={`${NAME} vérifie les informations de votre entreprise avant la première réservation.`}
      >
        <div class="section">
          <Notice>Vous recevrez une notification dès que votre compte est ouvert.</Notice>
        </div>
      </Screen>
    );

  return (
    <Screen cap="Réserver" title={`Où allons-nous${m && !company ? `, ${m.firstName}` : ''} ?`}>
      {!d.from && !d.to && <Habits />}
      <BookingRibbon
        d={d}
        onEdit={edit}
        maxDays={PARAMS.booking.maxDaysAheadLoyal}
        driver={{
          label: 'Avec',
          value: d.driver?.name ?? 'Un chauffeur du réseau',
          empty: '',
          hint: d.driver
            ? d.driver.id === m?.favorite?.id
              ? 'Votre chauffeur attitré'
              : 'Chauffeur choisi'
            : 'Le plus proche, parmi les chauffeurs vérifiés',
          onClick: () => setChoosing(true),
        }}
      />
      <PriceBlock quote={quote} busy={busy} error={error} />
      {quote?.estimated && (
        <div style={{ marginTop: 12 }}>
          <Notice icon="alert">Le service d’itinéraires ne répond pas. Le prix repose sur une distance estimée.</Notice>
        </div>
      )}
      {quote && (
        <div class="section" style={{ marginTop: 14 }}>
          <OptionsSheet d={d} onEdit={edit} driver={first} company={company} />
          <div class="a-portee" ref={action} style={{ marginTop: 10 }}>
            <Button onClick={book} disabled={busy}>
              {first ? `Demander à ${first}` : 'Demander un chauffeur'}
            </Button>
          </div>
          <FinePrint>
            {first && d.relay ? `Si ${first} n’est pas libre, l’un de ses confrères prend la course au même prix.` : ''}
          </FinePrint>
        </div>
      )}
      <DriverSheet open={choosing} onClose={() => setChoosing(false)} />
    </Screen>
  );
}

/** Trajets habituels : un geste remplit le départ, l'arrivée et l'heure de la dernière fois. */
function Habits() {
  const { data } = useData('suggestions.list');
  const places = useData('places.list');
  if (!data?.length) return null;
  // « Bureau » parle plus qu'une adresse : le nom enregistré l'emporte quand il existe.
  const name = (a: Address) => places.data?.find((p) => distanceM(p, a) < 80)?.label ?? place(a.label);
  const again = (hourOf: string) => {
    const at = local(hourOf).minuteOfDay;
    const today = local(now()).date;
    const same = fromLocal(today, at);
    return same > addMin(now(), PARAMS.booking.minNoticeMin + 5) ? same : fromLocal(addDays(today, 1), at);
  };
  return (
    <ul class="jours" style={{ marginTop: 12 }} aria-label="Trajets habituels">
      {data.map((h) => (
        <li key={h.from.label + h.to.label}>
          <button type="button" class="habitude" onClick={() => edit({ from: h.from, to: h.to, at: again(h.hour) })}>
            <span class="fort coupe" style={{ fontSize: '0.98rem' }}>
              {name(h.to)}
            </span>
            <span class="petit doux coupe">
              depuis {name(h.from)}, {time(h.hour)}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function DriverSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const m = me.value;
  const trips = useData('rides.list', open ? {} : null);
  const [code, setCode] = useState('');
  const others = useMemo(() => {
    const seen = new Map<string, { id: string; name: string; car: string; count: number }>();
    for (const r of trips.data ?? []) {
      if (!r.driver || r.driver.id === m?.favorite?.id) continue;
      const known = seen.get(r.driver.id);
      if (known) known.count++;
      else seen.set(r.driver.id, { id: r.driver.id, name: r.driver.name, car: r.driver.car, count: 1 });
    }
    return [...seen.values()];
  }, [trips.data, m?.favorite?.id]);
  const pick = (driver: { id: string; name: string } | null) => {
    edit({ driver });
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Avec qui ?">
      <div class="ligne-suite">
        {m?.favorite && (
          <button type="button" class="ligne" onClick={() => pick({ id: m.favorite!.id, name: m.favorite!.name })}>
            <Portrait name={m.favorite.name} small />
            <span class="plein">
              <span class="fort" style={{ display: 'block' }}>
                {m.favorite.name}
              </span>
              <span class="petit doux">
                Votre chauffeur attitré
                {m.favorite.relays ? `, ${plural(m.favorite.relays, 'confrère désigné', 'confrères désignés')}` : ''}
              </span>
            </span>
            {draft.value.driver?.id === m.favorite.id && <Icon name="check" />}
          </button>
        )}
        {others.map((o) => (
          <button key={o.id} type="button" class="ligne" onClick={() => pick({ id: o.id, name: o.name })}>
            <Portrait name={o.name} small />
            <span class="plein">
              <span class="fort" style={{ display: 'block' }}>
                {o.name}
              </span>
              <span class="petit doux">
                {o.car}, {plural(o.count, 'trajet')} ensemble
              </span>
            </span>
            {draft.value.driver?.id === o.id && <Icon name="check" />}
          </button>
        ))}
        <Row
          icon="users"
          title="Un chauffeur du réseau"
          text={`Pièces vérifiées, au tarif de ${NAME}`}
          end={draft.value.driver ? null : <Icon name="check" />}
          onClick={() => pick(null)}
        />
      </div>
      <form
        class="pile pile-4"
        style={{ marginTop: 24 }}
        onSubmit={(e) => {
          e.preventDefault();
          const hash = code.includes('#/') ? code.split('#/')[1] : `c/${code.trim()}`;
          onClose();
          go(hash);
        }}
      >
        <Field
          label="Lien ou code d’un chauffeur"
          value={code}
          onInput={setCode}
          placeholder={mode.value === 'local' ? 'Collez le lien reçu' : 'karim-4f2a'}
          autoCapitalize="none"
          autoComplete="off"
        />
        <Button type="submit" kind="calme" disabled={code.trim().length < 3}>
          Ouvrir sa page
        </Button>
      </form>
    </Sheet>
  );
}
