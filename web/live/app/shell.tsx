import { effect } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { Monogram, NAME } from '../../design/brand.tsx';
import { pocket } from '../../platform/storage.ts';
import {
  client,
  driver,
  kind,
  link,
  meeting,
  pending,
  profile,
  role,
  room,
  say,
  session,
  show,
  stranger,
  theme,
  toast,
  view,
} from '../state/app.ts';
import { chime } from '../ui/chime.ts';
import { Face } from '../ui/dock.tsx';
import { initial } from '../ui/words.ts';
import { ClientDock, clientBack } from './client.tsx';
import { DaySheet, DriverDock, ReturnSheet } from './driver.tsx';
import { Gate } from './gate.tsx';
import { InstallSheet } from './install.tsx';
import { ProfileSheet } from './profile.tsx';
import { Join, RoomSheet } from './room.tsx';
import { Meeting } from './signal.tsx';
import { Stage } from './stage.tsx';
import { TripsSheet } from './trips.tsx';
import { Pick, Where } from './where.tsx';
import { WorldSheet } from './world.tsx';

effect(() => {
  document.documentElement.dataset.lumiere = theme.value;
  pocket.set('lumiere', theme.value);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme.value === 'nuit' ? '#0B0F24' : '#EBEAF6');
});
// Une nouvelle du monde s'annonce une seule fois.
let told = 0;
effect(() => {
  const notice = session.value?.me.value?.notice;
  if (!notice || notice.id === told) return;
  told = notice.id;
  say(notice.text);
  chime('nouvelle');
  navigator.vibrate?.(16);
});
// Une demande qui arrive s'entend : le chauffeur n'a que trente secondes, et les yeux sur la route.
let asked = new Set<string>();
effect(() => {
  const list = driver.value?.requests ?? [];
  const fresh = list.some((r) => !asked.has(r.id));
  asked = new Set(list.map((r) => r.id));
  if (fresh) chime('demande');
});
// Le signal de rencontre se ferme avec l'étape qui l'a ouvert.
effect(() => {
  const ride = client.value?.ride ?? driver.value?.ride;
  if (ride?.state !== 'arrived') meeting.value = false;
});

function Panel() {
  const v = view.value;
  if (v?.name === 'where') return <Where key={v.field} field={v.field} spot={v.spot} />;
  if (v?.name === 'pick') return <Pick field={v.field} />;
  if (v?.name === 'world') return <WorldSheet />;
  if (v?.name === 'me') return <ProfileSheet />;
  if (v?.name === 'trips') return <TripsSheet />;
  if (v?.name === 'return') return <ReturnSheet />;
  if (v?.name === 'day') return <DaySheet />;
  if (v?.name === 'room') return <RoomSheet />;
  if (v?.name === 'install') return <InstallSheet />;
  if (pending.value) return <Join to={pending.value} />;
  if (stranger.value || link.value === 'closed') return <Gate />;
  return role.value === 'client' ? <ClientDock /> : <DriverDock />;
}

function Top() {
  const v = view.value;
  const back = v ? () => show(null) : role.value === 'client' ? clientBack() : null;
  return (
    <header class="haut">
      {back ? (
        <button type="button" class="retour" onClick={back} aria-label="Retour">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5L8 12L15 19" />
          </svg>
        </button>
      ) : (
        <span class="marque">
          <Monogram size={40} title={NAME} />
        </span>
      )}
      {kind.value === 'simulation' && (
        <button type="button" class="monde" onClick={() => show({ name: 'world' })}>
          Simulation
        </button>
      )}
      {kind.value === 'room' && (
        <button type="button" class="monde essai" onClick={() => show({ name: 'room' })}>
          {!room.value
            ? 'Essai à plusieurs'
            : room.value.guests.value
              ? `Essai à ${room.value.guests.value + 1}`
              : 'Salon ouvert'}
        </button>
      )}
      <button type="button" class="moi" onClick={() => show({ name: 'me' })} aria-label="Mon espace">
        <Face letter={initial(profile.value.name)} tone={role.value === 'client' ? 'chaud' : 'froid'} />
      </button>
    </header>
  );
}

const Offline = () =>
  link.value === 'lost' && !pending.value ? (
    <p class="coupure" role="status">
      Connexion perdue. {session.value?.me.value?.ride ? 'Votre course continue ; ' : ''}reprise automatique…
    </p>
  ) : null;

export function Shell() {
  useEffect(() => {
    const again = () => document.visibilityState === 'visible' && session.value?.hurry();
    document.addEventListener('visibilitychange', again);
    addEventListener('online', again);
    return () => {
      document.removeEventListener('visibilitychange', again);
      removeEventListener('online', again);
    };
  }, []);
  const t = toast.value;
  return (
    <>
      <Stage />
      <Panel />
      <Top />
      <Offline />
      {t && (
        <p class="annonce" role="status" key={t.id}>
          {t.text}
        </p>
      )}
      <Meeting />
    </>
  );
}
