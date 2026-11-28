import { z } from 'zod';

import type { Database } from '@/db/database';
import { ensureDefaultCategories } from '@/db/seed-categories';
import { withDatabaseTransaction } from '@/db/transaction';
import { wipeLocalData } from '@/db/wipe-local-data';

import {
  type ConvertedCounts,
  convertForeignTransactions,
  convertStoredAmounts,
  listForeignCurrencyCounts,
} from '../data/currency-repository';
import { createSettingsRepository } from '../data/settings-repository';

export const CURRENCY_CODES = [
  'DOP',
  'USD',
  'EUR',
  'MXN',
  'COP',
  'ARS',
  'CLP',
  'PEN',
  'BRL',
  'GBP',
] as const;
export type CurrencyCode = (typeof CURRENCY_CODES)[number];
export type ThemePreference = 'system' | 'light' | 'dark';

export interface Settings {
  readonly currency: CurrencyCode;
  readonly theme: ThemePreference;
}

export const DEFAULT_SETTINGS: Settings = { currency: 'DOP', theme: 'system' };

const CURRENCY_KEY = 'settings.currency';
const THEME_KEY = 'theme.preference';

/** Lee los ajustes; un valor ausente o no reconocido cae al valor por defecto. */
export async function loadSettings(db: Database): Promise<Settings> {
  const repo = createSettingsRepository(db);
  const [currency, theme] = await Promise.all([repo.get(CURRENCY_KEY), repo.get(THEME_KEY)]);
  return {
    currency: CURRENCY_CODES.find((code) => code === currency) ?? DEFAULT_SETTINGS.currency,
    theme: theme === 'light' || theme === 'dark' ? theme : DEFAULT_SETTINGS.theme,
  };
}

export async function saveCurrency(db: Database, currency: CurrencyCode): Promise<void> {
  await createSettingsRepository(db).set(CURRENCY_KEY, currency);
}

export async function saveTheme(db: Database, theme: ThemePreference): Promise<void> {
  await createSettingsRepository(db).set(THEME_KEY, theme);
}

/** Borra todo lo local (tablas y fotos, esta última inyectada) y vuelve a sembrar las categorías predefinidas. */
export async function eraseAllData(
  db: Database,
  deletePhotos: () => void = () => undefined,
): Promise<void> {
  await wipeLocalData(db);
  try {
    deletePhotos();
  } catch {
    // las fotos huérfanas no deben impedir el borrado de la base
  }
  await ensureDefaultCategories(db);
}

const conversionSchema = z.object({
  from: z.enum(CURRENCY_CODES),
  to: z.enum(CURRENCY_CODES),
  rate: z.string().regex(/^\d+(?:\.\d{1,6})?$/),
});

function minorUnitScale(currency: string): bigint {
  const { maximumFractionDigits = 0 } = new Intl.NumberFormat('en', {
    style: 'currency',
    currency,
  }).resolvedOptions();
  return 10n ** BigInt(maximumFractionDigits);
}

/** Devuelve la conversión en unidades menores (BigInt, mitad hacia arriba, mínimo 1). */
function minorConverter(from: string, to: string, rate: string): (amount: number) => number {
  const [whole, fraction = ''] = rate.split('.');
  const rateUnits = BigInt(whole + fraction);
  if (rateUnits === 0n || from === to) {
    throw new RangeError('Expected a positive rate and distinct currencies');
  }
  const numerator = rateUnits * minorUnitScale(to);
  const denominator = 10n ** BigInt(fraction.length) * minorUnitScale(from);
  return (amount) => {
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new RangeError('Expected a positive safe integer in minor units');
    }
    const rounded = (BigInt(amount) * numerator + denominator / 2n) / denominator;
    if (rounded > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new RangeError('Converted amount exceeds the safe integer range');
    }
    return rounded === 0n ? 1 : Number(rounded);
  };
}

export async function convertCurrency(
  db: Database,
  input: z.input<typeof conversionSchema>,
): Promise<ConvertedCounts> {
  const { from, to, rate } = conversionSchema.parse(input);
  const convert = minorConverter(from, to, rate);

  return withDatabaseTransaction(db, async () => {
    if ((await loadSettings(db)).currency !== from) {
      throw new RangeError('Installation currency does not match the source currency');
    }
    const counts = await convertStoredAmounts(db, from, to, convert);
    await saveCurrency(db, to);
    return counts;
  });
}

const foreignSchema = z.object({
  from: z.string().regex(/^[A-Z]{3}$/),
  rate: conversionSchema.shape.rate,
});

export async function listForeignCurrencies(
  db: Database,
): Promise<{ currency: string; count: number }[]> {
  return listForeignCurrencyCounts(db, (await loadSettings(db)).currency);
}

/** Convierte a la moneda de la instalación los movimientos guardados en `from`. */
export async function convertForeignCurrency(
  db: Database,
  input: z.input<typeof foreignSchema>,
): Promise<{ transactions: number }> {
  const { from, rate } = foreignSchema.parse(input);
  return withDatabaseTransaction(db, async () => {
    const { currency: to } = await loadSettings(db);
    const convert = minorConverter(from, to, rate);
    return { transactions: await convertForeignTransactions(db, from, to, convert) };
  });
}
