import { useId, useState } from 'preact/hooks';
import type { Output } from '../../../core/api/index.ts';
import { addDays, local } from '../../../core/domain/time.ts';
import { Cool, Warm } from '../../design/ribbon.tsx';
import { textScale } from '../../design/text-size.ts';
import { Button, IconButton, Loading, Notice } from '../../design/ui.tsx';
import { clock, day, euros, place, plural, shortDay, time } from '../../format.ts';
import { me, now, useData } from '../../platform/session.ts';
import { go } from '../../router.ts';
import { STATUS } from '../common/ride-parts.tsx';
import { Screen } from '../common/screen.tsx';

type Day = Output<'driver.agenda'>;

export function Agenda() {
  const today = local(now()).date;
  const [date, setDate] = useState(today);
  const { data } = useData('driver.agenda', { date });
  const status = me.value?.driver?.status;
  const days = Array.from({ length: 21 }, (_, i) => addDays(today, i - 2));
  const open = data?.rides.filter((r) => r.status !== 'completed') ?? [];
  return (
    <Screen
      cap="Agenda"
      title={day(date)}
      sub={
        data
          ? data.rides.length
            ? `${plural(data.rides.length, 'course')}, ${euros(data.net)} nets.${gapText(data)}`
            : data.slots.length
              ? 'Aucune course.'
              : 'Jour de repos.'
          : undefined
      }
    >
      {status && status !== 'verified' && (
        <div style={{ marginTop: 18 }}>
          <Notice icon="doc">
            {status === 'submitted'
              ? 'Votre dossier est en cours de vérification.'
              : status === 'suspended'
                ? 'Votre compte est suspendu.'
                : 'Complétez votre dossier pour recevoir des demandes.'}{' '}
            <a href="#/dossier">Voir mon dossier</a>
          </Notice>
        </div>
      )}
      <div class="jours" style={{ marginTop: 16 }}>
        {days.map((d) => (
          <button
            key={d}
            type="button"
            class="jour"
            aria-current={d === date ? 'date' : undefined}
            aria-label={`${shortDay(d)} ${Number(d.slice(8))}, ${day(d)}${data?.days.includes(d) ? ', des courses prévues' : ''}`}
            onClick={() => setDate(d)}
            ref={d === today ? scrollStart : undefined}
          >
            {shortDay(d)}
            <b>{Number(d.slice(8))}</b>
            {data?.days.includes(d) && <span class="point" />}
          </button>
        ))}
      </div>
      {data ? <DayRibbon data={data} /> : <Loading />}
      <div class="section rang">
        <div class="plein">
          <Button kind="calme" icon="phone" onClick={() => go(`ajouter/${date}`)}>
            Ajouter une course
          </Button>
        </div>
        <IconButton icon="qr" label="Ma page et mon code" href="#/ma-page" />
      </div>
      {open.length === 0 && data && data.slots.length > 0 && (
        <p class="petit doux" style={{ marginTop: 16 }}>
          Un client réserve en scannant votre code. Il vous reste attaché, même si un confrère le transporte un jour.
        </p>
      )}
    </Screen>
  );
}
const scrollStart = (el: HTMLElement | null) => {
  const list = el?.parentElement;
  if (el && list && !list.scrollLeft) list.scrollTo({ left: el.offsetLeft - 22 });
};

/** Plus longue plage libre de la journée, utile pour accepter ou proposer une course. */
function gapText(d: Day): string {
  let best = [0, 0];
  const present = local(now());
  // Aujourd'hui, le temps déjà passé n'est plus libre.
  const from = d.date === present.date ? Math.ceil(present.minuteOfDay / 15) * 15 : 0;
  for (const [a, b] of d.slots as [number, number][]) {
    let at = Math.max(a, from);
    for (const r of [...d.rides, null]) {
      const start = r ? Math.floor((local(r.pickupAt).minuteOfDay - r.approachMin - 10) / 5) * 5 : b;
      if (start - at > best[1] - best[0] && start <= b) best = [at, start];
      if (r) at = Math.max(at, Math.ceil((local(r.pickupAt).minuteOfDay + r.durationS / 60 + 10) / 5) * 5);
    }
  }
  return best[1] - best[0] >= 60 ? ` Libre de ${clock(best[0])} à ${clock(best[1])}.` : '';
}

/** La journée en ruban vertical. L'espace entre deux courses suit le temps, avec un minimum pour rester lisible. */
function DayRibbon({ data }: { data: Day }) {
  const ROW = 92 * textScale.value ** 1.35;
  const id = useId();
  if (!data.rides.length) return null;
  let y = 14;
  const stops = data.rides.map((r, i) => {
    const start = local(r.pickupAt).minuteOfDay;
    const prev = data.rides[i - 1];
    if (prev) {
      const gap = start - local(prev.pickupAt).minuteOfDay - Math.round(prev.durationS / 60);
      y += Math.min(70, Math.max(18, gap * 0.3));
    }
    const top = y;
    const height = Math.max(ROW, Math.min(130, (r.durationS / 60) * 1.6));
    y += height;
    return { r, top, height, gap: prev ? start - local(prev.pickupAt).minuteOfDay - Math.round(prev.durationS / 60) : 0 };
  });
  return (
    <div class="journee" style={{ height: y + 10 }}>
      <svg width="90" height={y + 10} fill="none" stroke-width="9" aria-hidden="true">
        <defs>
          <Cool id={`${id}c`} x2={0} y2={y} />
          <Warm id={`${id}w`} x2={0} y2={y} />
        </defs>
        <path d={`M74 0V${y + 10}`} style="stroke:var(--ruban-eteint)" />
        {stops.map(({ r, top, height }) => (
          <g key={r.id}>
            <path
              d={`M74 ${top + 8}V${top + height - 14}`}
              stroke={r.status === 'completed' ? 'var(--texte-3)' : `url(#${id}${r.originKind === 'own' ? 'w' : 'c'})`}
            />
            <circle cx="74" cy={top + 8} r="6.5" style="fill:var(--texte)" />
          </g>
        ))}
      </svg>
      {stops.map(({ r, top, gap }, i) => (
        <div key={r.id}>
          {i > 0 && gap >= 90 && (
            <span class="libre" style={{ top: top - 24 }}>
              {Math.floor(gap / 60)} h{gap % 60 ? ` ${String(gap % 60).padStart(2, '0')}` : ''} libre
            </span>
          )}
          <a class="arret" style={{ top }} href={`#/course/${r.id}`}>
            <span class="heure">{time(r.pickupAt)}</span>
            <span>
              <span class="fort coupe" style={{ display: 'block' }}>
                {place(r.to.label)}
              </span>
              <span class="petit doux coupe" style={{ display: 'block', marginTop: 3 }}>
                depuis {place(r.from.label)}
              </span>
              <span class="petit" style={{ display: 'block', marginTop: 3 }}>
                {r.passenger.name}
                {r.approachMin > 0 && <span class="doux">, approche {r.approachMin} min</span>}
                {r.status !== 'confirmed' && <span class={STATUS[r.status].tone}> · {STATUS[r.status].text}</span>}
              </span>
            </span>
          </a>
        </div>
      ))}
    </div>
  );
}
