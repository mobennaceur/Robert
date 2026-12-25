import { signal } from '@preact/signals';
import type { Output } from '../../../core/api/index.ts';
import { session, show } from '../state/app.ts';
import { useDesk } from '../state/desk.ts';
import { euros } from '../ui/words.ts';

const dayAt = (t: number) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });
export const today = () => dayAt(session.value?.now() ?? Date.now());
export const back = (days: number) => dayAt((session.value?.now() ?? Date.now()) - days * 86_400_000);

export type Tab = 'profit' | 'spend' | 'dates' | 'deals';
export const tab = signal<Tab>('profit');
export const openLife = (t: Tab) => {
  tab.value = t;
  show({ name: 'life' });
};

type Deadline = Output<'life.overview'>['deadlines'][number];
export const MARK = { late: 'late', soon: 'soon', later: 'ok', unknown: 'wait' } as const;
export const when = (x: Deadline) =>
  x.inDays === null
    ? 'à dater'
    : x.inDays < 0
      ? 'en retard'
      : x.inDays < 2
        ? ['aujourd’hui', 'demain'][x.inDays]
        : x.inDays < 60
          ? `${x.inDays} j`
          : new Date(`${x.on}T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' });
export const far = (x: Deadline) =>
  x.kind !== 'upkeep' || x.inKm === null
    ? undefined
    : x.inKm < 0
      ? `Dépassée de ${(-x.inKm).toLocaleString('fr-FR')} km`
      : `Dans ${x.inKm.toLocaleString('fr-FR')} km`;

/** L'essentiel avant même de rouler : ce que laisse une heure, et l'échéance qui presse. */
export function Brief() {
  const { data: d } = useDesk('life.overview', { from: back(6), to: today() });
  if (!d) return null;
  const hour = d.profit.perHour;
  const due = d.deadlines.find((x) => x.level === 'late' || x.level === 'soon');
  return (
    <div class="rangs essentiel">
      <button type="button" class="rang" onClick={() => openLife(hour === null ? 'spend' : 'profit')}>
        <span class="quoi">
          <span class="vers">Ce que vous laisse une heure</span>
          <small>{hour === null ? 'Notez une dépense : le calcul commence là' : 'Sept derniers jours, une fois tout payé'}</small>
        </span>
        {hour !== null && <b>{euros(hour)}</b>}
      </button>
      {due && (
        <button type="button" class="rang" onClick={() => openLife('dates')}>
          <span class="quoi">
            <span class="vers">{due.label}</span>
            <small>{far(due) ?? (due.level === 'late' ? 'À régler maintenant' : 'Votre prochaine échéance')}</small>
          </span>
          <b>{when(due)}</b>
        </button>
      )}
    </div>
  );
}
