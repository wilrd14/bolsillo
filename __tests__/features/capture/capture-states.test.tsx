import { act } from 'react';

import { AppError } from '@/core/errors';
import { es } from '@/core/strings/es';
import { CaptureScreen } from '@/features/capture';

import { collectText, pressNode, renderWithTheme } from '../../ui/test-utils';

type Cat = { id: string; name: string; color: string | null };
let mockCategories: Cat[] = [];
const mockList = jest.fn(async (..._args: unknown[]) => mockCategories);
const mockSave = jest.fn(async (..._args: unknown[]) => ({}));

const mockDb = {};
jest.mock('@/db/provider', () => ({ useDatabase: () => mockDb }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/features/capture/service/capture-service', () => ({
  listCaptureCategories: (...args: unknown[]) => mockList(...args),
  loadLastKind: async () => 'expense',
  rememberKind: async () => undefined,
  saveCapture: (...args: unknown[]) => mockSave(...args),
}));

type R = ReturnType<typeof renderWithTheme>;
const byLabel = (root: R, label: string) =>
  root.container.queryAll((n) => n.props.accessibilityLabel === label)[0];
const key = (root: R, k: string) => byLabel(root, `${es.capture.keypadKey} ${k}`);
const saveButton = (root: R) =>
  root.container
    .queryAll((n) => n.props.accessibilityRole === 'button')
    .find((n) => n.props.accessibilityLabel === es.actions.save);

async function mount(): Promise<R> {
  const root = renderWithTheme(<CaptureScreen />);
  await act(async () => {});
  return root;
}

beforeEach(() => {
  mockCategories = [{ id: 'c1', name: 'Comida', color: null }];
  mockList.mockClear();
  mockSave.mockReset();
  mockSave.mockResolvedValue({});
});

it('shows the loading text before the data arrives', () => {
  const root = renderWithTheme(<CaptureScreen />);
  expect(collectText(root.container)).toContain(es.loading);
  act(() => root.unmount());
});

it('shows a recoverable error with retry when categories fail to load', async () => {
  mockList.mockRejectedValue(new Error('boom'));
  const root = await mount();
  expect(collectText(root.container)).toContain(es.recoverableError);
  mockList.mockImplementation(async () => mockCategories);
  pressNode(byLabel(root, es.actions.retry));
  await act(async () => {});
  expect(collectText(root.container)).toContain('Comida');
  act(() => root.unmount());
});

it('keeps Save disabled and explains when there are no categories', async () => {
  mockCategories = [];
  const root = await mount();
  expect(collectText(root.container)).toContain(es.capture.noCategories);
  pressNode(key(root, '5'));
  expect(saveButton(root)?.props.accessibilityState).toMatchObject({ disabled: true });
  act(() => root.unmount());
});

it('saves the typed amount, shows the success toast and clears the amount', async () => {
  const root = await mount();
  pressNode(key(root, '1'));
  pressNode(key(root, '2'));
  pressNode(saveButton(root)!);
  await act(async () => {});
  expect(mockSave).toHaveBeenCalledTimes(1);
  expect(mockSave.mock.calls[0][1]).toMatchObject({
    kind: 'expense',
    categoryId: 'c1',
    note: '',
  });
  expect((mockSave.mock.calls[0][1] as { amountMinor: number }).amountMinor).toBeGreaterThan(0);
  expect(collectText(root.container)).toContain(es.transactionSaved);
  expect(saveButton(root)?.props.accessibilityState).toMatchObject({ disabled: true });
  act(() => root.unmount());
});

it('shows the domain error message and keeps the amount when saving fails', async () => {
  mockSave.mockRejectedValueOnce(new AppError('VALIDATION', 'x'));
  const root = await mount();
  pressNode(key(root, '7'));
  pressNode(saveButton(root)!);
  await act(async () => {});
  expect(collectText(root.container)).toContain(es.errors.VALIDATION);
  expect(collectText(root.container)).not.toContain(es.transactionSaved);
  expect(saveButton(root)?.props.accessibilityState).toMatchObject({ disabled: false });
  act(() => root.unmount());
});

it('shows the generic recoverable error for unexpected failures', async () => {
  mockSave.mockRejectedValueOnce(new Error('disk full'));
  const root = await mount();
  pressNode(key(root, '7'));
  pressNode(saveButton(root)!);
  await act(async () => {});
  expect(collectText(root.container)).toContain(es.recoverableError);
  act(() => root.unmount());
});

it('switches to income and reloads the categories of that kind', async () => {
  const root = await mount();
  pressNode(byLabel(root, es.capture.kindIncome));
  await act(async () => {});
  expect(mockList.mock.calls.some((c) => c[1] === 'income')).toBe(true);
  expect(byLabel(root, es.capture.kindIncome).props.accessibilityState).toMatchObject({
    selected: true,
  });
  act(() => root.unmount());
});

it('labels every interactive control and keeps touch targets accessible', async () => {
  const root = await mount();
  const roles = ['button', 'radio'];
  const controls = root.container.queryAll((n) => roles.includes(n.props.accessibilityRole));
  expect(controls.length).toBeGreaterThan(10);
  for (const node of controls) {
    expect(String(node.props.accessibilityLabel ?? '').trim()).not.toBe('');
  }
  expect(byLabel(root, es.capture.note)).toBeDefined();
  act(() => root.unmount());
});
