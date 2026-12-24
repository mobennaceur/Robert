/* Prépare la page avant le premier affichage : jour ou nuit, pour éviter un éclair blanc, puis taille du texte. Fichier à part : la page interdit les scripts écrits dedans. */
try {
  const choice = localStorage.getItem('robert.theme') || 'nuit';
  document.documentElement.dataset.theme =
    choice === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'jour' : 'nuit') : choice;
  document.documentElement.dataset.espace = localStorage.getItem('robert.space') === 'driver' ? 'chauffeur' : 'client';
  // La carte reprend la lumière de la dernière visite ; l'heure du soleil la corrige ensuite.
  if (document.documentElement.dataset.lumiere)
    document.documentElement.dataset.lumiere = localStorage.getItem('robert.lumiere') || 'nuit';
} catch (_) {
  document.documentElement.dataset.theme = 'nuit';
}

/* Page rouverte par une nouvelle version : l'adresse reprend sa forme habituelle. */
if (location.search === '?neuf') history.replaceState(null, '', location.pathname + location.hash);

/* Un iPhone n'applique pas son réglage de taille aux pages. Sa police système, elle, le suit : 17 points au réglage habituel. */
globalThis.robertTextSize = () => {
  if (!CSS.supports('font', '-apple-system-body') || !matchMedia('(pointer: coarse)').matches) return;
  const root = document.documentElement;
  const probe = document.createElement('div');
  probe.style.font = '-apple-system-body';
  root.append(probe);
  const ratio = Number.parseFloat(getComputedStyle(probe).fontSize) / 17;
  probe.remove();
  root.style.fontSize = ratio > 0 ? `${(16 * Math.min(2, Math.max(0.85, ratio))).toFixed(2)}px` : '';
};
globalThis.robertTextSize();
