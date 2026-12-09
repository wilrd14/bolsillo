import type { SchedulableTriggerInputTypes } from 'expo-notifications';

import { es } from '@/core/strings/es';
import type { RecurringReminders } from './schedule';

type ExpoNotifications = Pick<
  typeof import('expo-notifications'),
  'cancelScheduledNotificationAsync' | 'scheduleNotificationAsync'
> & { SchedulableTriggerInputTypes: { DATE: SchedulableTriggerInputTypes.DATE } };

/** Usa un ID estable para que Expo reemplace el aviso pendiente de la misma regla. */
export function createExpoRecurringReminders(
  loadNotifications: () => Promise<ExpoNotifications> = () => import('expo-notifications'),
): RecurringReminders {
  return {
    async replace(ruleId, date) {
      const notifications = await loadNotifications();
      const identifier = `recurring-${ruleId}`;
      if (date === null) {
        await notifications.cancelScheduledNotificationAsync(identifier);
        return;
      }
      await notifications.scheduleNotificationAsync({
        identifier,
        content: { title: es.recurring.reminderTitle },
        trigger: { type: notifications.SchedulableTriggerInputTypes.DATE, date },
      });
    },
  };
}
