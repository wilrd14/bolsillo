import type { Database } from '@/db/database';

/** Lectura y escritura de preferencias clave/valor en `app_settings`. */
export function createSettingsRepository(db: Database) {
  return {
    async get(key: string): Promise<string | undefined> {
      const [row] = await db.getAllAsync<{ value: string }>(
        'SELECT value FROM app_settings WHERE key = ?',
        key,
      );
      return row?.value;
    },

    set(key: string, value: string) {
      return db.runAsync(
        'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        key,
        value,
      );
    },
  };
}
