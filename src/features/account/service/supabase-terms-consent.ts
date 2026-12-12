import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

import { AppError } from '@/core/errors';

import {
  TERMS_VERSION_PATTERN,
  type TermsConsentRecord,
  type TermsConsentStore,
} from './terms-consent';

const UNIQUE_VIOLATION = '23505';

const rowSchema = z.object({
  user_id: z.uuid(),
  terms_version: z.string().min(5).max(32).regex(TERMS_VERSION_PATTERN),
  accepted_at: z.iso.datetime({ offset: true }),
});

function toRecord(row: z.infer<typeof rowSchema>): TermsConsentRecord {
  return {
    userId: row.user_id,
    termsVersion: row.terms_version,
    acceptedAt: new Date(row.accepted_at).toISOString(),
  };
}

/** Adapta `public.terms_consent`. Un conflicto de versión devuelve la fila ya guardada. */
export function createSupabaseTermsConsentStore(
  client: Pick<SupabaseClient, 'from'>,
): TermsConsentStore {
  async function listByUser(userId: string): Promise<readonly TermsConsentRecord[]> {
    const { data, error } = await client
      .from('terms_consent')
      .select('user_id, terms_version, accepted_at')
      .eq('user_id', userId)
      .order('accepted_at', { ascending: false });
    const parsed = z.array(rowSchema).safeParse(data ?? []);
    if (error || !parsed.success) {
      throw new AppError('VALIDATION', 'Terms consent could not be read');
    }
    return parsed.data.map(toRecord);
  }

  return {
    listByUser,
    async save(record) {
      const inserted = await client.from('terms_consent').insert({
        user_id: record.userId,
        terms_version: record.termsVersion,
        accepted_at: record.acceptedAt,
      });
      if (!inserted.error) return record;
      if (inserted.error.code === UNIQUE_VIOLATION) {
        const existing = (await listByUser(record.userId)).find(
          (item) => item.termsVersion === record.termsVersion,
        );
        if (existing) return existing;
      }
      throw new AppError('VALIDATION', 'Terms consent was not recorded');
    },
  };
}
