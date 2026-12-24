/*
 * Les machines Apple de GitHub n'ont qu'une puce graphique virtuelle : le premier dessin accéléré y ferme la page. L'essai le coupe,
 * comme sur un téléphone qui en serait privé, et le tracé de secours doit prendre la place de la carte. Le vrai fond de carte est
 * contrôlé dans WebKit sous Linux, par test/live/carte.py.
 */
const { getContext } = HTMLCanvasElement.prototype;
HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
  return kind.startsWith('webgl') ? null : getContext.call(this, kind, ...rest);
};
