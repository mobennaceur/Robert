/*
 * Outils communs aux essais sur iPhone simulé : lire l'écran, toucher un bouton, photographier, noter une étape.
 * test/ios/run.mjs les ajoute à une copie d'essai, jamais à l'application livrée. Les résultats partent vers un petit serveur du Mac.
 */
export const HOST = 'http://localhost:9099';
export const shell = document.documentElement.dataset.app === 'ios';
let count = 0;
const trouble = [];
addEventListener('securitypolicyviolation', (e) => trouble.push(`politique de sécurité : ${e.violatedDirective} ${e.blockedURI}`));
addEventListener('error', (e) => trouble.push(`erreur : ${e.message}`));
addEventListener('unhandledrejection', (e) => trouble.push(`promesse : ${e.reason?.message ?? e.reason}`));

export const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
export const seen = (e) => !!e && e.getClientRects().length > 0;
/** Ce que la personne aurait sous les yeux : message bref, feuille ouverte, écran. */
export const words = () =>
  [...document.querySelectorAll('.messages'), ...document.querySelectorAll('dialog[open]'), document.querySelector('main')]
    .map((e) => e?.innerText.replace(/\s+/g, ' ').trim().slice(0, 160))
    .filter(Boolean)
    .join(' | ');
export const until = async (what, find, ms = 15_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = find();
    if (v) return v;
    if (Date.now() > end) throw new Error(`attendu en vain : ${what}. Écran : ${words()}`);
    await wait(80);
  }
};
export const scope = () => [...document.querySelectorAll('dialog[open]')].at(-1) ?? document;
export const target = (name) => [...scope().querySelectorAll('button, a, [role=button]')].filter(seen).find((b) => !b.disabled && `${b.getAttribute('aria-label') ?? ''} ${b.innerText}`.replace(/\s+/g, ' ').toLowerCase().includes(name.toLowerCase()));
export const tap = async (name, ms) => {
  const b = await until(`le bouton « ${name} »`, () => target(name), ms);
  b.scrollIntoView({ block: 'center' });
  b.click();
  await wait(350);
};
export const see = (text, ms) => until(`« ${text} »`, () => document.body.innerText.replace(/[\s\u00a0\u202f]+/g, ' ').toLowerCase().includes(text.toLowerCase()), ms);
export const go = async (hash) => {
  location.hash = `#/${hash}`;
  await wait(500);
};
/** Une feuille ne coupe son contenu que si elle occupe déjà toute la hauteur permise. */
export const whole = () => {
  const d = [...document.querySelectorAll('dialog[open]')].at(-1);
  const c = d?.querySelector('.contenu');
  const hidden = c ? c.scrollHeight - c.clientHeight : 0;
  if (hidden > 1 && d.getBoundingClientRect().top > 100) throw new Error(`la feuille « ${d.getAttribute('aria-label')} » cache ${hidden} px de son contenu`);
};
export const shot = async (name) => {
  // Un simulateur sans carte graphique affiche avec retard : la photo attend deux images, puis une seconde et demie.
  await Promise.race([new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))), wait(5_000)]);
  await wait(1_500);
  await fetch(`${HOST}/capture?nom=${encodeURIComponent(name)}`, { method: 'POST' });
  if (!name.startsWith('echec')) whole();
};
export const tell = (result) => {
  count++;
  return fetch(`${HOST}/etape`, { method: 'POST', body: JSON.stringify(result) });
};
export const step = async (what, work) => {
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

/** La série d'étapes est finie. */
export const over = () => fetch(`${HOST}/fin`, { method: 'POST' });
