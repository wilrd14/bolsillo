import type { SupabaseClient, User } from '@supabase/supabase-js';

import { AppError } from '@/core/errors';
import {
  LEGAL_CONSENT_METADATA_KEYS,
  legalConsentSchema,
  type LegalConsent,
} from '@/core/legal-consent';

import type { AccountRemote } from './account';
import { createSupabaseTermsConsentStore } from './supabase-terms-consent';
import { createTermsConsentService } from './terms-consent';

function pendingConsent(user: User | null | undefined): {
  userId: string;
  consent: LegalConsent;
} | null {
  if (!user?.id) return null;
  const metadata = user.user_metadata;
  if (!metadata || typeof metadata !== 'object') return null;
  const parsed = legalConsentSchema.safeParse({
    version: metadata[LEGAL_CONSENT_METADATA_KEYS.version],
    acceptedAt: metadata[LEGAL_CONSENT_METADATA_KEYS.acceptedAt],
  });
  if (!parsed.success) return null;
  return { userId: user.id, consent: parsed.data };
}

/** Adapta el cliente compartido al contrato de cuenta y graba el consentimiento en `terms_consent`. */
export function createSupabaseAccount(
  client: Pick<SupabaseClient, 'auth' | 'functions' | 'from'>,
): AccountRemote {
  const terms = createTermsConsentService(createSupabaseTermsConsentStore(client));

  async function check(operation: PromiseLike<{ error: unknown }>) {
    const { error } = await operation;
    if (error) throw new AppError('VALIDATION', 'Account operation failed');
  }

  async function record(userId: string, consent: LegalConsent) {
    await terms.recordAcceptance({
      userId,
      termsVersion: consent.version,
      acceptedAt: consent.acceptedAt,
    });
  }

  async function recordPending(user: User | null | undefined) {
    const pending = pendingConsent(user);
    if (!pending) return;
    await record(pending.userId, pending.consent);
  }

  return {
    async register(email, password, consent) {
      const { data, error } = await client.auth.signUp({
        email,
        password,
        options: {
          data: {
            [LEGAL_CONSENT_METADATA_KEYS.version]: consent.version,
            [LEGAL_CONSENT_METADATA_KEYS.acceptedAt]: consent.acceptedAt,
          },
        },
      });
      if (error) throw new AppError('VALIDATION', 'Account operation failed');
      // Con sesión inmediata la fila queda escrita. Sin ella, los metadatos esperan a la confirmación.
      if (data.session?.user.id) await record(data.session.user.id, consent);
    },
    async login(email, password) {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw new AppError('VALIDATION', 'Account operation failed');
      await recordPending(data.session?.user);
    },
    async flushPendingConsent() {
      const { data, error } = await client.auth.getSession();
      if (error) throw new AppError('VALIDATION', 'Account operation failed');
      await recordPending(data.session?.user);
    },
    logout: () => check(client.auth.signOut()),
    deleteAccount: () => check(client.functions.invoke('delete-account', { method: 'POST' })),
    clearSession: () => check(client.auth.signOut({ scope: 'local' })),
  };
}
