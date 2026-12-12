import { z } from 'zod';

/**
 * Versión vigente de los Términos y de la Política de privacidad.
 * `public.terms_consent.terms_version` (T-040) exige semver `major.minor.patch`
 * de 5 a 32 caracteres. La versión inicial es `1.0.0`.
 */
export const LEGAL_CONSENT_VERSION = '1.0.0';

/** Mismo patrón que el check `terms_consent_version_format`. */
export const TERMS_VERSION_PATTERN = /^[0-9]+\.[0-9]+\.[0-9]+$/;

/**
 * Claves de `user_metadata` en el alta de Supabase.
 * T-040 puede leerlas o moverlas a `public.terms_consent` sin cambiar `{ version, acceptedAt }`.
 */
export const LEGAL_CONSENT_METADATA_KEYS = {
  version: 'legal_consent_version',
  acceptedAt: 'legal_consent_accepted_at',
} as const;

/** Aceptación explícita de los textos legales vigentes. */
export interface LegalConsent {
  readonly version: typeof LEGAL_CONSENT_VERSION;
  /** Momento de la aceptación en ISO-8601, UTC (`YYYY-MM-DDTHH:mm:ss.sssZ`). */
  readonly acceptedAt: string;
}

/** Formato que acepta la tabla: `major.minor.patch`, longitud 5–32. */
export const termsVersionSchema = z.string().min(5).max(32).regex(TERMS_VERSION_PATTERN);

export const legalConsentSchema = z.object({
  version: termsVersionSchema.pipe(z.literal(LEGAL_CONSENT_VERSION)),
  acceptedAt: z.iso.datetime(),
});

/** Construye el consentimiento en el instante en que la persona confirma el alta. */
export function createLegalConsent(now: Date = new Date()): LegalConsent {
  return legalConsentSchema.parse({
    version: LEGAL_CONSENT_VERSION,
    acceptedAt: now.toISOString(),
  });
}
