/**
 * Rythme de dessin que ce téléphone peut tenir.
 * Sur un téléphone lent, chaud ou privé de carte graphique, chaque image coûte cher : une carte qui dessinerait sans relâche
 * ferait attendre le texte et les boutons derrière elle. Quand le prix d'un dessin monte, elle prend donc un temps de repos.
 */
export class Pace {
  private last = Number.NEGATIVE_INFINITY;
  private cost = 0;
  /** Vrai entre un dessin et l'image suivante : c'est ce délai qui dit combien le dessin a coûté. */
  private open = false;

  /** À appeler à chaque image offerte par le téléphone. `floor` : délai voulu entre deux dessins, en millisecondes. */
  ready(now: number, floor = 0) {
    const gap = now - this.last;
    if (this.open) {
      this.open = false;
      // Au-delà d'une seconde, l'application était en arrière-plan : ce n'est pas le prix d'un dessin.
      if (gap < 1000) this.cost += (gap - this.cost) * 0.3;
    }
    return gap > Math.max(floor, this.rest);
  }
  done(now: number) {
    this.last = now;
    this.open = true;
  }
  /** Sous 40 ms, le téléphone suit. Au-delà, dessiner n'occupe plus que deux cinquièmes du temps environ. */
  private get rest() {
    return this.cost < 40 ? 0 : Math.min(400, this.cost * 2.5);
  }
}
