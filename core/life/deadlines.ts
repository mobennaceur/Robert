import { DOCUMENTS, type DocumentState } from '../domain/compliance.ts';
import { addDays, addMonths } from '../domain/time.ts';

/** Échéances d'un chauffeur : pièces, entretien et déclarations, dans un seul calendrier. */
export type Upkeep = {
  id: string;
  label: string;
  everyKm: number | null;
  everyMonths: number | null;
  lastKm: number | null;
  lastOn: string | null;
};
export type Deadline = {
  id: string;
  kind: 'document' | 'upkeep' | 'tax';
  label: string;
  on: string | null;
  inDays: number | null;
  inKm: number | null;
  level: 'late' | 'soon' | 'later' | 'unknown';
  /** Dernier passage d'un entretien : une fois refait, l'échéance suivante est une autre échéance. */
  since?: string;
};

/** Entretien courant proposé au départ. Les intervalles se règlent sur le carnet du constructeur. */
export const USUAL: Record<'electric' | 'other', Omit<Upkeep, 'id' | 'lastKm' | 'lastOn'>[]> = {
  electric: [
    { label: 'Révision', everyKm: 30_000, everyMonths: 24 },
    { label: 'Pneus', everyKm: 35_000, everyMonths: null },
    { label: 'Filtre d’habitacle', everyKm: 20_000, everyMonths: 12 },
    { label: 'Liquide de frein', everyKm: null, everyMonths: 24 },
  ],
  other: [
    { label: 'Révision et vidange', everyKm: 20_000, everyMonths: 12 },
    { label: 'Pneus', everyKm: 40_000, everyMonths: null },
    { label: 'Plaquettes de frein', everyKm: 40_000, everyMonths: null },
    { label: 'Liquide de frein', everyKm: null, everyMonths: 24 },
  ],
};

const between = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
const levelOf = (inDays: number | null, inKm: number | null): Deadline['level'] => {
  if (inDays === null && inKm === null) return 'unknown';
  if ((inDays !== null && inDays < 0) || (inKm !== null && inKm < 0)) return 'late';
  return (inDays !== null && inDays <= 30) || (inKm !== null && inKm <= 1_500) ? 'soon' : 'later';
};

/** Déclarations trimestrielles d'un micro-entrepreneur : fin avril, juillet, octobre et janvier. Puis la cotisation foncière, le 15 décembre. */
export function taxDates(today: string, micro: boolean): { label: string; on: string }[] {
  const year = Number(today.slice(0, 4));
  const out: { label: string; on: string }[] = [];
  for (const y of [year, year + 1]) {
    out.push({ label: 'Cotisation foncière des entreprises', on: `${y}-12-15` });
    if (micro)
      for (const d of ['01-31', '04-30', '07-31', '10-31'])
        out.push({ label: 'Déclaration de chiffre d’affaires, Urssaf', on: `${y}-${d}` });
  }
  const seen = new Set<string>();
  return out
    .filter((d) => d.on >= today)
    .sort((a, b) => a.on.localeCompare(b.on))
    .filter((d) => !seen.has(d.label) && seen.add(d.label));
}

export function deadlines(input: {
  today: string;
  documents: DocumentState[];
  upkeep: Upkeep[];
  odometer: number | null;
  /** Kilomètres par jour constatés, pour dater un entretien compté en kilomètres. */
  kmPerDay: number;
  micro: boolean;
}): Deadline[] {
  const { today, odometer, kmPerDay } = input;
  const out: Deadline[] = [];
  for (const d of DOCUMENTS) {
    if (!d.expires) continue;
    const found = input.documents.find((x) => x.kind === d.kind);
    const inDays = found?.expiresOn ? between(today, found.expiresOn) : null;
    out.push({
      id: d.kind,
      kind: 'document',
      label: d.label,
      on: found?.expiresOn ?? null,
      inDays,
      inKm: null,
      level: levelOf(inDays, null),
    });
  }
  for (const u of input.upkeep) {
    const byDate = u.everyMonths && u.lastOn ? addMonths(`${u.lastOn}T12:00:00Z`, u.everyMonths).slice(0, 10) : null;
    const inKm = u.everyKm && u.lastKm !== null && odometer !== null ? u.lastKm + u.everyKm - odometer : null;
    // Le premier des deux termes l'emporte : la date, ou le jour où le compteur l'atteindra au rythme actuel.
    const byKm = inKm !== null && kmPerDay > 1 ? addDays(today, Math.max(-1, Math.round(inKm / kmPerDay))) : null;
    const on = [byDate, byKm].filter((x): x is string => !!x).sort()[0] ?? null;
    const inDays = on ? between(today, on) : null;
    out.push({
      id: u.id,
      kind: 'upkeep',
      label: u.label,
      on,
      inDays,
      inKm,
      level: levelOf(inDays, inKm),
      since: `${u.lastOn ?? ''}/${u.lastKm ?? ''}`,
    });
  }
  for (const t of taxDates(today, input.micro)) {
    const inDays = between(today, t.on);
    out.push({ id: t.on + t.label, kind: 'tax', label: t.label, on: t.on, inDays, inKm: null, level: levelOf(inDays, null) });
  }
  const order = { late: 0, soon: 1, unknown: 2, later: 3 };
  return out.sort((a, b) => order[a.level] - order[b.level] || (a.inDays ?? 9999) - (b.inDays ?? 9999));
}
