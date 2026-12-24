import { NAME } from '../../design/brand.tsx';
import { install, installable, installed, isApple } from '../../platform/native.ts';
import { show } from '../state/app.ts';
import { Dock } from '../ui/dock.tsx';
import { Head } from '../ui/parts.tsx';

/** Depuis Safari 26, le bouton de partage est rangé derrière les trois points placés à côté de l'adresse. */
const behindDots = () => Number(/Version\/(\d+)/.exec(navigator.userAgent)?.[1] ?? 0) >= 26;

/** Proposée dans un navigateur seulement : une fois l'application installée, la ligne disparaît. */
export const InstallLine = () =>
  installed() || !(isApple() || installable.value) ? null : (
    <button type="button" class="calme" onClick={() => (isApple() ? show({ name: 'install' }) : install())}>
      Installer sur l’écran d’accueil
    </button>
  );

/** Les mots entre guillemets sont ceux qu'affiche un iPhone en français. */
export const InstallSheet = () => (
  <Dock tone="froid" lit={0.3} label={`Installer ${NAME}`} tall>
    <Head title={`Installer ${NAME}`} onClose={() => show({ name: 'me' })} />
    <ol class="pas">
      <li>
        {behindDots() ? (
          <>
            Touchez les trois points à côté de l’adresse, puis <b>« Partager »</b>.
          </>
        ) : (
          <>
            Touchez le bouton <b>« Partager »</b> de Safari, le carré avec une flèche vers le haut.
          </>
        )}
      </li>
      <li>
        Faites défiler la liste et choisissez <b>« Sur l’écran d’accueil »</b>.
      </li>
      <li>
        Touchez <b>« Ajouter »</b>, puis ouvrez {NAME} depuis sa nouvelle icône.
      </li>
    </ol>
    <p class="doux">Installée, l’application occupe tout l’écran et garde celui-ci allumé pendant une course.</p>
  </Dock>
);
