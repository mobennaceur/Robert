import type { Me } from './protocol.ts';

/**
 * Rythme de localisation, selon la situation. La batterie d'un chauffeur doit tenir une journée :
 * la précision du GPS n'est demandée que lorsqu'une autre personne attend cette position.
 */
export type Cadence = {
  /** Intervalle minimal entre deux envois, en secondes. */
  everyS: number;
  /** Déplacement à partir duquel un envoi vaut la peine, en mètres. */
  moveM: number;
  precise: boolean;
};
const STILL: Cadence = { everyS: 0, moveM: 0, precise: false };

export function cadenceOf(me: Me | null): Cadence {
  if (!me) return STILL;
  if (me.role === 'client') {
    if (me.state === 'ride') {
      // Avant la montée, la position du client sert à se trouver ; à bord, celle du chauffeur suffit tant qu'elle arrive.
      const meeting = me.ride?.state === 'approach' || me.ride?.state === 'arrived';
      if (meeting) return { everyS: 6, moveM: 8, precise: true };
      // Le téléphone du chauffeur se tait : celui du passager donne la position de la voiture, aussi souvent que lui.
      const car = me.ride?.car;
      const alone = me.ride?.state === 'onboard' && (!car || car.by === 'client' || car.ageS > 10);
      return alone ? { everyS: 4, moveM: 25, precise: true } : { everyS: 45, moveM: 200, precise: false };
    }
    return { everyS: 60, moveM: 150, precise: false };
  }
  if (me.state === 'off' || me.state === 'pause') return STILL;
  if (me.state === 'approach' || me.state === 'arrived') return { everyS: 2, moveM: 8, precise: true };
  if (me.state === 'ride') return { everyS: 4, moveM: 25, precise: true };
  return { everyS: 15, moveM: 60, precise: false };
}

/** Faut-il envoyer cette position ? Au repos, un envoi toutes les vingt secondes suffit à rester visible. */
export function worthSending(c: Cadence, sinceS: number, movedM: number): boolean {
  if (!c.everyS) return false;
  if (sinceS < c.everyS) return false;
  return movedM >= c.moveM || sinceS >= Math.max(20, c.everyS);
}
