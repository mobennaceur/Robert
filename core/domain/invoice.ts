import { PARAMS } from './params.ts';

export type InvoiceLine = { label: string; amount: number };
export type Totals = { ht: number; vat: number; ttc: number; vatRate: number; mention: string | null };

/** Totaux d'une facture de transport. En franchise, la mention légale remplace la TVA. */
export function totals(lines: InvoiceLine[], vatRegime: 'normal' | 'exempt'): Totals {
  const ttc = lines.reduce((sum, l) => sum + l.amount, 0);
  if (vatRegime === 'exempt') return { ht: ttc, vat: 0, ttc, vatRate: 0, mention: 'TVA non applicable, article 293 B du CGI' };
  const vatRate = PARAMS.fees.transportVat;
  const ht = Math.round(ttc / (1 + vatRate));
  return { ht, vat: ttc - ht, ttc, vatRate, mention: null };
}

/** Numérotation continue par chauffeur et par année, sans rupture. */
export const invoiceNumber = (year: number, seq: number) => `F${year}-${String(seq).padStart(4, '0')}`;
