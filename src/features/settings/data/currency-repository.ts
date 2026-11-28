import type { Database, StoredRow } from '@/db/database';
import { enqueueChange } from '@/sync/outbox';

import { createSettingsRepository } from './settings-repository';

export interface ConvertedCounts {
  readonly transactions: number;
  readonly recurring: number;
  readonly budgets: number;
}

export async function listForeignCurrencyCounts(
  db: Database,
  installation: string,
): Promise<{ currency: string; count: number }[]> {
  return db.getAllAsync<{ currency: string; count: number }>(
    'SELECT currency, COUNT(*) AS count FROM "transaction" WHERE deleted_at IS NULL AND currency <> ? GROUP BY currency ORDER BY currency',
    installation,
  );
}

/** Convierte todas las transacciones (también las borradas) de `from` a `to`; el llamador abre la transacción. */
export async function convertForeignTransactions(
  db: Database,
  from: string,
  to: string,
  convert: (amount: number) => number,
): Promise<number> {
  const rows = await db.getAllAsync<StoredRow & { amount_minor: number; currency: string }>(
    'SELECT * FROM "transaction" WHERE currency = ?',
    from,
  );
  const now = Date.now();
  for (const row of rows) {
    const amount = convert(row.amount_minor);
    const updated_at = new Date(Math.max(now, Date.parse(row.updated_at) + 1)).toISOString();
    await db.runAsync(
      'UPDATE "transaction" SET amount_minor = ?, currency = ?, updated_at = ? WHERE id = ?',
      amount,
      to,
      updated_at,
      row.id,
    );
    const payload = { ...row, currency: to, amount_minor: amount, updated_at };
    await enqueueChange(db, 'transaction', payload);
  }
  return rows.length;
}

export async function convertStoredAmounts(
  db: Database,
  from: string,
  to: string,
  convert: (amount: number) => number,
): Promise<ConvertedCounts> {
  const counts = { transactions: 0, recurring: 0, budgets: 0 };
  const settings = createSettingsRepository(db);
  const now = Date.now();
  for (const entity of ['transaction', 'recurring_rule', 'budget'] as const) {
    const rows = await db.getAllAsync<
      StoredRow & {
        amount_minor?: number;
        limit_minor?: number;
        currency?: string;
        next_due?: string;
      }
    >(`SELECT * FROM "${entity}"`);
    const column = entity === 'budget' ? 'limit_minor' : 'amount_minor';
    for (const row of rows) {
      if (entity === 'transaction') {
        if (row.currency === to) continue; // ya está en la moneda destino
        if (row.currency !== from) {
          throw new RangeError('Stored transaction currency is neither the source nor the target');
        }
      }
      const amount = convert(row[column] ?? 0);
      const updated_at = new Date(Math.max(now, Date.parse(row.updated_at) + 1)).toISOString();
      const currency = entity === 'transaction' ? { currency: to } : {};
      await db.runAsync(
        `UPDATE "${entity}" SET ${column} = ?, updated_at = ?${entity === 'transaction' ? ', currency = ?' : ''} WHERE id = ?`,
        amount,
        updated_at,
        ...(entity === 'transaction' ? [to] : []),
        row.id,
      );
      const anchor =
        entity === 'recurring_rule'
          ? {
              anchor_day: Number(
                (await settings.get(`recurring.anchor.${row.id}`)) ?? row.next_due?.slice(8),
              ),
            }
          : {};
      const payload = { ...row, ...currency, ...anchor, [column]: amount, updated_at };
      await enqueueChange(db, entity, payload);
      counts[
        entity === 'transaction' ? 'transactions' : entity === 'budget' ? 'budgets' : 'recurring'
      ]++;
    }
  }
  return counts;
}
