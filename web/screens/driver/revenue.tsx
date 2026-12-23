import { useState } from 'preact/hooks';
import { PARAMS } from '../../../core/domain/params.ts';
import { local } from '../../../core/domain/time.ts';
import { NAME } from '../../design/brand.tsx';
import { Gauge } from '../../design/ribbon.tsx';
import { Button, Choice, Field, IconButton, Loading, Notice, Row, Sheet, toast } from '../../design/ui.tsx';
import { euros, km, month as monthName, plural } from '../../format.ts';
import { saveFile } from '../../platform/native.ts';
import { call, now, useData } from '../../platform/session.ts';
import { MoneyLine } from '../common/ride-parts.tsx';
import { Screen } from '../common/screen.tsx';

const shift = (m: string, by: number) => {
  const d = new Date(`${m}-15T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return d.toISOString().slice(0, 7);
};

export function Revenue() {
  const current = local(now()).month;
  const [month, setMonth] = useState(current);
  const { data: d } = useData('driver.earnings', { month });
  const [test, setTest] = useState(false);
  const days = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  const bars = Array.from({ length: days }, (_, i) => d?.days[`${month}-${String(i + 1).padStart(2, '0')}`] ?? 0);
  const top = Math.max(1, ...bars);
  return (
    <Screen cap="Revenus">
      <div class="rang entre" style={{ marginTop: 14 }}>
        <IconButton icon="back" label="Mois précédent" bare onClick={() => setMonth(shift(month, -1))} />
        <span class="fort">{monthName(month)}</span>
        {month < current ? (
          <IconButton icon="next" label="Mois suivant" bare onClick={() => setMonth(shift(month, 1))} />
        ) : (
          <span style={{ width: 34 }} />
        )}
      </div>
      {!d ? (
        <Loading />
      ) : (
        <>
          <div class="prix" style={{ marginTop: 20 }} data-test="net-mois">
            {euros(d.net)}
          </div>
          <p class="doux" style={{ marginTop: 8 }}>
            nets de prélèvement, sur {plural(d.rides, 'course')}
            {d.rides > 0 && ` et ${km(d.km * 1000)}`}. Avant vos charges.
          </p>
          <div style={{ marginTop: 14 }}>
            <Notice>
              Rien n’est prélevé pendant le test : vous encaissez le prix entier. Ce décompte montre ce que vous garderiez aux
              conditions prévues.
            </Notice>
          </div>
          {d.rides > 0 && (
            <div class="barres" style={{ marginTop: 22 }} role="img" aria-label={`Revenu par jour, maximum ${euros(top)}`}>
              {bars.map((v, i) => (
                <i
                  key={i}
                  data-plein={v ? '' : undefined}
                  style={{ height: v ? `${Math.max(4, (v / top) * 100)}%` : 3 }}
                  title={v ? `${i + 1} : ${euros(v)}` : undefined}
                />
              ))}
            </div>
          )}
          <div class="section">
            <span class="repere">Commission du mois</span>
            <Gauge cool value={d.cap.used} max={d.cap.max} label={`${euros(d.cap.used)} sur ${euros(d.cap.max)}`} />
            <p class="doux" style={{ marginTop: 10 }}>
              {d.cap.used >= d.cap.max
                ? 'Plafond atteint : plus aucune commission jusqu’à la fin du mois.'
                : `${euros(d.cap.used)} sur ${euros(d.cap.max, { round: true })}. Au-delà, vous gardez tout, hors 4 % de frais techniques.`}
            </p>
          </div>
          <div class="section">
            <span class="repere">Détail</span>
            <div class="ligne-suite">
              <MoneyLine label="Prix des courses" value={euros(d.fares)} />
              {d.waiting > 0 && <MoneyLine label="Attentes et annulations" value={euros(d.waiting)} />}
              <MoneyLine label="Frais techniques" value={euros(-d.technical)} />
              <MoneyLine label="Commissions" value={euros(-d.commission)} />
              {d.introducer > 0 && <MoneyLine label="Droit d’apport, 3 %" value={euros(d.introducer, { sign: true })} />}
              {d.visits > 0 && <MoneyLine label="Visites chez les commerces" value={euros(d.visits, { sign: true })} />}
              <MoneyLine label="Net" value={euros(d.net)} strong />
            </div>
          </div>
          {d.rides > 0 && (
            <>
              <div class="section">
                <span class="repere">D’où viennent vos courses</span>
                <Share label="Vos clients" value={d.byOrigin.own} total={d.byOrigin.own + d.byOrigin.peer + d.byOrigin.robert} />
                <Share
                  label="Relais de confrères"
                  value={d.byOrigin.peer}
                  total={d.byOrigin.own + d.byOrigin.peer + d.byOrigin.robert}
                />
                <Share
                  label={`Réseau ${NAME}`}
                  value={d.byOrigin.robert}
                  total={d.byOrigin.own + d.byOrigin.peer + d.byOrigin.robert}
                />
              </div>
              <div class="section paire">
                <div>
                  <div class="t2 chiffres">{euros(d.perHour)}</div>
                  <div class="petit doux">par heure mobilisée, approche et attente comprises</div>
                </div>
                <div>
                  <div class="t2 chiffres">{euros(d.perKm)}</div>
                  <div class="petit doux">par kilomètre avec un client</div>
                </div>
              </div>
            </>
          )}
          {d.unpaid.length > 0 && (
            <div class="section">
              <span class="repere">
                À encaisser <span class="orange">{euros(d.unpaid.reduce((t, u) => t + u.amount, 0))}</span>
              </span>
              <div class="ligne-suite">
                {d.unpaid.map((u) => (
                  <Row
                    key={u.id}
                    title={u.name}
                    text={u.number}
                    href={`#/course/${u.id}`}
                    end={
                      <span class="chiffres fort" style={{ color: 'var(--texte)' }}>
                        {euros(u.amount)}
                      </span>
                    }
                  />
                ))}
              </div>
            </div>
          )}
        </>
      )}
      <div class="section">
        <Row icon="doc" title="Mes factures" text="Émises en votre nom, numérotées sans rupture" href="#/factures" />
        <Row icon="clock" title="Toutes mes courses" href="#/historique" />
        <Row
          icon="flask"
          title="Mon avis sur l’essai"
          text="Votre revenu habituel et la formule qui vous convient"
          onClick={() => setTest(true)}
        />
      </div>
      <TrialSheet open={test} onClose={() => setTest(false)} />
    </Screen>
  );
}

