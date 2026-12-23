import { useEffect, useState } from 'preact/hooks';
import { PARAMS } from '../../../core/domain/params.ts';
import { addDays, addMin, fromLocal, local } from '../../../core/domain/time.ts';
import { Button, Field, Sheet } from '../../design/ui.tsx';
import { clock, day, shortDay, when } from '../../format.ts';
import { now } from '../../platform/session.ts';

/** Date et heure de départ. Les sélecteurs sont ceux du téléphone, donc connus de tous et accessibles. */
export function WhenSheet(p: {
  open: boolean;
  value: string | null;
  max?: number;
  onClose: () => void;
  onPick: (at: string) => void;
}) {
  const earliest = addMin(now(), PARAMS.booking.minNoticeMin + 5);
  const today = local(now()).date;
  const start = () => {
    const l = local(p.value ?? earliest);
    return { date: l.date, minute: p.value ? l.minuteOfDay : Math.ceil(l.minuteOfDay / 15) * 15 };
  };
  const [at, setAt] = useState(start);
  useEffect(() => {
    if (p.open) setAt(start());
  }, [p.open]);
  const chosen = fromLocal(at.date, at.minute);
  const early = chosen < addMin(now(), PARAMS.booking.minNoticeMin);
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i));
  return (
    <Sheet
      open={p.open}
      onClose={p.onClose}
      title="Quand partez-vous ?"
      footer={
        <Button
          disabled={early}
          onClick={() => {
            p.onPick(chosen);
            p.onClose();
          }}
        >
          {early ? 'Choisissez une heure plus tardive' : `Partir ${when(chosen).toLowerCase()}`}
        </Button>
      }
    >
      <div class="pile pile-5">
        <div class="jours">
          {days.map((d) => (
            <button
              key={d}
              type="button"
              class="jour"
              aria-pressed={d === at.date}
              aria-label={`${shortDay(d)} ${Number(d.slice(8))}, ${day(d)}`}
              onClick={() => setAt((o) => ({ ...o, date: d }))}
            >
              {shortDay(d)}
              <b>{Number(d.slice(8))}</b>
            </button>
          ))}
        </div>
        <div class="paire">
          <Field
            label="Date"
            type="date"
            value={at.date}
            min={today}
            max={addDays(today, p.max ?? PARAMS.booking.maxDaysAhead)}
            onInput={(v) => v && setAt((o) => ({ ...o, date: v }))}
          />
          <Field
            label="Heure"
            type="time"
            step={300}
            value={clock(at.minute)}
            onInput={(v) => {
              const [h, m] = v.split(':').map(Number);
              if (Number.isFinite(h)) setAt((o) => ({ ...o, minute: h * 60 + (m || 0) }));
            }}
          />
        </div>
        <p class="petit doux">
          Un départ se réserve au moins {PARAMS.booking.minNoticeMin / 60} heures à l’avance. Ce délai laisse le temps à votre
          chauffeur, ou à l’un de ses confrères, de confirmer.
        </p>
      </div>
    </Sheet>
  );
}
