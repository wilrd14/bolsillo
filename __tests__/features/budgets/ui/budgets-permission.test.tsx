import { act } from 'react';

import { es } from '@/core/strings/es';
import { BudgetsScreen, createBudget } from '@/features/budgets';
import { currentMonthKey } from '@/features/budgets/model/use-budgets';

import { collectText, pressNode, renderWithTheme } from '../../../ui/test-utils';

const CATEGORY_ID = '22222222-2222-4222-8222-222222222222';
const mockRequest = jest.fn(async () => true);

jest.mock('expo-router', () => ({ useFocusEffect: () => undefined }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));
const mockDb = {};
jest.mock('@/db/provider', () => ({ useDatabase: () => mockDb }));
const mockCategories = [
  {
    id: CATEGORY_ID,
    name: 'Comida',
    kind: 'expense',
    icon: null,
    color: '#0F766E',
    is_default: 1,
    archived: 0,
  },
];
jest.mock('@/features/categories', () => ({ listCategories: async () => mockCategories }));
jest.mock('@/features/budgets/service/budgets', () => ({
  listBudgetProgress: jest.fn(async () => []),
  createBudget: jest.fn(),
  updateBudget: jest.fn(),
  deleteBudget: jest.fn(),
}));
jest.mock('@/features/budgets/model/use-notification-permission', () => ({
  useNotificationPermission: () => mockRequest,
}));

function button(root: ReturnType<typeof renderWithTheme>, label: string) {
  return root.container.queryAll((n) => n.props.accessibilityLabel === label)[0];
}

async function createFirstBudget() {
  (createBudget as jest.Mock).mockResolvedValue({ id: 'b1', month: currentMonthKey() });
  const root = renderWithTheme(<BudgetsScreen />);
  await act(async () => {});
  pressNode(button(root, es.actions.newBudget));
  const input = root.container.queryAll((n) => n.type === 'TextInput')[0];
  await act(async () => {
    input.props.onChangeText('350');
  });
  await act(async () => {
    pressNode(button(root, es.actions.save));
  });
  return root;
}

beforeEach(() => jest.clearAllMocks());

it('explains the notifications before asking, and asks only on Continuar', async () => {
  const root = await createFirstBudget();
  expect(createBudget).toHaveBeenCalledWith(
    {},
    expect.objectContaining({ category_id: CATEGORY_ID }),
  );
  expect(collectText(root.container)).toContain(es.budgets.notificationsMessage);
  expect(mockRequest).not.toHaveBeenCalled();
  await act(async () => {
    pressNode(button(root, es.budgets.notificationsContinue));
  });
  expect(mockRequest).toHaveBeenCalledTimes(1);
  act(() => root.unmount());
});

it('does not ask for the permission on Ahora no, and the budget stays saved', async () => {
  const root = await createFirstBudget();
  await act(async () => {
    pressNode(button(root, es.budgets.notificationsLater));
  });
  expect(mockRequest).not.toHaveBeenCalled();
  expect(createBudget).toHaveBeenCalledTimes(1);
  act(() => root.unmount());
});
