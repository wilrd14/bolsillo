/// <reference types="node" />

import { DatabaseSync } from 'node:sqlite';

import { renderHook, waitFor } from '@testing-library/react-native';
import { SchedulableTriggerInputTypes } from 'expo-notifications';

import { toDateKey } from '@/core/dates';
import type { Database } from '@/db/database';
import { migrate } from '@/db/migrate';
import { useDatabase } from '@/db/provider';
import {
  createExpoRecurringReminders,
  createRecurringService,
  useRecurringStartup,
} from '@/features/recurring';

jest.mock('@/db/provider', () => ({ useDatabase: jest.fn() }));
jest.mock('expo-notifications', () => ({ SchedulableTriggerInputTypes: { DATE: 'date' } }));

const category = '4765444e-b400-4ec3-9b6e-6ed0950edcd1';
let sqlite: DatabaseSync;
let db: Database;
let now: Date;
const replace = jest.fn(async (_id: string, _date: Date | null) => {});
const rule = {
  kind: 'expense',
  category_id: category,
  amount_minor: 150,
  frequency: 'monthly',
  next_due: '2024-01-31',
  remind_days_before: 3,
};

function service() {
  return createRecurringService(db, { replace }, () => now);
}

function movements() {
  return sqlite
    .prepare('SELECT occurred_at, occurrence_index FROM "transaction" ORDER BY occurrence_index')
    .all()
    .map((row) => [row.occurred_at, row.occurrence_index]);
}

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
  jest.mocked(useDatabase).mockReturnValue(db);
  now = new Date('2024-01-01T00:00:00Z');
  replace.mockClear();
});

afterEach(() => sqlite.close());

it.each([
  ['weekly', '2024-01-31', '2024-02-15', ['2024-01-31', '2024-02-07', '2024-02-14']],
  ['monthly', '2024-01-31', '2024-04-01', ['2024-01-31', '2024-02-29', '2024-03-31']],
  [
    'yearly',
    '2024-02-29',
    '2028-03-01',
    ['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29'],
  ],
])('generates missed %s cycles exactly once', async (frequency, nextDue, today, dates) => {
  const recurring = service();
  await recurring.createRule({ ...rule, frequency, next_due: nextDue });
  now = new Date(today + 'T00:00:00Z');
  await Promise.all([recurring.generateDue('DOP'), service().generateDue('DOP')]);
  expect(movements()).toEqual(dates.map((date, index) => [date, index]));
  const queued = sqlite.prepare("SELECT entity FROM outbox WHERE entity = 'transaction'").all();
  expect(queued).toHaveLength(dates.length);
});

function queuedRules() {
  return sqlite
    .prepare("SELECT op, payload FROM outbox WHERE entity = 'recurring_rule' ORDER BY rowid")
    .all()
    .map((row) => ({ op: row.op, payload: JSON.parse(String(row.payload)) }));
}

it('queues create, edit, pause and delete of a rule', async () => {
  const recurring = service();
  const created = await recurring.createRule(rule);
  const edited = await recurring.updateRule(created.id, { amount_minor: 200 });
  const paused = await recurring.pauseRule(created.id);
  await recurring.deleteRule(created.id);
  const deletedAt = new Date(now.getTime() + 3).toISOString();
  expect(edited.updated_at).toBe(new Date(now.getTime() + 1).toISOString());
  expect(paused.updated_at).toBe(new Date(now.getTime() + 2).toISOString());
  expect(queuedRules()).toMatchObject([
    { op: 'upsert', payload: { ...created, anchor_day: 31 } },
    { op: 'upsert', payload: { ...edited, amount_minor: 200, active: 1, anchor_day: 31 } },
    { op: 'upsert', payload: { ...paused, amount_minor: 200, active: 0, anchor_day: 31 } },
    {
      op: 'delete',
      payload: { ...paused, deleted_at: deletedAt, updated_at: deletedAt, anchor_day: 31 },
    },
  ]);
});

it('rolls back a rule change if its outbox write fails', async () => {
  const recurring = service();
  const created = await recurring.createRule(rule);
  sqlite.exec(`
    CREATE TRIGGER fail_outbox BEFORE INSERT ON outbox
    BEGIN SELECT RAISE(ABORT, 'outbox unavailable'); END;
  `);
  await expect(recurring.updateRule(created.id, { amount_minor: 200 })).rejects.toThrow(
    'outbox unavailable',
  );
  await expect(recurring.pauseRule(created.id)).rejects.toThrow('outbox unavailable');
  await expect(recurring.deleteRule(created.id)).rejects.toThrow('outbox unavailable');
  await expect(recurring.createRule(rule)).rejects.toThrow('outbox unavailable');
  expect(await recurring.listRules()).toEqual([created]);
  expect(queuedRules()).toHaveLength(1);
  expect(replace).toHaveBeenCalledTimes(1);
});

