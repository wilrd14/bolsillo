/// <reference types="node" />

import { DatabaseSync } from 'node:sqlite';

import type { Database } from '@/db/database';
import { migrate } from '@/db/migrate';
import { convertForeignCurrency, listForeignCurrencies } from '@/features/settings';

let sqlite: DatabaseSync;
let db: Database;

beforeEach(async () => {
  sqlite = new DatabaseSync(':memory:');
  db = {
    async execAsync(sql) {
      sqlite.exec(sql);
    },
    async getAllAsync<Row>(sql: string, ...params: (string | number | null)[]) {
      return sqlite.prepare(sql).all(...params) as Row[];
    },
    async runAsync(sql, ...params) {
      return { changes: Number(sqlite.prepare(sql).run(...params).changes) };
    },
  };
  await migrate(db);
});

afterEach(() => sqlite.close());

const stamp = '2026-01-01T00:00:00.000Z';

async function add(id: string, amount: number, currency: string, deleted: string | null = null) {
  await db.runAsync(
    'INSERT INTO "transaction" (id, kind, amount_minor, currency, category_id, occurred_at, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    id,
    'expense',
    amount,
    currency,
    '4765444e-b400-4ec3-9b6e-6ed0950edcd1',
    '2026-01-01',
    stamp,
    stamp,
    deleted,
  );
}

const row = (id: string) =>
  sqlite.prepare('SELECT * FROM "transaction" WHERE id = ?').get(id) as Record<string, unknown>;

it('lists non-deleted foreign currencies grouped, ignoring the installation currency', async () => {
  await add('a', 100, 'DOP');
  await add('b', 100, 'USD');
  await add('c', 100, 'USD');
  await add('d', 100, 'USD', stamp);
  await add('e', 100, 'EUR');
  expect(await listForeignCurrencies(db)).toEqual([
    { currency: 'EUR', count: 1 },
    { currency: 'USD', count: 2 },
  ]);
});

it('converts every movement of that currency, deleted included, and enqueues them', async () => {
  await add('a', 125, 'DOP');
  await add('b', 1000, 'USD');
  await add('c', 333, 'USD', stamp);
  await add('d', 500, 'EUR');
  expect(await convertForeignCurrency(db, { from: 'USD', rate: '58.5' })).toEqual({
    transactions: 2,
  });
  expect(row('b')).toEqual(expect.objectContaining({ amount_minor: 58500, currency: 'DOP' }));
  expect(row('c')).toEqual(expect.objectContaining({ amount_minor: 19481, currency: 'DOP' }));
  expect(row('a')).toEqual(expect.objectContaining({ amount_minor: 125, updated_at: stamp }));
  expect(row('d')).toEqual(expect.objectContaining({ currency: 'EUR', updated_at: stamp }));
  const outbox = await db.getAllAsync<{ entity: string; payload: string }>('SELECT * FROM outbox');
  expect(outbox.map(({ entity }) => entity)).toEqual(['transaction', 'transaction']);
  expect(outbox.map(({ payload }) => JSON.parse(payload).id).sort()).toEqual(['b', 'c']);
  expect(await listForeignCurrencies(db)).toEqual([{ currency: 'EUR', count: 1 }]);
});

it('handles zero-decimal currencies and clamps to one minor unit', async () => {
  await add('a', 100, 'CLP');
  await add('b', 1, 'CLP');
  await convertForeignCurrency(db, { from: 'CLP', rate: '0.001' });
  expect(row('a')).toEqual(expect.objectContaining({ amount_minor: 10 }));
  expect(row('b')).toEqual(expect.objectContaining({ amount_minor: 1 }));
});

it.each([
  ['', '2'],
  ['usd', '2'],
  ['DOP', '2'],
  ['USD', '0'],
  ['USD', '-1'],
  ['USD', '1,5'],
  ['USD', '1.0000001'],
])('rejects from=%j rate=%j without changes', async (from, rate) => {
  await add('a', 100, 'USD');
  await expect(convertForeignCurrency(db, { from, rate })).rejects.toThrow();
  expect(row('a')).toEqual(expect.objectContaining({ amount_minor: 100, currency: 'USD' }));
  expect(await db.getAllAsync('SELECT * FROM outbox')).toEqual([]);
});

it('rolls back everything when one amount overflows', async () => {
  await add('a', 100, 'USD');
  await add('b', Number.MAX_SAFE_INTEGER, 'USD');
  await expect(convertForeignCurrency(db, { from: 'USD', rate: '2' })).rejects.toThrow(
    /safe integer/,
  );
  expect(row('a')).toEqual(expect.objectContaining({ amount_minor: 100, currency: 'USD' }));
  expect(await db.getAllAsync('SELECT * FROM outbox')).toEqual([]);
});
