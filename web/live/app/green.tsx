import { useState } from 'preact/hooks';
import type { Output } from '../../../core/api/index.ts';
import { FACTORS } from '../../../core/green/factors.ts';
import { GREEN_LEVELS, type GreenLevel } from '../../../core/green/levels.ts';
import { saveFile } from '../../platform/native.ts';
import { kind, session, show } from '../state/app.ts';
import { act, useDesk } from '../state/desk.ts';
import { Act, Dock } from '../ui/dock.tsx';
import { Figures } from '../ui/figures.tsx';
import { carbon, carbonParts, comma, exact, hundredth, LEVEL, percent } from '../ui/names.ts';
import { Choice, Head, Text } from '../ui/parts.tsx';
import { type Bar, Bars, Meter, Part, Row } from '../ui/plots.tsx';
import { dayMonth, kilometers, plural } from '../ui/words.ts';

const BASIS = {
  purchases: 'mesurée sur les recharges et les pleins notés par le chauffeur',
  homologated: 'valeur d’homologation de la voiture, majorée de 20 % comme le prévoit l’arrêté',
  category: 'moyenne de sa catégorie, faute de mieux',
} as const;
const monthName = (key: string) =>
  new Date(`${key.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '');
const weekName = (key: string) => new Date(`${key}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'numeric' });
type Sum = { rides: number; paidM: number; emptyM: number; total: number; reference: number; avoided: number; zeroM: number };
const bars = (list: (Sum & { key: string })[], name: (key: string) => string): Bar[] =>
  list.map((m) => ({
    key: m.key,
    label: name(m.key),
    value: m.total,
    ghost: m.reference,
    text: `${carbon(m.total)} de CO₂e estimés`,
    note: `${plural(m.rides, 'trajet', 'trajets')}, ${kilometers(m.paidM + m.emptyM)} roulés, contre ${carbon(m.reference)} en voiture à essence moyenne`,
  }));
const LEGEND: [string, string] = ['Émissions estimées', 'Même distance, voiture à essence moyenne'];

async function exportReport() {
  const now = new Date(session.value?.now() ?? Date.now());
  const to = now.toISOString().slice(0, 10);
  const from = new Date(now.getTime() - 364 * 86_400_000).toISOString().slice(0, 10);
  const r = await act('green.report', { from, to });
  if (r) await saveFile(`bilan-carbone-${to}.csv`, 'text/csv;charset=utf-8', `\ufeff${r.csv}`);
}
const Foot = () => (
  <div class="actions">
    <button type="button" class="calme" onClick={() => show({ name: 'method', of: 'green' })}>
      Comment c’est calculé
    </button>
    <button type="button" class="calme" onClick={exportReport}>
      Exporter douze mois
    </button>
  </div>
);
const Wait = ({ error, tone }: { error: string | null; tone: 'vert' }) => (
  <Dock tone={tone} lit={0.2} label="Green" tall>
    <Head title="Green" onClose={() => show(null)} />
    <p class="doux" role="status">
      {error ?? 'Lecture de vos trajets…'}
    </p>
  </Dock>
);

type RideLine = { id: string; day: string; paidM: number; emptyM: number; total: number; avoided: number };
const Rides = ({ list }: { list: RideLine[] }) => (
  <Part title="Trajet par trajet">
    <div class="rangs">
      {list.slice(0, 8).map((r) => (
        <Row
          key={r.id}
          what={dayMonth(r.day)}
          note={`${kilometers(r.paidM)} avec client, ${kilometers(r.emptyM)} à vide`}
          value={carbon(r.total)}
          onClick={() => show({ name: 'carbon', ride: r.id })}
        />
      ))}
    </div>
  </Part>
);

