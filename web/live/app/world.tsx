import type { Display, Role } from '../../../core/live/protocol.ts';
import { city, enterServer, enterSimulation, server, session, setDisplay, setPace, settings, show } from '../state/app.ts';
import { Act, Dock } from '../ui/dock.tsx';
import { Choice, Head } from '../ui/parts.tsx';

const SEEN: Record<Display, string> = {
  directions: 'Le client voit seulement où vont les retours. Aucune voiture n’est montrée avant la réservation.',
  network:
    'Les voitures apparaissent avec 20 secondes de retard, sans nom ni disponibilité. C’est le réglage prévu pour la France.',
  exact: 'Les voitures sont montrées à leur place exacte. En France, seul un taxi peut l’être avant la réservation.',
};

/** Réglages de la ville de simulation : le personnage, le temps, et ce que la loi permet de montrer. */
export function WorldSheet() {
  const { role, pace, display } = settings.value;
  const people = city.value?.sim.world.people;
  let drivers = 0;
  for (const p of people?.values() ?? []) if (p.role === 'driver') drivers++;
  const clients = (people?.size ?? 0) - drivers;
  return (
    <Dock tone={role === 'client' ? 'chaud' : 'froid'} lit={0.5} label="Simulation" tall>
      <Head title="Ville de simulation" onClose={() => show(null)} />
      <p>
        <b>{drivers} chauffeurs</b> et <b>{clients} clients</b> virtuels circulent dans les vraies rues de Paris. Personne ici
        n’existe et rien n’est facturé.
      </p>
      <Choice<Role>
        label="Vous jouez"
        value={role}
        tone={role === 'client' ? 'chaud' : 'froid'}
        options={[
          ['client', 'Camille, cliente'],
          ['driver', 'Nadia, chauffeuse'],
        ]}
        onChange={(r) => r !== role && enterSimulation({ role: r })}
      />
      <Choice<number>
        label="Vitesse du temps"
        value={pace}
        options={[
          [1, 'Réelle'],
          [6, 'Six fois'],
          [14, 'Quatorze fois'],
        ]}
        onChange={setPace}
      />
      <p class="doux">Le temps reprend son cours normal dès que vous avez une décision à prendre.</p>
      <Choice<Display>
        label="Ce que le client voit avant de réserver"
        value={display}
        options={[
          ['directions', 'Directions'],
          ['network', 'En différé'],
          ['exact', 'Exacte'],
        ]}
        onChange={setDisplay}
      />
      <p class="doux">{SEEN[display]}</p>
      <div class="actions">
        <button
          type="button"
          class="calme"
          onClick={() => show({ name: 'pick', field: 'me' })}
          disabled={!!session.value?.me.value?.ride}
        >
          Me placer ailleurs
        </button>
        <button type="button" class="calme" onClick={() => enterSimulation({}, true)}>
          Recommencer
        </button>
        {server && (
          <button type="button" class="calme" onClick={() => enterServer()}>
            Quitter la simulation
          </button>
        )}
      </div>
      <Act tone={role === 'client' ? 'chaud' : 'froid'} onClick={() => show({ name: 'try' })}>
        Essayer les piliers, pas à pas
      </Act>
      <button type="button" class="calme centre" onClick={() => show({ name: 'room' })}>
        Essayer avec de vrais téléphones
      </button>
    </Dock>
  );
}
