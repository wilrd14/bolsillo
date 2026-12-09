import { act } from 'react';

import { es } from '@/core/strings/es';
import { BudgetsScreen } from '@/features/budgets';

import { collectText, pressNode, renderWithTheme } from '../../../ui/test-utils';

const mockList = jest.fn(async (..._args: unknown[]): Promise<unknown[]> => []);

jest.mock('expo-router', () => ({ useFocusEffect: () => undefined }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));
const mockDb = {};
jest.mock('@/db/provider', () => ({ useDatabase: () => mockDb }));
jest.mock('@/features/categories', () => ({ listCategories: async () => [] }));
jest.mock('@/features/budgets/service/budgets', () => ({
  listBudgetProgress: (...args: unknown[]) => mockList(...args),
  createBudget: jest.fn(),
  updateBudget: jest.fn(),
  deleteBudget: jest.fn(),
}));

beforeEach(() => mockList.mockReset().mockResolvedValue([]));

it('shows the loading text first', () => {
  const root = renderWithTheme(<BudgetsScreen />);
  expect(collectText(root.container)).toContain(es.loading);
  act(() => root.unmount());
});

it('shows the empty state with the new-budget action', async () => {
  const root = renderWithTheme(<BudgetsScreen />);
  await act(async () => {});
  expect(collectText(root.container)).toContain(es.emptyBudgets);
  const create = root.container.queryAll(
    (n) => n.props.accessibilityLabel === es.actions.newBudget,
  );
  expect(create.length).toBeGreaterThan(0);
  act(() => root.unmount());
});

it('shows a recoverable error and recovers on retry', async () => {
  mockList.mockRejectedValueOnce(new Error('boom'));
  const root = renderWithTheme(<BudgetsScreen />);
  await act(async () => {});
  expect(collectText(root.container)).toContain(es.recoverableError);
  const retry = root.container.queryAll((n) => n.props.accessibilityLabel === es.actions.retry)[0];
  pressNode(retry);
  await act(async () => {});
  expect(collectText(root.container)).toContain(es.emptyBudgets);
  act(() => root.unmount());
});

it('labels every interactive control of the list with a budget', async () => {
  mockList.mockResolvedValue([
    {
      id: 'b1',
      category_id: 'c1',
      month: '2026-12',
      limit_minor: 400000,
      created_at: '2026-11-01T00:00:00.000Z',
      updated_at: '2026-11-25T00:00:00.000Z',
      deleted_at: null,
      alerted_80: 0,
      alerted_100: 0,
      spent_minor: 0,
      remaining_minor: 400000,
      percentage: 0,
    },
  ]);
  const root = renderWithTheme(<BudgetsScreen />);
  await act(async () => {});
  const controls = root.container.queryAll((n) =>
    ['button', 'radio'].includes(n.props.accessibilityRole),
  );
  expect(controls.length).toBeGreaterThan(2);
  for (const node of controls) {
    expect(String(node.props.accessibilityLabel ?? '').trim()).not.toBe('');
  }
  act(() => root.unmount());
});
