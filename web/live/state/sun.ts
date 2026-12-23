/** Hauteur du soleil au-dessus de Paris, à un demi-degré près. Assez pour choisir entre l'affichage de jour et celui de nuit. */
export function sunHeight(date: Date, lat = 48.86, lon = 2.35): number {
  const rad = Math.PI / 180;
  const d = date.getTime() / 86_400_000 - 10_957.5;
  const g = (357.529 + 0.98560028 * d) * rad;
  const l = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const e = 23.439 * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
  const dec = Math.asin(Math.sin(e) * Math.sin(l));
  const hour = (280.46061837 + 360.98564736629 * d + lon) * rad - ra;
  return Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(hour)) / rad;
}
export const isDay = (date: Date) => sunHeight(date) > 0;
