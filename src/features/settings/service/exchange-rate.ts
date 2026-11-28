import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

import { getSupabaseClient } from '@/sync/supabase-client';

const suggestedRateSchema = z.object({
  rate: z.string().regex(/^\d+(\.\d{1,6})?$/),
  from: z.string(),
  to: z.string(),
  source: z.string(),
  entity: z.string(),
  publishedAt: z.string().nullable(),
  checkedAt: z.string(),
});

export type SuggestedRate = z.infer<typeof suggestedRateSchema>;

/** Tasa orientativa de la Edge Function `exchange-rate`; `null` si no hay red, falla o el par no existe. */
export async function fetchSuggestedRate(
  from: string,
  to: string,
  client: Pick<SupabaseClient, 'functions'> | undefined = undefined,
): Promise<SuggestedRate | null> {
  try {
    const { data, error } = await (client ?? getSupabaseClient()).functions.invoke<unknown>(
      'exchange-rate',
      {
        body: { from, to },
      },
    );
    if (error) return null;
    const parsed = suggestedRateSchema.safeParse(data);
    return parsed.success ? parsed.data : null;
  } catch {
    // Sin red o función caída: la tasa manual sigue funcionando.
    return null;
  }
}
