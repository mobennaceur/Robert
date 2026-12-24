import { signal } from '@preact/signals';
import { useState } from 'preact/hooks';
import { EXPENSES, type ExpenseKind } from '../../../core/life/costs.ts';
import { saveFile } from '../../platform/native.ts';
import { driver, say, send, session, show } from '../state/app.ts';
import { act, useDesk } from '../state/desk.ts';
import { Act, Dock } from '../ui/dock.tsx';
import { Figures } from '../ui/figures.tsx';
import { CLASS, LEVEL } from '../ui/names.ts';
import { Choice, Head, Switch, Text } from '../ui/parts.tsx';
import { Cascade, Part, Row } from '../ui/plots.tsx';
import { euros, kilometers, lasting, minutes, plural, round } from '../ui/words.ts';
import { Advice } from './advice.tsx';

const FAMILY = {
  insurance: 'Assurance',
  tyres: 'Pneus',
  upkeep: 'Entretien',
  wash: 'Lavage',
  charge: 'Recharge',
  finance: 'Financement',
  accounting: 'Comptabilité',
} as const;
const MISSING = {
  energy: 'vos recharges ou vos pleins',
  care: 'votre entretien',
  insurance: 'votre assurance',
  car: 'le loyer ou le crédit de la voiture',
  social: 'la part mise de côté pour vos cotisations',
} as const;
const dayAt = (t: number) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
const today = () => dayAt(session.value?.now() ?? Date.now());
const back = (days: number) => dayAt((session.value?.now() ?? Date.now()) - days * 86_400_000);
const words = (list: string[]) =>
  list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} et ${list[list.length - 1]}`;
const cents = (t: string) => Math.round(Number(t.replace(/\s/g, '').replace(',', '.')) * 100);

type Tab = 'profit' | 'spend' | 'dates' | 'deals';
const tab = signal<Tab>('profit');
export const openLife = (t: Tab) => {
  tab.value = t;
  show({ name: 'life' });
};

function Profit() {
  const [days, setDays] = useState(7);
  const { data: d, error } = useDesk('life.overview', { from: back(days - 1), to: today() });
  const now = driver.value;
  if (!d) return <p class="doux">{error ?? 'Calcul de votre activité…'}</p>;
  const p = d.profit;
  const a = d.activity;
  const better = d.before?.perHour && p.perHour ? p.perHour - d.before.perHour : null;
  return (
    <>
      <Choice
        label="Période"
        quiet
        value={days}
        options={[
          [7, 'Sept jours'],
          [30, 'Trente jours'],
        ]}
        onChange={setDays}
      />
      <div class="mesure">
        <Figures
          value={p.perHour === null ? '0' : (p.perHour / 100).toFixed(2).replace('.', ',')}
          height={62}
          tone="froid"
          label={euros(p.perHour ?? 0)}
        />
        <span>
          euros par heure
          <br />
          une fois tout payé
        </span>
      </div>
      <p>
        {round(p.net)} gardés sur {round(p.income)} encaissés, en {lasting(a.onlineS)} de service.
        {better !== null && Math.abs(better) >= 50
          ? ` ${better > 0 ? `${euros(better)} de plus` : `${euros(-better)} de moins`} par heure que la période précédente.`
          : ''}
      </p>
      <Cascade
        list={[
          { label: 'Courses', amount: p.income, text: round(p.income), kind: 'in' },
          { label: 'Prélèvements', amount: p.fees, text: `−${round(p.fees)}`, kind: 'out' },
          { label: 'Énergie', amount: p.energy, text: `−${round(p.energy)}`, kind: 'out' },
          { label: 'Entretien', amount: p.care, text: `−${round(p.care)}`, kind: 'out' },
          { label: 'Charges du mois', amount: p.fixed, text: `−${round(p.fixed)}`, kind: 'out' },
          { label: 'Cotisations', amount: p.social, text: `−${round(p.social)}`, kind: 'out' },
          { label: 'Pour vous', amount: Math.max(0, p.net), text: round(p.net), kind: 'left' },
        ]}
      />
      {d.costs.missing.length > 0 && (
        <p class="alerte">
          Résultat incomplet : il manque {words(d.costs.missing.map((m) => MISSING[m]))}.{' '}
          <button
            type="button"
            class="lien"
            onClick={() => {
              tab.value = 'spend';
            }}
          >
            Les noter
          </button>
        </p>
      )}
      <Part title="Vos repères">
        <div class="rangs">
          <Row what="Par kilomètre roulé" note="À vide compris" value={euros(p.perKm ?? 0)} />
          <Row
            what="Coût d’un kilomètre"
            note="Énergie, entretien et pneus, d’après vos dépenses"
            value={`${(d.costs.perKm / 100).toFixed(2).replace('.', ',')}\u00a0€`}
          />
          <Row
            what="Kilomètres à vide"
            note={`${kilometers(a.emptyM)} sur ${kilometers(a.emptyM + a.paidM)}`}
            value={`−${euros(p.emptyCost)}`}
          />
          {p.floorKm !== null && (
            <Row
              what="Prix plancher au kilomètre"
              note="Sous ce prix payé par le client, la course vous coûte"
              value={euros(p.floorKm)}
            />
          )}
          <Row
            what="Cotisations mises de côté"
            value={d.socialRate === null ? 'à renseigner' : `${(d.socialRate * 100).toFixed(1).replace('.', ',')}\u00a0%`}
          />
        </div>
      </Part>
      {now?.advice && now.state === 'free' && (
        <Part title="Où attendre maintenant">
          <Advice a={now.advice} d={now} />
          {now.advice.move && !now.going && (
            <Act
              tone="froid"
              side={minutes(now.advice.best.goMin)}
              onClick={async () => {
                if (await send({ kind: 'follow' })) show(null);
              }}
            >
              Y aller
            </Act>
          )}
        </Part>
      )}
      <Logbook days={days} />
    </>
  );
}

function Logbook({ days }: { days: number }) {
  const { data } = useDesk('life.days', { from: back(days - 1), to: today() });
  if (!data?.shifts.length) return null;
  return (
    <Part title="Carnet de bord">
      <div class="rangs">
        {data.shifts.slice(0, 7).map((x) => (
          <Row
            key={x.id}
            what={new Date(x.startedAt).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' })}
            note={`${plural(x.rides, 'course', 'courses')}, ${kilometers(x.paidM + x.emptyM)} dont ${kilometers(x.emptyM)} à vide`}
            value={lasting(x.onlineS)}
          />
        ))}
      </div>
      <button
        type="button"
        class="calme"
        onClick={() => saveFile(`carnet-de-bord-${today()}.csv`, 'text/csv;charset=utf-8', `\ufeff${data.csv}`)}
      >
        Exporter le carnet
      </button>
    </Part>
  );
}

const NOW: ExpenseKind[] = ['energy', 'cleaning', 'parking', 'upkeep', 'insurance', 'car', 'fees', 'other'];
function Spend() {
  const { data: d } = useDesk('life.expenses', {});
  const { data: over } = useDesk('life.overview', { from: today(), to: today() });
  const [what, setWhat] = useState<ExpenseKind>('energy');
  const [amount, setAmount] = useState('');
  const [quantity, setQuantity] = useState('');
  const [odometer, setOdometer] = useState('');
  const [every, setEvery] = useState(false);
  const electric = over?.costs.carrier === 'electricity';
  const number = (t: string) => Number(t.replace(',', '.'));
  const save = async () => {
    const value = cents(amount);
    if (!(value > 0)) return say('Indiquez le montant payé.');
    const done = await act('life.expense', {
      kind: what,
      amount: value,
      on: today(),
      every: every || undefined,
      quantity: what === 'energy' && quantity ? number(quantity) : undefined,
      odometer: what === 'energy' && odometer ? Math.round(number(odometer)) : undefined,
    });
    if (!done) return;
    setAmount('');
    setQuantity('');
    setOdometer('');
    say(what === 'energy' && quantity ? 'Noté. Cette recharge sert aussi à mesurer vos émissions.' : 'Dépense notée.');
  };
  return (
    <>
      <Choice
        label="Noter une dépense"
        value={what}
        options={NOW.map((k) => [k, EXPENSES[k].label])}
        onChange={(k) => {
          setWhat(k);
          setEvery(EXPENSES[k].monthly);
        }}
      />
      <Text label="Montant, en euros" value={amount} onChange={setAmount} placeholder="18,40" />
      {what === 'energy' && (
        <>
          <Text label={electric ? 'Quantité, en kWh' : 'Quantité, en litres'} value={quantity} onChange={setQuantity} />
          <Text
            label="Compteur, en kilomètres"
            value={odometer}
            placeholder={over?.odometer ? String(over.odometer) : ''}
            onChange={setOdometer}
          />
        </>
      )}
      {what !== 'energy' && <Switch label="Revient chaque mois" on={every} onChange={setEvery} />}
      <Act tone="froid" onClick={save}>
        Noter
      </Act>
      {d && d.month.byKind.length > 0 && (
        <Part title={`Ce mois-ci, ${round(d.month.total)}`}>
          <div class="rangs">
            {d.month.byKind.map((k) => (
              <Row key={k.kind} what={k.label} value={euros(k.amount)} />
            ))}
          </div>
        </Part>
      )}
      {d && d.list.length > 0 && (
        <Part title="Dernières dépenses">
          <div class="rangs">
            {d.list.slice(0, 10).map((e) => (
              <Row
                key={e.id}
                what={EXPENSES[e.kind as keyof typeof EXPENSES]?.label ?? e.kind}
                note={[
                  new Date(`${e.on}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }),
                  e.quantity ? `${String(e.quantity).replace('.', ',')} ${e.carrier === 'electricity' ? 'kWh' : 'L'}` : null,
                  e.every ? 'chaque mois' : null,
                ]
                  .filter(Boolean)
                  .join(', ')}
                value={euros(e.amount)}
              />
            ))}
          </div>
        </Part>
      )}
    </>
  );
}

