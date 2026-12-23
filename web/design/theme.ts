import { signal } from '@preact/signals';

export type Theme = 'nuit' | 'jour';
export type ThemeChoice = Theme | 'auto';
const KEY = 'robert.theme';

const read = (): ThemeChoice => {
  try {
    return (localStorage.getItem(KEY) as ThemeChoice) ?? 'nuit';
  } catch {
    return 'nuit';
  }
};
export const themeChoice = signal<ThemeChoice>(read());
const light = matchMedia('(prefers-color-scheme: light)');
export const theme = signal<Theme>('nuit');

function apply() {
  const t = themeChoice.value === 'auto' ? (light.matches ? 'jour' : 'nuit') : themeChoice.value;
  theme.value = t;
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'jour' ? '#F4F4FA' : '#0D1022');
}
apply();
light.addEventListener('change', apply);

export function setTheme(choice: ThemeChoice) {
  themeChoice.value = choice;
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    // Navigation privée : le choix vaut pour cette visite seulement.
  }
  apply();
}
