import { act } from 'react';

import { TransactionsScreen } from '@/features/transactions';

import { renderWithTheme } from '../../../ui/test-utils';

const mockDb = {};
jest.mock('@/db/provider', () => ({ useDatabase: () => mockDb }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useFocusEffect: () => undefined,
}));
jest.mock('@/features/categories', () => ({
  listCategories: async () => [
    { id: 'c1', name: 'Comida', kind: 'expense', color: null, archived: 0 },
  ],
}));
jest.mock('@/features/transactions/service/list-transactions', () => ({
  listTransactions: async () => [
    {
      id: 't1',
      kind: 'expense',
      amount_minor: 1250,
      currency: 'DOP',
      category_id: 'c1',
      merchant: 'Comercio sintético',
      note: null,
      occurred_at: '2026-11-20',
    },
  ],
}));

it('labels every button and radio, and reads the row amount aloud', async () => {
  const root = renderWithTheme(<TransactionsScreen />);
  await act(async () => {});
  const controls = root.container.queryAll((n) =>
    ['button', 'radio'].includes(n.props.accessibilityRole),
  );
  expect(controls.length).toBeGreaterThan(3);
  for (const node of controls) {
    expect(String(node.props.accessibilityLabel ?? '').trim()).not.toBe('');
  }
  const row = controls.find((n) => String(n.props.accessibilityLabel).startsWith('Comercio'));
  expect(String(row?.props.accessibilityLabel)).toMatch(/12/);
  act(() => root.unmount());
});
