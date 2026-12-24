import { useState } from 'preact/hooks';
import type { Role } from '../../../core/live/protocol.ts';
import { type Invitation, invitationText } from '../../../core/live/room.ts';
import { share } from '../../platform/native.ts';
import { enterSimulation, invited, joinRoom, mine, openRoom, role, room, say, session, set, show } from '../state/app.ts';
import { ownRelay, setRelay } from '../state/room.ts';
import { Code } from '../ui/code.tsx';
import { Act, Dock } from '../ui/dock.tsx';
import { Choice, Head, Text } from '../ui/parts.tsx';
import { plural } from '../ui/words.ts';

const linkOf = (i: Invitation) => `${location.href.split(/[?#]/)[0]}#/salon/${invitationText(i)}`;

/** Qui entre dans le salon : un prénom, un rôle, et la voiture de celui qui conduit. */
function Who() {
  const m = mine.value;
  const change = (part: Partial<typeof m>) => {
    mine.value = { ...m, ...part };
  };
  return (
    <>
      <Text label="Votre prénom" value={m.name} complete="given-name" onChange={(name) => change({ name })} />
      <Choice<Role>
        label="Dans cet essai, vous êtes"
        value={role.value}
        tone={role.value === 'client' ? 'chaud' : 'froid'}
        options={[
          ['client', 'Client'],
          ['driver', 'Chauffeur'],
        ]}
        onChange={(r) => set({ role: r })}
      />
      {role.value === 'driver' && (
        <>
          <Text
            label="Votre voiture"
            value={m.car.model}
            placeholder="Renault Mégane"
            onChange={(model) => change({ car: { ...m.car, model } })}
          />
          <Text
            label="Sa plaque"
            value={m.car.plate}
            max={12}
            placeholder="AB-123-CD"
            onChange={(plate) => change({ car: { ...m.car, plate: plate.toUpperCase() } })}
          />
        </>
      )}
    </>
  );
}

/** La dernière ouverture a échoué : le champ du relais personnel est montré d'emblée. */
let failed = false;

/** Salon à plusieurs téléphones : ouverture, invitation et fermeture. */
export function RoomSheet() {
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(!!ownRelay.value || failed);
  const r = room.value;
  const guest = invited.value;
  const tone = role.value === 'client' ? 'chaud' : 'froid';
  const leave = () => enterSimulation();
  if (r) {
    const link = linkOf(r.invitation);
    return (
      <Dock tone={tone} lit={0.6} label="Salon d’essai" tall>
        <Head title="Votre salon est ouvert" onClose={() => show(null)} />
        <p>
          {r.guests.value
            ? `${plural(r.guests.value, 'téléphone relié', 'téléphones reliés')} au vôtre.`
            : 'Faites photographier ce code, ou envoyez le lien.'}
        </p>
        <Code text={link} />
        <Act
          tone={tone}
          onClick={async () => {
            if (await share({ text: 'Rejoignez mon essai de la carte des directions.', url: link }))
              say('Lien copié. Collez-le dans un message.');
          }}
        >
          Envoyer le lien
        </Act>
        <p class="doux">
          Gardez cette page ouverte : la ville tourne dans votre téléphone. Le relais public qui transporte les messages ne peut
          pas les lire.
        </p>
        <button type="button" class="calme" onClick={leave}>
          Fermer le salon pour tous
        </button>
      </Dock>
    );
  }
  if (guest)
    return (
      <Dock tone={tone} lit={0.6} label="Salon d’essai" tall>
        <Head title="Essai à plusieurs" onClose={() => show(null)} />
        <p>
          {session.value?.state.value === 'live'
            ? 'Vous êtes relié au téléphone de l’organisateur. Votre position réelle sert à cet essai et n’est gardée nulle part.'
            : 'Le téléphone de l’organisateur ne répond pas pour l’instant. Il doit garder sa page ouverte.'}
        </p>
        <button type="button" class="calme" onClick={leave}>
          Quitter l’essai
        </button>
      </Dock>
    );
  return (
    <Dock tone={tone} lit={0.4} label="Salon d’essai" tall>
      <Head title="Essayer avec de vrais téléphones" onClose={() => show(null)} />
      <p class="doux">
        Ouvrez un salon et invitez des proches. Chacun apparaît à sa position réelle, avec les mêmes règles que le service. Aucun
        serveur n’est nécessaire.
      </p>
      <Who />
      <Act
        tone={tone}
        held={!mine.value.name.trim() || busy}
        onClick={async () => {
          setBusy(true);
          failed = !(await openRoom());
          if (failed) {
            await enterSimulation();
            say('Aucun relais ne répond depuis ce réseau. Essayez en 4G ou en 5G, ou indiquez votre propre relais.');
          }
          show({ name: 'room' });
        }}
      >
        {busy ? 'Ouverture…' : 'Ouvrir un salon'}
      </Act>
      {more ? (
        <Text
          label="Adresse de votre relais MQTT, vide pour un relais public"
          value={ownRelay.value}
          mode="url"
          max={120}
          placeholder="wss://relais.exemple.fr/mqtt"
          onChange={setRelay}
        />
      ) : (
        <button type="button" class="calme" onClick={() => setMore(true)}>
          Utiliser mon propre relais
        </button>
      )}
    </Dock>
  );
}

/** Arrivée par une invitation. Rien n'est envoyé avant que la personne ait dit qui elle est. */
export function Join({ to }: { to: Invitation }) {
  const [busy, setBusy] = useState(false);
  return (
    <Dock tone={role.value === 'client' ? 'chaud' : 'froid'} lit={0.3} label="Invitation" tall>
      <h1>On vous invite à un essai sur la carte</h1>
      <p class="doux">
        Votre prénom et la position de votre téléphone seront utilisés pendant l’essai, puis oubliés. Les autres ne voient votre
        position exacte qu’au moment d’une prise en charge.
      </p>
      <Who />
      <Act
        tone={role.value === 'client' ? 'chaud' : 'froid'}
        held={!mine.value.name.trim() || busy}
        onClick={async () => {
          setBusy(true);
          await joinRoom(to);
        }}
      >
        {busy ? 'Connexion…' : 'Entrer'}
      </Act>
      <button type="button" class="calme centre" onClick={() => enterSimulation()}>
        Voir plutôt la simulation
      </button>
    </Dock>
  );
}
