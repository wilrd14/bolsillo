/// <reference types="node" />

import { DatabaseSync } from 'node:sqlite';
import type { Database } from '@/db/database';
import { migrate } from '@/db/migrate';
import { wipeLocalData } from '@/db/client';
import { ensureDefaultCategories } from '@/db/seed-categories';

const COMIDA = '4765444e-b400-4ec3-9b6e-6ed0950edcd1';
const SALARIO = 'fddd4535-7811-46dc-bc03-d0065a6af81d';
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

const all = () =>
  db.getAllAsync<{ id: string; icon: string | null; color: string | null; updated_at: string }>(
    'SELECT id, icon, color, updated_at FROM category',
  );
const outbox = () => db.getAllAsync<{ entity_id: string }>('SELECT entity_id FROM outbox');

it('seeds the 16 defaults with icon and color on an empty table, without queueing', async () => {
  await wipeLocalData(db);
  await ensureDefaultCategories(db);
  const rows = await all();
  expect(rows).toHaveLength(16);
  expect(rows.every((r) => r.icon && r.color)).toBe(true);
  expect(await outbox()).toHaveLength(0);
});

it('backfills the migrated defaults once and queues them', async () => {
  await ensureDefaultCategories(db);
  const rows = await all();
  expect(rows).toHaveLength(3);
  expect(rows.every((r) => r.icon && r.color)).toBe(true);
  expect((await outbox()).map((o) => o.entity_id).sort()).toEqual(rows.map((r) => r.id).sort());

  await ensureDefaultCategories(db);
  expect(await outbox()).toHaveLength(3);
});

it('keeps user values and user categories untouched', async () => {
  await db.runAsync("UPDATE category SET icon = 'gift' WHERE id = ?", COMIDA);
  await db.runAsync(
    `INSERT INTO category (id, name, kind, is_default, created_at, updated_at)
     VALUES ('mine', 'Mía', 'expense', 0, 'x', 'x')`,
  );
  await ensureDefaultCategories(db);
  const byId = Object.fromEntries((await all()).map((r) => [r.id, r]));
  expect(byId[COMIDA]).toMatchObject({ icon: 'gift', color: '#B45309' });
  expect(byId[SALARIO]).toMatchObject({ icon: 'cash' });
  expect(byId.mine).toMatchObject({ icon: null, color: null, updated_at: 'x' });
  expect((await outbox()).map((o) => o.entity_id)).not.toContain('mine');
});
