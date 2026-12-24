import { kind, mine, profile, role, say, set, settings, show, world } from '../state/app.ts';
import { forgetPlaces, split } from '../state/where.ts';
import { Dock } from '../ui/dock.tsx';
import { Choice, Head, Switch, Text } from '../ui/parts.tsx';
import { car } from '../ui/words.ts';
import { InstallLine } from './install.tsx';
import { askWhere } from './where.tsx';

/** La personne : son nom, sa voiture si elle conduit, et l'accès à ses trajets. */
export function ProfileSheet() {
  const m = mine.value;
  const change = (part: Partial<typeof m>) => {
    mine.value = { ...m, ...part };
  };
  const p = profile.value;
  const played = world.value === 'simulation';
  const tone = role.value === 'client' ? 'chaud' : 'froid';
  return (
    <Dock tone={tone} lit={0.35} label="Mon espace" tall>
      <Head title={played || kind.value === 'server' ? p.name : m.name || 'Mon espace'} onClose={() => show(null)} />
      {played ? (
        <p class="doux">
          Personnage de simulation{p.role === 'driver' ? `. ${car(p.car)}, ${p.car.plate}` : ''}. Vos vraies coordonnées ne sont
          pas demandées ici.
        </p>
      ) : kind.value === 'server' ? (
        <>
          <p class="doux">
            {p.role === 'driver'
              ? `Votre nom et votre voiture viennent de votre dossier : ${car(p.car)}, ${p.car.plate}.`
              : 'Votre nom et votre téléphone viennent de votre compte.'}{' '}
            Ils se changent dans « Mon activité ».
          </p>
          {p.role === 'client' && (
            <Switch
              label="Attendre que ma porte se ferme"
              note="Le chauffeur reste jusqu’à votre confirmation, deux minutes au plus."
              on={m.doorCheck}
              onChange={(doorCheck) => change({ doorCheck })}
            />
          )}
        </>
      ) : (
        <>
          <Text label="Prénom" value={m.name} complete="given-name" onChange={(name) => change({ name })} />
          <Text
            label="Téléphone, montré seulement pendant une course"
            value={m.phone}
            mode="tel"
            complete="tel"
            max={20}
            onChange={(phone) => change({ phone })}
          />
          {role.value === 'client' ? (
            <Switch
              label="Attendre que ma porte se ferme"
              note="Le chauffeur reste jusqu’à votre confirmation, deux minutes au plus."
              on={m.doorCheck}
              onChange={(doorCheck) => change({ doorCheck })}
            />
          ) : (
            <>
              <Text
                label="Voiture"
                value={m.car.model}
                placeholder="Renault Mégane"
                onChange={(model) => change({ car: { ...m.car, model } })}
              />
              <Text label="Couleur" value={m.car.color} max={24} onChange={(color) => change({ car: { ...m.car, color } })} />
              <Text
                label="Plaque"
                value={m.car.plate}
                max={12}
                onChange={(plate) => change({ car: { ...m.car, plate: plate.toUpperCase() } })}
              />
              <Switch
                label="Voiture électrique"
                on={m.car.electric}
                onChange={(electric) => change({ car: { ...m.car, electric } })}
              />
              <button type="button" class="calme" onClick={() => askWhere('home')}>
                {m.home ? `Je rentre à ${split(m.home.label)[0]}` : 'Indiquer où je rentre le soir'}
              </button>
            </>
          )}
        </>
      )}
      <Choice
        label="Affichage"
        tone={tone}
        value={settings.value.light}
        options={[
          ['auto', 'Selon l’heure'],
          ['jour', 'Jour'],
          ['nuit', 'Nuit'],
        ]}
        onChange={(light) => set({ light })}
      />
      <Switch
        label="Sons"
        note={
          role.value === 'client'
            ? 'Quand votre chauffeur accepte, puis arrive.'
            : 'À chaque demande, et à chaque nouvelle du client.'
        }
        on={settings.value.sound}
        onChange={(sound) => set({ sound })}
      />
      <div class="actions colonne">
        <InstallLine />
        <button type="button" class="calme" onClick={() => show({ name: role.value === 'client' ? 'trips' : 'day' })}>
          {role.value === 'client' ? 'Mes trajets' : 'Ma journée'}
        </button>
        <a class="calme" href="activite.html">
          {role.value === 'client' ? 'Réserver pour un autre jour' : 'Agenda, factures et clientèle'}
        </a>
        <button
          type="button"
          class="calme"
          onClick={() => {
            forgetPlaces();
            say('Vos derniers lieux sont effacés de ce téléphone.');
          }}
        >
          Oublier mes derniers lieux
        </button>
        {kind.value === 'server' && (
          <a class="calme" href="activite.html#/compte">
            Notifications et compte
          </a>
        )}
        <a class="calme" href="activite.html#/confidentialite">
          Confidentialité
        </a>
      </div>
    </Dock>
  );
}
