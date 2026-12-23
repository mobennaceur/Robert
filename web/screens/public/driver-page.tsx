import { useEffect, useState } from 'preact/hooks';
import type { Output } from '../../../core/api/index.ts';
import { openCard } from '../../../core/local/links.ts';
import { NAME } from '../../design/brand.tsx';
import { Icon } from '../../design/icons.tsx';
import { Button, Field, Loading, toastError } from '../../design/ui.tsx';
import { ENERGY, euros, plural } from '../../format.ts';
import { call, enter, localPlatform, me, mode, quietly, setSpace, useData } from '../../platform/session.ts';
import { pocket } from '../../platform/storage.ts';
import { go } from '../../router.ts';
import {
  BookingRibbon,
  blank,
  type Draft,
  FinePrint,
  OptionsSheet,
  PriceBlock,
  rideOptions,
  useQuote,
} from '../client/booking.tsx';
import { Portrait, Screen } from '../common/screen.tsx';

/** Page de réservation d'un chauffeur : la porte d'entrée de sa clientèle, sans compte ni installation. */
export function DriverPage({ code }: { code: string }) {
  const packed = code.startsWith('~');
  const [slug, setSlug] = useState<string | null>(packed ? null : code);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!packed) return setSlug(code);
    if (mode.value === 'remote')
      return setError('Ce lien vient d’un téléphone autonome. Il s’ouvre dans l’application sans serveur.');
    openCard(localPlatform().platform, code)
      .then((c) => setSlug(c.slug))
      .catch((e) => setError(e.message));
  }, [code]);
  const page = useData('public.driver', slug ? { slug } : null);
  if (error || page.error)
    return (
      <Screen cap="Réserver" right={<span />} title="Page introuvable">
        <p class="vide">{error ?? 'Ce chauffeur n’est pas encore ouvert aux réservations, ou le lien est incomplet.'}</p>
        <Button href="#/">Ouvrir {NAME}</Button>
      </Screen>
    );
  if (!page.data)
    return (
      <Screen cap="Réserver" right={<span />}>
        <Loading />
      </Screen>
    );
  return <Book driver={page.data} />;
}

function Book({ driver: v }: { driver: Output<'public.driver'> }) {
  const first = v.name.split(' ')[0];
  const mine = me.value?.driver?.id === v.id;
  const client = me.value?.client && !mine ? me.value : null;
  const [d, setD] = useState<Draft>({ ...blank(), driver: { id: v.id, name: v.name } });
  const [who, setWho] = useState({ firstName: '', lastName: '', phone: '' });
  const onEdit = (patch: Partial<Draft>) => setD((o) => ({ ...o, ...patch }));
  const { quote, error, busy } = useQuote({ from: d.from, to: d.to, at: d.at, driverSlug: v.slug });
  const free = useData('public.available', quote ? { quoteId: quote.id } : null);
  useEffect(() => {
    pocket.set('invite', v.slug);
    if (!me.value) setSpace('client');
  }, [v.slug]);
  const relayed = v.relays > 0 && mode.value === 'remote';

  const book = async () => {
    if (!quote) return;
    const common = { quoteId: quote.id, options: rideOptions(d), payMethod: d.pay, relayAllowed: d.relay && relayed };
    if (mode.value === 'remote' && !client) {
      const made = await call('public.book', { ...common, ...who });
      return go(`suivi/${made.token}`);
    }
    if (!client) {
      // Sans serveur, un compte est créé dans ce téléphone : il sert à retrouver la course et à recevoir la réponse.
      const account = await quietly(() => call('account.register', { ...who, kind: 'person', invitedBy: v.slug }));
      await enter(account.accountId, 'client');
    }
    const ride = await call('rides.create', common);
    go(`trajet/${ride.id}`);
  };
  const ready = client || (who.firstName.trim() && who.lastName.trim() && who.phone.trim());
  return (
    <Screen cap="Réserver" right={<span />}>
      <div class="rang" style={{ marginTop: 16, gap: 18 }}>
        <Portrait name={v.name} />
        <div>
          <h1 class="t2">Réserver avec {v.name}</h1>
          <p class="petit doux" style={{ marginTop: 5 }}>
            {v.car}, {ENERGY[v.energy]}, {plural(v.seats, 'place')}
          </p>
        </div>
      </div>
      {v.bio && <p style={{ marginTop: 16 }}>{v.bio}</p>}
      {v.registryNumber && (
        <p class="petit doux rang" style={{ marginTop: 12, gap: 8 }}>
          <Icon name="shield" size={18} />
          <span>
            {mode.value === 'remote' ? 'Pièces professionnelles vérifiées. ' : ''}Registre VTC {v.registryNumber}.
          </span>
        </p>
      )}
      {!v.open && (
        <p class="alerte" style={{ marginTop: 16 }}>
          {first} ne prend pas de nouvelle réservation en ce moment.
        </p>
      )}
      <BookingRibbon
        d={d}
        onEdit={onEdit}
        driver={{
          label: 'Avec',
          value: v.name,
          empty: '',
          hint: `${euros(v.tariff.perKm)} par km, ${euros(v.tariff.minimum, { round: true })} minimum`,
          onClick: () => undefined,
        }}
      />
      <PriceBlock quote={quote} busy={busy} error={error} />
      {quote && free.data && !free.data.free && (
        <p class="alerte" role="status" style={{ marginTop: 14 }}>
          <Icon name="clock" size={21} />
          <span class="plein">
            {first} n’est pas libre à cette heure.{' '}
            {relayed ? 'L’un de ses confrères peut prendre la course au même prix.' : 'Essayez un autre horaire.'}
          </span>
        </p>
      )}
      {quote && (
        <div class="section" style={{ marginTop: 16 }}>
          {!client && (
            <div class="pile pile-5" style={{ marginBottom: 18 }}>
              <div class="paire">
                <Field
                  label="Prénom"
                  value={who.firstName}
                  onInput={(firstName) => setWho({ ...who, firstName })}
                  autoComplete="given-name"
                />
                <Field
                  label="Nom"
                  value={who.lastName}
                  onInput={(lastName) => setWho({ ...who, lastName })}
                  autoComplete="family-name"
                />
              </div>
              <Field
                label="Téléphone"
                type="tel"
                value={who.phone}
                onInput={(phone) => setWho({ ...who, phone })}
                autoComplete="tel"
                hint={`${first} l’utilise pour vous joindre le jour de la course.`}
              />
            </div>
          )}
          <OptionsSheet d={d} onEdit={onEdit} driver={first} guest />
          <div style={{ marginTop: 10 }}>
            <Button
              disabled={!ready || busy || !v.open || (free.data?.free === false && !relayed)}
              onClick={() => book().catch(toastError)}
            >
              Envoyer ma demande à {first}
            </Button>
          </div>
          <FinePrint />
        </div>
      )}
    </Screen>
  );
}
