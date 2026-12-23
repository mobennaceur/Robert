/* Choisit le jour ou la nuit avant le premier affichage, pour éviter un éclair blanc. Fichier à part : la page interdit les scripts écrits dedans. */
try {
  const choice = localStorage.getItem('robert.theme') || 'nuit';
  document.documentElement.dataset.theme =
    choice === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'jour' : 'nuit') : choice;
  document.documentElement.dataset.espace = localStorage.getItem('robert.space') === 'driver' ? 'chauffeur' : 'client';
} catch (_) {
  document.documentElement.dataset.theme = 'nuit';
}
