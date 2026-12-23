import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

/** scrypt, fourni par Node : lent et gourmand en mémoire, donc coûteux à attaquer. Les paramètres voyagent avec l'empreinte. */
const N = 2 ** 15;
const R = 8;
const P = 1;
const SIZE = 32;

const derive = (password: string, salt: Buffer, n: number, r: number, p: number) =>
  new Promise<Buffer>((ok, no) =>
    scrypt(password.normalize('NFKC'), salt, SIZE, { N: n, r, p, maxmem: 256 * n * r }, (e, key) => (e ? no(e) : ok(key))),
  );

export async function hash(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${(await derive(password, salt, N, R, P)).toString('base64')}`;
}

/** Sans empreinte, le calcul a lieu quand même : le temps de réponse ne révèle pas si l'adresse est inscrite. */
export async function verify(password: string, stored: string): Promise<boolean> {
  const [kind, n, r, p, salt, key] = stored.split('$');
  if (kind !== 'scrypt' || !key) {
    await derive(password, randomBytes(16), N, R, P);
    return false;
  }
  const found = await derive(password, Buffer.from(salt, 'base64'), Number(n), Number(r), Number(p));
  return timingSafeEqual(found, Buffer.from(key, 'base64'));
}
