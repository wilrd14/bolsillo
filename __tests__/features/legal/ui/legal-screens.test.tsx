import { act } from 'react';

import { es } from '@/core/strings/es';
import { LegalDocumentScreen } from '@/features/legal';

import { collectText, pressNode, renderWithTheme } from '../../../ui/test-utils';

const OPERATOR = 'Williams Rafael Villavizar Hernández';
const CONTACT = 'wilrd14official@gmail.com';
const NO_PLACEHOLDERS = ['[NOMBRE_LEGAL]', '[PAIS_DOMICILIO]', '[EMAIL_CONTACTO]'] as const;

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

type Root = ReturnType<typeof renderWithTheme>;

function radio(root: Root, label: string) {
  return root.container.queryAll(
    (n) => n.props.accessibilityRole === 'radio' && n.props.accessibilityLabel === label,
  )[0];
}

it('shows Spanish terms for a natural person, with age 16 and the real operator data', () => {
  const root = renderWithTheme(<LegalDocumentScreen kind="terms" />);
  const text = collectText(root.container);
  expect(text).toContain(es.legal.termsTitle);
  expect(text).toContain('persona natural');
  expect(text).toContain('16');
  expect(text).toContain(OPERATOR);
  expect(text).toContain(CONTACT);
  for (const token of NO_PLACEHOLDERS) expect(text).not.toContain(token);
  expect(text).toContain('us-east-1');
  expect(text).not.toContain('[REGION_SUPABASE]');
  expect(
    root.container.queryAll((n) => n.props.accessibilityRole === 'header').length,
  ).toBeGreaterThan(1);
  expect(root.container.queryAll((n) => n.props.accessibilityRole === 'radiogroup').length).toBe(1);
  act(() => root.unmount());
});

it('switches the terms to English with the real operator data', () => {
  const root = renderWithTheme(<LegalDocumentScreen kind="terms" />);
  pressNode(radio(root, es.legal.english));
  const text = collectText(root.container);
  expect(text).toContain('Terms of Service');
  expect(text).toContain('natural person');
  expect(text).toContain('16');
  expect(text).not.toContain('persona natural');
  expect(text).toContain(OPERATOR);
  expect(text).toContain(CONTACT);
  for (const token of NO_PLACEHOLDERS) expect(text).not.toContain(token);
  expect(text).toContain('us-east-1');
  expect(text).not.toContain('[REGION_SUPABASE]');
  act(() => root.unmount());
});

it('shows the Spanish privacy policy with the same real operator data', () => {
  const root = renderWithTheme(<LegalDocumentScreen kind="privacy" />);
  const text = collectText(root.container);
  expect(text).toContain(es.legal.privacyTitle);
  expect(text).toContain('Anthropic');
  expect(text).toContain('persona natural');
  expect(text).toContain('16');
  expect(text).toContain(OPERATOR);
  expect(text).toContain(CONTACT);
  for (const token of NO_PLACEHOLDERS) expect(text).not.toContain(token);
  expect(text).toContain('us-east-1');
  expect(text).not.toContain('[REGION_SUPABASE]');
  act(() => root.unmount());
});

it('switches the privacy policy to English', () => {
  const root = renderWithTheme(<LegalDocumentScreen kind="privacy" />);
  pressNode(radio(root, es.legal.english));
  const text = collectText(root.container);
  expect(text).toContain('Privacy Policy');
  expect(text).toContain('Anthropic');
  expect(text).toContain('natural person');
  expect(text).toContain('16');
  expect(text).not.toContain('persona natural');
  expect(text).toContain(OPERATOR);
  expect(text).toContain(CONTACT);
  for (const token of NO_PLACEHOLDERS) expect(text).not.toContain(token);
  expect(text).toContain('us-east-1');
  expect(text).not.toContain('[REGION_SUPABASE]');
  act(() => root.unmount());
});
