import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Output } from '../../../core/api/index.ts';
import type { Address } from '../../../core/domain/geo.ts';
import { PARAMS } from '../../../core/domain/params.ts';
import { addMin } from '../../../core/domain/time.ts';
import { Icon } from '../../design/icons.tsx';
import { RibbonForm, type Step } from '../../design/ribbon.tsx';
import { Choice, Field, Sheet, Stepper, Switch } from '../../design/ui.tsx';
import { euros, km, minutes, place, town, when } from '../../format.ts';
import { call, now, refresh } from '../../platform/session.ts';
import { AddressSheet } from '../common/address.tsx';
import { PriceSheet } from '../common/ride-parts.tsx';
import { WhenSheet } from '../common/when-sheet.tsx';

/** Demande en cours de saisie. Elle survit aux changements d'écran. */
export type Draft = {
  from: Address | null;
  to: Address | null;
  at: string | null;
  driver: { id: string; name: string; hint?: string } | null;
  passengers: number;
  bags: number;
  electric: boolean;
  childSeat: boolean;
  train: string;
  note: string;
  other: boolean;
  otherName: string;
  otherPhone: string;
  pay: 'onboard' | 'link';
  relay: boolean;
};
export const blank = (): Draft => ({
  from: null,
  to: null,
  at: null,
  driver: null,
  passengers: 1,
  bags: 0,
  electric: false,
  childSeat: false,
  train: '',
  note: '',
  other: false,
  otherName: '',
  otherPhone: '',
  pay: 'onboard',
  relay: true,
});
export const draft = signal<Draft>(blank());
export const edit = (patch: Partial<Draft>) => (draft.value = { ...draft.value, ...patch });

export const rideOptions = (d: Draft) => ({
  passengers: d.passengers,
  bags: d.bags,
  electric: d.electric,
  childSeat: d.childSeat || undefined,
  train: d.train.trim() || undefined,
  note: d.note.trim() || undefined,
  forOther: d.other || undefined,
});

export type Quote = Output<'quotes.create'>;

