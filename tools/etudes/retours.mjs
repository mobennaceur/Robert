/**
 * Étude : combien de chauffeurs faut-il pour qu'un client trouve un retour qui va dans son sens ?
 *   node tools/etudes/retours.mjs
 * Tirage au hasard, avec les hypothèses ci-dessous. Le résultat donne un ordre de grandeur, il ne remplace pas une mesure de terrain.
 */
const H = {
  zoneKm: 11, // rayon étudié autour de Notre-Dame : Paris et la petite couronne
  detour: 1.35, // distance par la route, rapportée au vol d'oiseau
  vitesseParis: 17, // km/h, dans un rayon de 5 km
  vitesseCouronne: 25,
  partOccupee: 0.63, // part du temps de conduite avec un client : 37 % à vide selon l'étude citée dans VISION_ROBERT_V2.md
  trajetMoyenKm: 9, // par la route
  attenteMax: 15, // minutes que le client accepte d'attendre
  detourMax: 10, // minutes ajoutées au retour du chauffeur, hors trajet du client
  partOuverte: 0.6, // part des chauffeurs qui ouvrent leur retour
  // Domicile des chauffeurs, par secteur : direction en degrés, distance en km, poids. Hypothèse à vérifier au recrutement.
  bases: [
    [55, 9, 0.4],
    [135, 9, 0.24],
    [265, 8, 0.1],
    [10, 14, 0.1],
    [170, 13, 0.08],
    [100, 15, 0.04],
    [0, 2, 0.04],
  ],
};
let graine = 20261223;
const alea = () => {
  graine = (graine + 0x6d2b79f5) | 0;
  let t = Math.imul(graine ^ (graine >>> 15), 1 | graine);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const normale = () => Math.sqrt(-2 * Math.log(1 - alea())) * Math.cos(2 * Math.PI * alea());
/** Points d'activité : denses au centre, plus rares vers la couronne. */
const lieu = () => {
  for (;;) {
    const p = [normale() * 4.2, normale() * 3.6];
    if (Math.hypot(...p) < H.zoneKm) return p;
  }
};
const route = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) * H.detour;
const minutes = (a, b) => {
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const v = Math.hypot(...m) < 5 ? H.vitesseParis : H.vitesseCouronne;
  return (route(a, b) / v) * 60;
};
const trajet = () => {
  for (;;) {
    const a = lieu(),
      b = lieu();
    const d = route(a, b);
    if (d > 2 && alea() < Math.exp(-(((d - H.trajetMoyenKm) / 6) ** 2) / 2)) return [a, b];
  }
};
const base = () => {
  let r = alea(),
    i = 0;
  for (; i < H.bases.length - 1; i++) {
    r -= H.bases[i][2];
    if (r <= 0) break;
  }
  const [az, d] = H.bases[i];
  const t = ((90 - az) * Math.PI) / 180;
  return [d * Math.cos(t) + normale() * 2, d * Math.sin(t) + normale() * 2];
};
const vers = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
/** État d'un chauffeur à un instant : en course, son retour partira du point de dépose ; sinon il est déjà sur le retour. */
function chauffeur() {
  const [a, b] = trajet(),
    chez = base();
  if (alea() < H.partOccupee) return { de: b, dans: minutes(a, b) * alea(), chez };
  return { de: vers(b, chez, alea() * 0.8), dans: 0, chez };
}
const azimut = (p) => (90 - (Math.atan2(p[1], p[0]) * 180) / Math.PI + 360) % 360;
const dans = (p, [axe, ouverture]) => Math.abs(((azimut(p) - axe + 540) % 360) - 180) <= ouverture;
/** `axe` limite l'étude aux demandes qui vont dans une direction, avec des chauffeurs qui y habitent. */
function mesure(n, axe = null, tirages = 1500) {
  let trouve = 0,
    choix = 0,
    videTotal = 0,
    attentes = 0;
  for (let i = 0; i < tirages; i++) {
    let t;
    do t = trajet();
    while (axe && !(dans(t[1], axe) && Math.hypot(...t[1]) > 2));
    const [o, d] = t;
    const bons = [];
    for (let k = 0; k < n; k++) {
      if (alea() > H.partOuverte) continue;
      let c;
      do c = chauffeur();
      while (axe && !dans(c.chez, axe));
      const attente = c.dans + minutes(c.de, o);
      if (attente > H.attenteMax) continue;
      // Temps sans client si le chauffeur prend cette demande, moins le temps sans client de son retour seul.
      const vide = minutes(c.de, o) + minutes(d, c.chez) - minutes(c.de, c.chez);
      if (vide <= H.detourMax) bons.push({ attente, vide });
    }
    if (bons.length) {
      trouve++;
      choix += bons.length;
      bons.sort((x, y) => x.attente - y.attente);
      attentes += bons[0].attente;
      videTotal += bons[0].vide;
    }
  }
  const t = Math.max(1, trouve);
  return { part: trouve / tirages, choix: choix / t, attente: attentes / t, vide: videTotal / t };
}
const ligne = (n, r) =>
  console.log(
    `${String(n).padStart(6)} | ${(r.part * 100).toFixed(0).padStart(3)} % | ${r.choix.toFixed(1)} | ${r.attente.toFixed(0)} min | ${r.vide.toFixed(0)} min`,
  );
console.log('Paris et petite couronne, toutes directions');
console.log('chauffeurs actifs | demandes avec un retour | retours au choix | attente du premier | variation du temps à vide');
for (const n of [10, 20, 25, 50, 75, 100, 150, 200, 300]) ligne(n, mesure(n));
console.log("\nUne seule direction : demandes vers l'est, chauffeurs qui y habitent");
for (const n of [10, 15, 20, 30, 40, 50, 60]) ligne(n, mesure(n, [85, 55]));
