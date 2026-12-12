import {
  createLegalConsent,
  LEGAL_CONSENT_METADATA_KEYS,
  LEGAL_CONSENT_VERSION,
  legalConsentSchema,
  termsVersionSchema,
} from '@/core/legal-consent';

it('builds an ISO-8601 consent for the current legal version', () => {
  const consent = createLegalConsent(new Date('2026-12-12T15:04:05.006Z'));
  expect(LEGAL_CONSENT_VERSION).toBe('1.0.0');
  expect(consent).toEqual({
    version: '1.0.0',
    acceptedAt: '2026-12-12T15:04:05.006Z',
  });
  expect(legalConsentSchema.safeParse(consent).success).toBe(true);
  expect(termsVersionSchema.safeParse('1.0.0').success).toBe(true);
  expect(termsVersionSchema.safeParse('2026-12-12').success).toBe(false);
  expect(termsVersionSchema.safeParse('1.0').success).toBe(false);
  expect(
    legalConsentSchema.safeParse({ version: '2.0.0', acceptedAt: consent.acceptedAt }).success,
  ).toBe(false);
});

it('keeps the user-metadata keys the backend can read', () => {
  expect(LEGAL_CONSENT_METADATA_KEYS).toEqual({
    version: 'legal_consent_version',
    acceptedAt: 'legal_consent_accepted_at',
  });
});
