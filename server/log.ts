/** Journaux structurés, une ligne JSON par événement. Aucune donnée personnelle : ni nom, ni téléphone, ni adresse, ni jeton. */
export type Level = 'info' | 'warn' | 'error';
export type Log = (level: Level, message: string, data?: Record<string, unknown>) => void;

const RANK = { info: 0, warn: 1, error: 2 };
const HIDDEN = /phone|email|address|token|password|authorization|passenger|^(name|firstName|lastName|label|lat|lon)$/i;

const clean = (data: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(data).map(([k, v]) => [
      k,
      HIDDEN.test(k) ? '[masqué]' : v instanceof Error ? { message: v.message, stack: v.stack } : v,
    ]),
  );

export const makeLog =
  (least: Level, write: (line: string) => void = (line) => process.stdout.write(`${line}\n`)): Log =>
  (level, message, data = {}) => {
    if (RANK[level] >= RANK[least]) write(JSON.stringify({ at: new Date().toISOString(), level, message, ...clean(data) }));
  };
