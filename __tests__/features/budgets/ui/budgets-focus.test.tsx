import { act } from 'react';

import { es } from '@/core/strings/es';
import { BudgetsScreen, listBudgetProgress } from '@/features/budgets';
import { currentMonthKey } from '@/features/budgets/model/use-budgets';

import { collectText, pressNode, renderWithTheme } from '../../../ui/test-utils';

const mockCat = '22222222-2222-4222-8222-222222222222';
const mockMonth = currentMonthKey();
let mockSpent = 1000;
let mockFocus: (() => void) | null = null;

jest.mock('expo-router', () => ({
  useFocusEffect: (cb: () => void) => {
    const { useEffect } = jest.requireActual<typeof import('react')>('react');
    useEffect(() => {
      mockFocus = cb;
    }, [cb]);
  },
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));
const mockDb = {};
jest.mock('@/db/provider', () => ({ useDatabase: () => mockDb }));
jest.mock('@/features/categories', () => ({
  listCategories: async () => [
    { id: mockCat, name: 'Comida', kind: 'expense', color: '#0F766E', archived: 0 },
  ],
}));
jest.mock('@/features/budgets/service/budgets', () => ({
  listBudgetProgress: jest.fn(async () => [
    {
      id: 'b1',
      category_id: mockCat,
      month: mockMonth,
      limit_minor: 400000,
      spent_minor: mockSpent,
      remaining_minor: 400000 - mockSpent,
      percentage: 0,
    },
  ]),
  createBudget: jest.fn(),
  updateBudget: jest.fn(),
  deleteBudget: jest.fn(),
}));

it('reloads on focus, shows the expense-only hint and an unsigned limit', async () => {
  const root = renderWithTheme(<BudgetsScreen />);
  await act(async () => {});
  const calls = (listBudgetProgress as jest.Mock).mock.calls.length;
  mockSpent = 250000;
  await act(async () => {
    mockFocus?.();
  });
  expect((listBudgetProgress as jest.Mock).mock.calls.length).toBeGreaterThan(calls);
  expect(collectText(root.container)).toContain(es.budgets.expenseOnlyHint);

  pressNode(root.container.queryAll((n) => n.props.accessibilityLabel === es.actions.newBudget)[0]);
  const texts = root.container.queryAll((n) => n.type === 'Text').map((n) => n.props.children);
  expect(texts).not.toContain('-');
  act(() => root.unmount());
});
