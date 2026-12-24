import { useEffect, useState } from 'preact/hooks';
import type { DriverRequest, DriverView, RideView } from '../../../core/live/protocol.ts';
import { LIVE } from '../../../core/live/state.ts';
import { guides } from '../../platform/native.ts';
import { at, driver, goOnline, here, isolated, kind, meeting, mine, profile, send, show } from '../state/app.ts';
import { split } from '../state/where.ts';
import { Act, Dock } from '../ui/dock.tsx';
import { Figures } from '../ui/figures.tsx';
import { Head, Slide, secondsTo, useNow } from '../ui/parts.tsx';
import { clock, initial, kilometers, lasting, minutes, plural, round } from '../ui/words.ts';
import { closed, Reach, Stale } from './client.tsx';
import { demand, openRequest } from './picture.ts';
import { dayBook } from './trips.tsx';
import { askWhere } from './where.tsx';

const short = (label: string) => split(label)[0];
const home = () => {
  const p = profile.value;
  return p.role === 'driver' ? (p.home ?? null) : null;
};

function Off({ d }: { d: DriverView | null }) {
  const h = home();
  return (
    <Dock tone="froid" lit={0.06} label="Hors ligne">
      <div>
        <h1>{d?.state === 'pause' ? 'Vous êtes en pause' : 'Vous êtes hors ligne'}</h1>
        <p class="doux">Votre position n’est ni envoyée ni gardée.</p>
      </div>
      <Act tone="froid" onClick={() => goOnline()}>
        Me mettre en ligne
      </Act>
      <div class="actions">
        {h && (
          <button type="button" class="calme" onClick={() => show({ name: 'return' })}>
            Je rentre à {short(h.label)}
          </button>
        )}
        <button type="button" class="calme" onClick={() => show({ name: 'day' })}>
          Ma journée
        </button>
      </div>
    </Dock>
  );
}

/** Les quatre situations d'un client, comptées séparément : être dans l'application n'est pas demander une voiture. */
function Counts() {
  const [present, searching, requesting, riding] = demand();
  const list: [number, string, string][] = [
    [present, present > 1 ? 'connectés' : 'connecté', '#8f96cf'],
    [searching, searching > 1 ? 'cherchent' : 'cherche', '#fd4a8c'],
    [requesting, requesting > 1 ? 'demandent' : 'demande', '#ffb02e'],
  ];
  // Toucher un nombre n'affiche plus que ces personnes sur la carte.
  const only = (i: number) => {
    isolated.value = isolated.value === i ? null : (i as 0 | 1 | 2);
  };
  return (
    <fieldset class="quatre">
      <legend class="lu">Clients autour de vous</legend>
      {list.map(([n, text, color], i) => (
        <button
          key={color}
          type="button"
          style={{ '--teinte': color }}
          aria-pressed={isolated.value === i}
          onClick={() => only(i)}
        >
          <b>{n}</b>
          <span>{text}</span>
        </button>
      ))}
      <div style={{ '--teinte': 'var(--eteint)' }}>
        <b>{riding}</b>
        <span>en route</span>
      </div>
    </fieldset>
  );
}
const park = (lat: number, lon: number) => `https://maps.apple.com/?q=parking&sll=${lat.toFixed(5)},${lon.toFixed(5)}`;

/** Où attendre. Un trajet à vide coûte au chauffeur : quand il ne se justifie pas, l'écran le dit aussi. */
function Sector({ hint }: { hint: DriverView['hint'] }) {
  const go = hint?.worth ? hint : null;
  const spot = go?.at ?? (here.value && at(here.value));
  const reason = () => {
    if (!hint) return 'Personne ne cherche à moins de 10 minutes.';
    if (!go) return `Le plus demandé est à ${minutes(hint.minutes)}, pour ${plural(hint.searching, 'recherche', 'recherches')}.`;
    if (!go.free) return 'Aucun chauffeur libre sur place.';
    return `${plural(go.free, 'chauffeur libre est', 'chauffeurs libres sont')} déjà sur place.`;
  };
  return (
    <div>
      <h2>
        {go
          ? `${plural(go.searching, 'personne cherche', 'personnes cherchent')} à ${minutes(go.minutes)} d’ici`
          : 'Aucun secteur ne vaut le trajet'}
      </h2>
      <p class="doux">
        {reason()} Attendez hors de la rue : un VTC ne peut pas y patienter sans réservation.{' '}
        {spot && (
          <a href={park(spot[1], spot[0])} target="_blank" rel="noopener noreferrer">
            {go ? 'Voir les parkings de ce secteur' : 'Voir les parkings autour de vous'}
          </a>
        )}
      </p>
    </div>
  );
}

