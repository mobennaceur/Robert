import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Trouble } from '../../../core/live/simulation.ts';
import { closing, EMERGENCY } from '../../../core/safe/alarm.ts';
import { CATEGORIES, type Category, PROCEDURES } from '../../../core/safe/incidents.ts';
import { copy, shrink } from '../../platform/native.ts';
import { RelativePanel } from '../near/view.tsx';
import { city, client, driver, kind, role, say, send, show } from '../state/app.ts';
import { act, useDesk } from '../state/desk.ts';
import {
  alarmText,
  closeSharing,
  guard,
  keepAlarm,
  openSharing,
  type Relative,
  rescueText,
  setGuard,
  sharing,
  sharingText,
  smsTo,
  snapshot,
  whatsappTo,
} from '../state/near.ts';
import { Act, Dock } from '../ui/dock.tsx';
import { Choice, Head, Switch, Text, useNow } from '../ui/parts.tsx';
import { Part, Row } from '../ui/plots.tsx';
import { clock } from '../ui/words.ts';

const me = () => client.value ?? driver.value;
const played = () => kind.value === 'simulation';
const tone = () => (role.value === 'client' ? 'chaud' : 'froid');

/** Un appui long évite l'alerte de poche. Au clavier, une touche suffit. */
function HoldToAlert({ onDone }: { onDone: () => void }) {
  const [held, setHeld] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stop = () => {
    clearTimeout(timer.current);
    setHeld(false);
  };
  useEffect(() => stop, []);
  return (
    <button
      type="button"
      class={`agir alerte tenir${held ? ' tenu' : ''}`}
      onPointerDown={() => {
        setHeld(true);
        timer.current = setTimeout(() => {
          setHeld(false);
          navigator.vibrate?.([40, 60, 40]);
          onDone();
        }, 1200);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => e.detail === 0 && onDone()}
    >
      <span>{held ? 'Gardez appuyé…' : 'Je suis en danger'}</span>
      <span class="cote">{held ? '' : 'appui long'}</span>
    </button>
  );
}

const callFor = (number: string) =>
  played()
    ? { onClick: () => say(`Simulation : aucun appel n’est passé. Sur un vrai trajet, ce bouton compose le ${number}.`) }
    : { href: `tel:${number}` };

export function SosSheet() {
  const m = me();
  const alarm = m?.alarm ?? null;
  const [typed, setTyped] = useState('');
  const [leaving, setLeaving] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const { code, relatives } = guard();
  const real = relatives.filter((r) => r.phone);
  const start = async (level: 'watch' | 'danger') => {
    if (!(await send({ kind: 'alarm', level }))) return;
    // Une alerte de simulation ne sort du téléphone que si la personne a partagé son trajet elle-même.
    if (m?.ride) void openSharing(!played());
  };
  if (!alarm)
    return (
      <Dock tone="alerte" lit={0.3} label="Demander de l’aide" tall>
        <Head title="Que se passe-t-il ?" onClose={() => show(null)} />
        <HoldToAlert onDone={() => start('danger')} />
        <button type="button" class="agir pale" onClick={() => start('watch')}>
          Je ne suis pas à l’aise
        </button>
        <p>
          Votre position et votre trajet partent à {relatives.length ? relatives.map((r) => r.name).join(' et ') : 'vos proches'}.
          L’autre personne à bord ne voit rien de cet écran.
        </p>
        <Part title="Appeler tout de suite">
          <Numbers onText={() => setText(rescueText())} />
          {text && <Ready text={text} />}
        </Part>
        <p class="doux">
          Aucune équipe ne surveille les courses à votre place : en danger, appelez vous-même le 17 ou le 112, ou écrivez au 114.
        </p>
      </Dock>
    );
  const done = async (how: 'mistake' | 'safe' | 'duress') => {
    if (how === 'duress') keepAlarm({ level: alarm.level, at: alarm.at });
    if (await send({ kind: 'calm', how })) show(null);
  };
  const s = sharing.value;
  return (
    <Dock tone="alerte" lit={1} label="Alerte en cours" tall>
      <Head title={alarm.level === 'danger' ? 'Alerte lancée' : 'Vos proches veillent'} onClose={() => show(null)} />
      <div class="rangs">
        <Row mark="ok" what="Votre position et votre voiture sont enregistrées avec l’alerte" value={clock(alarm.at)} />
        {alarm.seen.map((x) => (
          <Row key={x.name} mark="ok" what={`${x.name} a vu l’alerte`} value={clock(x.at)} />
        ))}
        {!alarm.seen.length && (
          <Row
            mark="wait"
            what={
              s?.link || s?.state === 'local'
                ? 'Le lien de suivi montre l’alerte'
                : m?.ride
                  ? 'Lien de suivi indisponible : envoyez un message'
                  : 'Envoyez un message à vos proches'
            }
            note={s?.followers.length ? 'Personne ne l’a encore vue' : 'Aucun proche n’a encore ouvert le lien'}
          />
        )}
      </div>
      <a class="agir alerte" {...callFor('17')}>
        Appeler le 17
      </a>
      <Numbers onText={() => setText(rescueText())} without="17" />
      {text && <Ready text={text} />}
      <Part title="Prévenir un proche">
        {real.map((r) => (
          <Reach key={r.id} r={r} text={alarmText()} />
        ))}
        {!real.length && <p class="doux">{alarmText()}</p>}
        <div class="actions">
          <a class="calme" href={whatsappTo(null, alarmText())} target="_blank" rel="noopener noreferrer">
            WhatsApp
          </a>
          <button
            type="button"
            class="calme"
            onClick={async () => {
              await copy(alarmText());
              say('Message copié.');
            }}
          >
            Copier le message
          </button>
        </div>
      </Part>
      <Part title="Terminer l’alerte">
        {!leaving ? (
          <button type="button" class="calme" onClick={() => setLeaving(true)}>
            Je n’ai plus besoin d’aide
          </button>
        ) : code ? (
          <>
            <Text label="Votre code à quatre chiffres" value={typed} mode="tel" max={4} onChange={setTyped} />
            <Act
              tone="froid"
              onClick={() => {
                const how = closing(typed, code);
                if (!how) return say('Ce code n’est pas le bon.');
                return done(how);
              }}
            >
              Terminer
            </Act>
            {played() && (
              <p class="doux">
                Dans la simulation, le code est {code}. Essayez aussi {code.slice(0, 3)}
                {(Number(code[3]) + 1) % 10} : l’écran se ferme, mais vos proches restent alertés.
              </p>
            )}
          </>
        ) : (
          <div class="actions">
            <button type="button" class="calme" onClick={() => done('safe')}>
              Je suis en sécurité
            </button>
            <button type="button" class="calme" onClick={() => done('mistake')}>
              C’était une erreur
            </button>
          </div>
        )}
      </Part>
    </Dock>
  );
}
const Numbers = ({ onText, without }: { onText: () => void; without?: string }) => (
  <div class="numeros">
    {EMERGENCY.filter((e) => e.number !== without).map((e) =>
      e.id === 'sms' ? (
        played() ? (
          <button key={e.id} type="button" onClick={onText}>
            <b>{e.number}</b>
            <small>{e.what}</small>
          </button>
        ) : (
          <a key={e.id} href={smsTo({ id: '', name: '', phone: '114' }, rescueText())}>
            <b>{e.number}</b>
            <small>{e.what}</small>
          </a>
        )
      ) : (
        <a key={e.id} {...callFor(e.number)}>
          <b>{e.number}</b>
          <small>{e.what}</small>
        </a>
      ),
    )}
  </div>
);
const Ready = ({ text }: { text: string }) => (
  <blockquote>
    {text}
    <small>Simulation : ce message n’est envoyé à personne.</small>
  </blockquote>
);
const Reach = ({ r, text }: { r: Relative; text: string }) => (
  <div class="rang">
    <span class="quoi">
      {r.name}
      <small>{r.phone}</small>
    </span>
    <a class="calme" href={smsTo(r, text)}>
      SMS
    </a>
    <a class="calme" href={whatsappTo(r, text)} target="_blank" rel="noopener noreferrer">
      WhatsApp
    </a>
  </div>
);

/** Partage de la course en cours : le lien, qui le suit, et ce qu'il montre exactement. */
export function ShareSheet() {
  useNow(2000);
  const [seen, setSeen] = useState(false);
  const ride = me()?.ride;
  const s = sharing.value;
  useEffect(() => {
    if (ride) void openSharing();
  }, [ride?.id]);
  const text = sharingText();
  const view = snapshot();
  const g = guard();
  const real = g.relatives.filter((r) => r.phone);
  // Sans relais, aucun lien : l'écran montre alors le message qui part, jamais un suivi que personne ne verra.
  const failed = s?.state === 'failed';
  if (!ride)
    return (
      <Dock tone={tone()} lit={0.2} label="Partager" tall>
        <Head title="Partager mon trajet" onClose={() => show({ name: 'safe' })} />
        <p>Le lien se crée quand une voiture vient vous chercher. Il s’éteint trente minutes après l’arrivée.</p>
      </Dock>
    );
  return (
    <Dock tone="union" lit={s?.followers.length ? 1 : 0.5} label="Partager" tall>
      <Head title="Partager mon trajet" onClose={() => show(null)} />
      <p role="status">
        {failed
          ? 'Aucun relais ne répond. Le message part sans lien de suivi, avec la voiture et l’heure d’arrivée.'
          : s?.link
            ? s.followers.length
              ? `${s.followers.map((f) => f.name).join(' et ')} ${s.followers.length > 1 ? 'suivent' : 'suit'} votre trajet.`
              : 'Le lien est prêt. Personne ne l’a encore ouvert.'
            : 'Préparation du lien…'}
      </p>
      {real.map((r) => (
        <Reach key={r.id} r={r} text={text} />
      ))}
      <Act
        tone="union"
        onClick={async () => {
          if (navigator.share)
            try {
              return await navigator.share({ text });
            } catch (e) {
              if ((e as Error).name === 'AbortError') return;
            }
          await copy(text);
          say('Message copié. Collez-le où vous voulez.');
        }}
      >
        Envoyer à quelqu’un
      </Act>
      <div class="actions">
        <a class="calme" href={smsTo({ id: '', name: '', phone: '' }, text)}>
          SMS
        </a>
        <a class="calme" href={whatsappTo(null, text)} target="_blank" rel="noopener noreferrer">
          WhatsApp
        </a>
        {failed && (
          <button type="button" class="calme" onClick={() => openSharing()}>
            Réessayer le lien
          </button>
        )}
        {s?.link && (
          <button
            type="button"
            class="calme"
            onClick={async () => {
              await copy(s.link as string);
              say('Lien copié. Ouvrez-le sur un autre téléphone pour suivre la course.');
            }}
          >
            Copier le lien
          </button>
        )}
        {s?.link && (
          <button
            type="button"
            class="calme"
            onClick={async () => {
              await closeSharing();
              if (sharing.value) return;
              show(null);
              say('Le lien ne montre plus rien.');
            }}
          >
            Couper
          </button>
        )}
      </div>
      {failed ? (
        <Part title="Ce que reçoit votre proche">
          <blockquote>{text}</blockquote>
        </Part>
      ) : (
        view && (
          <Part title="Ce que voit votre proche">
            <RelativePanel s={view} late={0} seen={seen} onSeen={() => setSeen(true)} preview />
          </Part>
        )
      )}
      {failed ? (
        <p class="doux">Ce message ne se met pas à jour. Renvoyez-le si l’heure change, ou réessayez le lien.</p>
      ) : (
        <p class="doux">
          Le lien montre la course, la voiture et le prénom du chauffeur. Ni son numéro, ni le prix, ni vos autres trajets.
          {kind.value !== 'server' && ' Tout est chiffré de téléphone à téléphone : le relais ne peut rien lire.'}
        </p>
      )}
    </Dock>
  );
}

const TROUBLES: [Trouble, string][] = [
  ['detour', 'Un détour'],
  ['stop', 'Un arrêt long'],
  ['phone', 'Le téléphone du chauffeur s’éteint'],
  ['silence', 'Une perte de réseau'],
  ['early', 'Une descente trop tôt'],
];
/** Provoque une situation sur la course simulée. La veille réagit comme sur une vraie course. */
export const Troubles = () => (
  <div class="lieux">
    {TROUBLES.map(([what, text]) => (
      <button
        key={what}
        type="button"
        class="lieu"
        onClick={() => {
          const no = city.value?.sim.provoke(what);
          if (no) say(no);
          else show(null);
        }}
      >
        {text}
      </button>
    ))}
  </div>
);

const STATE = { received: 'Reçu', review: 'À l’étude', waiting: 'Une question vous attend', closed: 'Clos' } as const;
const adding = signal(false);
export function SafeSheet() {
  const { data: d } = useDesk('safe.overview', {});
  const g = guard();
  const ride = me()?.ride;
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const add = () => {
    if (!name.trim() || phone.replace(/\D/g, '').length < 6) return say('Indiquez un prénom et un numéro.');
    setGuard({ relatives: [...g.relatives, { id: `${Date.now()}`, name: name.trim(), phone: phone.trim() }] });
    setName('');
    setPhone('');
    adding.value = false;
  };
  return (
    <Dock tone={tone()} lit={g.relatives.length ? 0.8 : 0.2} label="Safe" tall>
      <Head title="Safe" onClose={() => show(null)} />
      <p>
        {ride?.state === 'onboard'
          ? 'Votre trajet est comparé au trajet prévu, seconde après seconde.'
          : 'Pendant chaque course, votre téléphone compare la route faite à la route prévue. Un écart vous vaut une question, puis prévient vos proches.'}
      </p>
      {ride && (
        <Act tone="union" onClick={() => show({ name: 'share' })}>
          Partager ce trajet
        </Act>
      )}
      {played() && ride?.state === 'onboard' && (
        <Part title="Éprouver la veille">
          <p class="doux">Choisissez ce qui arrive à la voiture. La suite n’est pas écrite d’avance.</p>
          <Troubles />
        </Part>
      )}
      <Part title="Mes proches">
        <div class="rangs">
          {g.relatives.map((r) => (
            <div class="rang" key={r.id}>
              <span class="quoi">
                {r.name}
                {r.fictional && <em class="fictif">fictive</em>}
                <small>{r.fictional ? 'Elle ouvre le lien et répond, pour l’essai' : r.phone}</small>
              </span>
              <button
                type="button"
                class="calme"
                onClick={() => setGuard({ relatives: g.relatives.filter((x) => x.id !== r.id) })}
              >
                Retirer
              </button>
            </div>
          ))}
        </div>
        {adding.value ? (
          <>
            <Text label="Prénom" value={name} onChange={setName} complete="off" />
            <Text label="Téléphone" value={phone} mode="tel" max={20} onChange={setPhone} />
            <Act tone={tone()} onClick={add}>
              Ajouter
            </Act>
          </>
        ) : (
          <button
            type="button"
            class="calme"
            onClick={() => {
              adding.value = true;
            }}
          >
            Ajouter un proche
          </button>
        )}
        <Switch
          label="Préparer le lien à chaque trajet"
          note="Vous gardez la main sur l’envoi."
          on={g.auto}
          onChange={(auto) => setGuard({ auto })}
        />
        <p class="doux">Leurs numéros restent dans ce téléphone.</p>
      </Part>
      <Part title="Code de fin d’alerte">
        <Text
          label="Quatre chiffres, demandés pour arrêter une alerte"
          value={g.code}
          mode="tel"
          max={4}
          onChange={(code) => setGuard({ code: code.replace(/\D/g, '') })}
        />
        {g.code.length === 4 && (
          <p class="doux">
            Forcé d’arrêter une alerte, tapez {g.code.slice(0, 3)}
            {(Number(g.code[3]) + 1) % 10} : l’écran se referme, vos proches restent alertés.
          </p>
        )}
      </Part>
      <Part title="Incidents">
        {d?.incidents.length ? (
          <div class="rangs">
            {d.incidents.map((i) => (
              <Row
                key={i.id}
                mark={i.status === 'closed' ? 'ok' : i.status === 'waiting' ? 'soon' : 'wait'}
                what={i.label}
                note={`Dossier ${i.number}`}
                value={STATE[i.status as keyof typeof STATE]}
                onClick={() => show({ name: 'incident', id: i.id })}
              />
            ))}
          </div>
        ) : (
          <p class="doux">Aucun dossier ouvert.</p>
        )}
        <button type="button" class="calme" onClick={() => show({ name: 'incident', ride: (ride ?? me()?.last)?.id })}>
          Déclarer un incident
        </button>
      </Part>
      {!!d?.alarms.length && (
        <Part title="Mes alertes">
          <div class="rangs">
            {d.alarms.map((a) => (
              <Row
                key={a.id}
                what={a.level === 'danger' ? 'Danger' : 'Inquiétude'}
                note={
                  a.seen.length
                    ? `Vue par ${a.seen.map((x: { name: string }) => x.name).join(' et ')}`
                    : a.closing === 'mistake'
                      ? 'Levée : une erreur'
                      : undefined
                }
                value={clock(Date.parse(a.openedAt))}
              />
            ))}
          </div>
        </Part>
      )}
      {role.value === 'driver' && (
        <Part title="Avant d’accepter une course">
          <p>
            Vous voyez depuis quand le compte existe et combien de courses il a menées à bien. Des faits, jamais une note. Refuser
            ou arrêter une course pour votre sécurité ne change ni votre score, ni votre place.
          </p>
        </Part>
      )}
      <button type="button" class="calme" onClick={() => show({ name: 'method', of: 'safe' })}>
        Ce que Safe fait, et ne fait pas
      </button>
    </Dock>
  );
}

export function SafeMethod() {
  return (
    <Dock tone={tone()} lit={0.5} label="Limites" tall>
      <Head title="Ce que Safe fait, et ne fait pas" onClose={() => show({ name: 'safe' })} />
      <Part title="La veille">
        <div class="rangs">
          <Row what="Arrêt inattendu" note="Loin du départ et de l’arrivée" value="4 min" />
          <Row what="Détour" note="À plus de 220 m du trajet prévu, avec 700 m de plus" value="40 s" />
          <Row what="Pas de progression" note="La voiture roule sans se rapprocher" value="7 min" />
          <Row what="Plus de nouvelles" note="Aucune position reçue" value="2 min" />
          <Row what="Descente ailleurs" note="Loin de la destination" value="350 m" />
        </div>
        <p>
          Un écart ne prouve rien : un bouchon en produit tous les jours. Vous recevez une question, puis un rappel après 75
          secondes. Sans réponse, votre proche est prévenu. Rien n’est décidé contre le chauffeur.
        </p>
      </Part>
      <Part title="Ce qui n’existe pas">
        <p>
          Aucun centre d’appel ne suit les courses, et l’application n’appelle jamais les secours à votre place. Un dossier
          d’incident demande une équipe : elle n’existera qu’à l’ouverture du service.
        </p>
      </Part>
      <Part title="Téléphone éteint">
        <p>
          Une application web s’arrête quand l’écran se verrouille. Votre proche voit alors l’âge de la dernière position.
          L’application native, prévue ensuite, garde le suivi écran éteint.
        </p>
      </Part>
    </Dock>
  );
}

export function IncidentSheet({ ride, id }: { ride?: string; id?: string }) {
  const { data } = useDesk('safe.overview', {});
  const known = data?.incidents.find((i) => i.id === id);
  const mine = CATEGORIES.filter((c) => PROCEDURES[c].who.includes(role.value));
  const [category, setCategory] = useState<Category>(role.value === 'client' ? 'driving' : 'aggressive');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const end = me()?.last;
  const linked = ride && (ride === end?.id ? end : ride === me()?.ride?.id ? me()?.ride : null);
  const attach = async (file: File | undefined) => {
    if (!file || !known) return;
    setBusy(true);
    try {
      await act('incidents.add', { id: known.id, proof: { name: file.name.slice(0, 120), content: await shrink(file) } });
    } catch (e) {
      say((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (id && !known)
    return (
      <Dock tone={tone()} lit={0.2} label="Dossier" tall>
        <Head title="Dossier" onClose={() => show({ name: 'safe' })} />
        <p class="doux">Lecture du dossier…</p>
      </Dock>
    );
  if (known) {
    const open = known.status !== 'closed';
    return (
      <Dock
        tone={tone()}
        lit={{ received: 0.25, review: 0.55, waiting: 0.7, closed: 1 }[known.status as keyof typeof STATE]}
        label="Dossier"
        tall
      >
        <Head title={known.label} onClose={() => show({ name: 'safe' })} />
        <p>
          Dossier {known.number}, <b>{STATE[known.status as keyof typeof STATE].toLowerCase()}</b>.{' '}
          {open &&
            `Première réponse visée avant le ${new Date(known.dueAt).toLocaleString('fr-FR', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}.`}
          {played() && ' Les réponses de l’équipe sont simulées.'}
        </p>
        <Part title="Ce qui se passe">
          <ol class="pas">
            {known.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </Part>
        <Part title="Échanges">
          <div class="rangs">
            <Row what={known.text} note={`Vous, ${clock(Date.parse(known.createdAt))}`} />
            {known.notes.map((n) => (
              <Row key={n.id} what={n.text} note={`${n.author === 'team' ? 'L’équipe' : 'Vous'}, ${clock(Date.parse(n.at))}`} />
            ))}
            {known.proofs.map((p) => (
              <Row key={p.id} mark="ok" what={p.name} note="Pièce jointe" />
            ))}
          </div>
          <Text label="Ajouter un message" value={text} max={2000} onChange={setText} />
          <div class="actions">
            <button
              type="button"
              class="calme"
              onClick={async () => {
                if (text.trim() && (await act('incidents.add', { id: known.id, text: text.trim() }))) setText('');
              }}
            >
              Envoyer
            </button>
            <label class="calme piece">
              {busy ? 'Envoi…' : 'Joindre une photo ou un PDF'}
              <input type="file" accept="image/*,application/pdf" onChange={(e) => void attach(e.currentTarget.files?.[0])} />
            </label>
          </div>
        </Part>
      </Dock>
    );
  }
  const rule = PROCEDURES[category];
  return (
    <Dock tone={tone()} lit={0.4} label="Déclarer un incident" tall>
      <Head title="Déclarer un incident" onClose={() => show({ name: 'safe' })} />
      {rule.severity === 4 && <p class="alerte">En danger ou blessé, appelez d’abord le 17, le 15 ou le 112.</p>}
      <Choice
        label="De quoi s’agit-il ?"
        value={category}
        tone={tone()}
        options={mine.map((c) => [c, PROCEDURES[c].label])}
        onChange={setCategory}
      />
      <Text label="Ce qui s’est passé, en quelques mots" value={text} max={2000} onChange={setText} />
      <p class="doux">
        {linked
          ? `La course avec ${'other' in linked ? linked.other.name : linked.name} est jointe, avec ses horaires et ses vérifications. `
          : ''}
        {rule.apart ? 'Vous ne serez plus mis en relation avec cette personne, dès maintenant.' : ''} Utile à joindre ensuite :{' '}
        {rule.proofs.charAt(0).toLowerCase() + rule.proofs.slice(1)}
      </p>
      <Act
        tone={tone()}
        onClick={async () => {
          if (text.trim().length < 3) return say('Décrivez ce qui s’est passé, même en quelques mots.');
          const made = await act('incidents.create', { category, rideId: linked ? ride : undefined, text: text.trim() });
          if (made) show({ name: 'incident', id: made.id });
        }}
      >
        Ouvrir un dossier
      </Act>
    </Dock>
  );
}
