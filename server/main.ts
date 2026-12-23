import { openApp, VERSION } from './app.ts';
import { readConfig } from './config.ts';
import { makeLog } from './log.ts';

const start = async () => {
  const config = readConfig();
  const log = makeLog(config.logLevel);
  const app = await openApp(config, log);
  app.server.listen(config.port, () =>
    log('info', 'serveur ouvert', { version: VERSION, port: config.port, push: !!config.push, site: !!config.site }),
  );
  let closing = false;
  const stop = async (signal: string) => {
    if (closing) return;
    closing = true;
    log('info', 'arrêt demandé', { signal });
    // Les requêtes en cours se terminent ; au-delà de dix secondes, le processus s'arrête quand même.
    setTimeout(() => process.exit(1), 10_000).unref();
    await app.close();
    process.exit(0);
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
  process.on('unhandledRejection', (error) => log('error', 'rejet non traité', { error }));
};

start().catch((error) => {
  console.error((error as Error).message);
  process.exit(1);
});