export function ClientGreen() {
  const { data: d, error } = useDesk('green.client', {});
  if (!d) return <Wait error={error} tone="vert" />;
  const [value, unit] = carbonParts(d.month.total);
  const c = d.challenge;
  return (
    <Dock tone="vert" lit={d.month.reference ? 1 - Math.min(1, d.month.total / d.month.reference) : 0.1} label="Green" tall>
      <Head title="Green" onClose={() => show(null)} />
      <div class="mesure">
        <Figures value={value} height={62} tone="vert" label={`${value} ${unit}`} />
        <span>
          {unit} de CO₂e
          <br />
          ce mois-ci, estimés
        </span>
      </div>
      <p>
        {d.month.rides ? (
          <>
            La même distance en voiture à essence moyenne : <b>{carbon(d.month.reference)}</b>.{' '}
            {d.month.avoided > 0
              ? `Vos choix de voiture en évitent ${carbon(d.month.avoided)}, par comparaison.`
              : 'Vos trajets du mois émettent autant que cette référence.'}
          </>
        ) : (
          'Aucun trajet ce mois-ci. Votre premier bilan arrivera avec votre prochaine course.'
        )}
      </p>
      {d.series.length > 0 && (
        <Part title="Vos derniers mois">
          <Bars list={bars(d.series, monthName)} unit="Émissions par mois" legend={LEGEND} />
        </Part>
      )}
      {c && (
        <Part title="Défi du mois, tous ensemble">
          <Meter
            tone="vert"
            part={c.km / c.goal}
            label="Kilomètres sans échappement"
            value={c.reachedAt ? `${c.km} km` : `${c.km} sur ${c.goal}`}
            note={
              c.reachedAt
                ? `Objectif de ${c.goal} km atteint : 25 points versés à chaque personne qui a fait au moins 5 km.`
                : `Vous en avez fait ${Math.round(d.month.zeroM / 1000)}. À l’arrivée, 25 points pour chaque participant.`
            }
          />
        </Part>
      )}
      <Rides list={d.rides} />
      <Foot />
    </Dock>
  );
}

const CRITERION = {
  km: ['Distance avec client sur 90 jours', (v: number) => `${Math.floor(v)} km`],
  perKm: ['Grammes par km avec client', (v: number) => `${Math.round(v)} g`],
  zero: ['Part roulée sans échappement', percent],
  empty: ['Part roulée à vide', percent],
  verified: ['Énergie de la voiture contrôlée sur la carte grise', (v: number) => (v ? 'oui' : 'non')],
} as const;

/** Les quatre niveaux sur un même ruban : où l'on est, et ce qui vient. */
function Ladder({ level }: { level: GreenLevel }) {
  const at = GREEN_LEVELS.findIndex((l) => l.id === level);
  return (
    <ol class="echelle vert" aria-label={`Niveau ${LEVEL[level]}`}>
      {GREEN_LEVELS.map((l, i) => (
        <li key={l.id} class={i < at ? 'fait' : i === at ? 'ici' : ''} aria-current={i === at ? 'step' : undefined}>
          {LEVEL[l.id]}
        </li>
      ))}
    </ol>
  );
}

type DriverBook = Output<'green.driver'>;
function Vehicle({ d, done }: { d: DriverBook; done: () => void }) {
  const electric = d.card.energy === 'electric';
  const [fuel, setFuel] = useState(d.card.carrier);
  const [per100, setPer100] = useState('');
  const [odometer, setOdometer] = useState('');
  const number = (t: string) => Number(t.replace(',', '.'));
  return (
    <Part title="Énergie de la voiture">
      <p class="doux">
        Recopiez la consommation du certificat de conformité. Un contrôle de la carte grise ouvre ensuite les niveaux.
      </p>
      {!electric && (
        <Choice
          label="Carburant"
          value={fuel}
          options={(['e10', 'petrol', 'diesel', 'e85', 'lpg'] as const).map((f) => [f, FACTORS[f].label])}
          onChange={setFuel}
        />
      )}
      <Text
        label={`Consommation homologuée, en ${FACTORS[fuel].unit === 'kWh' ? 'kWh' : 'litres'} aux 100 km`}
        value={per100}
        onChange={setPer100}
        placeholder={electric ? '16,0' : '5,2'}
      />
      <Text label="Compteur, en kilomètres" value={odometer} onChange={setOdometer} />
      <Act
        tone="vert"
        onClick={async () => {
          const saved = await act('green.vehicle', {
            fuel,
            per100: number(per100),
            odometer: odometer ? Math.round(number(odometer)) : undefined,
          });
          if (saved) done();
        }}
      >
        Enregistrer
      </Act>
    </Part>
  );
}