function Free({ d }: { d: DriverView }) {
  const [first] = d.requests;
  const h = home();
  const more = d.requests.length - 1;
  return (
    <Dock tone="froid" lit={0.3} label="Autour de moi">
      <Counts />
      {first ? (
        <>
          <Act tone="froid" side={`+${round(first.net)}`} onClick={() => show({ name: 'request', id: first.id })}>
            {first.name} va vers {short(first.to.label)}
          </Act>
          {more > 0 && <p class="doux">{plural(more, 'autre demande', 'autres demandes')} sur la carte.</p>}
        </>
      ) : d.direction ? (
        <div>
          <h2>Votre retour vers {short(d.direction.to.label)} est ouvert</h2>
          <p class="doux">
            {d.direction.seenBy
              ? `${plural(d.direction.seenBy, 'personne cherche', 'personnes cherchent')} un trajet compatible.`
              : 'Aucune recherche compatible pour l’instant.'}
          </p>
        </div>
      ) : (
        <Sector hint={d.hint} />
      )}
      <div class="actions">
        {d.direction ? (
          <>
            <button type="button" class="calme" onClick={() => show({ name: 'return' })}>
              Régler mon retour
            </button>
            <button type="button" class="calme" onClick={() => send({ kind: 'closeReturn' })}>
              Le fermer
            </button>
          </>
        ) : (
          h && (
            <button type="button" class="calme" onClick={() => show({ name: 'return' })}>
              Je rentre à {short(h.label)}
            </button>
          )
        )}
        <button type="button" class="calme" onClick={() => show({ name: 'day' })}>
          Ma journée
        </button>
        <button type="button" class="calme" onClick={() => send({ kind: 'offline' })}>
          Arrêter
        </button>
      </div>
    </Dock>
  );
}

/** Une demande, avec ce qu'elle rapporte une fois les kilomètres à vide comptés. */
function Demand({ r, d }: { r: DriverRequest; d: DriverView }) {
  const now = useNow();
  const left = secondsTo(r.expiresAt, now);
  const total = r.mine ? LIVE.answer : LIVE.openRequest;
  const after = r.extraMin <= 1 ? 'sans détour' : `avec ${minutes(r.extraMin)} de détour`;
  // La demande s'ouvre d'elle-même : un doigt déjà en route vers un autre bouton ne doit rien accepter.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(false);
    const t = setTimeout(() => setReady(true), 700);
    return () => clearTimeout(t);
  }, [r.id]);
  return (
    <Dock tone="froid" lit={left / total} label="Demande">
      <div class="mesure">
        <Figures value={`+${Math.round(r.net / 100)}`} height={70} tone="froid" label={`${round(r.net)} nets`} />
        <span>
          euros nets
          <br />
          {d.direction ? 'sur votre retour' : 'après frais'}
        </span>
      </div>
      <div>
        <h2>
          {r.name} va vers {short(r.to.label)}
        </h2>
        <p>
          À {minutes(r.approachMin)} de vous, puis {minutes(r.rideMin)} de course{d.direction ? `, ${after}` : ''}. Votre heure
          passe de <b>{round(r.hourBefore)}</b> à <b>{round(r.hourAfter)}</b>, trajets à vide compris.
        </p>
      </div>
      <Act
        tone="froid"
        side={r.mine ? `${left} s` : ''}
        held={!ready}
        onClick={async () => {
          if (await send({ kind: 'take', requestId: r.id })) show(null);
        }}
      >
        Prendre {r.name}
      </Act>
      <button
        type="button"
        class="calme centre"
        onClick={() => {
          if (!ready) return;
          send({ kind: 'pass', requestId: r.id });
          show(null);
        }}
      >
        Passer, sans conséquence
      </button>
    </Dock>
  );
}

/** Le guidage se fait dans l'application que le chauffeur connaît déjà. */
const Guide = ({ to }: { to: { label: string; lat: number; lon: number } }) => (
  <>
    {guides(to).map(([name, url]) => (
      <a key={name} class="calme" href={url} target="_blank" rel="noopener noreferrer">
        {name}
      </a>
    ))}
  </>
);

