import type { Database, MovementKind, StoredRow } from '@/db/database';
import { defaultColorForIcon, suggestCategoryIcon } from '@/core/category-icons';
import { insertOutbox } from '@/db/outbox-repository';
import { createLocalId } from '@/db/local-id';
import { withDatabaseTransaction } from '@/db/transaction';

// [id, nombre, tipo, ícono (ICON_OPTIONS), color (COLOR_OPTIONS)]; los 3 primeros ya existían.
const DEFAULTS = [
  ['4765444e-b400-4ec3-9b6e-6ed0950edcd1', 'Comida', 'expense', 'restaurant', '#B45309'],
  ['c106084d-e8d2-4e36-9331-cfdaac1a6115', 'Compras', 'expense', 'cart', '#1D4ED8'],
  ['5dc9d1cc-e758-47a6-a6ce-c98605823a52', 'Transporte', 'expense', 'bus', '#0F766E'],
  ['19cd1031-c732-43da-bab5-c337bf71aac6', 'Hogar', 'expense', 'home', '#475569'],
  ['786d1b28-0e79-47a9-b768-d1781f8b0464', 'Salud', 'expense', 'medkit', '#B91C1C'],
  ['b6b2c437-de04-4bec-88c7-735498935083', 'Educación', 'expense', 'school', '#7E22CE'],
  ['74a67b49-0ae1-48f1-ae63-059805ba1954', 'Ocio', 'expense', 'game-controller', '#BE185D'],
  ['69d232ba-8a14-4bca-adba-be37bc6ad025', 'Ropa', 'expense', 'shirt', '#1D4ED8'],
  ['288cab3c-8c17-4c38-8a7c-8591f81f0578', 'Viajes', 'expense', 'airplane', '#0F766E'],
  ['62b5e1eb-1e69-4f39-bfec-cbd8c0191acf', 'Regalos', 'expense', 'gift', '#BE185D'],
  ['a71f15c5-8b65-4bc7-9c42-d9510b2c3fe6', 'Mascotas', 'expense', 'paw', '#B45309'],
  [
    '2bf6c6f2-4306-435b-b771-b3d7082f11e9',
    'Otros gastos',
    'expense',
    'ellipsis-horizontal',
    '#475569',
  ],
  ['fddd4535-7811-46dc-bc03-d0065a6af81d', 'Salario', 'income', 'cash', '#15803D'],
  ['8cea8f75-da04-41c1-ab6f-ec114f402d79', 'Negocio', 'income', 'briefcase', '#0F766E'],
  ['42917c21-7ad6-425d-a160-6fbd6998ed71', 'Inversiones', 'income', 'trending-up', '#1D4ED8'],
  [
    'e890de45-8e14-448c-ba79-6a9b578af168',
    'Otros ingresos',
    'income',
    'ellipsis-horizontal',
    '#475569',
  ],
] as const;

/**
 * Siembra las predefinidas si la tabla está vacía (p. ej. tras wipeLocalData) y rellena, una sola
 * vez y encolando el cambio, el ícono o color nulo de las predefinidas ya existentes.
 */
export async function ensureDefaultCategories(db: Database): Promise<void> {
  const [row] = await db.getAllAsync<{ total: number }>('SELECT COUNT(*) AS total FROM category');
  const now = new Date().toISOString();
  if (row.total === 0) {
    for (const [id, name, kind, icon, color] of DEFAULTS) {
      await db.runAsync(
        `INSERT OR IGNORE INTO category (id, name, kind, icon, color, is_default, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
        id,
        name,
        kind,
        icon,
        color,
        now,
        now,
      );
    }
    return;
  }
  await withDatabaseTransaction(db, async () => {
    for (const [id, , , icon, color] of DEFAULTS) {
      const { changes } = await db.runAsync(
        `UPDATE category SET icon = COALESCE(icon, ?), color = COALESCE(color, ?), updated_at = ?
         WHERE id = ? AND is_default = 1 AND (icon IS NULL OR color IS NULL)`,
        icon,
        color,
        now,
        id,
      );
      if (!changes) continue;
      const [updated] = await db.getAllAsync<StoredRow>('SELECT * FROM category WHERE id = ?', id);
      await insertOutbox(
        db,
        createLocalId(),
        'category',
        updated.deleted_at ? 'delete' : 'upsert',
        updated,
      );
    }
    // Categorías del usuario sin ícono: ícono por nombre y color si falta; nunca pisa un ícono elegido.
    const orphans = await db.getAllAsync<StoredRow & { name: string; kind: MovementKind }>(
      'SELECT * FROM category WHERE is_default = 0 AND icon IS NULL AND deleted_at IS NULL',
    );
    for (const { id, name, kind } of orphans) {
      const icon = suggestCategoryIcon(name, kind);
      await db.runAsync(
        'UPDATE category SET icon = ?, color = COALESCE(color, ?), updated_at = ? WHERE id = ?',
        icon,
        defaultColorForIcon(icon),
        now,
        id,
      );
      const [updated] = await db.getAllAsync<StoredRow>('SELECT * FROM category WHERE id = ?', id);
      await insertOutbox(db, createLocalId(), 'category', 'upsert', updated);
    }
  });
}
