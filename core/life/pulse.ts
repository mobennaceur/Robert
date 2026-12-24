import { distanceM, type Point } from '../domain/geo.ts';
import { cellCenter, cellOf } from '../live/grid.ts';

/**
 * Pouls de la ville : recherches et demandes de la dernière heure, comptées par alvéole de 500 mètres.
 * Ni identifiant ni adresse : seulement des nombres, oubliés au bout d'une heure.
 */
const STEP_MS = 300_000;
const KEEP = 12;
type Slot = { t: number; looks: number; asks: number };

export class Pulse {
  private cells = new Map<string, Slot[]>();

  note(at: Point, what: 'looks' | 'asks', now: number): void {
    const id = cellOf(at);
    const t = Math.floor(now / STEP_MS);
    const list = this.cells.get(id) ?? [];
    let slot = list[list.length - 1];
    if (slot?.t !== t) {
      slot = { t, looks: 0, asks: 0 };
      list.push(slot);
      while (list.length > KEEP || (list.length && list[0].t <= t - KEEP)) list.shift();
      this.cells.set(id, list);
    }
    slot[what]++;
  }

  /** Alvéoles actives à moins de `radiusM`, avec leur activité des trente dernières minutes. */
  around(at: Point, radiusM: number, now: number, minutes = 30): { cell: string; at: Point; looks: number; asks: number }[] {
    const from = Math.floor(now / STEP_MS) - Math.ceil((minutes * 60_000) / STEP_MS);
    const out: { cell: string; at: Point; looks: number; asks: number }[] = [];
    for (const [cell, slots] of this.cells) {
      const center = cellCenter(cell);
      if (distanceM(center, at) > radiusM) continue;
      let looks = 0;
      let asks = 0;
      for (const s of slots)
        if (s.t > from) {
          looks += s.looks;
          asks += s.asks;
        }
      if (looks || asks) out.push({ cell, at: center, looks, asks });
    }
    return out;
  }
  sweep(now: number): void {
    const oldest = Math.floor(now / STEP_MS) - KEEP;
    for (const [id, slots] of this.cells) if (!slots.length || slots[slots.length - 1].t <= oldest) this.cells.delete(id);
  }
}
