/**
 * Un iPhone n'ouvre son clavier que pendant le geste de la personne, alors que l'écran de recherche n'apparaît qu'un instant après.
 * Un champ invisible reçoit donc le clavier pendant l'appui, puis le passe au vrai champ : un appui suffit au lieu de deux.
 */
let bait: HTMLInputElement | null = null;
export function holdKeyboard() {
  if (!matchMedia('(pointer: coarse)').matches) return;
  if (!bait) {
    bait = document.createElement('input');
    bait.className = 'relais-clavier';
    bait.tabIndex = -1;
    bait.setAttribute('aria-hidden', 'true');
  }
  const held = bait;
  document.body.append(held);
  held.focus({ preventScroll: true });
  setTimeout(() => held.remove(), 600);
}