const Share = ({ label, value, total }: { label: string; value: number; total: number }) => (
  <div style={{ marginBottom: 14 }}>
    <div class="rang entre" style={{ marginBottom: 7 }}>
      <span>{label}</span>
      <span class="chiffres">{euros(value)}</span>
    </div>
    <Gauge cool value={value} max={total} height={5} label={`${label} : ${Math.round((value / Math.max(1, total)) * 100)} %`} />
  </div>
);

/** Deux réponses qui décident de la suite du projet : comparaison horaire et choix d'une formule. */
function TrialSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data } = useData('driver.get', open ? {} : null);
  const [hourly, setHourly] = useState<string | null>(null);
  const [plan, setPlan] = useState<'A' | 'B' | 'C' | null>(null);
  const d = data?.driver;
  if (!d) return null;
  const value = hourly ?? (d.usualHourly ? String(d.usualHourly / 100) : '');
  const chosen = plan ?? (d.commitment as 'A' | 'B' | 'C' | null);
  const save = async () => {
    const n = Number(value.replace(',', '.'));
    await call('driver.save', {
      usualHourly: Number.isFinite(n) && n > 0 ? Math.round(n * 100) : undefined,
      commitment: chosen ?? undefined,
    });
    toast('Merci. Votre réponse compte dans la décision.');
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Mon avis sur l’essai" footer={<Button onClick={save}>Enregistrer</Button>}>
      <div class="pile pile-5">
        <Field
          label="Mon revenu net par heure, ailleurs"
          value={value}
          onInput={setHourly}
          inputMode="decimal"
          placeholder="22,50"
          hint="Sur vos applications habituelles, commission déduite, attente et approche comprises. Il sert à comparer honnêtement."
        />
        <div class="champ">
          <span class="repere">Si {NAME} ouvrait demain, je choisirais</span>
          <Choice
            label="Formule"
            value={chosen ?? 'C'}
            onChange={setPlan}
            options={[
              ['A', '15 % partout'],
              ['B', '119 € par mois'],
              ['C', 'Selon l’origine'],
            ]}
          />
          <span class="aide">
            {chosen === 'A' && 'Une commission unique de 15 % sur toutes les courses.'}
            {chosen === 'B' && 'Un abonnement de 119 € TTC par mois, plus 4 % de frais techniques.'}
            {(!chosen || chosen === 'C') &&
              `4 % pour vos clients, 15 % pour un relais, 20 % pour un client ${NAME}. Commission plafonnée à ${euros(PARAMS.fees.monthlyCap, { round: true })} par mois.`}
          </span>
        </div>
      </div>
    </Sheet>
  );
}

export function Invoices() {
  const [year, setYear] = useState(local(now()).year);
  const { data } = useData('driver.invoices', { year });
  const csv = () => {
    const head = ['Numéro', 'Date', 'Client', 'HT', 'TVA', 'TTC'];
    const n = (c: number) => (c / 100).toFixed(2).replace('.', ',');
    const lines = [...(data ?? [])]
      .reverse()
      .map((i) => [i.number, i.issuedAt.slice(0, 10), i.buyer.name, n(i.totals.ht), n(i.totals.vat), n(i.totals.ttc)]);
    // Un nom de client qui commence par = ou + ne doit pas devenir une formule dans le tableur.
    const cell = (v: string) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`;
    saveFile(`factures-${year}.csv`, 'text/csv', `\ufeff${[head, ...lines].map((l) => l.map(cell).join(';')).join('\n')}`);
  };
  return (
    <Screen
      cap="Factures"
      parent="revenus"
      right={<span />}
      title={`Factures ${year}`}
      sub={
        data?.length ? `${plural(data.length, 'facture')}, ${euros(data.reduce((t, i) => t + i.totals.ttc, 0))} TTC` : undefined
      }
    >
      {!data ? (
        <Loading />
      ) : (
        <div class="ligne-suite" style={{ marginTop: 16 }}>
          {data.map((i) => (
            <Row
              key={i.id}
              title={i.number}
              text={`${i.buyer.name}, ${i.issuedAt.slice(8, 10)}/${i.issuedAt.slice(5, 7)}`}
              href={`#/facture/${i.rideId}`}
              end={
                <span class="chiffres fort" style={{ color: 'var(--texte)' }}>
                  {euros(i.totals.ttc)}
                </span>
              }
            />
          ))}
          {!data.length && <p class="vide">Une facture est créée à la fin de chaque course.</p>}
        </div>
      )}
      <div class="section pile">
        {!!data?.length && (
          <Button kind="calme" icon="download" onClick={csv}>
            Exporter pour mon comptable
          </Button>
        )}
        <Button kind="calme" onClick={() => setYear(year - 1)}>
          Voir {year - 1}
        </Button>
      </div>
    </Screen>
  );
}
