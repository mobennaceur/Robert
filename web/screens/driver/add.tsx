import { useState } from 'preact/hooks';
import { Button, Field, Notice, toast } from '../../design/ui.tsx';
import { euros } from '../../format.ts';
import { call, me } from '../../platform/session.ts';
import { go } from '../../router.ts';
import { BookingRibbon, blank, type Draft, OptionsSheet, PriceBlock, rideOptions, useQuote } from '../client/booking.tsx';
import { Screen } from '../common/screen.tsx';

/** Course convenue par téléphone : elle entre dans l'agenda et le client rejoint la clientèle. */
export function AddRide() {
  const [d, setD] = useState<Draft>({ ...blank(), relay: false });
  const [who, setWho] = useState({ firstName: '', lastName: '', phone: '' });
  const [agreed, setAgreed] = useState('');
  const { quote, error, busy } = useQuote({ from: d.from, to: d.to, at: d.at, driverId: me.value?.driver?.id });
  const onEdit = (patch: Partial<Draft>) => setD((o) => ({ ...o, ...patch }));
  const cents = agreed.trim() ? Math.round(Number(agreed.replace(',', '.')) * 100) : null;
  const save = async () => {
    if (!d.from || !d.to || !d.at) return;
    const ride = await call('driver.book', {
      from: d.from,
      to: d.to,
      pickupAt: d.at,
      options: rideOptions(d),
      ...who,
      price: cents ?? undefined,
    });
    toast(
      ride.originKind === 'own'
        ? 'Course ajoutée à votre agenda.'
        : 'Course ajoutée. Ce client est déjà rattaché à un confrère, qui touche son droit d’apport.',
    );
    go(`course/${ride.id}`, true);
  };
  const ready =
    quote &&
    who.firstName.trim() &&
    who.lastName.trim() &&
    who.phone.trim() &&
    (cents === null || (Number.isFinite(cents) && cents > 0));
  return (
    <Screen cap="Nouvelle course" parent="agenda" right={<span />} title="Prise par téléphone">
      <BookingRibbon
        d={d}
        onEdit={onEdit}
        forClient
        driver={{
          label: 'Pour',
          value: who.firstName.trim() ? `${who.firstName} ${who.lastName}`.trim() : null,
          empty: 'Votre client, ci-dessous',
          onClick: () => document.getElementById('client')?.scrollIntoView({ behavior: 'smooth' }),
        }}
      />
      <PriceBlock quote={quote} busy={busy} error={error} />
      <div class="section pile pile-5" id="client">
        <div class="paire">
          <Field label="Prénom" value={who.firstName} onInput={(firstName) => setWho({ ...who, firstName })} autoComplete="off" />
          <Field label="Nom" value={who.lastName} onInput={(lastName) => setWho({ ...who, lastName })} autoComplete="off" />
        </div>
        <Field label="Téléphone" type="tel" value={who.phone} onInput={(phone) => setWho({ ...who, phone })} autoComplete="off" />
        <Field
          label="Prix convenu, €"
          value={agreed}
          onInput={setAgreed}
          inputMode="decimal"
          placeholder={quote ? (quote.price / 100).toFixed(2).replace('.', ',') : ''}
          hint="Laissez vide pour appliquer vos prix."
        />
        <OptionsSheet d={d} onEdit={onEdit} guest />
        <Notice>
          <span class="petit">
            Informez votre client que ses coordonnées servent à organiser la course et à établir la facture.
          </span>
        </Notice>
        <Button disabled={!ready || busy} onClick={save}>
          {quote ? `Ajouter pour ${euros(cents ?? quote.price)}` : 'Ajouter à mon agenda'}
        </Button>
      </div>
    </Screen>
  );
}
