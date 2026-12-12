import { z } from 'zod';

import { AppError } from '@/core/errors';
import { legalConsentSchema, type LegalConsent } from '@/core/legal-consent';

const credentials = z.object({ email: z.email(), password: z.string().min(1) });
const registration = credentials.extend({ consent: legalConsentSchema });

export interface AccountRemote {
  register(email: string, password: string, consent: LegalConsent): Promise<void>;
  login(email: string, password: string): Promise<void>;
  /** Copia a `terms_consent` el consentimiento guardado en la sesión, si todavía no está. */
  flushPendingConsent(): Promise<void>;
  logout(): Promise<void>;
  deleteAccount(): Promise<void>;
  clearSession(): Promise<void>;
}

/** Ejecuta las operaciones de cuenta con persistencia y red inyectadas. */
export function createAccountService(remote: AccountRemote, wipeLocalData: () => Promise<void>) {
  function parse(input: unknown) {
    const result = credentials.safeParse(input);
    if (!result.success) throw new AppError('VALIDATION', 'Invalid credentials');
    return result.data;
  }

  return {
    async register(input: unknown) {
      const result = registration.safeParse(input);
      if (!result.success) throw new AppError('VALIDATION', 'Invalid registration');
      const { email, password, consent } = result.data;
      await remote.register(email, password, consent);
    },
    async login(input: unknown) {
      const { email, password } = parse(input);
      await remote.login(email, password);
    },
    flushPendingConsent: () => remote.flushPendingConsent(),
    logout: () => remote.logout(),
    async deleteAccount() {
      await remote.deleteAccount();
      try {
        await wipeLocalData();
      } finally {
        await remote.clearSession();
      }
    },
  };
}
