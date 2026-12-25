import { useState } from 'preact/hooks';
import type { Output } from '../../../core/api/index.ts';
import { local } from '../../../core/domain/time.ts';
import { Gauge } from '../../design/ribbon.tsx';
import { Choice, Loading, Notice, Row } from '../../design/ui.tsx';
import { ENERGY, gco2, km, month, percent, plural } from '../../format.ts';
import { saveFile } from '../../platform/native.ts';
import { useData } from '../../platform/session.ts';
import { Screen } from '../common/screen.tsx';

type Report = Output<'green.report'>;
type Group = Report['byMonth'][number];
type Span = 'month' | 'quarter' | 'year';
const SPANS = [
  ['month', 'Ce mois'],
  ['quarter', 'Ce trimestre'],
  ['year', 'Cette année'],
] as const;
function startOf(span: Span, today: string): string {
  const [y, m] = today.split('-').map(Number);
  const first = span === 'year' ? 1 : span === 'quarter' ? m - ((m - 1) % 3) : m;
  return `${y}-${String(first).padStart(2, '0')}-01`;
}

/**
 * Bilan carbone d'une entreprise cliente. Il se reporte dans ses déplacements professionnels, voyageur par voyageur, avec la méthode
 * et les sources. L'écran montre aussi le seul levier qu'elle tient : choisir une voiture électrique.
 */
export function CompanyCarbon() {
  const [span, setSpan] = useState<Span>('quarter');
  const to = local(new Date().toISOString()).date;
  const from = startOf(span, to);
  const { data: d } = useData('green.report', { from, to });
  return (
    <Screen cap="Bilan carbone" title="Les trajets de l’entreprise">
      <div style={{ marginTop: 18 }}>
        <Choice label="Période" value={span} options={SPANS} onChange={setSpan} />
      </div>
      {!d ? <Loading /> : d.total.rides ? <Figures d={d} name={`bilan-carbone-${from}-${to}.csv`} /> : <Empty />}
    </Screen>
  );
}

const Empty = () => <p class="vide">Aucun trajet terminé sur cette période. Le bilan s’écrit à l’arrivée de chaque trajet.</p>;

function Figures({ d, name }: { d: Report; name: string }) {
  const t = d.total;
  const less = t.reference ? t.avoided / t.reference : 0;
  return (
    <>
      <div class="prix" style={{ marginTop: 24 }} data-test="carbone">
        {gco2(t.total)} <small>de CO₂e estimés</small>
      </div>
      <p style={{ marginTop: 10, color: 'var(--texte-2)' }}>
        {plural(t.rides, 'trajet')}, {km(t.paidM)} avec un voyageur et {km(t.emptyM)} pour venir le chercher. Soit{' '}
        {gco2(Math.round(t.total / Math.max(1, t.paidM / 1000)))} par kilomètre de voyage.
      </p>
      <Lines
        title="D’où viennent ces émissions"
        max={t.total}
        list={[
          { key: 'direct', label: 'À l’échappement', value: t.direct },
          { key: 'upstream', label: 'À la production de l’énergie', value: t.upstream },
        ]}
      />
      {less > 0 && (
        <div style={{ marginTop: 20 }}>
          <Notice icon="leaf">
            <span class="petit">
              Les mêmes trajets en voiture à essence moyenne auraient émis {gco2(t.reference)} : votre bilan est {percent(less)}{' '}
              plus bas. C’est une comparaison, elle ne se retranche pas d’un bilan d’émissions.
            </span>
          </Notice>
        </div>
      )}
      {d.electric.rides > 0 && (
        <section class="section">
          <h2 class="intertitre">Ce qui le ferait baisser</h2>
          <p>
            <b>{plural(d.electric.rides, 'trajet')}</b> en voiture thermique ou hybride. En voiture électrique, les mêmes auraient
            émis <b>{gco2(d.electric.saved)}</b> de moins, soit {percent(d.electric.saved / t.total)} du bilan. À la réservation,
            « Véhicule électrique seulement » ne retient que ces voitures.
          </p>
        </section>
      )}
      {d.byMonth.length > 1 && <Lines title="Mois par mois" list={named(d.byMonth, (k) => month(k))} />}
      <Lines title="Par énergie" list={named(d.byEnergy, (k) => `Voiture ${ENERGY[k] ?? k}`)} />
      {d.byTraveller.length > 1 && <Lines title="Par voyageur" list={named(d.byTraveller.slice(0, 12), (k) => k)} />}
      <section class="section">
        <Row
          icon="download"
          title="Exporter le bilan"
          text="Une ligne par trajet, avec la méthode et ses sources, au format CSV"
          onClick={() => saveFile(name, 'text/csv', `\uFEFF${d.csv}`)}
        />
      </section>
      <p class="petit doux" style={{ marginTop: 18 }}>
        Méthode {d.method.id}. Émissions estimées à partir de la distance, du véhicule et de son énergie, kilomètres à vide
        compris, hors fabrication du véhicule.
      </p>
    </>
  );
}

type Line = { key: string; label: string; value: number };
const named = (list: Group[], label: (key: string) => string): Line[] =>
  list.map((g) => ({ key: g.key, label: label(g.key), value: g.total }));

function Lines({ title, list, max }: { title: string; list: Line[]; max?: number }) {
  const top = max ?? Math.max(1, ...list.map((l) => l.value));
  return (
    <section class="section">
      <h2 class="intertitre">{title}</h2>
      {list.map((l) => (
        <div key={l.key} style={{ marginTop: 14 }}>
          <div class="rang entre">
            <span>{l.label}</span>
            <span class="chiffres">{gco2(l.value)}</span>
          </div>
          <Gauge cool value={l.value} max={top} label={`${l.label} : ${gco2(l.value)}`} />
        </div>
      ))}
    </section>
  );
}
