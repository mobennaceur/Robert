import { useState } from 'preact/hooks';
import type { Output } from '../../../core/api/index.ts';
import { CLASSES, PARTS, type PartId } from '../../../core/drive/score.ts';
import { nearestPlace } from '../../../core/live/places.ts';
import { kind, say, set, show } from '../state/app.ts';
import { act, useDesk } from '../state/desk.ts';
import { allowMotion, motion, speed } from '../state/recorder.ts';
import { Dock } from '../ui/dock.tsx';
import { Figures } from '../ui/figures.tsx';
import { CLASS, comma, KIND, PART, percent } from '../ui/names.ts';
import { Head } from '../ui/parts.tsx';
import { Evolution, Meter, Part, Row } from '../ui/plots.tsx';
import { plural } from '../ui/words.ts';

type Book = Output<'drive.score'>;
type Seen = Book['events'][number];

const RATE: Record<PartId, (v: number) => string> = {
  speed: (v) => (v < 0.0005 ? 'Aucun dépassement compté' : `${percent(v)} du temps au-dessus, pondéré par l’excès`),
  braking: (v) => `${comma(v)} freinages marqués pour 100 km`,
  smooth: (v) => `${comma(v)} démarrages et virages marqués pour 100 km`,
  steady: (v) => `${comma(v, 2)} m/s² de relance en moyenne`,
  focus: (v) => `${comma(v)} appuis sur l’écran par heure de conduite`,
};
const ADVICE: Record<PartId, string> = {
  speed: 'Restez sous la limitation dans les rues à 30',
  braking: 'Levez le pied plus tôt avant les feux',
  smooth: 'Abordez les virages un peu moins vite',
  steady: 'Gardez une allure régulière entre deux feux',
  focus: 'Réglez votre trajet avant de partir, pas en roulant',
};
const REASONS = {
  danger: 'J’ai évité un danger',
  passenger: 'Mon passager l’a demandé',
  phone: 'Le téléphone a bougé',
  limit: 'La limitation est fausse',
  gps: 'Le GPS s’est trompé',
  other: 'Autre raison',
} as const;
const STATUS: Record<string, string> = {
  spared: 'Freinage isolé : il protège, il ne compte pas',
  contested: 'Contesté : il ne compte plus, une personne va répondre',
  kept: 'Maintenu après relecture',
  removed: 'Retiré après relecture',
};
const measure = (e: Seen) =>
  e.kind === 'speed'
    ? `+${Math.round(e.peak)} km/h pendant ${e.seconds} s, limite ${e.allowed}`
    : `${comma(e.peak)} m/s², à ${e.speed} km/h`;

function Event({ e }: { e: Seen }) {
  const [open, setOpen] = useState(false);
  const when = new Date(e.at).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  return (
    <li class={e.status === 'counted' || e.status === 'kept' ? '' : 'hors'}>
      <div class="rang">
        <span class="quoi">
          {KIND[e.kind as keyof typeof KIND]}
          <small>
            {when}, vers {nearestPlace(e)}. {measure(e)}
          </small>
          {STATUS[e.status] && <small>{e.answer ? `${STATUS[e.status]} : ${e.answer}` : STATUS[e.status]}</small>}
        </span>
        {e.status === 'counted' && (
          <button type="button" class="calme" aria-expanded={open} onClick={() => setOpen(!open)}>
            Contester
          </button>
        )}
      </div>
      {open && (
        <div class="lieux motifs">
          {Object.entries(REASONS).map(([id, text]) => (
            <button
              key={id}
              type="button"
              class="lieu"
              onClick={async () => {
                const done = await act('drive.contest', { id: e.id, reason: id as keyof typeof REASONS });
                if (done) say('Cet événement ne compte plus. Votre score est recalculé.');
                setOpen(false);
              }}
            >
              {text}
            </button>
          ))}
        </div>
      )}
    </li>
  );
}

