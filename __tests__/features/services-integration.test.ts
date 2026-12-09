/// <reference types="node" />

import { DatabaseSync } from 'node:sqlite';

import type { Database } from '@/db/database';
import { migrate } from '@/db/migrate';
import { createBudget, listBudgetProgress } from '@/features/budgets';
import { archiveCategory, createCategory, updateCategory } from '@/features/categories';
import { createRecurringService } from '@/features/recurring';
import { getPeriodReport } from '@/features/reports';
import {
  createTransaction,
  deleteTransaction,
  listTransactions,
  updateTransaction,
} from '@/features/transactions';

// Integración entre servicios (T-026): RF-01 a RF-07 sobre SQLite en memoria.
let sqlite: DatabaseSync;
let db: Database;
let food: { id: string };
let salary: { id: string };

const expense = (amount_minor: number, occurred_at: string, extra = {}) => ({
  kind: 'expense',
  category_id: food.id,
  amount_minor,
  currency: 'DOP',
  occurred_at,
  ...extra,
});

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
  food = await createCategory(db, { kind: 'expense', name: 'Comida QA' });
  salary = await createCategory(db, { kind: 'income', name: 'Salario QA' });
});

afterEach(() => sqlite.close());

describe('RF-01 registro de movimientos', () => {
  it('saves locally and lists a new movement with and without a note', async () => {
    const saved = await createTransaction(db, expense(1250, '2026-03-10'));
    const noted = await createTransaction(db, expense(1, '2026-03-11', { note: 'cafe' }));
    const listed = await listTransactions(db, { limit: 10, offset: 0 });
    expect(listed.map((row) => row.id).sort()).toEqual([saved.id, noted.id].sort());
    expect(listed.find((row) => row.id === noted.id)).toMatchObject({ note: 'cafe' });
  });

  it.each([0, -1, 1.5, Number.NaN, '10', null, undefined])(
    'rejects invalid amount %p',
    async (amount) => {
      await expect(
        createTransaction(db, expense(amount as number, '2026-03-10')),
      ).rejects.toMatchObject({ code: 'VALIDATION' });
      expect(await listTransactions(db, { limit: 10, offset: 0 })).toEqual([]);
    },
  );

  it('rejects an invalid date and an unknown category', async () => {
    await expect(createTransaction(db, expense(100, '2026-02-30'))).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    await expect(
      createTransaction(db, expense(100, '2026-03-10', { category_id: 'no-existe' })),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('keeps large integer amounts exact in the report', async () => {
    const big = 99_999_999_999;
    await createTransaction(db, expense(big, '2026-03-10'));
    await createTransaction(db, expense(1, '2026-03-10'));
    const report = await getPeriodReport(db, { period: 'month', date: '2026-03-15' });
    expect(report.expense_minor).toBe(big + 1);
  });
});

describe('RF-02 categorías', () => {
  it('keeps movements and history when a category is renamed or archived', async () => {
    const saved = await createTransaction(db, expense(500, '2026-03-10'));
    await updateCategory(db, food.id, { name: 'Restaurantes' });
    await archiveCategory(db, food.id);
    const [row] = await listTransactions(db, { limit: 10, offset: 0 });
    expect(row).toMatchObject({ id: saved.id, category_id: food.id });
    const report = await getPeriodReport(db, { period: 'month', date: '2026-03-10' });
    expect(report.breakdown).toEqual([
      { category_id: food.id, kind: 'expense', amount_minor: 500 },
    ]);
  });

  it('does not allow new movements in an archived category', async () => {
    await archiveCategory(db, food.id);
    await expect(createTransaction(db, expense(100, '2026-03-10'))).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });

  it('rejects a movement whose kind differs from its category kind', async () => {
    await expect(
      createTransaction(db, { ...expense(100, '2026-03-10'), kind: 'income' }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });
});

describe('RF-03/04/06 edición y borrado actualizan presupuesto y reporte', () => {
  it('delete lowers budget progress and the report total', async () => {
    await createBudget(db, { category_id: food.id, month: '2026-03', limit_minor: 1000 });
    const first = await createTransaction(db, expense(300, '2026-03-05'));
    await createTransaction(db, expense(200, '2026-03-06'));
    await createTransaction(db, {
      kind: 'income',
      category_id: salary.id,
      amount_minor: 5000,
      currency: 'DOP',
      occurred_at: '2026-03-01',
    });

    await deleteTransaction(db, first.id);

    const [progress] = await listBudgetProgress(db, '2026-03');
    expect(progress).toMatchObject({ spent_minor: 200, remaining_minor: 800, percentage: 20 });
    const report = await getPeriodReport(db, { period: 'month', date: '2026-03-20' });
    expect(report).toMatchObject({ expense_minor: 200, income_minor: 5000, balance_minor: 4800 });
    expect(await listTransactions(db, { limit: 10, offset: 0 })).toHaveLength(2);
  });

  it('editing the amount or moving the month updates both budgets and report', async () => {
    await createBudget(db, { category_id: food.id, month: '2026-03', limit_minor: 1000 });
    await createBudget(db, { category_id: food.id, month: '2026-04', limit_minor: 1000 });
    const saved = await createTransaction(db, expense(400, '2026-03-31'));

    await updateTransaction(db, saved.id, { amount_minor: 450 });
    expect((await listBudgetProgress(db, '2026-03'))[0].spent_minor).toBe(450);

    await updateTransaction(db, saved.id, { occurred_at: '2026-04-01' });
    expect((await listBudgetProgress(db, '2026-03'))[0].spent_minor).toBe(0);
    expect((await listBudgetProgress(db, '2026-04'))[0].spent_minor).toBe(450);
    expect((await getPeriodReport(db, { period: 'month', date: '2026-03-31' })).expense_minor).toBe(
      0,
    );
    expect((await getPeriodReport(db, { period: 'month', date: '2026-04-01' })).expense_minor).toBe(
      450,
    );
  });

  it('deleting twice or an unknown id is rejected or harmless, never corrupts totals', async () => {
    const saved = await createTransaction(db, expense(100, '2026-03-10'));
    await deleteTransaction(db, saved.id);
    await deleteTransaction(db, saved.id).catch((error) =>
      expect(error).toMatchObject({ code: expect.stringMatching(/VALIDATION|NOT_FOUND/) }),
    );
    expect((await getPeriodReport(db, { period: 'month', date: '2026-03-10' })).expense_minor).toBe(
      0,
    );
  });

  it('filters by category and month over a large history (1000 movements)', async () => {
    await db.execAsync('BEGIN');
    for (let index = 0; index < 1000; index++) {
      const category = index % 2 ? food.id : salary.id;
      const kind = index % 2 ? 'expense' : 'income';
      const month = index % 5 === 0 ? '2026-04' : '2026-03';
      await db.runAsync(
        `INSERT INTO "transaction" (id, category_id, kind, amount_minor, occurred_at, currency,
          created_at, updated_at) VALUES (?, ?, ?, 1, ?, 'DOP', '2026-01-01T00:00:00.000Z',
          '2026-01-01T00:00:00.000Z')`,
        `id-${index}`,
        category,
        kind,
        `${month}-10`,
      );
    }
    await db.execAsync('COMMIT');
    const rows = await listTransactions(db, {
      limit: 2000,
      offset: 0,
      categoryId: food.id,
      from: '2026-03-01',
      to: '2026-03-31',
    });
    const expected = Array.from({ length: 1000 }, (_, i) => i).filter(
      (i) => i % 2 === 1 && i % 5 !== 0,
    );
    expect(rows).toHaveLength(expected.length);
    expect(rows.every((row) => row.category_id === food.id)).toBe(true);
  });

  it('report breakdown sums match the list for the same period', async () => {
    await createTransaction(db, expense(333, '2026-03-02'));
    await createTransaction(db, expense(667, '2026-03-31'));
    const report = await getPeriodReport(db, { period: 'month', date: '2026-03-15' });
    const listed = await listTransactions(db, {
      limit: 100,
      offset: 0,
      from: '2026-03-01',
      to: '2026-03-31',
    });
    expect(report.expense_minor).toBe(listed.reduce((sum, row) => sum + row.amount_minor, 0));
    expect(report.breakdown.reduce((sum, row) => sum + row.amount_minor, 0)).toBe(1000);
  });
});

describe('RF-07 recurrentes integrados con presupuesto y reporte', () => {
  it('generated occurrences count once toward budget and report, even if run twice', async () => {
    let now = new Date('2026-03-01T00:00:00Z');
    const service = createRecurringService(db, { replace: async () => {} }, () => now);
    await service.createRule({
      kind: 'expense',
      category_id: food.id,
      amount_minor: 250,
      frequency: 'monthly',
      next_due: '2026-03-01',
    });
    await createBudget(db, { category_id: food.id, month: '2026-03', limit_minor: 1000 });

    await service.generateDue('DOP');
    await service.generateDue('DOP');
    now = new Date('2026-03-15T00:00:00Z');
    await service.generateDue('DOP');

    expect((await listBudgetProgress(db, '2026-03'))[0].spent_minor).toBe(250);
    expect((await getPeriodReport(db, { period: 'month', date: '2026-03-01' })).expense_minor).toBe(
      250,
    );
  });

  it('a paused or deleted rule generates nothing and rejects an archived category', async () => {
    const now = new Date('2026-03-10T00:00:00Z');
    const service = createRecurringService(db, { replace: async () => {} }, () => now);
    const rule = await service.createRule({
      kind: 'expense',
      category_id: food.id,
      amount_minor: 10,
      frequency: 'weekly',
      next_due: '2026-03-01',
    });
    await service.pauseRule(rule.id);
    await service.generateDue('DOP');
    await service.deleteRule(rule.id);
    await service.generateDue('DOP');
    expect(await listTransactions(db, { limit: 10, offset: 0 })).toEqual([]);

    await archiveCategory(db, food.id);
    await expect(
      service.createRule({
        kind: 'expense',
        category_id: food.id,
        amount_minor: 10,
        frequency: 'weekly',
        next_due: '2026-03-01',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('rejects zero amounts and invalid frequencies', async () => {
    const service = createRecurringService(db, { replace: async () => {} });
    const base = {
      kind: 'expense',
      category_id: food.id,
      amount_minor: 10,
      frequency: 'weekly',
      next_due: '2026-03-01',
    };
    await expect(service.createRule({ ...base, amount_minor: 0 })).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    await expect(service.createRule({ ...base, frequency: 'daily' })).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });
});
