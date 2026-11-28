import { act, useEffect } from 'react';
import * as ReactNative from 'react-native';
import { createRoot } from 'test-renderer';

import { es } from '@/core/strings/es';
import { SettingsProvider, SettingsScreen, useCurrency, useSettings } from '@/features/settings';
import { ThemeProvider, useTheme } from '@/ui';

import { collectText, pressNode } from '../../ui/test-utils';

const mockRows: Record<string, string> = {};
const mockDb = {
  execAsync: jest.fn(async () => {}),
  runAsync: jest.fn(async (_sql: string, key?: string, value?: string) => {
    if (key && value) mockRows[key] = value;
    return { changes: 1 };
  }),
  getAllAsync: jest.fn(async (sql: string, key?: string) => {
    if (sql.includes('app_settings') && key && mockRows[key]) return [{ value: mockRows[key] }];
    return sql.includes('COUNT') ? [{ total: 3 }] : [];
  }),
};

const mockConvert = jest.fn(async (_db: unknown, input: { to: string }) => {
  mockRows['settings.currency'] = input.to;
});
jest.mock('@/features/settings/service/settings', () => ({
  ...jest.requireActual('@/features/settings/service/settings'),
  convertCurrency: (db: unknown, input: { to: string }) => mockConvert(db, input),
  listForeignCurrencies: async () =>
    mockForeignCount > 0 ? [{ currency: 'USD', count: mockForeignCount }] : [],
  convertForeignCurrency: (db: unknown, input: { from: string; rate: string }) =>
    mockForeign(db, input),
}));
let mockForeignCount = 3;
const mockForeign = jest.fn(async (_db: unknown, _input: { from: string; rate: string }) => {
  mockForeignCount = 0;
});
let mockSuggested: Record<string, unknown> | null = null;
jest.mock('@/features/settings/service/exchange-rate', () => ({
  fetchSuggestedRate: async () => mockSuggested,
}));
const mockOpenUrl = jest.fn(async (_url: string) => {});
const mockDelete = jest.fn();
jest.mock('expo-file-system', () => ({
  Directory: jest.fn(() => ({ exists: true, delete: mockDelete })),
  Paths: { document: '' },
}));
jest.mock('@/db/provider', () => ({ useDatabase: () => mockDb }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

interface Seen {
  mode?: string;
  currency?: string;
}

function Probe({ onSeen }: { onSeen: (value: Seen) => void }) {
  const mode = useTheme().mode;
  const currency = useCurrency();
  useEffect(() => {
    onSeen({ mode, currency });
  });
  return null;
}

/** Igual que el layout raíz: el tema sale de la preferencia guardada. */
function ThemedApp({ seen }: { seen: Seen }) {
  const { theme } = useSettings();
  return (
    <ThemeProvider preference={theme}>
      <Probe onSeen={(value) => Object.assign(seen, value)} />
      <SettingsScreen />
    </ThemeProvider>
  );
}

async function mount() {
  const seen: Seen = {};
  const root = createRoot();
  await act(async () => {
    root.render(
      <SettingsProvider>
        <ThemedApp seen={seen} />
      </SettingsProvider>,
    );
  });
  return { root, seen };
}

type Mounted = Awaited<ReturnType<typeof mount>>['root'];

function pressable(root: Mounted, match: (props: Record<string, unknown>) => boolean) {
  return root.container.queryAll((n) => match(n.props) && Boolean(n.props.onClick))[0];
}

beforeEach(() => {
  for (const key of Object.keys(mockRows)) delete mockRows[key];
  jest.clearAllMocks();
  mockForeignCount = 3;
  mockSuggested = null;
  jest.spyOn(ReactNative.Linking, 'openURL').mockImplementation(mockOpenUrl);
  jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
});

afterEach(() => jest.restoreAllMocks());

it('follows the phone by default and applies a manual theme at once', async () => {
  const { root, seen } = await mount();
  expect(seen.mode).toBe('light');
  await act(async () => pressNode(pressable(root, (p) => p.testID === 'theme-dark')));
  expect(seen.mode).toBe('dark');
  expect(mockRows['theme.preference']).toBe('dark');
  await act(async () => pressNode(pressable(root, (p) => p.testID === 'theme-system')));
  expect(seen.mode).toBe('light');
  act(() => root.unmount());
});

it('restores a stored dark preference even when the phone is light', async () => {
  mockRows['theme.preference'] = 'dark';
  const { root, seen } = await mount();
  expect(seen.mode).toBe('dark');
  act(() => root.unmount());
});

const typeRate = (root: Mounted, text: string) =>
  act(async () => {
    root.container.queryAll((n) => n.props.testID === 'rate-input')[0].props.onChangeText(text);
  });

it('asks for a rate with an example before converting and ignores a cancel', async () => {
  const { root, seen } = await mount();
  await act(async () => pressNode(pressable(root, (p) => p.testID === 'currency-USD')));
  await typeRate(root, '0,06');
  const text = collectText(root.container);
  expect(text).toContain(es.settings.convertWarning);
  expect(text).toContain('→');
  await act(async () =>
    pressNode(pressable(root, (p) => p.accessibilityLabel === es.actions.cancel)),
  );
  expect(mockConvert).not.toHaveBeenCalled();
  expect(seen.currency).toBe('DOP');
  act(() => root.unmount());
});

it('rejects an invalid rate without calling the conversion', async () => {
  const { root } = await mount();
  await act(async () => pressNode(pressable(root, (p) => p.testID === 'currency-USD')));
  for (const bad of ['', '0', 'abc', '1.1234567']) {
    await typeRate(root, bad);
    await act(async () =>
      pressNode(pressable(root, (p) => p.accessibilityLabel === es.settings.convert)),
    );
    expect(collectText(root.container)).toContain(es.settings.rateInvalid);
  }
  expect(mockConvert).not.toHaveBeenCalled();
  act(() => root.unmount());
});

it('converts after confirming and refreshes the installation currency', async () => {
  const { root, seen } = await mount();
  await act(async () => pressNode(pressable(root, (p) => p.testID === 'currency-USD')));
  await typeRate(root, '0.06');
  await act(async () =>
    pressNode(pressable(root, (p) => p.accessibilityLabel === es.settings.convert)),
  );
  expect(mockConvert).not.toHaveBeenCalled();
  await act(async () =>
    pressNode(pressable(root, (p) => p.accessibilityLabel === es.settings.convertConfirm)),
  );
  expect(mockConvert).toHaveBeenCalledWith(mockDb, expect.objectContaining({ to: 'USD' }));
  expect(seen.currency).toBe('USD');
  act(() => root.unmount());
});

it('keeps the panel and shows an error when the conversion fails', async () => {
  mockConvert.mockRejectedValueOnce(new Error('boom'));
  const { root, seen } = await mount();
  await act(async () => pressNode(pressable(root, (p) => p.testID === 'currency-EUR')));
  await typeRate(root, '0.016');
  await act(async () =>
    pressNode(pressable(root, (p) => p.accessibilityLabel === es.settings.convert)),
  );
  await act(async () =>
    pressNode(pressable(root, (p) => p.accessibilityLabel === es.settings.convertConfirm)),
  );
  expect(collectText(root.container)).toContain(es.recoverableError);
  expect(seen.currency).toBe('DOP');
  act(() => root.unmount());
});

it('warns about foreign-currency movements, converts them with a rate and refreshes the list', async () => {
  const { root } = await mount();
  const text = () => collectText(root.container);
  expect(text()).toContain(es.settings.foreignNotice(3, 'USD', 'DOP'));
  await act(async () =>
    pressNode(pressable(root, (p) => p.accessibilityLabel === es.settings.foreignAction('USD'))),
  );
  await typeRate(root, '58,5');
  await act(async () =>
    pressNode(pressable(root, (p) => p.accessibilityLabel === es.settings.convert)),
  );
  expect(mockForeign).not.toHaveBeenCalled();
  await act(async () =>
    pressNode(pressable(root, (p) => p.accessibilityLabel === es.settings.convertConfirm)),
  );
  expect(mockForeign).toHaveBeenCalledWith(mockDb, { from: 'USD', rate: '58.5' });
  expect(text()).not.toContain(es.settings.foreignNotice(3, 'USD', 'DOP'));
  act(() => root.unmount());
});

it('keeps the foreign-currency warning when the conversion fails', async () => {
  mockForeign.mockRejectedValueOnce(new Error('boom'));
  const { root } = await mount();
  await act(async () =>
    pressNode(pressable(root, (p) => p.accessibilityLabel === es.settings.foreignAction('USD'))),
  );
  await typeRate(root, '58');
  await act(async () =>
    pressNode(pressable(root, (p) => p.accessibilityLabel === es.settings.convert)),
  );
  await act(async () =>
    pressNode(pressable(root, (p) => p.accessibilityLabel === es.settings.convertConfirm)),
  );
  const text = collectText(root.container);
  expect(text).toContain(es.recoverableError);
  expect(text).toContain(es.settings.foreignNotice(3, 'USD', 'DOP'));
  act(() => root.unmount());
});

const SUGGESTED = {
  rate: '60.950000',
  from: 'USD',
  to: 'DOP',
  source: 'Divisa.do',
  entity: 'Panora Exchange',
  publishedAt: new Date().toISOString(),
  checkedAt: new Date().toISOString(),
};

it('offers the suggested rate, applies it to the editable field and credits Divisa.do', async () => {
  mockSuggested = { ...SUGGESTED, from: 'DOP', to: 'USD', rate: '0.016400' };
  const { root } = await mount();
  await act(async () => pressNode(pressable(root, (p) => p.testID === 'currency-USD')));
  const label = es.settings.suggestedRate('0,0164', 'Panora Exchange', '');
  const text = collectText(root.container);
  expect(text).toContain(label.slice(0, label.indexOf(' · ') + 3));
  expect(text).toContain(es.settings.suggestedNotice);
  await act(async () =>
    pressNode(
      pressable(root, (p) => String(p.accessibilityLabel ?? '').startsWith('Usar tasa sugerida')),
    ),
  );
  expect(root.container.queryAll((n) => n.props.testID === 'rate-input')[0].props.value).toBe(
    '0.0164',
  );
  await act(async () =>
    pressNode(pressable(root, (p) => p.accessibilityLabel === es.settings.attribution)),
  );
  expect(mockOpenUrl).toHaveBeenCalledWith('https://divisa.do');
  act(() => root.unmount());
});

it('marks a suggestion older than three days with its date', async () => {
  const old = new Date(2026, 10, 20, 9, 0).toISOString();
  mockSuggested = { ...SUGGESTED, from: 'DOP', to: 'USD', publishedAt: old };
  const { root } = await mount();
  await act(async () => pressNode(pressable(root, (p) => p.testID === 'currency-USD')));
  expect(collectText(root.container)).toContain(es.settings.suggestedStale('20/11/2026'));
  act(() => root.unmount());
});

it('shows nothing extra when there is no suggestion', async () => {
  mockSuggested = null;
  const { root } = await mount();
  await act(async () => pressNode(pressable(root, (p) => p.testID === 'currency-USD')));
  const text = collectText(root.container);
  expect(text).not.toContain(es.settings.attribution);
  expect(text).not.toContain(es.settings.suggestedNotice);
  expect(root.container.queryAll((n) => n.props.testID === 'rate-input')).toHaveLength(1);
  act(() => root.unmount());
});

it('asks for confirmation before erasing and wipes only after confirming', async () => {
  const { root } = await mount();
  await act(async () =>
    pressNode(pressable(root, (p) => p.accessibilityLabel === es.settings.wipe)),
  );
  expect(mockDb.execAsync).not.toHaveBeenCalled();
  await act(async () =>
    pressNode(pressable(root, (p) => p.accessibilityLabel === es.settings.wipeConfirm)),
  );
  expect(mockDelete).toHaveBeenCalledTimes(1);
  expect(mockDb.execAsync).toHaveBeenCalledWith(
    expect.stringContaining('DELETE FROM app_settings'),
  );
  act(() => root.unmount());
});
