import { router } from 'expo-router';
import { act } from 'react';

import { es } from '@/core/strings/es';

import MoreScreen from '../../app/(tabs)/more';
import { pressNode, renderWithTheme } from '../ui/test-utils';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

type Root = ReturnType<typeof renderWithTheme>;
const buttons = (root: Root, label: string) =>
  root.container.queryAll(
    (n) => n.props.accessibilityRole === 'button' && n.props.accessibilityLabel === label,
  );

beforeEach(() => {
  jest.clearAllMocks();
});

it('opens terms and privacy without removing the existing destinations', () => {
  const root = renderWithTheme(<MoreScreen />);
  pressNode(buttons(root, es.categories.open)[0]);
  pressNode(buttons(root, es.legal.termsTitle)[0]);
  pressNode(buttons(root, es.legal.privacyTitle)[0]);
  expect(router.push).toHaveBeenCalledWith('/categories');
  expect(router.push).toHaveBeenCalledWith('/terms');
  expect(router.push).toHaveBeenCalledWith('/privacy');
  act(() => root.unmount());
});
