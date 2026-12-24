import { effect, signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { Address } from '../../../core/domain/geo.ts';
import { PLACES } from '../../../core/live/places.ts';
import type { ClientView, Proposal, RideView } from '../../../core/live/protocol.ts';
import { LIVE } from '../../../core/live/state.ts';
import { share } from '../../platform/native.ts';
import { pocket } from '../../platform/storage.ts';
import {
  chosen,
  client,
  draft,
  here,
  kind,
  link,
  meeting,
  mine,
  say,
  searchRide,
  send,
  session,
  show,
  world,
} from '../state/app.ts';
import { gps } from '../state/gps.ts';
import { recents, split } from '../state/where.ts';
import { Act, Dock, Face } from '../ui/dock.tsx';
import { Figures } from '../ui/figures.tsx';
import { secondsTo, useNow } from '../ui/parts.tsx';
import { car, clock, euros, initial, minutes, plural } from '../ui/words.ts';
import { selected, waysSeen } from './picture.ts';
import { Story } from './story.tsx';
import { FIRST } from './where.tsx';

const short = (label: string) => split(label)[0];

/** Part de la position connue. Sans elle, la personne indique d'abord son départ. */
function leaveFor(to: Address) {
  if (here.value) return void searchRide(here.value, to);
  draft.value = { from: null, to };
  show({ name: 'where', field: 'from' });
}

/** Accueil : une phrase sur la ville, une question. */
function Home() {
  const ways = waysSeen.value;
  const places = [
    ...(world.value === 'real' ? mine.value.spots.map((s) => ({ name: s.name, at: s.at })) : []),
    ...recents(world.value).map((a) => ({ name: short(a.label), at: a })),
    ...(world.value === 'simulation' ? PLACES.filter((p) => FIRST.includes(p.label)).map((p) => ({ name: p.label, at: p })) : []),
  ]
    .filter((p, i, all) => all.findIndex((q) => q.name === p.name) === i)
    .slice(0, 5);
  return (
    <>
      <p class="phrase" aria-live="polite">
        {gps.value === 'refused' && !here.value ? (
          <>Votre téléphone refuse la localisation. Vous pouvez indiquer votre départ vous-même.</>
        ) : link.value !== 'live' || ways < 0 ? (
          <>La ville arrive…</>
        ) : ways ? (
          <>
            <b>{ways > 1 ? `${ways} chauffeurs rentrent` : 'Un chauffeur rentre'} à vide</b> et {ways > 1 ? 'peuvent' : 'peut'}{' '}
            vous prendre en chemin.
          </>
        ) : (
          <>Aucun retour ouvert près de vous pour l’instant. Un chauffeur peut venir exprès.</>
        )}
      </p>
      <Dock tone="chaud" lit={0.1} label="Destination">
        <button type="button" class="question" onClick={() => show({ name: 'where', field: 'to' })}>
          Où allez-vous ?
        </button>
        <div class="lieux">
          {places.map((p) => (
            <button key={p.name} type="button" class="lieu" onClick={() => leaveFor(p.at)}>
              {p.name}
            </button>
          ))}
          <button type="button" class="lieu" onClick={() => show({ name: 'pick', field: 'to' })}>
            Sur la carte
          </button>
        </div>
      </Dock>
    </>
  );
}

/** « Hyundai Ioniq 5 » se lit « Ioniq 5 » dans une liste : la marque revient dans le détail. */
const model = (text: string) => text.split(' ').slice(1).join(' ') || text;
const Offer = ({ p, on }: { p: Proposal; on: boolean }) => (
  <li>
    <button
      type="button"
      class="offre"
      aria-pressed={on}
      onClick={() => {
        chosen.value = p.driverId;
      }}
    >
      <Face letter={initial(p.name)} tone={p.kind === 'return' ? 'froid' : 'sobre'} electric={p.car.electric} />
      <span class="fort">{p.kind === 'return' ? `${p.name} est sur sa route` : `${p.name} vient exprès`}</span>
      <span class="prix">{euros(p.price)}</span>
      <small>
        {p.toward ? `rentre à ${short(p.toward)}, ` : p.known ? 'vous a déjà conduit, ' : ''}
        {model(p.car.model)}
      </small>
      <small>dans {p.waitMin} min</small>
      {on && <small class="detail">{[car(p.car), `${p.car.seats} places`, p.note].filter(Boolean).join(', ')}</small>}
    </button>
  </li>
);

/** Propositions : au plus trois voitures, chacune avec son prix ferme et son délai. */
function Offers({ s }: { s: NonNullable<ClientView['search']> }) {
  const pick = selected();
  const open = () => send({ kind: 'request', price: s.fromPrice });
  return (
    <Dock tone="chaud" lit={0.42} label="Propositions">
      {s.sponsor && (
        <p class="aide">
          <b>
            {s.sponsor.name} prend {euros(s.sponsor.amount)} sur votre trajet.
          </b>{' '}
          Le lieu ne paie que si vous venez. Le chauffeur touche son prix entier.
        </p>
      )}
      {s.proposals.length ? (
        <>
          <ul class="offres">
            {s.proposals.map((p) => (
              <Offer key={p.driverId} p={p} on={p.driverId === pick?.driverId} />
            ))}
          </ul>
          {pick && (
            <Act
              tone="chaud"
              side={euros(pick.price)}
              onClick={() => send({ kind: 'request', driverId: pick.driverId, price: pick.price })}
            >
              Monter avec {pick.name}
            </Act>
          )}
          <button type="button" class="calme centre" onClick={open}>
            Demander à tous, {euros(s.fromPrice)}
          </button>
        </>
      ) : (
        <>
          <div>
            <h1>Personne n’est libre à moins de {LIVE.maxWaitMin} minutes</h1>
            <p class="doux">
              Publiez votre demande : chaque chauffeur qui se libère à proximité la verra pendant {LIVE.openRequest / 60} minutes.
            </p>
          </div>
          <Act tone="chaud" side={euros(s.fromPrice)} onClick={open}>
            Publier ma demande
          </Act>
        </>
      )}
    </Dock>
  );
}

function Waiting({ r }: { r: NonNullable<ClientView['request']> }) {
  const now = useNow();
  const left = secondsTo(r.expiresAt, now);
  const total = r.proposal ? LIVE.answer : LIVE.openRequest;
  return (
    <Dock tone="chaud" lit={left / total} label="Demande envoyée">
      <div>
        <h1>{r.proposal ? `${r.proposal.name} a ${left} secondes pour répondre` : 'Votre demande est publiée'}</h1>
        <p class="doux">
          {r.proposal
            ? 'Votre trajet et le prix lui sont montrés. Votre adresse exacte, seulement après son accord.'
            : r.seenBy
              ? `${plural(r.seenBy, 'chauffeur la voit', 'chauffeurs la voient')}. Elle reste ouverte ${minutes(Math.ceil(left / 60))}.`
              : `Aucun chauffeur libre pour l’instant. Elle reste ouverte ${minutes(Math.ceil(left / 60))}.`}
        </p>
      </div>
      <button type="button" class="calme" onClick={() => send({ kind: 'cancel' })}>
        Retirer ma demande
      </button>
    </Dock>
  );
}

/** Texte envoyé à un proche. La simulation s'annonce comme telle. */
const shareText = (r: RideView, end: number) =>
  `${kind.value === 'simulation' ? '[Simulation] ' : kind.value === 'room' ? '[Essai] ' : ''}Je suis en route vers ${short(r.to.label)} avec ${r.other.name}, ${r.other.car ? `${car(r.other.car)}, ${r.other.car.plate}` : ''}. Arrivée prévue à ${clock(end)}.`;
export const tellSomeone = async (r: RideView) => {
  const end = (session.value?.now() ?? Date.now()) + r.minutes * 60_000 + (r.state === 'onboard' ? 0 : r.route.seconds * 1000);
  if (await share({ text: shareText(r, end) })) say('Texte copié. Collez-le dans un message.');
};
export const Reach = ({ phone }: { phone: string | null }) =>
  phone ? (
    <>
      <a class="calme" href={`sms:${phone}`}>
        Écrire
      </a>
      <a class="calme" href={`tel:${phone}`}>
        Appeler
      </a>
    </>
  ) : null;

/** Une position ancienne est dite telle quelle : la voiture ne semble jamais avancer quand personne ne le sait. */
export const Stale = ({ age, who }: { age: number; who: string }) =>
  age > LIVE.late ? (
    <p class="alerte" role="status">
      Position {who} reçue il y a {age < 60 ? `${age} secondes` : minutes(Math.round(age / 60))}. Le réseau manque peut-être.
    </p>
  ) : null;

function Approach({ r }: { r: RideView }) {
  const total = r.approach ? r.approach.seconds / 60 : 1;
  const near = r.minutes <= 2;
  return (
    <Dock tone="froid" lit={Math.min(0.96, 1 - r.minutes / Math.max(1, total))} label="Votre chauffeur arrive">
      <div class="ligne">
        <div class="mesure">
          <Figures value={String(r.minutes)} height={74} tone="froid" label={minutes(r.minutes)} />
          <span>
            {r.minutes > 1 ? 'minutes' : 'minute'}
            <br />
            avant {r.other.name}
          </span>
        </div>
        <Face letter={initial(r.other.name)} tone="froid" electric={r.other.car?.electric} />
      </div>
      <div>
        <h2>
          {r.other.car && `${car(r.other.car)}, `}
          <span class="plaque-mot">{r.other.car?.plate}</span>
        </h2>
        <p class="doux">
          {near ? 'Sortez maintenant, ' : `Sortez dans ${minutes(Math.max(1, r.minutes - 2))}, `}
          {short(r.from.label)}. {euros(r.clientPays)} à régler au chauffeur.
        </p>
      </div>
      <Stale age={r.car?.ageS ?? 0} who="de la voiture" />
      <div class="actions">
        <Reach phone={r.other.phone} />
        <button type="button" class="calme" onClick={() => tellSomeone(r)}>
          Prévenir un proche
        </button>
        <button type="button" class="calme" onClick={() => send({ kind: 'cancel' })}>
          Annuler
        </button>
      </div>
    </Dock>
  );
}

function Arrived({ r }: { r: RideView }) {
  useEffect(() => {
    meeting.value = true;
  }, [r.id]);
  return (
    <Dock tone="union" lit={0.6} label="Votre voiture est là">
      <div>
        <h1>{r.other.name} est là</h1>
        <p class="doux">
          {r.other.car && car(r.other.car)}, <span class="plaque-mot">{r.other.car?.plate}</span>
        </p>
      </div>
      <Act tone="union" onClick={() => send({ kind: 'aboard' })}>
        Je suis à bord
      </Act>
      <div class="actions">
        <button
          type="button"
          class="calme"
          onClick={() => {
            meeting.value = true;
          }}
        >
          Afficher le signal
        </button>
        <Reach phone={r.other.phone} />
      </div>
    </Dock>
  );
}

function Onboard({ r }: { r: RideView }) {
  const now = useNow(1000);
  const end = clock(now + r.minutes * 60_000);
  return (
    <Dock tone="union" lit={Math.min(0.97, (r.car?.meters ?? 0) / Math.max(1, r.route.meters))} label="À bord">
      <div class="mesure">
        <Figures value={end} height={56} tone="union" label={`Arrivée à ${end}`} />
        <span>
          arrivée
          <br />
          {short(r.to.label)}
        </span>
      </div>
      <Story ride={r} />
      <Stale age={r.car?.ageS ?? 0} who="de la voiture" />
      <div class="actions">
        <button type="button" class="calme" onClick={() => tellSomeone(r)}>
          Prévenir un proche
        </button>
      </div>
    </Dock>
  );
}

function Door({ r }: { r: RideView }) {
  const now = useNow();
  const left = secondsTo(r.doorUntil ?? now, now);
  return (
    <Dock tone="union" lit={left / LIVE.door} label="Arrivée">
      <div>
        <h1>{r.other.name} attend que votre porte se ferme</h1>
        <p class="doux">
          Confirmez une fois à l’intérieur. Sans réponse dans {left > 60 ? minutes(Math.ceil(left / 60)) : `${left} secondes`},{' '}
          {r.other.name} le saura et vérifiera avant de repartir.
        </p>
      </div>
      <Act tone="union" onClick={() => send({ kind: 'home' })}>
        Je suis à l’intérieur
      </Act>
      <p>
        <b>{euros(r.clientPays)}</b> à régler à {r.other.name}.
      </p>
    </Dock>
  );
}

/** Dernier bilan déjà refermé par la personne. */
export const closed = signal<string | null>(pocket.get('bilan'));
effect(() => pocket.set('bilan', closed.value));
function Done({ end }: { end: NonNullable<ClientView['last']> }) {
  return (
    <Dock tone="chaud" lit={1} label="Course terminée">
      <div class="mesure">
        <Figures value={euros(end.clientPays).replace(/\D+$/, '')} height={58} tone="chaud" label={euros(end.clientPays)} />
        <span>
          euros
          <br />à régler à {end.name}
        </span>
      </div>
      <p class="doux">
        {end.kind === 'return' ? `Sa route passait par la vôtre. ` : ''}
        {end.sponsor ? `${end.sponsor.name} ajoute ${euros(end.sponsor.amount)} : le chauffeur reçoit ${euros(end.price)}. ` : ''}
        La prochaine fois, {end.name} passera en tête de vos propositions.
      </p>
      <Act tone="chaud" onClick={() => (closed.value = end.id)}>
        Terminer
      </Act>
      <button type="button" class="calme centre" onClick={() => show({ name: 'trips' })}>
        Voir mes trajets
      </button>
    </Dock>
  );
}

export function ClientDock() {
  const c = client.value;
  if (c?.ride) {
    const r = c.ride;
    if (r.state === 'approach') return <Approach r={r} />;
    if (r.state === 'arrived') return <Arrived r={r} />;
    if (r.state === 'door') return <Door r={r} />;
    return <Onboard r={r} />;
  }
  if (c?.state === 'request' && c.request) return <Waiting r={c.request} />;
  if (c?.state === 'search' && c.search) return <Offers s={c.search} />;
  if (c?.last && c.last.state === 'done' && c.last.id !== closed.value) return <Done end={c.last} />;
  return <Home />;
}

/** Sortie de l'écran en cours, par la flèche en haut à gauche. */
export function clientBack(): (() => void) | null {
  const c = client.value;
  if (c?.state === 'search')
    return () => {
      send({ kind: 'forget' });
      draft.value = { from: null, to: null };
    };
  if (c?.state === 'request') return () => send({ kind: 'cancel' });
  return null;
}