function Approach({ r }: { r: RideView }) {
  const total = r.approach ? r.approach.seconds / 60 : 1;
  return (
    <Dock tone="froid" lit={Math.min(0.96, 1 - r.minutes / Math.max(1, total))} label="En route vers votre client">
      <div class="mesure">
        <Figures value={String(r.minutes)} height={64} tone="froid" label={minutes(r.minutes)} />
        <span>
          {r.minutes > 1 ? 'minutes' : 'minute'}
          <br />
          avant {r.other.name}
        </span>
      </div>
      <h2>{r.from.label}</h2>
      <Stale age={r.car?.ageS ?? 0} who="de votre téléphone" />
      <Act tone="froid" onClick={() => send({ kind: 'here' })}>
        Je suis sur place
      </Act>
      <div class="actions">
        <Guide to={r.from} />
        <Reach phone={r.other.phone} />
        <button type="button" class="calme" onClick={() => send({ kind: 'cancel' })}>
          Rendre la course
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
    <Dock tone="union" lit={0.6} label="Client attendu">
      <div>
        <h1>{r.other.name} vous rejoint</h1>
        <p class="doux">Levez votre téléphone : le même signal s’affiche sur le sien.</p>
      </div>
      <Act tone="union" onClick={() => send({ kind: 'start' })}>
        {r.other.name} est à bord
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
        <button type="button" class="calme" onClick={() => send({ kind: 'cancel' })}>
          Client absent
        </button>
      </div>
    </Dock>
  );
}
function Riding({ r, d }: { r: RideView; d: DriverView }) {
  const now = useNow(1000);
  const end = clock(now + r.minutes * 60_000);
  const h = home();
  return (
    <Dock tone="union" lit={Math.min(0.97, (r.car?.meters ?? 0) / Math.max(1, r.route.meters))} label="Client à bord">
      <div class="mesure">
        <Figures value={end} height={56} tone="union" label={`Arrivée à ${end}`} />
        <span>
          {short(r.to.label)}
          <br />
          {round(r.net ?? 0)} nets
        </span>
      </div>
      {d.direction ? (
        <p class="doux">Votre retour vers {short(d.direction.to.label)} est déjà annoncé depuis cette arrivée.</p>
      ) : (
        h && (
          <button type="button" class="calme" onClick={() => show({ name: 'return' })}>
            Annoncer mon retour vers {short(h.label)}
          </button>
        )
      )}
      <Stale age={r.car?.ageS ?? 0} who="de votre téléphone" />
      <div class="actions">
        <Guide to={r.to} />
        <button type="button" class="calme" onClick={() => send({ kind: 'finish' })}>
          Terminer la course
        </button>
      </div>
    </Dock>
  );
}
function Door({ r }: { r: RideView }) {
  const now = useNow();
  const left = secondsTo(r.doorUntil ?? now, now);
  return (
    <Dock tone="union" lit={left / LIVE.door} label="Votre client rentre">
      <div>
        <h1>Attendez que {r.other.name} soit à l’intérieur</h1>
        <p class="doux">
          Sa confirmation s’affichera ici. Il reste {left > 60 ? minutes(Math.ceil(left / 60)) : `${left} secondes`}.
        </p>
      </div>
      <div class="mesure">
        <Figures value={`+${Math.round((r.net ?? 0) / 100)}`} height={54} tone="union" label={`${round(r.net ?? 0)} nets`} />
        <span>
          euros nets
          <br />
          pour cette course
        </span>
      </div>
    </Dock>
  );
}
function Done({ d }: { d: DriverView }) {
  const end = d.last as NonNullable<DriverView['last']>;
  const h = home();
  const finish = () => {
    closed.value = end.id;
  };
  return (
    <Dock tone="froid" lit={1} label="Course terminée">
      <div class="mesure">
        <Figures value={`+${Math.round(end.net / 100)}`} height={64} tone="froid" label={`${round(end.net)} nets`} />
        <span>
          euros nets
          <br />
          {round(d.day.net)} aujourd’hui
        </span>
      </div>
      <Act tone="froid" onClick={finish}>
        Continuer
      </Act>
      {!d.direction && h && (
        <button
          type="button"
          class="calme centre"
          onClick={() => {
            finish();
            show({ name: 'return' });
          }}
        >
          Je rentre à {short(h.label)}
        </button>
      )}
    </Dock>
  );
}

