import { useCallback, useEffect, useRef, useState } from 'react';

import type { MovementKind } from '@/db/database';
import { useDatabase } from '@/db/provider';
import { listCategories, type CategoryRow } from '@/features/categories';
import type { RecurringRule } from '../data/recurring-repository';
import { createExpoRecurringReminders } from '../service/expo-recurring-reminders';
import { createRecurringService } from '../service/recurring-service';

export interface RuleDraft {
  kind: MovementKind;
  amount_minor: number;
  category_id: string;
  frequency: RecurringRule['frequency'];
  next_due: string;
  remind_days_before: number;
}

export const LOCALE = 'es-DO';
export const REMIND_OPTIONS = [0, 1, 3, 7] as const;
const reminders = createExpoRecurringReminders();

/** ViewModel de recurrentes: lista, alta, edicion, pausa y borrado de reglas. */
export function useRecurring() {
  const db = useDatabase();
  const [rules, setRules] = useState<RecurringRule[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [saveError, setSaveError] = useState(false);
  const alive = useRef(true);

  const reload = useCallback(async () => {
    try {
      const service = createRecurringService(db, reminders);
      const [nextRules, nextCategories] = await Promise.all([
        service.listRules(),
        listCategories(db),
      ]);
      if (!alive.current) return;
      setRules(nextRules);
      setCategories(nextCategories);
      setStatus('ready');
    } catch {
      if (alive.current) setStatus('error');
    }
  }, [db]);

  useEffect(() => {
    alive.current = true;
    void Promise.resolve().then(reload);
    return () => {
      alive.current = false;
    };
  }, [reload]);

  /** Ejecuta una escritura y recarga; devuelve false si falla. */
  const run = useCallback(
    async (write: (service: ReturnType<typeof createRecurringService>) => Promise<unknown>) => {
      setSaveError(false);
      try {
        await write(createRecurringService(db, reminders));
        await reload();
        return true;
      } catch {
        if (alive.current) setSaveError(true);
        return false;
      }
    },
    [db, reload],
  );

  return {
    rules,
    categories,
    status,
    saveError,
    clearSaveError: () => setSaveError(false),
    retry: () => {
      setStatus('loading');
      void reload();
    },
    create: (draft: RuleDraft) => run((s) => s.createRule(draft)),
    update: (id: string, draft: RuleDraft) => run((s) => s.updateRule(id, draft)),
    setActive: (id: string, active: boolean) =>
      run((s) => s.updateRule(id, { active: active ? 1 : 0 })),
    remove: (id: string) => run((s) => s.deleteRule(id)),
  };
}
