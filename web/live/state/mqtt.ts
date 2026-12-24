/**
 * Client MQTT 3.1.1 réduit à l'usage du salon : s'abonner à un sujet, publier, rester connecté.
 * Il parle à n'importe quel serveur MQTT qui accepte WebSocket ; aucune bibliothèque n'est nécessaire.
 */
const utf8 = new TextEncoder();
const text = new TextDecoder();
const word = (n: number) => [n >> 8, n & 255];
const phrase = (t: string) => {
  const b = utf8.encode(t);
  return [...word(b.length), ...b];
};
/** Longueur sur un à quatre octets, sept bits à la fois. */
function sized(head: number, body: Uint8Array): Uint8Array<ArrayBuffer> {
  const size: number[] = [];
  let n = body.length;
  do {
    size.push((n & 127) | (n > 127 ? 128 : 0));
    n >>= 7;
  } while (n);
  const out = new Uint8Array(1 + size.length + body.length);
  out[0] = head;
  out.set(size, 1);
  out.set(body, 1 + size.length);
  return out;
}

export type Mqtt = { publish(topic: string, data: Uint8Array): void; close(): void };
export function openMqtt(
  url: string,
  topic: string,
  hear: { open(): void; message(topic: string, data: Uint8Array<ArrayBuffer>): void; lost(): void },
): Mqtt {
  const ws = new WebSocket(url, 'mqtt');
  ws.binaryType = 'arraybuffer';
  let over = false;
  let ping: ReturnType<typeof setInterval> | undefined;
  let heard = Date.now();
  let rest: Uint8Array = new Uint8Array(0);
  const end = () => {
    if (over) return;
    over = true;
    clearInterval(ping);
    clearTimeout(late);
    hear.lost();
  };
  // Un relais saturé accepte parfois la connexion sans jamais répondre.
  const late = setTimeout(() => {
    ws.close();
    end();
  }, 8_000);
  ws.onopen = () => {
    const id = `robert-${Math.random().toString(36).slice(2, 12)}`;
    ws.send(sized(0x10, Uint8Array.from([...phrase('MQTT'), 4, 2, ...word(60), ...phrase(id)])));
  };
  const read = (kind: number, body: Uint8Array<ArrayBuffer>) => {
    if (kind === 2) {
      if (body[1] !== 0) return ws.close();
      ws.send(sized(0x82, Uint8Array.from([...word(1), ...phrase(topic), 0])));
    } else if (kind === 9) {
      // 128 : le relais refuse ce sujet.
      if (body[2] === 128) return ws.close();
      clearTimeout(late);
      hear.open();
      ping = setInterval(() => {
        if (Date.now() - heard > 60_000) {
          ws.close();
          return end();
        }
        if (ws.readyState === WebSocket.OPEN) ws.send(Uint8Array.from([0xc0, 0]));
      }, 25_000);
    } else if (kind === 3) {
      const n = (body[0] << 8) | body[1];
      hear.message(text.decode(body.subarray(2, 2 + n)), body.slice(2 + n));
    }
  };
  ws.onmessage = (e) => {
    heard = Date.now();
    const chunk = new Uint8Array(e.data as ArrayBuffer);
    const all = new Uint8Array(rest.length + chunk.length);
    all.set(rest);
    all.set(chunk, rest.length);
    let at = 0;
    for (;;) {
      // Un paquet peut arriver en plusieurs morceaux, ou plusieurs paquets ensemble.
      let size = 0;
      let shift = 0;
      let i = at + 1;
      let whole = false;
      while (i < all.length && shift < 28) {
        size |= (all[i] & 127) << shift;
        shift += 7;
        if (!(all[i++] & 128)) {
          whole = true;
          break;
        }
      }
      if (!whole || i + size > all.length) break;
      read(all[at] >> 4, all.slice(i, i + size));
      at = i + size;
    }
    rest = all.slice(at);
  };
  ws.onclose = end;
  return {
    publish(to, data) {
      if (ws.readyState !== WebSocket.OPEN) return;
      const head = phrase(to);
      const body = new Uint8Array(head.length + data.length);
      body.set(head);
      body.set(data, head.length);
      ws.send(sized(0x30, body));
    },
    close() {
      over = true;
      clearInterval(ping);
      clearTimeout(late);
      ws.close();
    },
  };
}
