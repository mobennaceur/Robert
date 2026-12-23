import { useState } from 'preact/hooks';
import { Monogram, Wordmark } from '../../design/brand.tsx';
import { Icon } from '../../design/icons.tsx';
import { Button, Link, run, toast } from '../../design/ui.tsx';
import { enter, known, mode } from '../../platform/session.ts';
import { InstallRow } from './install.tsx';
import { Restore } from './restore.tsx';
import { Portrait } from './screen.tsx';

const Turn = ({ warm }: { warm: boolean }) => (
  <svg class="tours" viewBox="0 0 34 34" fill="none" stroke-width="7" aria-hidden="true">
    <path d="M4 34V17A13 13 0 0 1 17 4H34" stroke={warm ? 'var(--ruban-chaud-2)' : 'var(--ruban-eteint)'} />
    <path d="M18 34V22A4 4 0 0 1 22 18H34" stroke={warm ? 'var(--ruban-eteint)' : 'var(--ruban-froid-3)'} />
  </svg>
);

export function Welcome() {
  const people = known.value;
  const [progress, setProgress] = useState<number | null>(null);
  const discover = async () => {
    setProgress(0);
    try {
      const { prepareDemo } = await import('./bench-actions.ts');
      const roles = await prepareDemo((done, total) => setProgress(done / total));
      await enter(roles[0].id, 'client', { to: 'trajets' });
      toast('Tout est fictif ici. Touchez « Essai » en haut de l’écran pour changer de rôle.');
    } finally {
      setProgress(null);
    }
  };
  return (
    <main class="accueil">
      <div class="rang entre">
        <Wordmark height={24} />
        <Link href="./" icon="pin">
          La carte
        </Link>
      </div>
      <div class="affiche" aria-hidden="true">
        <Monogram size={480} />
      </div>
      <h1 class="t1">Votre chauffeur, et ceux en qui il a confiance.</h1>
      <div class="portes">
        <InstallRow text="À faire avant de créer un compte" />
        {people.length > 0 ? (
          <>
            {people.map((p) => (
              <button
                key={p.id}
                type="button"
                class="porte"
                onClick={() =>
                  run(async () => {
                    const driver = p.roles.includes('driver');
                    await enter(p.id, driver ? 'driver' : 'client', { to: '' });
                  })
                }
              >
                <Portrait name={p.name} warm={!p.roles.includes('driver')} small />
                <span class="plein">
                  <span class="fort">{p.name}</span>
                  <span class="petit doux" style={{ display: 'block' }}>
                    {p.roles.includes('driver') ? 'Espace chauffeur' : p.company ? 'Espace entreprise' : 'Espace client'}
                    {p.fictional && ', fictif'}
                  </span>
                </span>
                <Icon name="next" size={18} />
              </button>
            ))}
            <div class="rang entre">
              <Link href="#/inscription/client" icon="plus">
                Autre client
              </Link>
              <Link href="#/inscription/chauffeur" icon="plus">
                Autre chauffeur
              </Link>
            </div>
          </>
        ) : (
          <>
            <a class="porte" href="#/inscription/client">
              <Turn warm />
              <span class="plein">
                <span class="fort">Je voyage</span>
                <span class="petit doux" style={{ display: 'block' }}>
                  Réserver un trajet à l’avance
                </span>
              </span>
              <Icon name="next" size={18} />
            </a>
            <a class="porte" href="#/inscription/chauffeur">
              <Turn warm={false} />
              <span class="plein">
                <span class="fort">Je conduis</span>
                <span class="petit doux" style={{ display: 'block' }}>
                  Recevoir et organiser ses courses
                </span>
              </span>
              <Icon name="next" size={18} />
            </a>
            {mode.value === 'remote' ? (
              <Button kind="calme" href="#/connexion">
                J’ai déjà un compte
              </Button>
            ) : (
              <>
                <Button kind="calme" icon="flask" onClick={discover} disabled={progress !== null}>
                  {progress === null ? 'Essai avec données fictives' : `Préparation, ${Math.round(progress * 100)} %`}
                </Button>
                <Restore first />
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}
