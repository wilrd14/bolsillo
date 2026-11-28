import { useCallback, useState } from 'react';

import { useDatabase } from '@/db/provider';

import { convertForeignCurrency, listForeignCurrencies } from '../service/settings';

export interface ForeignCurrency {
  readonly currency: string;
  readonly count: number;
}

/** Movimientos guardados en una moneda distinta a la de la instalación. */
export function useForeignCurrencies() {
  const db = useDatabase();
  const [items, setItems] = useState<readonly ForeignCurrency[]>([]);

  const refresh = useCallback(async () => {
    // Si la consulta falla el aviso simplemente no se muestra: no bloquea la pantalla.
    setItems(await listForeignCurrencies(db).catch(() => []));
  }, [db]);

  /** Convierte todos los movimientos de `from`; devuelve false si no pudo hacerse. */
  const convert = useCallback(
    async (from: string, rate: string) => {
      try {
        await convertForeignCurrency(db, { from, rate });
      } catch {
        return false; // la pantalla muestra el aviso de error
      }
      await refresh();
      return true;
    },
    [db, refresh],
  );

  return { items, refresh, convert };
}
