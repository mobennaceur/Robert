/** Limites de fréquence en mémoire, par adresse réseau. Elles suffisent à un seul serveur ; au-delà, les porter dans la base ou le frontal. */
type Bucket = { left: number; at: number };
export type Rule = { count: number; seconds: number };

const RULES: [RegExp, Rule][] = [
  [/^(session\.open|account\.register|me\.password)$/, { count: 10, seconds: 900 }],
  [/^partner\.validate$/, { count: 20, seconds: 600 }],
  [/^public\.book$/, { count: 12, seconds: 3_600 }],
  [/^(rides\.report|incidents\.create)$/, { count: 20, seconds: 3_600 }],
  [/^geo\./, { count: 90, seconds: 60 }],
  [/^quotes\.create$/, { count: 60, seconds: 60 }],
  [/./, { count: 400, seconds: 60 }],
];
export const ruleFor = (operation: string) => RULES.findIndex(([pattern]) => pattern.test(operation));

export class Limits {
  private buckets = new Map<string, Bucket>();
  private now: () => number;
  constructor(now: () => number = Date.now) {
    this.now = now;
  }
  /** Vrai si la demande passe. Le seau se remplit en continu, sans remise à zéro brutale. */
  take(operation: string, who: string): boolean {
    const index = ruleFor(operation);
    const { count, seconds } = RULES[index][1];
    const key = `${index}|${who}`;
    const t = this.now();
    const b = this.buckets.get(key) ?? { left: count, at: t };
    b.left = Math.min(count, b.left + ((t - b.at) / 1000 / seconds) * count);
    b.at = t;
    this.buckets.set(key, b);
    if (b.left < 1) return false;
    b.left -= 1;
    return true;
  }
  /** Oublie les seaux pleins : la mémoire ne grandit pas avec le nombre de visiteurs. */
  sweep() {
    const t = this.now();
    for (const [key, b] of this.buckets) {
      const { count, seconds } = RULES[Number(key.split('|')[0])][1];
      if (b.left + ((t - b.at) / 1000 / seconds) * count >= count) this.buckets.delete(key);
    }
  }
  get size() {
    return this.buckets.size;
  }
}
