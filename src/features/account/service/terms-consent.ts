import { z } from 'zod';

import { AppError } from '@/core/errors';
import {
  LEGAL_CONSENT_VERSION,
  TERMS_VERSION_PATTERN,
  termsVersionSchema,
} from '@/core/legal-consent';

/** Misma cadena que `LEGAL_CONSENT_VERSION`. Una sola versión vigente para la app y la tabla. */
export const CURRENT_TERMS_VERSION = LEGAL_CONSENT_VERSION;

export { TERMS_VERSION_PATTERN };

const acceptanceSchema = z.object({
  userId: z.uuid(),
  termsVersion: termsVersionSchema,
  acceptedAt: z.iso.datetime({ offset: true }).transform((value) => new Date(value).toISOString()),
});

const statusSchema = z.object({
  userId: z.uuid(),
  requiredVersion: termsVersionSchema.optional(),
});

export interface TermsConsentRecord {
  readonly userId: string;
  readonly termsVersion: string;
  readonly acceptedAt: string;
}

export interface TermsAcceptanceStatus {
  readonly userId: string;
  readonly requiredVersion: string;
  readonly accepted: boolean;
  readonly acceptedAt: string | null;
  readonly latest: TermsConsentRecord | null;
}

/** Persistencia inyectada. Supabase aplica el RLS; este puerto no conoce el cliente. */
export interface TermsConsentStore {
  save(record: TermsConsentRecord): Promise<TermsConsentRecord>;
  listByUser(userId: string): Promise<readonly TermsConsentRecord[]>;
}

function parseAcceptance(input: unknown): TermsConsentRecord {
  const result = acceptanceSchema.safeParse(input);
  if (!result.success) throw new AppError('VALIDATION', 'Invalid terms acceptance');
  return {
    userId: result.data.userId,
    termsVersion: result.data.termsVersion,
    acceptedAt: result.data.acceptedAt,
  };
}

function sameConsent(left: TermsConsentRecord, right: TermsConsentRecord): boolean {
  return left.userId === right.userId && left.termsVersion === right.termsVersion;
}

function latestOf(records: readonly TermsConsentRecord[]): TermsConsentRecord | null {
  return records.reduce<TermsConsentRecord | null>((latest, record) => {
    if (!latest || record.acceptedAt > latest.acceptedAt) return record;
    if (record.acceptedAt === latest.acceptedAt && record.termsVersion > latest.termsVersion) {
      return record;
    }
    return latest;
  }, null);
}

/** Registra la aceptación (versión y fecha) y consulta si el usuario aceptó la versión pedida. */
export function createTermsConsentService(store: TermsConsentStore) {
  async function recordsFor(userId: string): Promise<readonly TermsConsentRecord[]> {
    const records = await store.listByUser(userId);
    return records.filter((record) => record.userId === userId);
  }

  return {
    async recordAcceptance(input: unknown): Promise<TermsConsentRecord> {
      const record = parseAcceptance(input);
      const existing = (await recordsFor(record.userId)).find((item) => sameConsent(item, record));
      if (existing) return existing;
      return store.save(record);
    },

    async acceptanceStatus(input: unknown): Promise<TermsAcceptanceStatus> {
      const result = statusSchema.safeParse(input);
      if (!result.success) throw new AppError('VALIDATION', 'Invalid terms acceptance');
      const requiredVersion = result.data.requiredVersion ?? CURRENT_TERMS_VERSION;
      const records = await recordsFor(result.data.userId);
      const match = records.find((record) => record.termsVersion === requiredVersion) ?? null;
      return {
        userId: result.data.userId,
        requiredVersion,
        accepted: match !== null,
        acceptedAt: match?.acceptedAt ?? null,
        latest: latestOf(records),
      };
    },
  };
}
