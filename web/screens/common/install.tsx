import { useState } from 'preact/hooks';
import { NAME } from '../../design/brand.tsx';
import { Icon } from '../../design/icons.tsx';
import { Row, Sheet } from '../../design/ui.tsx';
import { install, installable, installed, isApple } from '../../platform/native.ts';

/** Depuis Safari 26, le bouton de partage est rangé derrière les trois points placés à côté de l'adresse. */
const behindDots = () => Number(/Version\/(\d+)/.exec(navigator.userAgent)?.[1] ?? 0) >= 26;

/** Installation sur l'écran d'accueil. Les mots entre guillemets sont ceux qu'affiche un iPhone en français. */
export function InstallRow({ text }: { text?: string }) {
  const [open, setOpen] = useState(false);
  if (installed() || !(isApple() || installable.value)) return null;
  return (
    <>
      <Row
        icon="install"
        title={`Installer ${NAME}`}
        text={text ?? 'Une icône sur l’écran d’accueil, sans passer par l’App Store'}
        onClick={isApple() ? () => setOpen(true) : install}
      />
      <Sheet open={open} onClose={() => setOpen(false)} title={`Installer ${NAME}`}>
        <ol class="etapes">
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
            Faites défiler la liste, choisissez <b>« Sur l’écran d’accueil »</b>, puis <b>« Ajouter »</b>.
          </li>
          <li>Ouvrez {NAME} depuis sa nouvelle icône et créez votre compte là.</li>
        </ol>
        <p class="petit doux rang haut" style={{ marginTop: 20, gap: 10 }}>
          <Icon name="info" size={20} />
          <span class="plein">
            Safari et l’application installée ne partagent pas leurs données. Un compte créé ici resterait dans Safari.
          </span>
        </p>
      </Sheet>
    </>
  );
}
