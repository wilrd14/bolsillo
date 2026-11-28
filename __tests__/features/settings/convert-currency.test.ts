/// <reference types="node" />

import { DatabaseSync } from 'node:sqlite';

import type { Database } from '@/db/database';
import { migrate } from '@/db/migrate';
import { convertCurrency, loadSettings } from '@/features/settings/service/settings';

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

async function seed(amount = 125, currency = 'DOP') {
  const category = '4765444e-b400-4ec3-9b6e-6ed0950edcd1';
  const timestamp = '2026-01-01T00:00:00.000Z';
  await db.runAsync(
    'INSERT INTO "transaction" (id, kind, amount_minor, currency, category_id, occurred_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    'movement',
    'expense',
    amount,
    currency,
    category,
    '2026-01-01',
    timestamp,
    timestamp,
  );
  await db.runAsync(
    'INSERT INTO recurring_rule (id, kind, amount_minor, category_id, frequency, next_due, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    'rule',
    'expense',
    amount,
    category,
    'monthly',
    '2026-02-28',
    timestamp,
    timestamp,
  );
  await db.runAsync(
    'INSERT INTO budget (id, category_id, month, limit_minor, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    'budget',
    category,
    '2026-01',
    amount,
    timestamp,
    timestamp,
  );
  await db.runAsync("INSERT INTO app_settings VALUES ('recurring.anchor.rule', '31')");
}

const convert = (rate: string) => convertCurrency(db, { from: 'DOP', to: 'USD', rate });

function rows() {
  return ['transaction', 'recurring_rule', 'budget'].map((table) =>
    sqlite.prepare('SELECT * FROM "' + table + '"').get(),
  );
}

it('converts all amounts in both directions and enqueues complete row versions', async () => {
  await seed();
  await convert('2');
  const converted = rows();
  expect(converted).toEqual([
    expect.objectContaining({ amount_minor: 250, currency: 'USD' }),
    expect.objectContaining({ amount_minor: 250 }),
    expect.objectContaining({ limit_minor: 250 }),
  ]);
  expect((await loadSettings(db)).currency).toBe('USD');
  const outbox = await db.getAllAsync<{
    entity: string;
    op: string;
    payload: string;
    created_at: string;
  }>('SELECT * FROM outbox ORDER BY rowid');
  expect(outbox.map(({ entity }) => entity)).toEqual(['transaction', 'recurring_rule', 'budget']);
  expect(outbox.map(({ op }) => op)).toEqual(['upsert', 'upsert', 'upsert']);
  expect(outbox.map(({ payload }) => JSON.parse(payload))).toEqual([
    converted[0],
    { ...converted[1], anchor_day: 31 },
    converted[2],
  ]);
  expect(outbox.map(({ created_at }) => created_at)).toEqual(
    converted.map((row) => row?.updated_at),
  );
  await convertCurrency(db, { from: 'USD', to: 'DOP', rate: '0.5' });
  expect(rows()).toEqual([
    expect.objectContaining({ amount_minor: 125, currency: 'DOP' }),
    expect.objectContaining({ amount_minor: 125 }),
    expect.objectContaining({ limit_minor: 125 }),
  ]);
  expect((await loadSettings(db)).currency).toBe('DOP');
});

it('scales CLP in both directions, rounds ties up and clamps to one minor unit', async () => {
  await seed(150);
  await db.runAsync('UPDATE budget SET limit_minor = 1');
  await convertCurrency(db, { from: 'DOP', to: 'CLP', rate: '1.000000' });
  expect(rows()).toEqual([
    expect.objectContaining({ amount_minor: 2, currency: 'CLP' }),
    expect.objectContaining({ amount_minor: 2 }),
    expect.objectContaining({ limit_minor: 1 }),
  ]);
  await convertCurrency(db, { from: 'CLP', to: 'USD', rate: '1' });
  expect(rows()[0]).toEqual(expect.objectContaining({ amount_minor: 200, currency: 'USD' }));
});

it.each(['', '0', '0.000000', '-1', '1e2', '1.0000001', '1,5', '1\n'])(
  'rejects invalid rate %j before changing settings',
  async (rate) => {
    await expect(convert(rate)).rejects.toThrow();
    expect((await loadSettings(db)).currency).toBe('DOP');
  },
);

it('rejects identical currencies and stale source currencies', async () => {
  await expect(convertCurrency(db, { from: 'DOP', to: 'DOP', rate: '1' })).rejects.toThrow();
  await convert('1');
  await expect(convert('1')).rejects.toThrow();
  expect((await loadSettings(db)).currency).toBe('USD');
});

it('rolls back previous changes and outbox entries when the last amount overflows', async () => {
  await seed();
  await db.runAsync('UPDATE budget SET limit_minor = ?', Number.MAX_SAFE_INTEGER);
  const original = rows();
  await expect(convert('2')).rejects.toThrow(/safe integer/);
  expect(rows()).toEqual(original);
  expect(await db.getAllAsync('SELECT * FROM outbox')).toEqual([]);
  expect((await loadSettings(db)).currency).toBe('DOP');
});

it('rejects movements in a third currency and leaves data untouched', async () => {
  await seed(125, 'EUR');
  await expect(convert('2')).rejects.toThrow(/neither the source nor the target/);
  expect(rows()[0]).toEqual(expect.objectContaining({ amount_minor: 125, currency: 'EUR' }));
  expect(await db.getAllAsync('SELECT * FROM outbox')).toEqual([]);
});

it('converts only source-currency movements in a mixed history and reports counts', async () => {
  await seed();
  const stamp = '2026-01-01T00:00:00.000Z';
  await db.runAsync(
    'INSERT INTO "transaction" (id, kind, amount_minor, currency, category_id, occurred_at, created_at, updated_at) SELECT ?, kind, 777, ?, category_id, occurred_at, ?, ? FROM "transaction"',
    'usd-movement',
    'USD',
    stamp,
    stamp,
  );
  const counts = await convert('2');
  expect(counts).toEqual({ transactions: 1, recurring: 1, budgets: 1 });
  const usd = sqlite.prepare('SELECT * FROM "transaction" WHERE id = ?').get('usd-movement');
  expect(usd).toEqual(expect.objectContaining({ amount_minor: 777, updated_at: stamp }));
  const queued = await db.getAllAsync<{ payload: string }>('SELECT payload FROM outbox');
  expect(queued).toHaveLength(3);
  expect(queued.some(({ payload }) => payload.includes('usd-movement'))).toBe(false);
});
