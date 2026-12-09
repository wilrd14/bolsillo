import { act } from 'react';

import { es } from '@/core/strings/es';
import { RecurringScreen } from '@/features/recurring';

import { collectText, pressNode, renderWithTheme } from '../../../ui/test-utils';

const ID = '11111111-1111-4111-8111-111111111111';
const rule = {
  id: ID,
  kind: 'expense',
  amount_minor: 150000,
  category_id: 'c1',
  frequency: 'monthly',
  next_due: '2026-12-15',
  remind_days_before: 1,
  active: 1,
};
let mockRules: unknown[] = [rule];
let mockFail = false;
const mockDelete = jest.fn(async () => {
  mockRules = [];
});
const mockUpdate = jest.fn(async () => undefined);

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));
const mockDb = {};
jest.mock('@/db/provider', () => ({ useDatabase: () => mockDb }));
jest.mock('@/features/settings', () => ({ useCurrency: () => 'DOP' }));
jest.mock('@/features/categories', () => ({
  listCategories: async () => [{ id: 'c1', name: 'Alquiler', kind: 'expense', archived: 0 }],
}));
jest.mock('@/features/recurring/service/expo-recurring-reminders', () => ({
  createExpoRecurringReminders: () => ({ replace: async () => undefined }),
}));
jest.mock('@/features/recurring/service/recurring-service', () => ({
  createRecurringService: () => ({
    listRules: async () => {
      if (mockFail) throw new Error('boom');
      return mockRules;
    },
    updateRule: mockUpdate,
    deleteRule: mockDelete,
    createRule: jest.fn(),
  }),
}));

function button(root: ReturnType<typeof renderWithTheme>, label: string) {
  return root.container.queryAll((n) => n.props.accessibilityLabel === label)[0];
}

beforeEach(() => {
  mockRules = [rule];
  mockFail = false;
  jest.clearAllMocks();
});

it('shows the next due date, pauses and deletes after confirmation', async () => {
  const root = renderWithTheme(<RecurringScreen />);
  await act(async () => {});
  const text = collectText(root.container);
  expect(text).toContain('Alquiler');
  expect(text).toContain('15/12/2026');

  await act(async () => {
    pressNode(button(root, `${es.recurring.pause}: Alquiler`));
  });
  expect(mockUpdate).toHaveBeenCalledWith(ID, { active: 0 });

  pressNode(button(root, `${es.recurring.delete}: Alquiler`));
  expect(collectText(root.container)).toContain(es.recurring.deleteMessage);
  const confirm = root.container.queryAll(
    (n) => n.props.accessibilityRole === 'button' && collectText(n) === es.recurring.delete,
  );
  await act(async () => {
    pressNode(confirm[confirm.length - 1]);
  });
  expect(mockDelete).toHaveBeenCalledTimes(1);
  expect(collectText(root.container)).toContain(es.recurring.empty);
  act(() => root.unmount());
});

it('shows the error state with retry', async () => {
  mockFail = true;
  const root = renderWithTheme(<RecurringScreen />);
  await act(async () => {});
  expect(collectText(root.container)).toContain(es.recoverableError);
  act(() => root.unmount());
});
