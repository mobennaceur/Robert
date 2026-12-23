/*
 * L'application s'essaie elle-même sur un iPhone simulé, installée puis dans Safari. test/ios/run.mjs ajoute ce fichier à une copie d'essai,
 * jamais à l'application livrée. Les captures et les résultats partent vers un petit serveur du Mac, qui répond quand la photo est prise.
 */
(() => {
  const HOST = 'http://localhost:9099';
  const shell = document.documentElement.dataset.app === 'ios';
  let count = 0;
  const trouble = [];
  addEventListener('securitypolicyviolation', (e) => trouble.push(`politique de sécurité : ${e.violatedDirective} ${e.blockedURI}`));
  addEventListener('error', (e) => trouble.push(`erreur : ${e.message}`));
  addEventListener('unhandledrejection', (e) => trouble.push(`promesse : ${e.reason?.message ?? e.reason}`));

  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const seen = (e) => !!e && e.getClientRects().length > 0;
  /** Ce que la personne aurait sous les yeux : message bref, feuille ouverte, écran. */
  const words = () =>
    [...document.querySelectorAll('.messages'), ...document.querySelectorAll('dialog[open]'), document.querySelector('main')]
      .map((e) => e?.innerText.replace(/\s+/g, ' ').trim().slice(0, 160))
      .filter(Boolean)
      .join(' | ');
  const until = async (what, find, ms = 15_000) => {
    const end = Date.now() + ms;
    for (;;) {
      const v = find();
      if (v) return v;
      if (Date.now() > end) throw new Error(`attendu en vain : ${what}. Écran : ${words()}`);
      await wait(80);
    }
  };
  const scope = () => [...document.querySelectorAll('dialog[open]')].at(-1) ?? document;
  const target = (name) => [...scope().querySelectorAll('button, a, [role=button]')].filter(seen).find((b) => !b.disabled && `${b.getAttribute('aria-label') ?? ''} ${b.innerText}`.replace(/\s+/g, ' ').toLowerCase().includes(name.toLowerCase()));
  const tap = async (name, ms) => {
    const b = await until(`le bouton « ${name} »`, () => target(name), ms);
    b.scrollIntoView({ block: 'center' });
    b.click();
    await wait(350);
  };
  const see = (text, ms) => until(`« ${text} »`, () => document.body.innerText.replace(/[\s\u00a0\u202f]+/g, ' ').toLowerCase().includes(text.toLowerCase()), ms);
  const go = async (hash) => {
    location.hash = `#/${hash}`;
    await wait(500);
  };
  /** Une feuille ne coupe son contenu que si elle occupe déjà toute la hauteur permise. */
  const whole = () => {
    const d = [...document.querySelectorAll('dialog[open]')].at(-1);
    const c = d?.querySelector('.contenu');
    const hidden = c ? c.scrollHeight - c.clientHeight : 0;
    if (hidden > 1 && d.getBoundingClientRect().top > 100) throw new Error(`la feuille « ${d.getAttribute('aria-label')} » cache ${hidden} px de son contenu`);
  };
  const shot = async (name) => {
    // Un simulateur sans carte graphique affiche avec retard : la photo attend deux images, puis une seconde et demie.
    await Promise.race([new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))), wait(5_000)]);
    await wait(1_500);
    await fetch(`${HOST}/capture?nom=${encodeURIComponent(name)}`, { method: 'POST' });
    if (!name.startsWith('echec')) whole();
  };
  const tell = (result) => {
    count++;
    return fetch(`${HOST}/etape`, { method: 'POST', body: JSON.stringify(result) });
  };
  const step = async (what, work) => {
    const began = performance.now();
    trouble.length = 0;
    // Une étape manquée ne doit pas gêner la suivante.
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    try {
      const value = (await work()) ?? null;
      await tell({ what, ok: !trouble.length, value: trouble.length ? trouble.join(' ; ') : value, ms: Math.round(performance.now() - began) });
    } catch (error) {
      await tell({ what, ok: false, value: [error.message, ...trouble].join(' ; '), ms: Math.round(performance.now() - began) });
      await shot(`echec-${shell ? '' : 'safari-'}${count}`).catch(() => undefined);
    }
  };
  const role = async (name) => {
    await go('essai');
    const line = await until(name, () => [...document.querySelectorAll('button.ligne')].find((b) => b.innerText.includes(name)));
    line.click();
    await wait(600);
  };

  /**
   * Les machines Apple de GitHub n'ont qu'une puce graphique virtuelle : le premier dessin accéléré y ferme la page. L'essai le coupe,
   * comme sur un téléphone qui en serait privé, et le tracé de secours doit prendre la place de la carte. Le vrai fond de carte est
   * contrôlé dans WebKit sous Linux, par test/live/carte.py.
   */
  const { getContext } = HTMLCanvasElement.prototype;
  HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
    return kind.startsWith('webgl') ? null : getContext.call(this, kind, ...rest);
  };
  const seeRoute = async () => {
    await until('le tracé du trajet', () => document.querySelector('.fond-de-carte')?.hidden && document.querySelector('.schema path'), 20_000);
    return 'tracé de secours, dessin accéléré coupé pour l’essai';
  };

  async function first() {
    await step('l’application s’ouvre avec ses polices', async () => {
      await see('Je voyage', 30_000);
      await document.fonts.ready;
      const fonts = [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')))];
      if (fonts.length < 2) throw new Error(`polices chargées : ${fonts}`);
      const probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';
      document.body.append(probe);
      const { paddingTop, paddingBottom } = getComputedStyle(probe);
      probe.remove();
      await shot('01-accueil');
      return { fonts, marges: [paddingTop, paddingBottom], ecran: [innerWidth, innerHeight], agent: navigator.userAgent.replace(/.*\((iPhone[^)]*)\).*/, '$1') };
    });
    await step('le parcours fictif se prépare dans le téléphone', async () => {
      await tap('Essai avec données fictives');
      await until('les trajets', () => location.hash === '#/trajets', 90_000);
      await see('À venir');
      await wait(5_500);
      await shot('02-trajets');
    });
    await step('le prix vient du vrai service d’itinéraires', async () => {
      await go('reserver');
      (await until('un trajet habituel', () => document.querySelector('.habitude'))).click();
      await see('Prix ferme', 25_000);
      const estimated = document.body.innerText.includes('distance estimée');
      await shot('03-reserver');
      const price = document.querySelector('.prix').innerText;
      for (const [button, name] of [['Voir le calcul', '03b-calcul'], ['1 passager', '03c-options'], ['Votre chauffeur attitré', '03d-avec-qui'], ['Demain', '03e-heure']]) {
        await tap(button);
        await shot(name);
        await tap('Fermer');
      }
      return { prix: price, source: estimated ? 'distance estimée, le service n’a pas répondu' : 'Géoplateforme de l’IGN' };
    });
    await step('la recherche d’adresse interroge le vrai service', async () => {
      await tap('Départ');
      const field = await until('le champ', () => document.querySelector('dialog[open] input[type=search]'));
      await wait(1_500);
      const { top, bottom } = field.getBoundingClientRect();
      const view = visualViewport;
      const keyboard = Math.round(document.documentElement.clientHeight - view.height - view.offsetTop);
      if (top < view.offsetTop || bottom > view.offsetTop + view.height) throw new Error(`le champ est caché par le clavier : ${JSON.stringify({ top, bottom, hauteur: view.height, decalage: view.offsetTop })}`);
      field.value = 'gare de lyon paris';
      field.dispatchEvent(new Event('input', { bubbles: true }));
      const found = await until('des résultats', () => [...document.querySelectorAll('dialog[open] button.ligne')].map((b) => b.innerText.replace(/\s+/g, ' ')).filter((t) => /lyon/i.test(t)).length && [...document.querySelectorAll('dialog[open] button.ligne')].map((b) => b.innerText.replace(/\s+/g, ' ')), 25_000);
      await shot('04-adresse');
      await tap('Fermer');
      return { resultats: found.slice(0, 3), clavier: keyboard };
    });
    await step('la demande part, le chauffeur accepte', async () => {
      await tap('Demander à');
      await until('le trajet', () => location.hash.startsWith('#/trajet/'));
      window.__course = location.hash.split('/').pop();
      await shot('05-demande');
      await role('Karim');
      await shot('06-agenda');
      await go('demandes');
      await see('Votre client');
      await shot('07-demandes');
      const card = [...document.querySelectorAll('.demande')].find((c) => c.innerText.includes('Vincennes'));
      [...card.querySelectorAll('button')].find((b) => b.innerText === 'Accepter').click();
      await until('la demande disparaît', () => ![...document.querySelectorAll('.demande')].some((c) => c.innerText.includes('Vincennes')));
    });
    await step('la voiture approche sur le tracé du trajet', async () => {
      await go('essai');
      const block = await until('la course', () => [...document.querySelectorAll('.bloc')].find((b) => b.innerText.includes('Claire') && b.innerText.includes('Défense')));
      [...block.querySelectorAll('button')].find((b) => b.innerText.includes('Aller 20 min')).click();
      await wait(600);
      const again = [...document.querySelectorAll('.bloc')].find((b) => b.innerText.includes('Claire') && b.innerText.includes('Défense'));
      [...again.querySelectorAll('button')].find((b) => b.innerText.includes('Le chauffeur part')).click();
      await wait(1_200);
      await role('Claire');
      await go(`trajet/${window.__course}`);
      const value = await seeRoute();
      await shot('08-approche');
      return value;
    });
    await step('la course va jusqu’à la facture', async () => {
      await role('Karim');
      await go(`course/${window.__course}`);
      await tap('Je suis arrivé');
      await tap('Le client est à bord');
      await shot('09-a-bord');
      await tap('Terminer la course');
      await shot('10-fin');
      [...document.querySelectorAll('dialog[open] button')].find((b) => b.innerText === 'Terminer la course').click();
      await see('Course terminée');
      await tap('Facture');
      await see('TVA');
      await shot('11-facture');
      await go('revenus');
      await wait(700);
      await shot('12-revenus');
      await go('ma-page');
      await shot('13-ma-page');
    });
    await step('les fichiers passent par la feuille de partage', async () => {
      const kinds = [['trajet.ics', 'text/calendar'], ['factures.csv', 'text/csv'], ['donnees.json', 'application/json'], ['code.svg', 'image/svg+xml']];
      const out = Object.fromEntries(kinds.map(([n, type]) => [n, !!navigator.canShare?.({ files: [new File(['x'], n, { type })] })]));
      if (Object.values(out).some((v) => !v)) throw new Error(JSON.stringify(out));
      return out;
    });
    await step('le thème jour et les réglages', async () => {
      await go('compte');
      [...document.querySelectorAll('[role=radio]')].find((r) => r.innerText === 'Jour').click();
      await wait(400);
      await go('agenda');
      await shot('14-agenda-jour');
    });
  }

  async function second() {
    await step('après une fermeture, rien n’est perdu', async () => {
      await until('un écran', () => document.querySelector('main') && location.hash.length > 3, 30_000);
      const at = location.hash;
      await go('essai');
      await see('Banc d’essai');
      const roles = [...document.querySelectorAll('button.ligne .fort')].map((x) => x.innerText).filter((x) => /Claire|Karim|Sonia/.test(x));
      if (roles.length < 3) throw new Error(`comptes retrouvés : ${roles}`);
      await role('Karim');
      await go('factures');
      await see('Factures');
      await shot('20-reouverture');
      return { ecran: at, roles, ouverture: Math.round(performance.getEntriesByType('navigation')[0]?.domContentLoadedEventEnd ?? 0) };
    });
    await step('le texte suit la taille choisie dans les réglages', async () => {
      const size = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
      await role('Claire');
      await go('reserver');
      (await until('un trajet habituel', () => document.querySelector('.habitude'))).click();
      await see('Prix ferme', 25_000);
      await wait(1_500);
      await shot('21-grand-texte');
      const extra = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      if (size < 20) throw new Error(`taille lue : ${size} px`);
      if (extra > 0) throw new Error(`l’écran déborde de ${extra} px`);
      return { taille: `${size} px au lieu de 16` };
    });
  }

  /** Le chemin d'une personne qui reçoit l'adresse du site : Safari, guide d'installation, carte, copie hors connexion. */
  async function safari() {
    await step('le site s’ouvre et propose de l’installer', async () => {
      await see('Je voyage', 30_000);
      await document.fonts.ready;
      await see('Installer');
      await shot('30-safari-accueil');
      await tap('Installer');
      await see('Sur l’écran d’accueil');
      await shot('31-safari-installer');
      return navigator.userAgent.replace(/.*(Version\/[\d.]+).*/, '$1');
    });
    await step('un trajet s’ouvre avec son tracé', async () => {
      await tap('Essai avec données fictives');
      await until('les trajets', () => location.hash === '#/trajets', 90_000);
      await wait(5_500);
      await shot('32-safari-trajets');
      await go('reserver');
      (await until('un trajet habituel', () => document.querySelector('.habitude'))).click();
      await see('Prix ferme', 25_000);
      await wait(900);
      await shot('33-safari-reserver');
      await go('trajets');
      (await until('un trajet à venir', () => document.querySelector('a.course'))).click();
      const value = await seeRoute();
      await shot('34-safari-trajet');
      return value;
    });
    await step('l’application est gardée pour un usage sans réseau', async () => {
      const ready = await Promise.race([navigator.serviceWorker.ready, wait(20_000)]);
      if (!ready) throw new Error('le travailleur de service n’a pas démarré');
      const [key] = await caches.keys();
      const kept = (await (await caches.open(key)).keys()).map((r) => new URL(r.url).pathname);
      if (!kept.includes('/') || !kept.includes('/activite.js')) throw new Error(`fichiers gardés : ${kept}`);
      return { fichiers: kept.length };
    });
  }

  (async () => {
    const again = localStorage.getItem('robert.essai-ios') === '1';
    localStorage.setItem('robert.essai-ios', '1');
    await wait(800);
    await (shell ? (again ? second() : first()) : safari());
    await fetch(`${HOST}/fin`, { method: 'POST' });
  })();
})();
