import { z } from 'zod';

/**
 * Versión vigente de los Términos y de la Política de privacidad.
 * Cambiarla cuando cambie el texto: T-040 persiste este valor tal cual.
 */
export const LEGAL_CONSENT_VERSION = '2026-12-12';

/**
 * Claves de `user_metadata` en el alta de Supabase.
 * T-040 puede leerlas o moverlas a una columna sin cambiar el contrato de la app.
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

export const legalConsentSchema = z.object({
  version: z.literal(LEGAL_CONSENT_VERSION),
  acceptedAt: z.iso.datetime(),
});

/** Construye el consentimiento en el instante en que la persona confirma el alta. */
export function createLegalConsent(now: Date = new Date()): LegalConsent {
  return legalConsentSchema.parse({
    version: LEGAL_CONSENT_VERSION,
    acceptedAt: now.toISOString(),
  });
}