it('replaces reminders on edit and cancels them on pause', async () => {
  const recurring = service();
  const created = await recurring.createRule(rule);
  expect(replace).toHaveBeenLastCalledWith(created.id, new Date('2024-01-28T00:00:00Z'));
  await recurring.updateRule(created.id, { next_due: '2024-02-15' });
  expect(replace).toHaveBeenLastCalledWith(created.id, new Date('2024-02-12T00:00:00Z'));
  await recurring.pauseRule(created.id);
  expect(replace).toHaveBeenLastCalledWith(created.id, null);
  now = new Date('2024-04-01T00:00:00Z');
  await recurring.generateDue('DOP');
  expect(movements()).toEqual([]);
  expect((await recurring.listRules())[0]).toMatchObject({ active: 0, next_due: '2024-02-15' });
});

it('rolls back generation if its outbox write fails and can retry', async () => {
  const recurring = service();
  await recurring.createRule(rule);
  now = new Date('2024-03-01T00:00:00Z');
  sqlite.exec(`
    CREATE TRIGGER fail_outbox BEFORE INSERT ON outbox
    BEGIN SELECT RAISE(ABORT, 'outbox unavailable'); END;
  `);
  await expect(recurring.generateDue('DOP')).rejects.toThrow('outbox unavailable');
  expect(movements()).toEqual([]);
  expect((await recurring.listRules())[0].next_due).toBe('2024-01-31');

  sqlite.exec('DROP TRIGGER fail_outbox');
  await recurring.generateDue('DOP');
  expect(movements()).toEqual([
    ['2024-01-31', 0],
    ['2024-02-29', 1],
  ]);
});

it('schedules, replaces and cancels only the notification for the given rule', async () => {
  const scheduled = new Map<string, Date>();
  const reminders = createExpoRecurringReminders(async () => ({
    SchedulableTriggerInputTypes,
    async scheduleNotificationAsync({ identifier, trigger }) {
      if (!identifier || !trigger || !('date' in trigger) || !(trigger.date instanceof Date)) {
        throw new Error('Expected a dated notification with an identifier');
      }
      scheduled.set(identifier, trigger.date);
      return identifier;
    },
    async cancelScheduledNotificationAsync(identifier) {
      scheduled.delete(identifier);
    },
  }));
  const first = new Date('2024-01-28T00:00:00Z');
  const second = new Date('2024-02-12T00:00:00Z');

  await reminders.replace('one', first);
  await reminders.replace('two', first);
  await reminders.replace('one', second);
  expect(scheduled).toEqual(
    new Map([
      ['recurring-one', second],
      ['recurring-two', first],
    ]),
  );
  await reminders.replace('one', null);
  expect(scheduled).toEqual(new Map([['recurring-two', first]]));
});

it('generates due rules with the initial currency once per startup mount', async () => {
  const today = toDateKey(new Date());
  await service().createRule({ ...rule, next_due: today, frequency: 'yearly' });
  replace.mockClear();
  const reminders = { replace };
  const logError = jest.fn();
  const { rerender } = await renderHook(
    ({ currency }: { currency: string }) => useRecurringStartup(currency, logError, reminders),
    { initialProps: { currency: 'USD' } },
  );
  await waitFor(() => expect(replace).toHaveBeenCalledTimes(1));
  await rerender({ currency: 'DOP' });

  expect(sqlite.prepare('SELECT currency FROM "transaction"').all()).toEqual([{ currency: 'USD' }]);
  expect(replace).toHaveBeenCalledTimes(1);
  expect(logError).not.toHaveBeenCalled();
});

it('logs a startup failure without including the underlying exception', async () => {
  await service().createRule(rule);
  const logError = jest.fn();
  const reminders = {
    replace: jest.fn().mockRejectedValue(new Error('Native scheduler error')),
  };
  await renderHook(() => useRecurringStartup('DOP', logError, reminders));
  await waitFor(() => expect(logError.mock.calls).toEqual([[]]));
});
