/** Mouvement continu entre deux nouvelles : une position reçue toutes les une à trois secondes se voit comme un déplacement, pas comme un saut. */
type Item = { from: number[]; to: number[]; start: number; ms: number; seen: number };

export class Glide {
  private items = new Map<string, Item>();
  /** Au-delà de cet écart, la chose a changé de place : elle y va d'un coup. */
  private jump: number;
  constructor(jump: number) {
    this.jump = jump;
  }
  push(id: string, to: number[], t = performance.now()) {
    const old = this.items.get(id);
    if (!old) {
      this.items.set(id, { from: to, to, start: t, ms: 1, seen: t });
      return;
    }
    old.seen = t;
    if (to.every((v, i) => v === old.to[i])) return;
    const from = this.read(old, t);
    const far = to.some((v, i) => Math.abs(v - from[i]) > this.jump);
    // La durée suit le rythme réel des nouvelles, sans rattraper une longue coupure au ralenti.
    const ms = Math.min(3600, Math.max(300, t - old.start));
    this.items.set(id, { from: far ? to : from, to, start: t, ms, seen: t });
  }
  private read(i: Item, t: number): number[] {
    const k = Math.min(1, (t - i.start) / i.ms);
    return i.to.map((v, n) => i.from[n] + (v - i.from[n]) * k);
  }
  at(id: string, t = performance.now()): number[] | null {
    const i = this.items.get(id);
    return i ? this.read(i, t) : null;
  }
  /** Oublie ce qui n'est plus annoncé. */
  keep(ids: Set<string>) {
    for (const id of this.items.keys()) if (!ids.has(id)) this.items.delete(id);
  }
}
