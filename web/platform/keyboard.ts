/**
 * Hauteur cachée par le clavier du téléphone. Safari ne redimensionne pas la page quand il s'ouvre : sans cette mesure,
 * une feuille posée en bas de l'écran reste derrière lui.
 */
const root = document.documentElement;
const view = globalThis.visualViewport;
/** En dessous, c'est la barre du navigateur qui bouge. */
const LEAST = 120;

function measure() {
  if (!view) return;
  const hidden = root.clientHeight - view.height - view.offsetTop;
  const open = view.scale < 1.05 && hidden > LEAST;
  root.style.setProperty('--clavier', open ? `${Math.round(hidden)}px` : '0px');
  if (open === root.hasAttribute('data-clavier')) return;
  root.toggleAttribute('data-clavier', open);
  // La feuille vient de changer de hauteur : le champ en cours de saisie doit rester visible.
  if (open)
    requestAnimationFrame(
      () => document.activeElement?.closest('dialog') && document.activeElement.scrollIntoView({ block: 'nearest' }),
    );
}
view?.addEventListener('resize', measure);
view?.addEventListener('scroll', measure);
