import type { AddressInfo } from 'node:net';
import { pathToFileURL } from 'node:url';
import { type WebSocket, WebSocketServer } from 'ws';

/** Relais MQTT réduit, pour les essais du salon : abonnement exact, diffusion, signe de vie. Il note ce qu'un curieux verrait passer. */
export function openRelay(port = 0) {
  const seen: { topic: string; data: Buffer }[] = [];
  const topics = new Map<WebSocket, Set<string>>();
  const wss = new WebSocketServer({ port, host: '127.0.0.1', handleProtocols: () => 'mqtt' });
  const size = (n: number) => {
    const out: number[] = [];
    do {
      out.push((n & 127) | (n > 127 ? 128 : 0));
      n >>= 7;
    } while (n);
    return out;
  };
  wss.on('connection', (ws) => {
    topics.set(ws, new Set());
    ws.on('close', () => topics.delete(ws));
    ws.on('message', (raw) => {
      const all = raw as Buffer;
      let i = 1;
      let length = 0;
      let shift = 0;
      do {
        length |= (all[i] & 127) << shift;
        shift += 7;
      } while (all[i++] & 128);
      const body = all.subarray(i, i + length);
      const kind = all[0] >> 4;
      if (kind === 1) ws.send(Buffer.from([0x20, 2, 0, 0]));
      if (kind === 8) {
        const n = body.readUInt16BE(2);
        topics.get(ws)?.add(body.subarray(4, 4 + n).toString());
        ws.send(Buffer.from([0x90, 3, body[0], body[1], 0]));
      }
      if (kind === 12) ws.send(Buffer.from([0xd0, 0]));
      if (kind === 3) {
        const n = body.readUInt16BE(0);
        const topic = body.subarray(2, 2 + n).toString();
        seen.push({ topic, data: Buffer.from(body.subarray(2 + n)) });
        const frame = Buffer.concat([Buffer.from([0x30, ...size(body.length)]), body]);
        for (const [other, list] of topics) if (list.has(topic)) other.send(frame);
      }
    });
  });
  return {
    seen,
    ready: new Promise<string>((ok) =>
      wss.on('listening', () => ok(`ws://127.0.0.1:${(wss.address() as AddressInfo).port}/mqtt`)),
    ),
    /** Coupe toutes les connexions, comme une panne passagère. */
    cut() {
      for (const ws of wss.clients) ws.terminate();
    },
    close() {
      for (const ws of wss.clients) ws.terminate();
      wss.close();
    },
  };
}
// Lancé seul, il sert aux essais dans le navigateur.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  openRelay(Number(process.argv[2] ?? 0)).ready.then((url) => console.log(url));