const SENSOR = {
  ready: 'Relié : il confirme les freinages vus par le GPS',
  ask: 'Votre accord est nécessaire',
  refused: 'Refusé. La conduite se mesure au GPS seul',
  missing: 'Absent de cet appareil. La conduite se mesure au GPS seul',
} as const;
/** Ce que ce téléphone mesure vraiment pendant une course, et ce qui manque. */
function Measuring() {
  const { data } = useDesk('drive.limits', {});
  const now = speed.value;
  return (
    <Part title="Mesure sur ce téléphone">
      <div class="rangs">
        <Row
          mark={now ? 'ok' : 'wait'}
          what="Position et vitesse"
          note="Pendant chaque course, de l’acceptation à l’arrivée, écran allumé"
          value={now ? `${now.kmh} km/h` : undefined}
        />
        <Row mark={motion.value === 'ready' ? 'ok' : 'wait'} what="Capteur de mouvement" note={SENSOR[motion.value]} />
        <Row
          mark={data?.connected ? 'ok' : 'wait'}
          what="Limitations de vitesse"
          note={
            data?.connected
              ? 'Lues rue par rue sur le trajet prévu'
              : 'Aucun service relié : la vitesse n’est pas jugée, les quatre autres mesures comptent pour 100'
          }
        />
      </div>
      {motion.value === 'ask' && (
        <button
          type="button"
          class="calme"
          onClick={async () => {
            await allowMotion();
            set({ motion: motion.value === 'ready' });
          }}
        >
          Autoriser le capteur de mouvement
        </button>
      )}
    </Part>
  );
}

