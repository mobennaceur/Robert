import { useState } from 'preact/hooks';
import type { RideView } from '../../../core/api/lib.ts';
import { Icon } from '../../design/icons.tsx';
import { Button, Loading, Sheet } from '../../design/ui.tsx';
import { euros } from '../../format.ts';
import { call, me, useData } from '../../platform/session.ts';

/** Ce qui entoure le trajet : lieux à voir et avantages à l'arrivée. Rien n'est chargé sans l'accord du client. */
export function Around({ ride }: { ride: RideView }) {
  const consents = me.value?.client?.consents;
  const [open, setOpen] = useState(false);
  const offers = useData('offers.forRide', { id: ride.id });
  const company = me.value?.client?.kind === 'company';
  if (company) return null;
  const allow = async (what: 'sights' | 'offers') => {
    await call('me.client', { [what]: true });
    if (what === 'sights') setOpen(true);
  };
  const list = offers.data?.offers ?? [];
  return (
    <>
      {list.length > 0 && (
        <div class="section">
          <span class="repere">À l’arrivée</span>
          <div class="ligne-suite">
            {list.map((o) => (
              <Offer key={o.id} rideId={ride.id} offer={o} />
            ))}
          </div>
        </div>
      )}
      <div class="section ligne-suite">
        <button type="button" class="ligne" onClick={() => (consents?.sights ? setOpen(true) : allow('sights'))}>
          <span class="doux" style={{ display: 'grid' }}>
            <Icon name="camera" />
          </span>
          <span class="plein">
            <span class="fort" style={{ display: 'block', fontSize: '1.03rem' }}>
              À voir en chemin
            </span>
            <span class="petit doux">
              {consents?.sights
                ? 'Monuments et lieux proches de votre route'
                : 'Envoie cinq points de votre trajet à Wikipédia, sans votre nom'}
            </span>
          </span>
          <Icon name="next" size={18} />
        </button>
        {offers.data?.enabled && !offers.data.allowed && (
          <button type="button" class="ligne" onClick={() => allow('offers')}>
            <span class="doux" style={{ display: 'grid' }}>
              <Icon name="shop" />
            </span>
            <span class="plein">
              <span class="fort" style={{ display: 'block', fontSize: '1.03rem' }}>
                Avantages près de l’arrivée
              </span>
              <span class="petit doux">Affichés avec votre accord. Les commerces ne reçoivent jamais votre identité.</span>
            </span>
            <Icon name="next" size={18} />
          </button>
        )}
      </div>
      <SightsSheet rideId={ride.id} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

type OfferView = {
  id: string;
  name: string;
  text: string;
  away: number;
  code: string | null;
  status: string | null;
  minimum: number;
  address: string;
  fictional: boolean;
};
function Offer({ rideId, offer: o }: { rideId: string; offer: OfferView }) {
  return (
    <div class="ligne haut">
      <span class="orange" style={{ display: 'grid', marginTop: 3 }}>
        <Icon name="shop" />
      </span>
      <span class="plein">
        <span class="fort" style={{ display: 'block', fontSize: '1.03rem' }}>
          {o.name}
          {o.fictional && ' (fictif)'}
        </span>
        <span class="petit doux" style={{ display: 'block', marginTop: 3 }}>
          {o.text}. À {o.away} m de l’arrivée.
          {o.minimum > 0 && !o.text.includes('€') && ` Dès ${euros(o.minimum, { round: true })}.`}
        </span>
        {o.code && (
          <span style={{ display: 'block', marginTop: 8 }}>
            {o.status === 'used' ? (
              <span class="doux">Avantage utilisé</span>
            ) : (
              <>
                <span class="petit doux">À montrer au commerce : </span>
                <b class="chiffres" style={{ fontSize: '1.25rem', letterSpacing: '.12em' }} data-test="code-avantage">
                  {o.code}
                </b>
              </>
            )}
          </span>
        )}
      </span>
      {!o.code && (
        <Button small kind="calme" onClick={() => call('offers.take', { id: rideId, partnerId: o.id })}>
          Obtenir
        </Button>
      )}
    </div>
  );
}

function SightsSheet({ rideId, open, onClose }: { rideId: string; open: boolean; onClose: () => void }) {
  const { data, loading } = useData('rides.sights', open ? { id: rideId } : null);
  return (
    <Sheet open={open} onClose={onClose} title="À voir en chemin">
      {!data && loading ? (
        <Loading />
      ) : data?.sights.length ? (
        <>
          <ul class="pile pile-5">
            {data.sights.map((s) => (
              <li key={s.title} class="rang haut">
                {s.image && <img class="vignette" src={s.image} alt="" loading="lazy" />}
                <div class="plein">
                  <a class="fort" href={s.url} target="_blank" rel="noreferrer">
                    {s.title}
                  </a>
                  <p class="petit doux" style={{ marginTop: 4 }}>
                    {s.text}
                  </p>
                </div>
              </li>
            ))}
          </ul>
          <p class="petit faible" style={{ marginTop: 20 }}>
            Textes et images : Wikipédia, licence CC BY-SA.
          </p>
        </>
      ) : (
        <p class="vide">Rien de remarquable n’a été trouvé près de cette route, ou le service ne répond pas.</p>
      )}
    </Sheet>
  );
}