export function DriverGreen() {
  const [step, setStep] = useState<'week' | 'month'>('week');
  const [editing, setEditing] = useState(false);
  const { data: d, error } = useDesk('green.driver', { step });
  if (!d) return <Wait error={error} tone="vert" />;
  const s = d.standing;
  const m = d.measured;
  return (
    <Dock tone="vert" lit={(GREEN_LEVELS.findIndex((l) => l.id === s.level) + 1) / 4} label="Green" tall>
      <Head title="Green" onClose={() => show(null)} />
      <div class="mesure">
        <Figures value={String(s.perKm)} height={62} tone="vert" label={`${s.perKm} grammes par kilomètre`} />
        <span>
          g de CO₂e par km
          <br />
          avec client, à vide compris
        </span>
      </div>
      <Ladder level={s.level} />
      {s.next ? (
        <Part title={`Vers le niveau ${LEVEL[s.next.level]}`}>
          <div class="rangs">
            {s.next.criteria.map((c) => {
              const [text, say] = CRITERION[c.id];
              const under = c.id === 'perKm' || c.id === 'empty';
              return (
                <Row
                  key={c.id}
                  mark={c.ok ? 'ok' : 'wait'}
                  what={text}
                  note={c.id === 'verified' ? undefined : `${under ? 'au plus' : 'au moins'} ${say(c.want)}`}
                  value={say(c.have)}
                />
              );
            })}
          </div>
          <p class="doux">
            Un niveau se calcule sur vos 90 derniers jours. Il ne s’achète pas, et une compensation carbone n’y change rien.
          </p>
        </Part>
      ) : (
        <p>Vous tenez le niveau le plus exigeant : voiture sans échappement, et peu de kilomètres à vide.</p>
      )}
      <Part title="Évolution">
        <Choice
          label="Par"
          quiet
          value={step}
          options={[
            ['week', 'Semaine'],
            ['month', 'Mois'],
          ]}
          onChange={setStep}
        />
        <Bars list={bars(d.series, step === 'week' ? weekName : monthName)} unit="Émissions par période" legend={LEGEND} />
        <div class="rangs">
          <Row
            what="Cette semaine"
            value={carbon(d.week.total)}
            note={`${kilometers(d.week.paidM + d.week.emptyM)} pour des courses`}
          />
          <Row what="Ce mois-ci" value={carbon(d.month.total)} note={`${carbon(d.before.total)} le mois précédent`} />
          <Row
            what="Depuis le début"
            value={carbon(d.total.total)}
            note={`${carbon(d.total.avoided)} évités face à une voiture à essence moyenne`}
          />
          {d.rank && d.rank.of >= 5 && (
            <Row
              what="Votre place"
              value={`${d.rank.rank}${d.rank.rank === 1 ? 're' : 'e'} sur ${d.rank.of}`}
              note="Par grammes au kilomètre, parmi les chauffeurs à plus de 100 km sur 90 jours. Sans aucun nom."
            />
          )}
        </div>
      </Part>
      <Part title="Mesuré, à côté de l’estimation">
        {m.measured.count ? (
          <p>
            L’énergie achetée ce mois-ci correspond à <b>{carbon(m.measured.total)}</b>, contre <b>{carbon(m.estimated)}</b>{' '}
            estimés pour vos courses. L’écart vient des kilomètres roulés sans course : positionnement, retours et trajets
            personnels.
          </p>
        ) : (
          <p>Notez vos recharges ou vos pleins : vos émissions passeront d’une estimation à une mesure, à 5 % près.</p>
        )}
        <div class="actions">
          <button type="button" class="calme" onClick={() => show({ name: 'life' })}>
            {d.card.carrier === 'electricity' ? 'Noter une recharge' : 'Noter un plein'}
          </button>
          <button type="button" class="calme" onClick={() => setEditing(!editing)}>
            Énergie de la voiture
          </button>
        </div>
      </Part>
      {editing && <Vehicle d={d} done={() => setEditing(false)} />}
      {d.byVehicle.length > 1 && (
        <Part title="Par véhicule">
          <div class="rangs">
            {d.byVehicle.map((v) => (
              <Row key={v.key} what={v.key} note={plural(v.rides, 'course', 'courses')} value={carbon(v.total)} />
            ))}
          </div>
        </Part>
      )}
      <Rides list={d.rides} />
      <Foot />
    </Dock>
  );
}

