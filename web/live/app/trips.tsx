import { effect, signal } from '@preact/signals';
import type { RideEnd } from '../../../core/live/protocol.ts';
import { pocket } from '../../platform/storage.ts';
import { client, driver, role, show, world } from '../state/app.ts';
import { split } from '../state/where.ts';
import { Dock } from '../ui/dock.tsx';
import { Head } from '../ui/parts.tsx';
import { clock, euros, kilometers } from '../ui/words.ts';

/**
 * Courses terminées, gardées dans le téléphone. Celles de la simulation ne vivent que le temps de la visite :
 * elles ne rejoignent jamais l'historique réel.
 */
const MAX = 200;
const key = () => `courses.${role.value}`;
const stored = (): RideEnd[] => {
  try {
    return JSON.parse(pocket.get(key()) ?? '[]');
  } catch {
    return [];
  }
};
const played = signal<{ role: string; list: RideEnd[] }>({ role: '', list: [] });
const saved = signal(0);
export const book = (): RideEnd[] => {
  if (world.value === 'simulation') return played.value.role === role.value ? played.value.list : [];
  return saved.value >= 0 ? stored() : [];
};
effect(() => {
  const end = client.value?.last ?? driver.value?.last;
  if (end?.state !== 'done') return;
  if (world.value === 'simulation') {
    const old = played.peek().role === role.value ? played.peek().list : [];
    if (!old.some((e) => e.id === end.id)) played.value = { role: role.value, list: [end, ...old].slice(0, MAX) };
    return;
  }
  const old = stored();
  if (old.some((e) => e.id === end.id)) return;
  pocket.set(key(), JSON.stringify([end, ...old].slice(0, MAX)));
  saved.value = saved.peek() + 1;
});

const day = (t: number) => new Date(t).toDateString();
export const dayBook = () => {
  const list = book();
  return list.length ? list.filter((e) => day(e.at) === day(list[0].at)) : [];
};

export function TripsSheet() {
  const list = book();
  return (
    <Dock tone="chaud" lit={0.7} label="Mes trajets" tall>
      <Head title="Mes trajets" onClose={() => show(null)} />
      {world.value === 'simulation' && (
        <p class="doux">Trajets joués dans la simulation. Ils s’effacent quand vous la quittez.</p>
      )}
      {list.length ? (
        <ul class="trajets">
          {list.map((e) => (
            <li key={e.id}>
              <span class="fort">
                {split(e.from.label)[0]} vers {split(e.to.label)[0]}
              </span>
              <span class="prix">{euros(e.clientPays)}</span>
              <small>
                {new Date(e.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}, {clock(e.at)}, avec {e.name}
              </small>
              <small>{kilometers(e.meters)}</small>
              {e.sponsor && (
                <small class="large">
                  {e.sponsor.name} a pris {euros(e.sponsor.amount)} sur ce trajet.
                </small>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p class="doux">Vos trajets terminés apparaîtront ici, avec leur prix et leur chauffeur.</p>
      )}
    </Dock>
  );
}
