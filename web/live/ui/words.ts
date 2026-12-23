/** Mise en mots : montants, heures, durées. */
const nb = '\u202f';
export function euros(cents: number): string {
  const v = Math.round(cents) / 100;
  const text = Number.isInteger(v) ? String(v) : v.toFixed(2).replace('.', ',');
  return `${text.replace(/\B(?=(\d{3})+(?!\d))/g, nb)}\u00a0€`;
}
/** Sans centimes : pour un gain ou un revenu horaire, l'euro suffit. */
export const round = (cents: number) => `${Math.round(cents / 100)}\u00a0€`;
export const clock = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
export const minutes = (n: number) => (n <= 1 ? '1 minute' : `${n} minutes`);
export const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
export const lasting = (seconds: number) => {
  const m = Math.round(seconds / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
};
export const kilometers = (m: number) => `${(m / 1000).toFixed(m < 9950 ? 1 : 0).replace('.', ',')}\u00a0km`;
export const initial = (name: string) => (name.trim()[0] ?? '?').toUpperCase();
/** « de Nadia », « d'Inès » : l'élision suit la première lettre. */
export const of = (name: string) => (/^[aeiouyhâàéèêëîïôûü]/i.test(name) ? `d’${name}` : `de ${name}`);
export const car = (c: { model: string; color: string; electric: boolean }) =>
  `${c.model} ${c.electric ? 'électrique ' : ''}${c.color}`.trim();
