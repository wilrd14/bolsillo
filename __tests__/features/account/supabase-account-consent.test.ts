import type { SupabaseClient } from '@supabase/supabase-js';

import { LEGAL_CONSENT_VERSION, type LegalConsent } from '@/core/legal-consent';
import { createSupabaseAccount } from '@/features/account/service/supabase-account';
import { CURRENT_TERMS_VERSION } from '@/features/account/service/terms-consent';

const userId = '11111111-1111-4111-8111-111111111111';
const acceptedAt = '2026-12-12T15:04:05.006Z';
const consent: LegalConsent = { version: LEGAL_CONSENT_VERSION, acceptedAt };

interface ConsentRow {
  user_id: string;
  terms_version: string;
  accepted_at: string;
}

interface SessionUser {
  id: string;
  email: string;
  user_metadata: Record<string, string>;
}

function metadata(version = LEGAL_CONSENT_VERSION, at = acceptedAt) {
  return {
    legal_consent_version: version,
    legal_consent_accepted_at: at,
  };
}

function sessionUser(meta: Record<string, string> = metadata()): SessionUser {
  return { id: userId, email: 'ana@example.com', user_metadata: meta };
}

function createHarness() {
  const rows: ConsentRow[] = [];
  let session: { user: SessionUser } | null = null;
  const signUps: unknown[] = [];

  const client = {
    from(table: string) {
      if (table !== 'terms_consent') throw new Error(table);
      return {
        select: () => ({
          eq: (_column: string, id: string) => ({
            order: async () => ({
              data: rows.filter((row) => row.user_id === id),
              error: null,
            }),
          }),
        }),
        insert: async (row: ConsentRow) => {
          const duplicate = rows.some(
            (item) => item.user_id === row.user_id && item.terms_version === row.terms_version,
          );
          if (duplicate) return { error: { code: '23505', message: 'duplicate' } };
          rows.push(row);
          return { error: null };
        },
      };
    },
    functions: { invoke: async () => ({ error: null }) },
    auth: {
      signUp: async (input: unknown) => {
        signUps.push(input);
        return { data: { user: session?.user ?? sessionUser(), session }, error: null };
      },
      signInWithPassword: async () => ({ data: { session }, error: null }),
      getSession: async () => ({ data: { session }, error: null }),
      signOut: async () => ({ error: null }),
    },
  };

  return {
    rows,
    signUps,
    setSession(next: { user: SessionUser } | null) {
      session = next;
    },
    account: createSupabaseAccount(
      client as unknown as Pick<SupabaseClient, 'auth' | 'functions' | 'from'>,
    ),
  };
}

it('keeps a single current terms version for the app and the table', () => {
  expect(CURRENT_TERMS_VERSION).toBe(LEGAL_CONSENT_VERSION);
  expect(CURRENT_TERMS_VERSION).toBe('1.0.0');
});

it('writes terms_consent immediately when sign-up returns a session', async () => {
  const harness = createHarness();
  harness.setSession({ user: sessionUser() });

  await harness.account.register('ana@example.com', 'secreto123', consent);

  expect(harness.signUps).toHaveLength(1);
  expect(harness.rows).toEqual([
    { user_id: userId, terms_version: '1.0.0', accepted_at: acceptedAt },
  ]);
  await harness.account.flushPendingConsent();
  expect(harness.rows).toHaveLength(1);
});

it('keeps consent in metadata until sign-in, then records it once', async () => {
  const harness = createHarness();

  await harness.account.register('ana@example.com', 'secreto123', consent);
  expect(harness.rows).toHaveLength(0);
  expect(JSON.stringify(harness.signUps[0])).toContain('legal_consent_version');
  expect(JSON.stringify(harness.signUps[0])).toContain('1.0.0');

  harness.setSession({ user: sessionUser() });
  await harness.account.login('ana@example.com', 'secreto123');
  expect(harness.rows).toEqual([
    { user_id: userId, terms_version: '1.0.0', accepted_at: acceptedAt },
  ]);

  await harness.account.flushPendingConsent();
  await harness.account.login('ana@example.com', 'secreto123');
  expect(harness.rows).toHaveLength(1);
});

it('flushes consent saved on the hydrated session without a second row', async () => {
  const harness = createHarness();
  harness.setSession({ user: sessionUser() });

  await harness.account.flushPendingConsent();
  await harness.account.flushPendingConsent();

  expect(harness.rows).toEqual([
    { user_id: userId, terms_version: '1.0.0', accepted_at: acceptedAt },
  ]);
});