/** Bilan d'une course, étape par étape : chacun peut refaire le calcul. */
export function RideCarbon({ id }: { id: string }) {
  const { data: f, error } = useDesk('green.ride', { id });
  if (!f) return <Wait error={error} tone="vert" />;
  // Chaque ligne repart des nombres affichés au-dessus : une calculette retrouve le même résultat.
  const [paid, empty, per100] = [hundredth(f.paidM / 1000), hundredth(f.emptyM / 1000), hundredth(f.per100)];
  const km = hundredth(paid + empty);
  const unit = f.factor.unit;
  const [value, name] = carbonParts(f.total);
  return (
    <Dock tone="vert" lit={f.reference ? 1 - Math.min(1, f.total / f.reference) : 0.2} label="Bilan carbone" tall>
      <Head title="Bilan de ce trajet" onClose={() => show(null)} />
      <div class="mesure">
        <Figures value={value} height={62} tone="vert" label={`${value} ${name}`} />
        <span>
          {name} de CO₂e
          <br />
          estimés, à {percent(f.margin)} près
        </span>
      </div>
      <Part title="Le calcul">
        <div class="rangs calcul">
          <Row what="Distance avec le client" value={`${exact(paid)} km`} />
          <Row what="Distance à vide pour venir" note="Elle appartient à la course" value={`${exact(empty)} km`} />
          <Row what={`Consommation, en ${unit} aux 100 km`} note={BASIS[f.basis]} value={exact(per100)} />
          <Row
            what={`Énergie de la course, ${f.factor.label}`}
            note={`${exact(km)} km × ${exact(per100)} ÷ 100`}
            value={`${exact((km * per100) / 100)} ${unit}`}
          />
          <Row what="Émis à l’échappement" note={`${comma(f.factor.direct, 2)} kg par ${unit}`} value={carbon(f.direct)} />
          <Row
            what="Émis pour produire l’énergie"
            note={`${comma(f.factor.upstream, 3)} kg par ${unit}`}
            value={carbon(f.upstream)}
          />
        </div>
      </Part>
      <Part title="Par comparaison">
        <Meter
          tone="vert"
          part={f.reference ? f.total / f.reference : 0}
          label="Ce trajet, face à une voiture à essence moyenne"
          value={`${carbon(f.total)} sur ${carbon(f.reference)}`}
          note={
            f.avoided >= 0
              ? `${carbon(f.avoided)} évités. C’est un écart entre deux estimations, il ne s’ajoute à rien.`
              : `${carbon(-f.avoided)} de plus que la référence.`
          }
        />
        {f.passengers > 1 && (
          <p>
            {carbon(f.perPassenger)} par personne, à {f.passengers} dans la voiture.
          </p>
        )}
      </Part>
      <div class="actions">
        <button type="button" class="calme" onClick={() => show({ name: 'method', of: 'green' })}>
          Méthode et sources
        </button>
        <button type="button" class="calme" onClick={() => show({ name: 'green' })}>
          Tous mes trajets
        </button>
      </div>
    </Dock>
  );
}

export function GreenMethod() {
  const { data } = useDesk('green.report', { from: '2026-01-01', to: '2026-01-01' });
  return (
    <Dock tone="vert" lit={0.5} label="Méthode" tall>
      <Head title="Comment c’est calculé" onClose={() => show({ name: 'green' })} />
      <p>
        Trois chiffres différents, qui ne s’additionnent jamais. Les émissions <b>estimées</b> partent de la distance roulée. Les
        émissions <b>mesurées</b> partent de l’énergie achetée. Les émissions <b>évitées</b> comparent l’estimation à un autre
        scénario.
      </p>
      <Part title="Ce qui est compté">
        <p>
          L’énergie consommée et sa production, comme la loi le demande pour informer un voyageur. Les kilomètres à vide pour
          venir chercher le client en font partie. La fabrication de la voiture n’y est pas : la loi ne la compte pas.
        </p>
      </Part>
      <Part title="Facteurs d’émission, en kg de CO₂e">
        <div class="rangs">
          {Object.values(FACTORS).map((f) => (
            <Row
              key={f.label}
              what={f.label}
              note={`${comma(f.direct, 2)} à l’échappement, ${comma(f.upstream, f.unit === 'kWh' ? 3 : 2)} pour la produire`}
              value={`${comma(f.direct + f.upstream, f.unit === 'kWh' ? 3 : 2)} par ${f.unit}`}
            />
          ))}
        </div>
      </Part>
      <Part title="Sources">
        <ul class="sources">
          {data?.method.sources.map((s) => (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noopener noreferrer">
                {s.what}
              </a>
              <small>{s.who}</small>
            </li>
          ))}
        </ul>
        {kind.value === 'simulation' && (
          <p class="doux">
            Les consommations des voitures de la simulation sont indicatives. Les facteurs, la méthode et les calculs sont ceux du
            service.
          </p>
        )}
      </Part>
    </Dock>
  );
}
