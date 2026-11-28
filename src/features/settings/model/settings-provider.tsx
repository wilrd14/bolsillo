import { Directory, Paths } from 'expo-file-system';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { useDatabase } from '@/db/provider';

import {
  DEFAULT_SETTINGS,
  eraseAllData,
  loadSettings,
  convertCurrency,
  saveTheme,
  type CurrencyCode,
  type Settings,
  type ThemePreference,
} from '../service/settings';

export interface SettingsValue extends Settings {
  /** Cada acción devuelve false si no pudo guardarse. */
  /** Convierte todos los importes guardados con la tasa dada y cambia la moneda. */
  readonly convertTo: (to: CurrencyCode, rate: string) => Promise<boolean>;
  readonly setTheme: (theme: ThemePreference) => Promise<boolean>;
  readonly eraseData: () => Promise<boolean>;
}

const SettingsContext = createContext<SettingsValue | null>(null);

/** Elimina las fotos de facturas guardadas en el móvil. */
function deleteReceiptPhotos(): void {
  const photos = new Directory(Paths.document, 'receipts');
  if (photos.exists) photos.delete();
}

async function attempt(action: () => Promise<void>, apply: () => void): Promise<boolean> {
  try {
    await action();
    apply();
    return true;
  } catch {
    return false; // la pantalla muestra el aviso de error
  }
}

/** Carga los ajustes antes de pintar la app (sin parpadeo de tema). */
export function SettingsProvider({ children }: { readonly children: ReactNode }) {
  const db = useDatabase();
  const [settings, setSettings] = useState<Settings | null>(null);

  useEffect(() => {
    let active = true;
    // Si la lectura falla se usan los valores por defecto: la app nunca queda bloqueada.
    loadSettings(db)
      .catch(() => DEFAULT_SETTINGS)
      .then((loaded) => active && setSettings(loaded));
    return () => {
      active = false;
    };
  }, [db]);

  const value = useMemo<SettingsValue>(
    () => ({
      ...(settings ?? DEFAULT_SETTINGS),
      convertTo: (to, rate) =>
        attempt(
          async () => {
            await convertCurrency(db, {
              from: settings?.currency ?? DEFAULT_SETTINGS.currency,
              to,
              rate,
            });
          },
          // Recarga desde la base para que useCurrency() refleje lo realmente guardado.
          () => void loadSettings(db).then(setSettings, () => undefined),
        ),
      setTheme: (theme) =>
        attempt(
          () => saveTheme(db, theme),
          () => setSettings((prev) => prev && { ...prev, theme }),
        ),
      eraseData: () =>
        attempt(
          () => eraseAllData(db, deleteReceiptPhotos),
          () => setSettings(DEFAULT_SETTINGS),
        ),
    }),
    [db, settings],
  );

  if (!settings) return null;
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsValue {
  const value = useContext(SettingsContext);
  if (!value) throw new Error('useSettings requires SettingsProvider');
  return value;
}

/** Moneda de la instalación; sin proveedor (p. ej. en pruebas) es la moneda por defecto. */
export function useCurrency(): CurrencyCode {
  return useContext(SettingsContext)?.currency ?? DEFAULT_SETTINGS.currency;
}
