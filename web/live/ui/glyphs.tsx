/** Signes des cinq piliers, tracés d'un seul ruban comme le monogramme : départ franc, arrivée ronde. */
const PATHS = {
  ride: 'M5 20V12A5 5 0 0 1 15 12A4 4 0 0 0 19 16V4',
  green: 'M5 20C5 9 10 4 20 4C20 14 15 19 8 17M5 20L13 11',
  safe: 'M5 12V6C8 6 10 5 12 3C14 5 16 6 19 6V12C19 16.5 16 19.5 12 21C9.5 20 7.4 18.6 6.2 16.4',
  score: 'M4 18A9 9 0 1 1 20 18M12 14L16.5 8.5',
  life: 'M4 20V9A5 5 0 0 1 9 4H20M9 20V13H20V20',
  rewards: 'M4 4H15A5 5 0 0 1 15 14H4M10 14L18 21',
} as const;
export type Glyph = keyof typeof PATHS;
export const Sign = ({ name, size = 24 }: { name: Glyph; size?: number }) => (
  <svg class="signe" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);
