import { effect, signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { PLACES } from '../../../core/live/places.ts';
import type { ClientView, Proposal, RideView, SortBy } from '../../../core/live/protocol.ts';
import { LIVE } from '../../../core/live/state.ts';
import { pocket } from '../../platform/storage.ts';
import { chosen, client, draft, goTo, here, kind, link, meeting, mine, send, show, world } from '../state/app.ts';
import { gps } from '../state/gps.ts';
import { sharing } from '../state/near.ts';
import { recents, split } from '../state/where.ts';
import { Act, Dock, Face } from '../ui/dock.tsx';
import { Figures } from '../ui/figures.tsx';
import { carbon, POINT } from '../ui/names.ts';
import { secondsTo, useNow } from '../ui/parts.tsx';
import { Meter } from '../ui/plots.tsx';
import { car, clock, euros, initial, kilometers, minutes, plural } from '../ui/words.ts';
import { cleanSeen, selected, waysSeen } from './picture.ts';
import { Story } from './story.tsx';
import { CheckDock, Watching } from './watching.tsx';
import { askWhere, FIRST } from './where.tsx';

const short = (label: string) => split(label)[0];

/** Accueil : une phrase sur la ville, une question. */
function Home() {
  const ways = waysSeen.value;
  const clean = Math.min(ways, cleanSeen.value);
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
            <b>{ways > 1 ? `${ways} chauffeurs rentrent` : 'Un chauffeur rentre'} à vide</b>
            {clean > 0 && `, dont ${clean === ways && ways > 1 ? 'tous' : clean} sans échappement`}, et{' '}
            {ways > 1 ? 'peuvent' : 'peut'} vous prendre en chemin.
          </>
        ) : (
          <>Aucun retour ouvert sur cette partie de la ville. Un chauffeur peut venir exprès.</>
        )}
      </p>
      <Dock tone="chaud" lit={0.1} label="Destination">
        <button type="button" class="question" onClick={() => askWhere('to')}>
          Où allez-vous ?
        </button>
        <div class="lieux">
          {places.map((p) => (
            <button key={p.name} type="button" class="lieu" onClick={() => goTo(p.at)}>
              {p.name}
            </button>
          ))}
          <button type="button" class="lieu" onClick={() => show({ name: 'pick', field: 'to' })}>
            Sur la carte
          </button>
        </div>
        {kind.value === 'simulation' && (
          <button type="button" class="calme essai" onClick={() => show({ name: 'try' })}>
            Essayer Green, Safe et Rewards, pas à pas
          </button>
        )}
      </Dock>
    </>
  );
}

/** Trois faits à côté du prix : ce que la course émet, comment la personne conduit, ce que le choix rapporte. */
const Offer = ({ p, on }: { p: Proposal; on: boolean }) => {
  const c = p.carbon;
  return (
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
        <span class="fort">{p.name}</span>
        <span class="prix">{euros(p.price)}</span>
        <small>
          {p.toward ? `sur sa route vers ${short(p.toward)}` : p.known ? 'vient exprès, vous connaît' : 'vient exprès'}
        </small>
        <small>dans {p.waitMin} min</small>
        <span class="faits">
          <span class={c.direct === 0 ? 'propre' : ''}>
            <b>{carbon(c.total)}</b> de CO2e
          </span>
          <span>
            conduite <b>{p.drive ? p.drive.value : 'non mesurée'}</b>
          </span>
          <span>
            <b>+{p.points}</b> pts
          </span>
        </span>
        {on && (
          <small class="detail">
            {[car(p.car), `${p.car.seats} places`, p.note].filter(Boolean).join(', ')}.{' '}
            {c.reference > c.total && `${carbon(c.reference)} en voiture à essence moyenne.`}
          </small>
        )}
      </button>
    </li>
  );
};
const SORTS: [SortBy, string][] = [
  ['price', 'Moins cher'],
  ['green', 'Plus propre'],
  ['smooth', 'Mieux conduit'],
];