export function ScoreSheet() {
  const { data: d, error } = useDesk('drive.score', {});
  const [all, setAll] = useState(false);
  if (!d)
    return (
      <Dock tone="froid" lit={0.2} label="Score" tall>
        <Head title="Score" onClose={() => show(null)} />
        <p class="doux" role="status">
          {error ?? 'Lecture de vos conduites…'}
        </p>
      </Dock>
    );
  const s = d.score;
  const next = s.next;
  const wants = CLASSES.find((c) => c.id === next?.id);
  return (
    <Dock tone="froid" lit={s.value / 100} label="Score" tall>
      <Head title="Driver Score" onClose={() => show(null)} />
      {s.km < 1 ? (
        <p>
          Votre score se construit en conduisant. Il faut {d.enoughKm} km sur {d.days} jours pour qu’il veuille dire quelque
          chose.
        </p>
      ) : (
        <>
          <div class="mesure">
            <Figures value={String(s.value)} height={76} tone="froid" label={`${s.value} sur 100`} />
            <span>
              {s.class ? CLASS[s.class] : s.provisional ? 'Provisoire' : 'Pas encore classé'}
              <br />
              entre {s.low} et {s.high}
            </span>
          </div>
          <p class="doux">
            Calculé sur {s.km} km et {plural(s.parts.length ? d.trips : 0, 'conduite', 'conduites')} des {d.days} derniers jours.
            Plus vous roulez, plus la fourchette se resserre.
          </p>
        </>
      )}
      {s.advice && (
        <p class="conseil">
          <b>{ADVICE[s.advice.part]}.</b> En divisant ce défaut par deux, vous gagnez {plural(s.advice.gain, 'point', 'points')}.
        </p>
      )}
      {d.weeks.length > 1 && (
        <Part title="Semaine après semaine">
          <Evolution
            list={d.weeks.map((w) => ({
              ...w,
              key: w.from,
              label: `semaine du ${new Date(w.from).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`,
            }))}
          />
        </Part>
      )}
      {d.last.length > 0 && (
        <Part title="Dernières conduites">
          <div class="rangs">
            {d.last.slice(0, 5).map((t) => (
              <Row
                key={t.id}
                what={new Date(t.at).toLocaleString('fr-FR', {
                  weekday: 'long',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
                note={`${comma(t.km)} km, ${t.events ? plural(t.events, 'événement', 'événements') : 'rien à signaler'}`}
                value={`${t.score} sur 100`}
              />
            ))}
          </div>
        </Part>
      )}
      <Part title="Ce qui fait le score">
        {s.parts.map((p) => (
          <Meter
            key={p.id}
            part={p.points / p.max}
            label={PART[p.id]}
            value={p.scored ? `${comma(p.points, 0)} sur ${p.max}` : 'non jugé'}
            note={p.scored ? RATE[p.id](p.rate) : 'Trop peu de rues dont la limitation est documentée'}
          />
        ))}
      </Part>
      {next && wants && (
        <Part title={`Vers ${CLASS[next.id]}`}>
          <div class="rangs">
            <Row
              mark={next.points ? 'wait' : 'ok'}
              what="Bas de la fourchette"
              note={`au moins ${wants.from}`}
              value={String(s.low)}
            />
            <Row
              mark={next.km ? 'wait' : 'ok'}
              what="Distance sur 60 jours"
              note={`au moins ${wants.km} km`}
              value={`${s.km} km`}
            />
          </div>
        </Part>
      )}
      {d.events.length > 0 && (
        <Part title="Événements">
          <ul class="evenements">
            {d.events.slice(0, all ? 40 : 6).map((e) => (
              <Event key={e.id} e={e} />
            ))}
          </ul>
          {d.events.length > 6 && !all && (
            <button type="button" class="calme" onClick={() => setAll(true)}>
              Voir les {d.events.length} derniers
            </button>
          )}
        </Part>
      )}
      {kind.value !== 'simulation' && <Measuring />}
      <Part title="Ce que ce score peut décider">
        <p>
          Il ouvre des avantages et des points. Il ne retire ni course, ni accès, et ne sert pas de preuve. Toute sanction demande
          une personne, et vous êtes entendu avant.
        </p>
      </Part>
      <button type="button" class="calme" onClick={() => show({ name: 'method', of: 'score' })}>
        Comment il est mesuré
      </button>
    </Dock>
  );
}

const WEIGHT: Record<PartId, string> = {
  speed:
    'Elle décide de la gravité d’un choc. Seules comptent les rues dont la limitation est documentée, au-delà de 5 km/h d’écart.',
  braking:
    'Un freinage marqué dépasse 3 m/s². Il révèle une anticipation courte. Seul, il est tenu pour un réflexe et ne compte pas.',
  smooth: 'Démarrages au-delà de 3 m/s² et virages au-delà de 3,6 m/s² : le confort du passager.',
  steady: 'Les relances répétées usent la voiture et l’énergie.',
  focus: 'Les appuis sur l’écran de l’application pendant que la voiture roule.',
};
export function ScoreMethod() {
  return (
    <Dock tone="froid" lit={0.5} label="Méthode" tall>
      <Head title="Comment il est mesuré" onClose={() => show({ name: 'score' })} />
      <p>
        Le téléphone lit sa position et sa vitesse une fois par seconde, puis analyse la conduite lui-même. Le tracé n’en sort pas
        : la plateforme reçoit la distance, les durées et les événements.
      </p>
      <Part title="Cinq mesures">
        <div class="rangs">
          {(Object.keys(PARTS) as PartId[]).map((id) => (
            <Row key={id} what={PART[id]} note={WEIGHT[id]} value={`${PARTS[id].weight} points`} />
          ))}
        </div>
      </Part>
      <Part title="Ce que la mesure ne sait pas">
        <p>
          Un GPS de téléphone se trompe de quelques mètres et d’un demi km/h. Dans un tunnel ou une rue étroite, il se tait : ces
          secondes ne comptent pas. Une limitation supposée n’est jamais retenue contre vous. La fourchette autour du score dit ce
          qu’il reste d’incertitude.
        </p>
      </Part>
      <Part title="Vos droits">
        <p>
          Vous voyez chaque événement et vous pouvez le contester : il cesse de compter tout de suite, puis une personne vous
          répond. Un événement s’efface après six mois.
        </p>
      </Part>
      {kind.value === 'simulation' && (
        <p class="doux">
          Dans la simulation, la voiture est conduite par un programme. La mesure et le calcul sont ceux du service.
        </p>
      )}
    </Dock>
  );
}
