/* Serveur de la mesure de charge : le vrai transport et le vrai moteur, sans compte ni base pour ne mesurer que le temps réel. */
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Platform } from '../../core/api/index.ts';
import { roughRoute } from '../../core/domain/geo.ts';
import { readConfig } from '../../server/config.ts';
import { openLive } from '../../server/live.ts';

const people = new Map<string, string>();
const platform = {
  ports: { geo: { route: async (a: never, b: never) => ({ ...roughRoute(a, b), estimated: false }) } },
  run: async (_: string, __: unknown, { token }: { token: string }) => {
    if (!people.has(token)) people.set(token, `p${people.size}`);
    return { id: people.get(token) };
  },
  // La base répond en trois millisecondes, comme une base voisine du serveur.
  work: async (id: string | null, work: (ctx: unknown) => unknown) => {
    await new Promise((ok) => setTimeout(ok, 3));
    return id ? { person: profiles.get(id), met: [] } : work === null ? null : [];
  },
} as unknown as Platform;
const profiles = new Map<string, unknown>();

const server = createServer();
const config = readConfig({ DATABASE_URL: 'x', ROBERT_URL: 'http://localhost:9', PORT: '0', ROBERT_TRUST_PROXY: '1' });
const live = await openLive({ server, platform, config, log: () => undefined });
// Les profils annoncés par les téléphones d'essai sont acceptés tels quels.
const identify = (live.host as unknown as { options: { identify: unknown } }).options;
identify.identify = async (hello: { session: string; profile: unknown }) => {
  if (!people.has(hello.session)) people.set(hello.session, `p${people.size}`);
  return { id: people.get(hello.session), profile: hello.profile };
};

let slow: number[] = [];
let began = process.cpuUsage();
let since = performance.now();
const { beat } = live.host;
live.host.beat = async (s?: number) => {
  const t = performance.now();
  await beat.call(live.host, s);
  slow.push(performance.now() - t);
};
server.listen(0, '127.0.0.1', () => process.send?.({ url: `ws://127.0.0.1:${(server.address() as AddressInfo).port}/v1/live` }));
process.on('message', (m) => {
  if (m === 'fin') process.exit(0);
  if (m === 'zero') {
    slow = [];
    began = process.cpuUsage();
    since = performance.now();
    return;
  }
  slow.sort((a, b) => a - b);
  const cpu = process.cpuUsage(began);
  process.send?.({
    battementMedianMs: Math.round(slow[slow.length >> 1] ?? 0),
    battement95Ms: Math.round(slow[Math.floor(slow.length * 0.95)] ?? 0),
    processeurPourcent: Math.round(((cpu.user + cpu.system) / 1000 / (performance.now() - since)) * 100),
    memoireMo: Math.round(process.memoryUsage().rss / 1e6),
    coursesEnCours: live.world.rides.size,
  });
});