/** Propositions : au plus trois voitures, chacune avec son prix ferme et son délai. */
function Offers({ s }: { s: NonNullable<ClientView['search']> }) {
  const pick = selected();
  const open = () => send({ kind: 'request', price: s.fromPrice });
  return (
    <Dock tone="chaud" lit={0.42} label="Propositions">
      {s.sponsor && (
        <p>
          <b>
            {s.sponsor.name} prend {euros(s.sponsor.amount)} sur votre trajet.
          </b>
        </p>
      )}
      {s.proposals.length ? (
        <>
          <fieldset class="tri">
            <legend class="lu">Trier les propositions</legend>
            {SORTS.map(([by, text]) => (
              <button
                key={by}
                type="button"
                aria-pressed={s.by === by}
                onClick={() => {
                  chosen.value = null;
                  void send({ kind: 'sort', by });
                }}
              >
                {text}
              </button>
            ))}
          </fieldset>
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
          {!r.proposal &&
            (r.pushed
              ? ' Vous pouvez verrouiller votre téléphone, une notification vous préviendra.'
              : kind.value === 'server'
                ? ' Gardez cet écran ouvert.'
                : '')}
        </p>
      </div>
      <button type="button" class="calme" onClick={() => send({ kind: 'cancel' })}>
        Retirer ma demande
      </button>
    </Dock>
  );
}

/** Suivi par un proche : le lien se prépare seul, la personne choisit à qui elle l'envoie. */
export const ShareLine = () => {
  const f = sharing.value?.followers ?? [];
  return (
    <button type="button" class="calme" onClick={() => show({ name: 'share' })}>
      {f.length ? `${f.map((x) => x.name).join(' et ')} ${f.length > 1 ? 'suivent' : 'suit'}` : 'Partager le trajet'}
    </button>
  );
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
          {r.drive ? ` Conduite notée ${r.drive.value} sur 100.` : ''} {carbon(r.carbon.total)} de CO2e prévus.
        </p>
      </div>
      <Stale age={r.car?.ageS ?? 0} who="de la voiture" />
      <div class="actions">
        <Reach phone={r.other.phone} />
        <ShareLine />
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
    <Dock tone="union" lit={Math.min(0.97, (r.car?.meters ?? 0) / Math.max(1, (r.guide ?? r.route).meters))} label="À bord">
      <div class="mesure">
        <Figures value={end} height={56} tone="union" label={`Arrivée à ${end}`} />
        <span>
          arrivée
          <br />
          {short(r.to.label)}
        </span>
      </div>
      <Watching r={r} />
      <Stale age={r.car?.ageS ?? 0} who="de la voiture" />
      <Story ride={r} />
      <div class="actions">
        <ShareLine />
        <button type="button" class="calme" onClick={() => show({ name: 'sos' })}>
          Ça ne va pas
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
/** Descente loin de la destination : la question se pose, une seule fois. */
const settled = signal<string | null>(null);
function Done({ end }: { end: NonNullable<ClientView['last']> }) {
  const c = end.carbon;
  const points = end.points.reduce((t, p) => t + p.points, 0);
  if (end.awayM > 350 && settled.value !== end.id)
    return (
      <Dock tone="alerte" lit={1} label="Descente loin de la destination">
        <div>
          <h1>Vous êtes descendu à {kilometers(end.awayM)} de votre destination. C’était voulu ?</h1>
          <p class="doux">La course devait vous mener à {short(end.to.label)}.</p>
        </div>
        <Act
          tone="union"
          onClick={() => {
            settled.value = end.id;
          }}
        >
          Oui, je l’ai demandé
        </Act>
        <button
          type="button"
          class="calme centre"
          onClick={() => {
            settled.value = end.id;
            show({ name: 'sos' });
          }}
        >
          Non, j’ai besoin d’aide
        </button>
      </Dock>
    );
  return (
    <Dock tone={c?.direct === 0 ? 'vert' : 'chaud'} lit={1} label="Course terminée">
      <div class="mesure">
        <Figures
          value={euros(end.clientPays).replace(/\D+$/, '')}
          height={52}
          tone={c?.direct === 0 ? 'vert' : 'chaud'}
          label={euros(end.clientPays)}
        />
        <span>
          euros
          <br />à régler à {end.name}
        </span>
      </div>
      {end.sponsor && (
        <p class="doux">
          {end.sponsor.name} ajoute {euros(end.sponsor.amount)} : le chauffeur reçoit {euros(end.price)}.
        </p>
      )}
      {c && (
        <Meter
          tone="vert"
          part={c.reference ? c.total / c.reference : 0}
          label="CO2e de ce trajet, estimé"
          value={carbon(c.total)}
          note={
            c.avoided > 0
              ? `${carbon(c.reference)} en voiture à essence moyenne. ${carbon(c.avoided)} évités, par comparaison.`
              : `${carbon(c.reference)} en voiture à essence moyenne.`
          }
        />
      )}
      {points > 0 && (
        <p>
          <b class="vif">+{points} points.</b>{' '}
          <span class="doux">{end.points.map((p) => `${POINT[p.reason]} ${p.points}`).join(', ')}.</span>
        </p>
      )}
      <Act tone={c?.direct === 0 ? 'vert' : 'chaud'} onClick={() => (closed.value = end.id)}>
        Terminer
      </Act>
      <div class="actions">
        {kind.value !== 'server' || c ? (
          <button type="button" class="calme" onClick={() => show({ name: 'carbon', ride: end.id })}>
            Voir le calcul
          </button>
        ) : null}
        <button type="button" class="calme" onClick={() => show({ name: 'rewards' })}>
          Mes points
        </button>
        <button type="button" class="calme" onClick={() => show({ name: 'incident', ride: end.id })}>
          Signaler
        </button>
      </div>
    </Dock>
  );
}

export function ClientDock() {
  const c = client.value;
  if (c?.ride) {
    const r = c.ride;
    if (r.safe.check && r.state === 'onboard') return <CheckDock r={r} />;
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
