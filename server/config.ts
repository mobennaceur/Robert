import type { Display } from '../core/live/protocol.ts';

/** Configuration lue dans l'environnement. Une valeur absente ou incohérente arrête le serveur au démarrage, avec un message clair. */
export type Config = {
  port: number;
  databaseUrl: string;
  /** Adresse publique du site, sans barre finale. Sert aux liens des notifications. */
  publicUrl: string;
  /** Origines autorisées à appeler l'API depuis un navigateur. */
  origins: string[];
  trustProxy: boolean;
  site: string | null;
  /** Autre installation du service d'adresses et d'itinéraires. Absente : la Géoplateforme de l'IGN. */
  geoUrl: string | undefined;
  /** Serveur Valhalla qui donne les limitations de vitesse. Absent : la vitesse n'entre pas dans la note de conduite. */
  limitsUrl: string | undefined;
  /** Ce qu'un client voit des voitures avant de réserver. Voir docs/COMPLIANCE.md avant de changer cette valeur. */
  display: Display;
  push: { publicKey: string; privateKey: string; contact: string } | null;
  logLevel: 'info' | 'warn' | 'error';
};

export function readConfig(env: Record<string, string | undefined> = process.env): Config {
  const problems: string[] = [];
  const need = (name: string) => {
    const v = env[name]?.trim();
    if (!v) problems.push(`${name} est obligatoire`);
    return v ?? '';
  };
  const databaseUrl = need('DATABASE_URL');
  const publicUrl = need('ROBERT_URL').replace(/\/+$/, '');
  if (publicUrl && !/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)/.test(publicUrl))
    problems.push('ROBERT_URL doit commencer par https://');
  const port = Number(env.PORT ?? 8080);
  if (!Number.isInteger(port) || port < 0 || port > 65_535) problems.push('PORT doit être un nombre entre 0 et 65535');
  const keys = [env.ROBERT_PUSH_PUBLIC_KEY, env.ROBERT_PUSH_PRIVATE_KEY, env.ROBERT_PUSH_CONTACT].map((v) => v?.trim() || null);
  if (keys.some(Boolean) && !keys.every(Boolean))
    problems.push('ROBERT_PUSH_PUBLIC_KEY, ROBERT_PUSH_PRIVATE_KEY et ROBERT_PUSH_CONTACT vont ensemble');
  const logLevel = (env.ROBERT_LOG ?? 'info') as Config['logLevel'];
  if (!['info', 'warn', 'error'].includes(logLevel)) problems.push('ROBERT_LOG vaut info, warn ou error');
  const display = (env.ROBERT_DISPLAY ?? 'network') as Display;
  if (!['directions', 'network', 'exact'].includes(display)) problems.push('ROBERT_DISPLAY vaut directions, network ou exact');
  if (problems.length) throw new Error(`Configuration incomplète :\n- ${problems.join('\n- ')}`);
  return {
    port,
    databaseUrl,
    publicUrl,
    origins: [
      new URL(publicUrl).origin,
      ...(env.ROBERT_ORIGINS ?? '')
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    ],
    trustProxy: env.ROBERT_TRUST_PROXY === '1',
    site: env.ROBERT_SITE?.trim() || null,
    display,
    geoUrl: env.ROBERT_GEO_URL?.trim().replace(/\/+$/, '') || undefined,
    limitsUrl: env.ROBERT_LIMITS_URL?.trim().replace(/\/+$/, '') || undefined,
    push: keys.every(Boolean)
      ? { publicKey: keys[0] as string, privateKey: keys[1] as string, contact: keys[2] as string }
      : null,
    logLevel,
  };
}
