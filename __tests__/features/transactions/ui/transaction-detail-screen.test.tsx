import { act } from 'react';

import { AppError } from '@/core/errors';
import { es } from '@/core/strings/es';
import { TransactionDetailScreen } from '@/features/transactions/ui/TransactionDetailScreen';

import { collectText, pressNode, renderWithTheme } from '../../../ui/test-utils';

const mockRouter = { push: jest.fn(), back: jest.fn() };
let mockRow: Record<string, unknown> | null;
const mockGet = jest.fn(async (..._a: unknown[]) => mockRow);
const mockUpdate = jest.fn(async (..._a: unknown[]) => undefined);
const mockDelete = jest.fn(async (..._a: unknown[]) => undefined);
const mockDb = {};

jest.mock('@/db/provider', () => ({ useDatabase: () => mockDb }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
}));
jest.mock('@/features/categories', () => ({
  listCategories: async () => [
    { id: 'c1', name: 'Comida', kind: 'expense', icon: null, color: null, archived: 0 },
    { id: 'c2', name: 'Salario', kind: 'income', icon: null, color: null, archived: 0 },
  ],
}));
jest.mock('@/features/transactions/service/get-transaction', () => ({
  getTransaction: (...a: unknown[]) => mockGet(...a),
}));
jest.mock('@/features/transactions/service/write-transactions', () => ({
  updateTransaction: (...a: unknown[]) => mockUpdate(...a),
  deleteTransaction: (...a: unknown[]) => mockDelete(...a),
}));

type R = ReturnType<typeof renderWithTheme>;
const byLabel = (root: R, label: string) =>
  root.container.queryAll((n) => n.props.accessibilityLabel === label)[0];

async function mount(): Promise<R> {
  const root = renderWithTheme(<TransactionDetailScreen id="t1" />);
  await act(async () => {});
  return root;
}

beforeEach(() => {
  mockRow = {
    id: 't1',
    kind: 'expense',
    amount_minor: 125000,
    currency: 'DOP',
    category_id: 'c1',
    merchant: 'Colmado Sintético',
    note: null,
    occurred_at: '2026-11-20',
  };
  jest.clearAllMocks();
});

it('shows loading first and then the movement data', async () => {
  const root = renderWithTheme(<TransactionDetailScreen id="t1" />);
  expect(collectText(root.container)).toContain(es.loading);
  await act(async () => {});
  expect(collectText(root.container)).toContain('Comida');
  expect(byLabel(root, es.transactions.merchant)?.props.value).toBe('Colmado Sintético');
  act(() => root.unmount());
});

it('shows not-found without a retry action when the movement does not exist', async () => {
  mockRow = null;
  const root = await mount();
  expect(collectText(root.container)).toContain(es.transactions.notFound);
  expect(byLabel(root, es.actions.retry)).toBeUndefined();
  act(() => root.unmount());
});

it('shows a recoverable error with retry when loading fails', async () => {
  mockGet.mockRejectedValue(new Error('boom'));
  const root = await mount();
  expect(collectText(root.container)).toContain(es.recoverableError);
  mockGet.mockImplementation(async () => mockRow);
  pressNode(byLabel(root, es.actions.retry));
  await act(async () => {});
  expect(collectText(root.container)).toContain('Comida');
  act(() => root.unmount());
});

it('speaks the amount in the change-amount button label', async () => {
  const root = await mount();
  const labels = root.container
    .queryAll((n) => n.props.accessibilityRole === 'button')
    .map((n) => String(n.props.accessibilityLabel));
  expect(labels.some((l) => l.startsWith(`${es.transactions.changeAmount}: -`))).toBe(true);
  act(() => root.unmount());
});

it('saves the edits and goes back', async () => {
  const root = await mount();
  pressNode(byLabel(root, es.actions.save));
  await act(async () => {});
  expect(mockUpdate).toHaveBeenCalledTimes(1);
  expect(mockUpdate.mock.calls[0][1]).toBe('t1');
  expect(mockUpdate.mock.calls[0][2]).toMatchObject({
    amount_minor: 125000,
    category_id: 'c1',
    merchant: 'Colmado Sintético',
    note: null,
    occurred_at: '2026-11-20',
  });
  expect(mockRouter.back).toHaveBeenCalled();
  act(() => root.unmount());
});

it('shows the domain error and stays on the screen when saving fails', async () => {
  mockUpdate.mockRejectedValueOnce(new AppError('VALIDATION', 'x'));
  const root = await mount();
  pressNode(byLabel(root, es.actions.save));
  await act(async () => {});
  expect(collectText(root.container)).toContain(es.errors.VALIDATION);
  expect(mockRouter.back).not.toHaveBeenCalled();
  act(() => root.unmount());
});

it('only offers categories of the movement kind', async () => {
  const root = await mount();
  expect(collectText(root.container)).not.toContain('Salario');
  act(() => root.unmount());
});

it('labels every button and radio', async () => {
  const root = await mount();
  const controls = root.container.queryAll((n) =>
    ['button', 'radio'].includes(n.props.accessibilityRole),
  );
  expect(controls.length).toBeGreaterThan(3);
  for (const node of controls) {
    expect(String(node.props.accessibilityLabel ?? '').trim()).not.toBe('');
  }
  act(() => root.unmount());
});
