import type { OpenPipe } from './session.ts';

/** Au-delà de ce silence, le lien est tenu pour rompu : le serveur donne un signe de vie toutes les quinze secondes. */
const SILENCE_MS = 35_000;

/** Transport vers un serveur : une seule connexion, reprise par la session quand elle tombe. */
export const socketPipe =
  (address: string): OpenPipe =>
  (hear) => {
    const ws = new WebSocket(`${address.replace(/^http/, 'ws').replace(/\/+$/, '')}/v1/live`);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let over = false;
    const end = () => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      hear.lost();
    };
    const watch = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        ws.close();
        end();
      }, SILENCE_MS);
    };
    watch();
    ws.onopen = () => {
      watch();
      hear.open();
    };
    ws.onmessage = (e) => {
      watch();
      try {
        hear.message(JSON.parse(String(e.data)));
      } catch (error) {
        console.error('message illisible', error);
      }
    };
    ws.onclose = end;
    return {
      send: (m) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
      },
      close: () => {
        over = true;
        clearTimeout(timer);
        ws.close();
      },
    };
  };
