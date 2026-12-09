/// <reference types="node" />

import { DatabaseSync } from 'node:sqlite';

import type { Database } from '@/db/database';
import { migrate } from '@/db/migrate';
import {
  DEFAULT_SETTINGS,
  eraseAllData,
  loadSettings,
  saveCurrency,
  saveTheme,
} from '@/features/settings/service/settings';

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

it('deletes the receipt photos when erasing and survives a photo failure', async () => {
  const deletePhotos = jest.fn();
  await eraseAllData(db, deletePhotos);
  expect(deletePhotos).toHaveBeenCalledTimes(1);
  await expect(
    eraseAllData(db, () => {
      throw new Error('disk');
    }),
  ).resolves.toBeUndefined();
});

it('defaults to DOP and the system theme on a fresh install', async () => {
  expect(await loadSettings(db)).toEqual(DEFAULT_SETTINGS);
  expect(DEFAULT_SETTINGS).toEqual({ currency: 'DOP', theme: 'system' });
});

it('persists the currency and the theme preference', async () => {
  await saveCurrency(db, 'USD');
  await saveTheme(db, 'dark');
  await saveCurrency(db, 'EUR');
  expect(await loadSettings(db)).toEqual({ currency: 'EUR', theme: 'dark' });
});

it('falls back to defaults when a stored value is not recognised', async () => {
  await db.runAsync("INSERT INTO app_settings (key, value) VALUES ('settings.currency', 'XXX')");
  await db.runAsync("INSERT INTO app_settings (key, value) VALUES ('theme.preference', 'neon')");
  expect(await loadSettings(db)).toEqual(DEFAULT_SETTINGS);
});

it('erases everything, resets the settings and seeds the default categories again', async () => {
  await saveTheme(db, 'light');
  await saveCurrency(db, 'GBP');
  await eraseAllData(db);
  expect(await loadSettings(db)).toEqual(DEFAULT_SETTINGS);
  const [row] = await db.getAllAsync<{ total: number }>('SELECT COUNT(*) AS total FROM category');
  expect(row.total).toBe(16);
});
