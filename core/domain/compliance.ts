/** Contrôles de conformité des chauffeurs : pièces exigées avant la première course. */
export const DOCUMENTS = [
  { kind: 'card', label: 'Carte professionnelle VTC', expires: true, number: true },
  { kind: 'registry', label: 'Inscription au registre VTC', expires: true, number: true },
  { kind: 'license', label: 'Permis de conduire', expires: true, number: true },
  { kind: 'liability', label: 'Responsabilité civile professionnelle', expires: true, number: true },
  { kind: 'insurance', label: 'Assurance du véhicule pour le transport payant', expires: true, number: true },
  { kind: 'company', label: 'Extrait Kbis ou avis de situation SIRENE', expires: false, number: true },
  { kind: 'inspection', label: 'Contrôle technique annuel', expires: true, number: false },
] as const;
export type DocumentKind = (typeof DOCUMENTS)[number]['kind'];
export const documentLabel = (kind: string) => DOCUMENTS.find((d) => d.kind === kind)?.label ?? kind;

/** Clé de Luhn, utilisée par les numéros SIREN et SIRET. */
export function luhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let n = Number(digits[digits.length - 1 - i]);
    if (i % 2) n = n * 2 > 9 ? n * 2 - 9 : n * 2;
    sum += n;
  }
  return digits.length > 0 && sum % 10 === 0;
}
export const validSiren = (value: string) => /^\d{9}$/.test(value) && luhn(value);

/** Téléphone français ramené au format international, ou null s'il est invalide. */
export function phone(value: string): string | null {
  const digits = value.replace(/[\s.\-()]/g, '');
  const match = /^(?:0|\+33|0033)([1-9]\d{8})$/.exec(digits);
  if (match) return `+33${match[1]}`;
  return /^\+[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

/** Plaque au format actuel (AA-123-AA) ; les anciens formats sont acceptés tels quels. */
export const plate = (value: string) => {
  const v = value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return /^[A-Z]{2}\d{3}[A-Z]{2}$/.test(v) ? `${v.slice(0, 2)}-${v.slice(2, 5)}-${v.slice(5)}` : v;
};

export type DocumentState = { kind: string; status: string; expiresOn: string | null };

/** Pièces manquantes, refusées ou périmées à une date donnée. Une liste vide autorise la mise en relation. */
export function missing(
  documents: DocumentState[],
  today: string,
): { kind: DocumentKind; why: 'absent' | 'pending' | 'rejected' | 'expired' }[] {
  const out: { kind: DocumentKind; why: 'absent' | 'pending' | 'rejected' | 'expired' }[] = [];
  for (const d of DOCUMENTS) {
    const found = documents.find((x) => x.kind === d.kind);
    if (!found) out.push({ kind: d.kind, why: 'absent' });
    else if (found.status === 'rejected') out.push({ kind: d.kind, why: 'rejected' });
    else if (d.expires && (!found.expiresOn || found.expiresOn < today)) out.push({ kind: d.kind, why: 'expired' });
    else if (found.status !== 'accepted') out.push({ kind: d.kind, why: 'pending' });
  }
  return out;
}

/** Première échéance parmi les pièces acceptées. */
export const nextExpiry = (documents: DocumentState[]) =>
  documents
    .filter((d) => d.status === 'accepted' && d.expiresOn)
    .map((d) => d.expiresOn as string)
    .sort()[0] ?? null;
