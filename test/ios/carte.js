/*
 * La carte vivante s'essaie elle-même sur un iPhone simulé : une course entière côté client, puis une autre côté chauffeur.
 * La ville est celle de la simulation, avec le vrai moteur. Le temps y passe quatorze fois plus vite pendant les trajets seulement.
 */
import { over, see, shell, shot, step, tap, until, wait } from './outils.js';

const panel = (name, ms = 20_000) => until(`le panneau « ${name} »`, () => document.querySelector(`.panneau[aria-label="${name}"]`), ms);
const type = (field, text) => {
  field.value = text;
  field.dispatchEvent(new Event('input', { bubbles: true }));
};
/** Rien ne dépasse de l'écran, en largeur comme sous le bord du bas. */
const fits = () => {
  const extra = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  if (extra > 0) throw new Error(`l’écran déborde de ${extra} px en largeur`);
  // Avec un très grand texte, le panneau défile ; sinon, son bouton principal est toujours sous les yeux.
  const box = document.querySelector('.corps');
  const rolls = box && box.scrollHeight > box.clientHeight + 1;
  for (const b of document.querySelectorAll('.corps .agir'))
    if (!rolls && b.getBoundingClientRect().bottom > innerHeight) throw new Error(`le bouton « ${b.innerText} » sort de l’écran`);
};
/** Le sol de la carte de secours garde la couleur du thème. Il virait au noir quand le système reprenait la mémoire graphique. */
const ground = () => {
  const plan = document.querySelector('.plan');
  if (!plan) return;
  const small = Object.assign(document.createElement('canvas'), { width: 40, height: 80 });
  const ctx = small.getContext('2d');
  ctx.drawImage(plan, 0, 0, 40, 80);
  const dots = ctx.getImageData(0, 0, 40, 80).data;
  let black = 0;
  for (let i = 0; i < dots.length; i += 4) if (dots[i + 3] > 250 && dots[i] + dots[i + 1] + dots[i + 2] < 6) black++;
  if (black > 160) throw new Error(`le sol de la carte est noir en ${black} points sur 3 200`);
};
/** Ouvre un pilier par la barre du bas, attend ses chiffres et le photographie. */
const pillar = async (name, proof, photo) => {
  const tab = await until(`l’onglet ${name}`, () => [...document.querySelectorAll('.rail button')].find((b) => b.innerText.trim() === name));
  tab.click();
  await see(proof, 30_000);
  await wait(900);
  if (photo) await shot(photo);
  fits();
};
/** Images par seconde pendant que la ville bouge. */
const pace = () =>
  new Promise((ok) => {
    let n = 0;
    const began = performance.now();
    const tick = () => {
      n++;
      if (performance.now() - began < 3_000) requestAnimationFrame(tick);
      else ok(Math.round(n / 3));
    };
    requestAnimationFrame(tick);
  });

async function client() {
  await step('la carte s’ouvre sur une ville qui bouge', async () => {
    await panel('Destination', 40_000);
    await see('Où allez-vous', 20_000);
    await until('des retours ouverts', () => /rentre(nt)? à vide/.test(document.querySelector('.phrase')?.innerText ?? ''), 30_000);
    await wait(2_000);
    await shot('40-carte');
    fits();
    return { phrase: document.querySelector('.phrase').innerText.replace(/\s+/g, ' '), images: await pace() };
  });
  await step('une destination donne des prix fermes', async () => {
    await tap('Où allez-vous');
    const field = await until('le champ', () => document.querySelector('.panneau input[aria-label="Arrivée"]'));
    type(field, 'bastille');
    const found = await until('Place de la Bastille', () => [...document.querySelectorAll('.resultats button')].find((b) => b.innerText.includes('Bastille')));
    await shot('41-recherche');
    // Au premier champ touché, un simulateur met plusieurs secondes à charger son clavier : la seconde photo le montre en place.
    await wait(8_000);
    await shot('41b-recherche');
    fits();
    found.click();
    await panel('Propositions');
    await until('des voitures', () => document.querySelector('.offre'));
    await wait(1_500);
    await shot('42-propositions');
    fits();
    return [...document.querySelectorAll('.offre')].map((o) => o.innerText.replace(/\s+/g, ' ').slice(0, 60));
  });
  await step('le chauffeur accepte et approche', async () => {
    // Un chauffeur peut passer : la personne choisit alors une autre voiture.
    const answer = () => document.querySelector('.panneau[aria-label="Votre chauffeur arrive"]') ?? document.querySelector('.panneau[aria-label="Propositions"] .agir');
    for (let i = 0; i < 5; i++) {
      // Sur une machine saturée, la ville tourne au ralenti : les trente secondes laissées au chauffeur en prennent deux ou trois fois plus.
      const next = await until('une réponse', answer, 150_000);
      if (next.matches('.panneau')) break;
      next.click();
      await wait(900);
    }
    await panel('Votre chauffeur arrive', 1_000);
    await wait(2_000);
    await shot('43-approche');
    fits();
  });
  await step('le signal de rencontre s’affiche, puis la course va jusqu’à la porte', async () => {
    await until('le signal', () => document.querySelector('[role=dialog]'), 90_000);
    await wait(1_200);
    await shot('44-signal');
    await tap('Je suis à bord');
    await panel('À bord');
    await wait(1_000);
    await shot('45-a-bord');
    await panel('Arrivée', 200_000);
    await shot('46-porte');
    await tap('Je suis à l’intérieur');
    await panel('Course terminée');
    await shot('47-bilan');
    ground();
    await tap('Terminer');
    await panel('Destination');
  });
  await step('Green, Safe et Rewards gardent la trace de cette course', async () => {
    await pillar('Green', 'CO₂e', '70-green');
    await pillar('Safe', 'Mes proches', '71-safe');
    await pillar('Rewards', 'Missions du mois', '72-rewards');
    await pillar('Trajet', 'Où allez-vous');
  });
}

