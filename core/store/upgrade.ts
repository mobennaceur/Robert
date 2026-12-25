import { TABLES, type TableName } from './schema.ts';

/**
 * Reprend une ligne écrite par une version antérieure de l'application, qu'elle vienne du téléphone ou d'une sauvegarde.
 * Depuis la version 0.4, les kilomètres de fidélité sont des points, un pour un (ADR 0015). La base du serveur suit la même règle (0002).
 */
export function modern(table: string, row: any): { table: TableName; row: any } | null {
  if (table === 'kilometer') {
    const kind = row.kind === 'voucher' ? 'reward' : row.kind;
    const { id, rideId, at, expiresAt } = row;
    const point = { id, accountId: row.clientId, side: 'client', kind, points: row.km, rideId, lines: null, at, expiresAt };
    return { table: 'point', row: point };
  }
  if (table === 'voucher' && row.accountId === undefined)
    return { table, row: { ...row, accountId: row.clientId, points: 0, code: null } };
  return table in TABLES ? { table: table as TableName, row } : null;
}