/** Prix ferme, recalculé à chaque changement et renouvelé avant son expiration. */
export function useQuote(input: {
  from: Address | null;
  to: Address | null;
  at: string | null;
  driverId?: string;
  driverSlug?: string;
}) {
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<{ code?: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const turn = useRef(0);
  const { from, to, at, driverId, driverSlug } = input;
  const key = from && to && at ? JSON.stringify([from.lat, from.lon, to.lat, to.lon, at, driverId, driverSlug]) : null;
  const ask = () => {
    if (!key || !from || !to || !at) return;
    const mine = ++turn.current;
    setBusy(true);
    call('quotes.create', { from, to, pickupAt: at, driverId, driverSlug })
      .then((q) => {
        if (mine !== turn.current) return;
        setQuote(q);
        setError(null);
      })
      .catch((e) => {
        if (mine !== turn.current) return;
        setQuote(null);
        setError(e);
      })
      .finally(() => mine === turn.current && setBusy(false));
  };
  useEffect(() => {
    setQuote(null);
    setError(null);
    ask();
  }, [key]);
  useEffect(() => {
    if (!quote) return;
    const left = Date.parse(quote.expiresAt) - Date.parse(now()) - 30_000;
    const timer = setTimeout(ask, Math.max(5_000, left));
    return () => clearTimeout(timer);
  }, [quote?.id]);
  return { quote, error, busy };
}

/** Les quatre étapes du trajet, communes à l'application et à la page publique d'un chauffeur. */
export function BookingRibbon(p: {
  d: Draft;
  onEdit: (patch: Partial<Draft>) => void;
  driver: Step;
  maxDays?: number;
  /** Saisie faite par le chauffeur pour son client. */
  forClient?: boolean;
}) {
  const [open, setOpen] = useState<'from' | 'to' | 'at' | null>(null);
  const { d } = p;
  const late = d.at && d.at < addMin(now(), PARAMS.booking.minNoticeMin - 1);
  const steps: Step[] = [
    {
      label: 'Départ',
      value: d.from && place(d.from.label),
      empty: p.forClient ? 'Adresse de prise en charge' : 'D’où partez-vous ?',
      hint: d.from ? town(d.from.label) : undefined,
      onClick: () => setOpen('from'),
    },
    {
      label: 'Arrivée',
      value: d.to && place(d.to.label),
      empty: p.forClient ? 'Adresse d’arrivée' : 'Où allez-vous ?',
      hint: d.to ? town(d.to.label) : undefined,
      onClick: () => setOpen('to'),
    },
    {
      label: 'Quand',
      value: late ? null : d.at && when(d.at),
      empty: late ? 'Heure trop proche' : 'Choisir l’heure',
      error: !!late,
      onClick: () => setOpen('at'),
    },
    p.driver,
  ];
  return (
    <>
      <RibbonForm steps={steps} />
      <AddressSheet
        open={open === 'from'}
        title="Départ"
        locate
        near={d.to}
        onClose={() => setOpen(null)}
        onPick={(from) => p.onEdit({ from })}
      />
      <AddressSheet
        open={open === 'to'}
        title="Arrivée"
        near={d.from}
        onClose={() => setOpen(null)}
        onPick={(to) => p.onEdit({ to })}
      />
      <WhenSheet
        open={open === 'at'}
        value={d.at}
        max={p.maxDays}
        onClose={() => setOpen(null)}
        onPick={(at) => p.onEdit({ at })}
      />
    </>
  );
}

export function PriceBlock({ quote, busy, error }: { quote: Quote | null; busy: boolean; error: { message: string } | null }) {
  if (error)
    return (
      <p class="alerte" role="alert" style={{ marginTop: 14 }}>
        <Icon name="alert" size={21} />
        <span class="plein">{error.message}</span>
      </p>
    );
  if (!quote)
    return busy ? (
      <p class="petit doux" style={{ marginTop: 16 }}>
        Calcul du prix…
      </p>
    ) : null;
  return (
    <div class="prix-bloc">
      <div>
        <div class="repere" style={{ marginBottom: 9 }}>
          Prix ferme
        </div>
        <div class="prix" data-test="prix">
          {euros(quote.price)}
        </div>
      </div>
      <div class="petit doux" style={{ textAlign: 'right' }}>
        {km(quote.distanceM)}, {minutes(quote.durationS)}
        <br />
        <PriceSheet {...quote} driver={quote.driver} />
      </div>
    </div>
  );
}

const summary = (d: Draft) =>
  [
    `${d.passengers} passager${d.passengers > 1 ? 's' : ''}`,
    d.bags ? `${d.bags} bagage${d.bags > 1 ? 's' : ''}` : 'sans bagage',
    d.childSeat && 'siège enfant',
    d.electric && 'électrique',
    d.other && 'pour quelqu’un d’autre',
    d.note && 'note',
  ]
    .filter(Boolean)
    .join(', ');

/** Passagers, bagages, confort et paiement, réunis pour ne pas allonger l'écran principal. */
export function OptionsSheet(p: {
  d: Draft;
  onEdit: (patch: Partial<Draft>) => void;
  driver?: string | null;
  company?: boolean;
  guest?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { d, onEdit } = p;
  return (
    <>
      <button type="button" class="ligne" onClick={() => setOpen(true)}>
        <span class="doux" style={{ display: 'grid' }}>
          <Icon name="user" />
        </span>
        <span class="plein">
          <span class="fort" style={{ display: 'block', fontSize: '1.03rem' }}>
            {summary(d)}
          </span>
          <span class="petit doux">
            {p.company ? 'Sur facture, en fin de mois' : d.pay === 'link' ? 'Paiement par lien' : 'Paiement à bord'}
            {d.relay ? ', relais accepté' : ', sans relais'}
          </span>
        </span>
        <Icon name="next" size={18} />
      </button>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Pour ce trajet"
        footer={
          <button type="button" class="bouton" onClick={() => setOpen(false)}>
            Valider
          </button>
        }
      >
        <div class="ligne-suite">
          <Stepper
            label="Passagers"
            icon="user"
            value={d.passengers}
            min={1}
            max={8}
            onChange={(passengers) => onEdit({ passengers })}
          />
          <Stepper label="Bagages" icon="bag" value={d.bags} min={0} max={10} onChange={(bags) => onEdit({ bags })} />
          <Switch label="Siège enfant" on={d.childSeat} onChange={(childSeat) => onEdit({ childSeat })} />
          <Switch
            label="Véhicule électrique seulement"
            hint="Moins de chauffeurs peuvent répondre."
            on={d.electric}
            onChange={(electric) => onEdit({ electric })}
          />
          <Switch
            label={p.driver ? `Un confrère si ${p.driver} n’est pas libre` : 'Chercher dans tout le réseau'}
            hint="Au même prix. Vous êtes prévenu avant le départ."
            on={d.relay}
            onChange={(relay) => onEdit({ relay })}
          />
          {!p.guest && (
            <Switch
              label="Pour quelqu’un d’autre"
              hint="Le chauffeur aura ses coordonnées, pas les vôtres."
              on={d.other}
              onChange={(other) => onEdit({ other })}
            />
          )}
        </div>
        {d.other && (
          <div class="pile pile-4" style={{ margin: '10px 0 18px' }}>
            <Field label="Nom du passager" value={d.otherName} onInput={(otherName) => onEdit({ otherName })} maxLength={120} />
            <Field
              label="Téléphone du passager"
              type="tel"
              value={d.otherPhone}
              onInput={(otherPhone) => onEdit({ otherPhone })}
            />
          </div>
        )}
        <div class="pile pile-5" style={{ marginTop: 14 }}>
          <Field
            label="Numéro de train ou de vol"
            value={d.train}
            onInput={(train) => onEdit({ train })}
            maxLength={40}
            hint="Le chauffeur peut alors suivre un retard."
          />
          <Field
            label="Note pour le chauffeur"
            lines
            value={d.note}
            onInput={(note) => onEdit({ note })}
            maxLength={300}
            placeholder="Digicode, porte, fauteuil pliant"
          />
          {!p.company && (
            <div class="champ">
              <span class="repere">Paiement</span>
              <Choice
                label="Paiement"
                value={d.pay}
                onChange={(pay) => onEdit({ pay })}
                options={[
                  ['onboard', 'À bord'],
                  ['link', 'Par lien'],
                ]}
              />
              <span class="aide">
                {d.pay === 'link'
                  ? 'Votre chauffeur vous envoie son propre lien de paiement.'
                  : 'Carte ou espèces, remises au chauffeur à l’arrivée.'}
              </span>
            </div>
          )}
        </div>
      </Sheet>
    </>
  );
}

export const FinePrint = ({ children }: { children?: ComponentChildren }) => (
  <p class="petit doux" style={{ marginTop: 12 }}>
    Annulation gratuite jusqu’à {PARAMS.booking.freeCancelMin / 60} heures avant le départ, puis{' '}
    {PARAMS.booking.lateCancelRate * 100}&nbsp;% du prix. {children}
  </p>
);

export const resetDraft = () => {
  draft.value = { ...blank(), driver: draft.value.driver, relay: draft.value.relay, pay: draft.value.pay };
  refresh();
};
