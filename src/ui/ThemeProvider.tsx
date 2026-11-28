import { createContext, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import { getTheme, type Theme, type ThemeMode } from '@/ui/theme';

export const ThemeContext = createContext<Theme | null>(null);

export interface ThemeProviderProps {
  /** Modo fijo (pruebas); tiene prioridad sobre `preference`. */
  readonly mode?: ThemeMode;
  /** Preferencia del usuario: 'system' (por defecto) sigue al móvil. */
  readonly preference?: 'system' | ThemeMode;
  readonly children: ReactNode;
}

/** Provee los tokens visuales del tema claro u oscuro al árbol de componentes. */
export function ThemeProvider({ mode, preference = 'system', children }: ThemeProviderProps) {
  const systemScheme = useColorScheme();
  const theme = getTheme(mode ?? (preference === 'system' ? systemScheme : preference));

  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}
