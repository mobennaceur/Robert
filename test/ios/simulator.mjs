import { execFileSync } from 'node:child_process';

export const sh = (...args) => execFileSync('xcrun', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 50e6 });

/** Démarre l'iPhone Pro simulé le plus récent de la machine et attend qu'il soit prêt. */
export function pickPhone() {
  const { devices } = JSON.parse(sh('simctl', 'list', 'devices', 'available', '-j'));
  const version = (k) => k.split('.iOS-')[1].split('-').map(Number);
  const systems = Object.keys(devices).filter((k) => k.includes('.iOS-') && devices[k].some((d) => d.name.includes('iPhone')));
  systems.sort((a, b) => version(b)[0] - version(a)[0] || version(b)[1] - version(a)[1]);
  const phones = devices[systems[0]].filter((d) => d.name.includes('iPhone'));
  const phone = phones.find((d) => d.name.includes('Pro') && !d.name.includes('Max')) ?? phones[0];
  const id = process.env.SIM_ID ?? phone.udid;
  // Le téléphone parle français, comme celui des utilisateurs : dates, heures et menus sont alors les vrais.
  try {
    sh('simctl', 'boot', id);
  } catch {
    // Déjà démarré.
  }
  sh('simctl', 'bootstatus', id, '-b');
  sh('simctl', 'spawn', id, 'defaults', 'write', '-g', 'AppleLanguages', '-array', 'fr-FR');
  sh('simctl', 'spawn', id, 'defaults', 'write', '-g', 'AppleLocale', '-string', 'fr_FR');
  sh('simctl', 'shutdown', id);
  sh('simctl', 'boot', id);
  sh('simctl', 'bootstatus', id, '-b');
  sh('simctl', 'location', id, 'set', '48.84416,2.37467');
  return { id, name: phone.name, system: systems[0].split('.').pop().replace('-', ' ').replace('-', '.') };
}
