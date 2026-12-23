import { NAME } from '../../design/brand.tsx';
import { enterServer, enterSimulation, role, session, stranger } from '../state/app.ts';
import { Act, Dock } from '../ui/dock.tsx';

/** Monde réel inaccessible : la raison est dite, et il reste toujours une action possible. */
export function Gate() {
  const reason = session.value?.reason.value;
  const unknown = stranger.value || /[Rr]econnectez/.test(reason ?? '');
  return (
    <Dock tone={role.value === 'client' ? 'chaud' : 'froid'} lit={0.1} label="Accès">
      <div>
        <h1>{unknown ? 'Connectez-vous pour voir la ville en direct' : `${NAME} ne peut pas vous ouvrir la carte`}</h1>
        <p class="doux">{unknown ? 'Votre compte est le même que dans « Mon activité ».' : reason}</p>
      </div>
      <Act
        tone={role.value === 'client' ? 'chaud' : 'froid'}
        onClick={() => {
          location.href = unknown ? 'activite.html#/connexion' : 'activite.html';
        }}
      >
        {unknown ? 'Me connecter' : 'Ouvrir « Mon activité »'}
      </Act>
      <div class="actions">
        {unknown ? (
          <a class="calme" href={`activite.html#/inscription/${role.value === 'client' ? 'client' : 'chauffeur'}`}>
            Créer un compte
          </a>
        ) : (
          <button type="button" class="calme" onClick={() => enterServer()}>
            Réessayer
          </button>
        )}
        <button type="button" class="calme" onClick={() => enterSimulation()}>
          Voir la simulation
        </button>
      </div>
    </Dock>
  );
}