async function driver() {
  await step('le chauffeur voit la demande, sans la confondre avec la présence', async () => {
    await tap('Simulation');
    await shot('48-simulation');
    await tap('Nadia');
    await see('Me mettre en ligne', 20_000);
    // Avant de travailler : sa conduite, ce que son heure lui laisse, ses émissions.
    await pillar('Score', 'sur 100', '73-score');
    await pillar('Life', 'une fois tout payé', '74-life');
    await pillar('Green', 'CO₂e', '75-green-chauffeur');
    await pillar('Route', 'Me mettre en ligne');
    await tap('Me mettre en ligne');
    await see('connectés', 20_000);
    await see('cherchent');
    await wait(2_500);
    await shot('49-chauffeur');
    fits();
    ground();
  });
  await step('il ouvre son retour et prend une demande', async () => {
    // Une demande peut arriver avant qu'il ait ouvert son retour : il la passe, sans conséquence.
    const pass = [...document.querySelectorAll('button')].find((b) => b.innerText.startsWith('Passer'));
    if (pass) {
      pass.click();
      await wait(600);
    }
    await tap('Je rentre', 40_000);
    await wait(600);
    await shot('50-retour');
    await tap('Ouvrir mon retour');
    // Une demande qui lui est adressée s'ouvre seule ; une demande faite à tous attend sur le panneau, sous « Mila va vers Odéon ».
    const button = (says) => [...document.querySelectorAll('.panneau .agir')].find((b) => says(b.innerText) && b.getAttribute('aria-disabled') !== 'true');
    const next = () => button((t) => t.startsWith('Prendre')) ?? button((t) => t.includes(' va vers '));
    await until('une demande', next, 200_000);
    await shot('51-demande');
    // Une photo prend plusieurs secondes ici : la demande a pu partir chez un confrère. Le chauffeur prend alors la suivante.
    let offer = '';
    await until(
      'une course prise',
      () => {
        const b = next();
        if (b) {
          offer = b.closest('.panneau').innerText.replace(/\s+/g, ' ').slice(0, 140);
          b.click();
        }
        return document.querySelector('.panneau[aria-label="En route vers votre client"], .panneau[aria-label="Client attendu"]');
      },
      200_000,
    );
    await wait(600);
    await shot('52-vers-le-client');
    fits();
    return offer;
  });
}

async function large() {
  await step('la carte suit la taille de texte choisie dans les réglages', async () => {
    await panel(document.querySelector('.panneau[aria-label="Destination"]') ? 'Destination' : 'Activité', 40_000).catch(() => undefined);
    await wait(3_000);
    await shot('60-grand-texte');
    fits();
    const size = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    if (size < 20) throw new Error(`taille lue : ${size} px`);
    return { taille: `${size} px au lieu de 16` };
  });
}

if (shell) {
  const again = localStorage.getItem('robert.essai-carte') === '1';
  localStorage.setItem('robert.essai-carte', '1');
  if (!again) {
    // Les trajets passent vite, les décisions gardent leur rythme.
    localStorage.setItem('robert.reglages', JSON.stringify({ role: 'client', pace: 14, display: 'network', light: 'nuit' }));
    if (sessionStorage.getItem('robert.pret') !== '1') {
      sessionStorage.setItem('robert.pret', '1');
      localStorage.removeItem('robert.essai-carte');
      location.reload();
      await new Promise(() => undefined);
    }
    await client();
    await driver();
  } else await large();
  await over();
  await wait(1_500);
  // « Mon activité » s'essaie ensuite, dans la même application.
  location.href = 'activite.html';
}