function Dates() {
  const { data: d, error } = useDesk('life.overview', { from: today(), to: today() });
  if (!d) return <p class="doux">{error ?? 'Lecture de vos échéances…'}</p>;
  const when = (x: (typeof d.deadlines)[number]) =>
    x.inDays === null
      ? 'à dater'
      : x.inDays < 0
        ? 'en retard'
        : x.inDays === 0
          ? 'aujourd’hui'
          : x.inDays < 60
            ? `${x.inDays} j`
            : new Date(`${x.on}T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' });
  const mark = { late: 'late', soon: 'soon', later: 'ok', unknown: 'wait' } as const;
  return (
    <>
      <p>
        {d.deadlines.some((x) => x.level === 'late' || x.level === 'soon')
          ? 'Les plus proches d’abord. Un rappel arrive un mois avant chaque date.'
          : 'Rien ne presse. Un rappel arrive un mois avant chaque date.'}
      </p>
      <div class="rangs">
        {d.deadlines.map((x) => (
          <Row
            key={x.id}
            mark={mark[x.level]}
            what={x.label}
            note={
              x.kind === 'upkeep' && x.inKm !== null
                ? x.inKm < 0
                  ? `Dépassée de ${(-x.inKm).toLocaleString('fr-FR')} km`
                  : `Dans ${x.inKm.toLocaleString('fr-FR')} km`
                : undefined
            }
            value={when(x)}
          />
        ))}
      </div>
      {!d.deadlines.some((x) => x.kind === 'upkeep') && (
        <button type="button" class="calme" onClick={() => act('life.upkeep', {})}>
          Ajouter l’entretien courant de ma voiture
        </button>
      )}
    </>
  );
}

function Deals() {
  const { data: d, error } = useDesk('life.benefits', {});
  if (!d) return <p class="doux">{error ?? 'Lecture des avantages…'}</p>;
  return (
    <>
      {d.offers.length ? (
        <Part title="Signés">
          <div class="rangs">
            {d.offers.map((o) => (
              <Row
                key={o.id}
                what={
                  <>
                    {o.title}
                    {o.fictional && <em class="fictif">fictif</em>}
                  </>
                }
                note={`${o.partner}. ${o.terms}${o.green ? ` À partir du niveau ${LEVEL[o.green as keyof typeof LEVEL]}.` : ''}${o.drive ? ` À partir de la classe ${CLASS[o.drive as keyof typeof CLASS]}.` : ''}`}
              />
            ))}
          </div>
        </Part>
      ) : (
        <p>Aucun partenaire n’a encore signé. Rien ne s’affiche ici sans contrat.</p>
      )}
      <Part title="À négocier ensemble">
        <p class="doux">Plus vous êtes nombreux à demander la même chose, plus la remise se négocie.</p>
        <div class="rangs">
          {d.groups.map((g) => (
            <div class="rang" key={g.category}>
              <span class="quoi">
                {FAMILY[g.category]}
                <small>{plural(g.drivers, 'chauffeur intéressé', 'chauffeurs intéressés')}</small>
              </span>
              <button
                type="button"
                class="calme"
                onClick={() => act('life.interest', { category: g.category, join: g.mine === null })}
              >
                {g.mine === null ? 'Rejoindre' : 'Me retirer'}
              </button>
            </div>
          ))}
        </div>
      </Part>
    </>
  );
}

export function LifeSheet() {
  return (
    <Dock tone="froid" lit={0.7} label="Life" tall>
      <Head title="Driver Life" onClose={() => show(null)} />
      <Choice<Tab>
        label="Mon activité"
        quiet
        value={tab.value}
        options={[
          ['profit', 'Ce qu’il me reste'],
          ['spend', 'Dépenses'],
          ['dates', 'Échéances'],
          ['deals', 'Avantages'],
        ]}
        onChange={(t) => {
          tab.value = t;
        }}
      />
      {tab.value === 'profit' ? <Profit /> : tab.value === 'spend' ? <Spend /> : tab.value === 'dates' ? <Dates /> : <Deals />}
    </Dock>
  );
}
