import { effect } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { Monogram, NAME } from '../../design/brand.tsx';
import { client, driver, link, meeting, profile, role, say, session, show, theme, toast, view, world } from '../state/app.ts';
import { Face } from '../ui/dock.tsx';
import { initial } from '../ui/words.ts';
import { ClientDock, clientBack } from './client.tsx';
import { DaySheet, DriverDock, ReturnSheet } from './driver.tsx';
import { ProfileSheet } from './profile.tsx';
import { Meeting } from './signal.tsx';
import { Stage } from './stage.tsx';
import { TripsSheet } from './trips.tsx';
import { Pick, Where } from './where.tsx';
import { WorldSheet } from './world.tsx';

effect(() => {
  document.documentElement.dataset.lumiere = theme.value;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme.value === 'nuit' ? '#0B0F24' : '#EBEAF6');
});
// Une nouvelle du monde s'annonce une seule fois.
let told = 0;
effect(() => {
  const notice = session.value?.me.value?.notice;
  if (!notice || notice.id === told) return;
  told = notice.id;
  say(notice.text);
  navigator.vibrate?.(16);
});
// Le signal de rencontre se ferme avec l'étape qui l'a ouvert.
effect(() => {
  const ride = client.value?.ride ?? driver.value?.ride;
  if (ride?.state !== 'arrived') meeting.value = false;
});

function Panel() {
  const v = view.value;
  if (v?.name === 'where') return <Where field={v.field} spot={v.spot} />;
  if (v?.name === 'pick') return <Pick field={v.field} />;
  if (v?.name === 'world') return <WorldSheet />;
  if (v?.name === 'me') return <ProfileSheet />;
  if (v?.name === 'trips') return <TripsSheet />;
  if (v?.name === 'return') return <ReturnSheet />;
  if (v?.name === 'day') return <DaySheet />;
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
      {world.value === 'simulation' && (
        <button type="button" class="monde" onClick={() => show({ name: 'world' })}>
          Simulation
        </button>
      )}
      <button type="button" class="moi" onClick={() => show({ name: 'me' })} aria-label="Mon espace">
        <Face letter={initial(profile.value.name)} tone={role.value === 'client' ? 'chaud' : 'froid'} />
      </button>
    </header>
  );
}

const Offline = () =>
  link.value === 'lost' ? (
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
