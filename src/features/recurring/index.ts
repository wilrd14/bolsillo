/** API publica de reglas recurrentes. */
export { createRecurringService } from './service/recurring-service';
export { createExpoRecurringReminders } from './service/expo-recurring-reminders';
export type { RecurringReminders } from './service/schedule';
export type { RecurringRule } from './data/recurring-repository';

export { RecurringScreen } from './ui/RecurringScreen';

/** Arranque local de recurrentes bajo DatabaseProvider. */
export { useRecurringStartup } from './model/use-recurring-startup';
