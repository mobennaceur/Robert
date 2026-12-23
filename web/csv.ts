/**
 * Fichier pour un tableur français : point-virgule entre les colonnes, virgule décimale.
 * Un texte qui commence par = ou + deviendrait une formule à l'ouverture : il est précédé d'une apostrophe, sauf un nombre ou un téléphone.
 */
const cell = (value: unknown) => {
  const text = String(value ?? '');
  const formula = /^[=+\-@\t\r]/.test(text) && !/^[+-]?\d+(,\d+)?$/.test(text);
  return `"${(formula ? `'${text}` : text).replaceAll('"', '""')}"`;
};
export const csv = (rows: unknown[][]) => `\ufeff${rows.map((r) => r.map(cell).join(';')).join('\n')}`;
export const amount = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');
