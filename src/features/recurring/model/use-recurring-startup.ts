import { useEffect, useRef } from 'react';

import { AppError, type AppErrorCode } from '@/core/errors';
import { createLogger } from '@/core/logger';
import { useDatabase } from '@/db/provider';
import { createExpoRecurringReminders } from '../service/expo-recurring-reminders';
import { createRecurringService } from '../service/recurring-service';

const expoReminders = createExpoRecurringReminders();
/** Genera vencimientos al montar bajo DatabaseProvider y comunica fallos al destino de logs. */
export function useRecurringStartup(
  currency: string,
  logError: (code?: AppErrorCode) => void,
  reminders = expoReminders,
): void {
  const db = useDatabase();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const logger = createLogger((_, code) => logError(code));
    void createRecurringService(db, reminders)
      .generateDue(currency)
      .catch((error: unknown) => {
        if (error instanceof AppError) logger.error(error.code);
        else logError();
      });
  }, [currency, db, logError, reminders]);
}