/** Réglage d'un retour : la destination, la remise accordée et le détour accepté. */
export function ReturnSheet() {
  const d = driver.value;
  const h = d?.direction?.to ?? home();
  const [discount, setDiscount] = useState(Math.round((d?.direction?.discount ?? 0.3) * 100));
  const [detour, setDetour] = useState(d?.direction?.maxDetourMin ?? 12);
  if (!h)
    return (
      <Dock tone="froid" lit={0.2} label="Retour">
        <Head title="Où rentrez-vous le soir ?" onClose={() => show(null)} />
        <Act tone="froid" onClick={() => askWhere('home')}>
          Indiquer mon adresse de base
        </Act>
      </Dock>
    );
  const price = (full: number) => round(full * (1 - discount / 100));
  return (
    <Dock tone="froid" lit={0.45} label="Mon retour">
      <Head title={`Retour vers ${short(h.label)}`} onClose={() => show(null)} />
      <p class="doux">
        Ce trajet, vous le faites de toute façon. Ouvert, il apparaît sur la carte des clients qui vont dans le même sens. Votre
        position n’y figure pas.
      </p>
      <Slide
        label="Remise pour le client"
        value={discount}
        min={0}
        max={50}
        step={5}
        text={`${discount} %`}
        onChange={setDiscount}
      />
      <p class="doux">Une course à 30 € devient {price(3000)}, sans descendre sous les minimums du secteur.</p>
      <Slide
        label="Détour accepté"
        value={detour}
        min={0}
        max={30}
        step={1}
        text={detour ? `${detour} min` : 'aucun'}
        onChange={setDetour}
      />
      <Act
        tone="froid"
        onClick={async () => {
          const order = { kind: 'openReturn', to: h, discount: discount / 100, maxDetourMin: detour } as const;
          // Ouvrir son retour met aussi en ligne : la position doit être connue avant.
          if (await (d?.state === 'off' || !d ? goOnline(order) : send(order))) show(null);
        }}
      >
        {d?.direction ? 'Mettre à jour' : 'Ouvrir mon retour'}
      </Act>
    </Dock>
  );
}

/** Journée : ce qui est gagné, et ce qui a été roulé à vide. */
export function DaySheet() {
  const d = driver.value;
  const day = d?.day;
  const list = dayBook();
  return (
    <Dock tone="froid" lit={0.8} label="Ma journée" tall>
      <Head title="Ma journée" onClose={() => show(null)} />
      <div class="mesure">
        <Figures value={String(Math.round((day?.net ?? 0) / 100))} height={62} tone="froid" label={round(day?.net ?? 0)} />
        <span>
          euros nets
          <br />
          en {lasting(day?.onlineS ?? 0)}
        </span>
      </div>
      {day && day.paidM + day.emptyM > 500 && (
        <p>
          <b>{Math.round((100 * day.emptyM) / (day.paidM + day.emptyM))} %</b> de vos kilomètres sont à vide :{' '}
          {kilometers(day.emptyM)} sur {kilometers(day.emptyM + day.paidM)}.{' '}
          {day.returns ? `${plural(day.returns, 'retour vendu', 'retours vendus')}.` : ''}
        </p>
      )}
      {list.length ? (
        <div class="journee">
          {list.map((e) => (
            <>
              <time key={`${e.id}h`}>{clock(e.at)}</time>
              <i class={e.kind === 'return' ? '' : 'client'} />
              <div>
                {e.name}, {short(e.to.label)}
                <small>{e.kind === 'return' ? 'Retour vendu' : 'Course directe'}</small>
              </div>
              <span class="prix">+{round(e.net)}</span>
            </>
          ))}
        </div>
      ) : (
        <p class="doux">Aucune course terminée aujourd’hui.</p>
      )}
      {kind.value === 'server' && (
        <a class="calme" href="activite.html">
          Agenda, factures et clientèle
        </a>
      )}
    </Dock>
  );
}

export function DriverDock() {
  const d = driver.value;
  if (!d || ((d.state === 'off' || d.state === 'pause') && !d.ride)) return <Off d={d} />;
  if (d.ride) {
    const r = d.ride;
    if (r.state === 'approach') return <Approach r={r} />;
    if (r.state === 'arrived') return <Arrived r={r} />;
    if (r.state === 'door') return <Door r={r} />;
    return <Riding r={r} d={d} />;
  }
  if (d.last?.state === 'done' && d.last.id !== closed.value) return <Done d={d} />;
  // Une demande adressée au chauffeur s'ouvre d'elle-même : trente secondes passent vite.
  const asked = openRequest();
  if (asked) return <Demand r={asked} d={d} />;
  return <Free d={d} />;
}
export const letter = () => initial(profile.value.name || mine.value.name || '?');
