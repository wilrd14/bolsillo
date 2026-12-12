import { router } from 'expo-router';
import { act } from 'react';

import { LEGAL_CONSENT_VERSION } from '@/core/legal-consent';
import { es } from '@/core/strings/es';
import { WelcomeScreen, type AccountValue } from '@/features/account';

import { collectText, pressNode, renderWithTheme } from '../../../ui/test-utils';

const ok = { ok: true, needsConfirmation: false } as const;
const mockSignUp = jest.fn(async () => ok);
const mockAccount: AccountValue = {
  available: true,
  restoring: false,
  status: 'signedOut',
  email: null,
  sync: { state: 'idle', lastSyncedAt: null },
  conflict: false,
  signIn: jest.fn(async () => ok),
  signUp: mockSignUp,
  signOut: jest.fn(async () => ok),
  deleteAccount: jest.fn(async () => ok),
  syncNow: jest.fn(async () => {}),
  wipeAndContinue: jest.fn(async () => ok),
  retryRestore: jest.fn(),
};

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: jest.fn(() => false),
  },
}));
jest.mock('@/features/account/model/account-provider', () => ({
  useAccount: () => mockAccount,
}));

type Root = ReturnType<typeof renderWithTheme>;
const buttons = (root: Root, label: string) =>
  root.container.queryAll(
    (n) => n.props.accessibilityRole === 'button' && n.props.accessibilityLabel === label,
  );
const checkbox = (root: Root) =>
  root.container.queryAll((n) => n.props.accessibilityRole === 'checkbox')[0];
const link = (root: Root, label: string) =>
  root.container.queryAll(
    (n) => n.props.accessibilityRole === 'link' && n.props.accessibilityLabel === label,
  )[0];

function typeInto(root: Root, label: string, value: string) {
  act(() => {
    root.container
      .queryAll((n) => n.props.accessibilityLabel === label && n.props.onChangeText)[0]
      .props.onChangeText(value);
  });
}

beforeEach(() => {
  jest.clearAllMocks();
});

it('shows the welcome story and the sign-up form', () => {
  const root = renderWithTheme(<WelcomeScreen />);
  const text = collectText(root.container);
  expect(text).toContain(es.welcome.title);
  expect(text).toContain(es.welcome.highlights[0]);
  expect(text).toContain(es.account.registerTitle);
  expect(text).toContain(es.account.ageNotice);
  act(() => root.unmount());
});

it('blocks submit until terms and privacy are accepted', async () => {
  const root = renderWithTheme(<WelcomeScreen />);
  const submit = () => buttons(root, es.account.register)[0];
  expect(submit().props.accessibilityState).toMatchObject({ disabled: true });

  typeInto(root, es.account.email, 'ana@example.com');
  typeInto(root, es.account.password, 'secreto123');
  await act(async () => {
    pressNode(submit());
  });
  expect(mockSignUp).not.toHaveBeenCalled();
  expect(collectText(root.container)).toContain(es.account.consentHint);
  expect(submit().props.accessibilityHint).toBe(es.account.consentRequired);
  expect(submit().props.accessibilityState).toMatchObject({ disabled: true });
  act(() => root.unmount());
});

it('still validates credentials after consent is checked', () => {
  const root = renderWithTheme(<WelcomeScreen />);
  pressNode(checkbox(root));
  pressNode(buttons(root, es.account.register)[0]);
  const text = collectText(root.container);
  expect(text).toContain(es.account.emailInvalid);
  expect(text).toContain(es.account.passwordShort);
  expect(mockSignUp).not.toHaveBeenCalled();
  act(() => root.unmount());
});

it('passes version and acceptedAt when the account is created', async () => {
  const root = renderWithTheme(<WelcomeScreen />);
  typeInto(root, es.account.email, 'ana@example.com');
  typeInto(root, es.account.password, 'secreto123');
  pressNode(checkbox(root));
  expect(checkbox(root).props.accessibilityState).toMatchObject({ checked: true });
  expect(buttons(root, es.account.register)[0].props.accessibilityState).toMatchObject({
    disabled: false,
  });

  await act(async () => {
    pressNode(buttons(root, es.account.register)[0]);
  });
  expect(mockSignUp).toHaveBeenCalledTimes(1);
  expect(mockSignUp).toHaveBeenCalledWith('ana@example.com', 'secreto123', {
    version: LEGAL_CONSENT_VERSION,
    acceptedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
  });
  act(() => root.unmount());
});

it('opens the terms and privacy screens from the consent links', () => {
  const root = renderWithTheme(<WelcomeScreen />);
  pressNode(link(root, es.legal.termsTitle));
  pressNode(link(root, es.legal.privacyTitle));
  expect(router.push).toHaveBeenCalledWith('/terms');
  expect(router.push).toHaveBeenCalledWith('/privacy');
  act(() => root.unmount());
});

it('continues into the app without creating an account', () => {
  const root = renderWithTheme(<WelcomeScreen />);
  pressNode(buttons(root, es.welcome.skip)[0]);
  expect(router.replace).toHaveBeenCalledWith('/(tabs)');
  act(() => root.unmount());
});
