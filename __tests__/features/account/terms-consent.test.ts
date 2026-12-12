import fs from 'node:fs';
import path from 'node:path';

import type { SupabaseClient } from '@supabase/supabase-js';

import { createSupabaseTermsConsentStore } from '@/features/account/service/supabase-terms-consent';
import {
  CURRENT_TERMS_VERSION,
  createTermsConsentService,
  type TermsConsentRecord,
  type TermsConsentStore,
} from '@/features/account/service/terms-consent';

const userId = '11111111-1111-4111-8111-111111111111';
const otherUserId = '22222222-2222-4222-8222-222222222222';
const acceptedAt = '2026-12-12T15:00:00.000Z';
const earlier = '2026-01-01T00:00:00.000Z';

function memoryStore(seed: TermsConsentRecord[] = []): TermsConsentStore & {
  readonly saved: TermsConsentRecord[];
} {
  const saved = [...seed];
  return {
    saved,
    async save(record) {
      const existing = saved.find(
        (item) => item.userId === record.userId && item.termsVersion === record.termsVersion,
      );
      if (existing) return existing;
      saved.push(record);
      return record;
    },
    async listByUser(id) {
      return saved.filter((item) => item.userId === id);
    },
  };
}

describe('aceptación de términos', () => {
  it('registra la versión y la fecha y luego informa que esa versión está aceptada', async () => {
    const store = memoryStore();
    const service = createTermsConsentService(store);

    await expect(
      service.recordAcceptance({ userId, termsVersion: '1.2.0', acceptedAt }),
    ).resolves.toEqual({ userId, termsVersion: '1.2.0', acceptedAt });

    await expect(service.acceptanceStatus({ userId, requiredVersion: '1.2.0' })).resolves.toEqual({
      userId,
      requiredVersion: '1.2.0',
      accepted: true,
      acceptedAt,
      latest: { userId, termsVersion: '1.2.0', acceptedAt },
    });
    expect(store.saved).toHaveLength(1);
  });

  it('usa la versión vigente cuando el estado no pide otra', async () => {
    const service = createTermsConsentService(memoryStore());
    await service.recordAcceptance({
      userId,
      termsVersion: CURRENT_TERMS_VERSION,
      acceptedAt,
    });
    await expect(service.acceptanceStatus({ userId })).resolves.toMatchObject({
      requiredVersion: CURRENT_TERMS_VERSION,
      accepted: true,
      acceptedAt,
    });
  });

  it('no duplica la misma versión y conserva la primera fecha', async () => {
    const store = memoryStore();
    const save = jest.spyOn(store, 'save');
    const service = createTermsConsentService(store);

    await service.recordAcceptance({ userId, termsVersion: '1.0.0', acceptedAt: earlier });
    await expect(
      service.recordAcceptance({ userId, termsVersion: '1.0.0', acceptedAt }),
    ).resolves.toEqual({ userId, termsVersion: '1.0.0', acceptedAt: earlier });

    expect(save).toHaveBeenCalledTimes(1);
    expect(store.saved).toEqual([{ userId, termsVersion: '1.0.0', acceptedAt: earlier }]);
  });

  it('devuelve la fila existente si el almacén resuelve el conflicto', async () => {
    const stored = { userId, termsVersion: '1.0.0', acceptedAt: earlier };
    const service = createTermsConsentService({
      listByUser: async () => [],
      save: async () => stored,
    });
    await expect(
      service.recordAcceptance({ userId, termsVersion: '1.0.0', acceptedAt }),
    ).resolves.toEqual(stored);
  });

  it('permite otra versión y no mezcla usuarios', async () => {
    const service = createTermsConsentService(
      memoryStore([
        { userId: otherUserId, termsVersion: '2.0.0', acceptedAt },
        { userId, termsVersion: '1.0.0', acceptedAt: earlier },
      ]),
    );

    await service.recordAcceptance({ userId, termsVersion: '2.0.0', acceptedAt });
    await expect(
      service.acceptanceStatus({ userId, requiredVersion: '2.0.0' }),
    ).resolves.toMatchObject({
      accepted: true,
      acceptedAt,
      latest: { userId, termsVersion: '2.0.0', acceptedAt },
    });
    await expect(
      service.acceptanceStatus({ userId, requiredVersion: '3.0.0' }),
    ).resolves.toMatchObject({
      accepted: false,
      acceptedAt: null,
      latest: { userId, termsVersion: '2.0.0', acceptedAt },
    });
  });

  it('ignora filas de otro usuario que un almacén defectuoso pudiera devolver', async () => {
    const service = createTermsConsentService({
      listByUser: async () => [{ userId: otherUserId, termsVersion: '1.0.0', acceptedAt }],
      save: async (record) => record,
    });
    await expect(
      service.acceptanceStatus({ userId, requiredVersion: '1.0.0' }),
    ).resolves.toMatchObject({
      accepted: false,
      latest: null,
    });
  });

  it.each(['', '1', '1.0', 'v1.0.0', '1.0.0-beta', '1.0.0 ', 'latest'])(
    'rechaza la versión %j sin tocar el almacén',
    async (termsVersion) => {
      const store = memoryStore();
      const save = jest.spyOn(store, 'save');
      const service = createTermsConsentService(store);
      await expect(
        service.recordAcceptance({ userId, termsVersion, acceptedAt }),
      ).rejects.toMatchObject({ code: 'VALIDATION' });
      await expect(
        service.acceptanceStatus({ userId, requiredVersion: termsVersion }),
      ).rejects.toMatchObject({ code: 'VALIDATION' });
      expect(save).not.toHaveBeenCalled();
    },
  );

  it('rechaza usuario o fecha inválidos', async () => {
    const service = createTermsConsentService(memoryStore());
    await expect(
      service.recordAcceptance({ userId: 'no-es-uuid', termsVersion: '1.0.0', acceptedAt }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(
      service.recordAcceptance({ userId, termsVersion: '1.0.0', acceptedAt: '2026-12-12' }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(service.acceptanceStatus({ userId: 'no-es-uuid' })).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });

  it('informa aceptado en falso cuando el usuario no tiene registros', async () => {
    const service = createTermsConsentService(memoryStore());
    await expect(service.acceptanceStatus({ userId })).resolves.toEqual({
      userId,
      requiredVersion: CURRENT_TERMS_VERSION,
      accepted: false,
      acceptedAt: null,
      latest: null,
    });
  });
});

describe('almacén de Supabase', () => {
  type Row = { user_id: string; terms_version: string; accepted_at: string };

  function client(rows: Row[], insertError: { code: string; message: string } | null = null) {
    return {
      from(table: string) {
        expect(table).toBe('terms_consent');
        return {
          insert: async (row: Row) => {
            if (insertError) return { error: insertError };
            rows.push(row);
            return { error: null };
          },
          select: () => ({
            eq: (_column: string, id: string) => ({
              order: async () => ({
                data: rows.filter((row) => row.user_id === id),
                error: null,
              }),
            }),
          }),
        };
      },
    } as unknown as Pick<SupabaseClient, 'from'>;
  }

  it('inserta y lee el consentimiento del usuario', async () => {
    const store = createSupabaseTermsConsentStore(client([]));
    await expect(store.save({ userId, termsVersion: '1.0.0', acceptedAt })).resolves.toEqual({
      userId,
      termsVersion: '1.0.0',
      acceptedAt,
    });
    await expect(store.listByUser(userId)).resolves.toEqual([
      { userId, termsVersion: '1.0.0', acceptedAt },
    ]);
  });

  it('en un duplicado devuelve la fila original y no la fecha nueva', async () => {
    const rows: Row[] = [{ user_id: userId, terms_version: '1.0.0', accepted_at: earlier }];
    const store = createSupabaseTermsConsentStore(
      client(rows, { code: '23505', message: 'duplicate key' }),
    );
    await expect(store.save({ userId, termsVersion: '1.0.0', acceptedAt })).resolves.toEqual({
      userId,
      termsVersion: '1.0.0',
      acceptedAt: earlier,
    });
    expect(rows).toHaveLength(1);
  });

  it('traduce un fallo de escritura o de lectura a VALIDATION', async () => {
    const failingInsert = createSupabaseTermsConsentStore(
      client([], { code: '42501', message: 'permission denied' }),
    );
    await expect(
      failingInsert.save({ userId, termsVersion: '1.0.0', acceptedAt }),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
    });

    const failingRead = {
      from: () => ({
        select: () => ({
          eq: () => ({
            order: async () => ({ data: null, error: { message: 'unavailable' } }),
          }),
        }),
      }),
    } as unknown as Pick<SupabaseClient, 'from'>;
    await expect(
      createSupabaseTermsConsentStore(failingRead).listByUser(userId),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });
});

describe('capas', () => {
  const root = path.resolve(__dirname, '../../..');

  function filesUnder(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return filesUnder(full);
      return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
    });
  }

  it('src/db no importa features', () => {
    const forbidden = /from\s+['"][^'"]*features(?:\/|['"])/;
    for (const file of filesUnder(path.join(root, 'src/db'))) {
      expect(fs.readFileSync(file, 'utf8')).not.toMatch(forbidden);
    }
  });

  it('el servicio de consentimiento no depende de la base local, la ui ni Supabase', () => {
    const source = fs.readFileSync(
      path.join(root, 'src/features/account/service/terms-consent.ts'),
      'utf8',
    );
    expect(source).not.toMatch(
      /from\s+['"](?:@\/db|@\/ui|@supabase|@\/features\/account\/(?:ui|model))/,
    );
  });

  it('el adaptador remoto no importa src/db ni la ui', () => {
    const source = fs.readFileSync(
      path.join(root, 'src/features/account/service/supabase-terms-consent.ts'),
      'utf8',
    );
    expect(source).not.toMatch(/from\s+['"](?:@\/db|@\/ui|@\/features\/account\/(?:ui|model))/);
  });
});
