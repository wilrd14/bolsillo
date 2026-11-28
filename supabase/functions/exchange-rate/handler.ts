import { z } from 'zod';

const requestSchema = z.strictObject({
  from: z.string().regex(/^[A-Z]{3}$/),
  to: z.string().regex(/^[A-Z]{3}$/),
});

const decimal = z
  .string()
  .regex(/^\d+(\.\d+)?$/)
  .nullable();
const upstreamSchema = z.object({
  data: z.array(
    z.object({
      buy: decimal,
      sell: decimal,
      stale: z.boolean(),
      entityName: z.string(),
      publishedAt: z.string().nullable().optional(),
    }),
  ),
});

const errors = {
  unsupported_pair: [400, 'Par de monedas no soportado.'],
  no_rate: [404, 'No hay una tasa disponible.'],
  rate_limited: [429, 'Demasiadas solicitudes de tasas.'],
  upstream_error: [502, 'No se pudo obtener la tasa.'],
} as const;

type ErrorCode = keyof typeof errors;

function fail(code: ErrorCode) {
  const [status, message] = errors[code];
  return Response.json({ error: { code, message } }, { status });
}

const SCALE = 1_000_000n;

/** Texto decimal a enteros de 1e-6, redondeo half-up. */
function toMicro(value: string): bigint {
  const [whole, fraction = ''] = value.split('.');
  const padded = (fraction + '0000000').slice(0, 7);
  const micro = BigInt(whole) * SCALE + BigInt(padded.slice(0, 6));
  return padded[6] >= '5' ? micro + 1n : micro;
}

function format(micro: bigint) {
  return `${micro / SCALE}.${(micro % SCALE).toString().padStart(6, '0')}`;
}

export type UpstreamResult = { status: number; body: unknown };

type Dependencies = {
  best: (currency: string, operation: 'buy' | 'sell') => Promise<UpstreamResult>;
  now?: () => number;
  log?: (code: ErrorCode | 'ok', elapsedMs: number) => void;
};

const CACHE_TTL_MS = 30 * 60 * 1000;

/** Construye el handler HTTP con dependencias sustituibles en pruebas. */
export function createHandler(deps: Dependencies) {
  const now = deps.now ?? Date.now;
  // shortcut: caché por instancia de la función, se pierde al reciclarla; mover a tabla si hace falta.
  const cache = new Map<string, { at: number; response: Record<string, unknown> }>();

  async function quote(from: string, to: string) {
    const selling = to === 'DOP'; // el usuario vende divisas: gana lo que paga la entidad (`buy`)
    const [currency, operation] = selling ? [from, 'sell' as const] : [to, 'buy' as const];
    const key = `${from}>${to}`;
    const hit = cache.get(key);
    if (hit && now() - hit.at < CACHE_TTL_MS) return Response.json(hit.response);

    const upstream = await deps.best(currency, operation);
    if (upstream.status === 429) return fail('rate_limited');
    if (upstream.status < 200 || upstream.status >= 300) return fail('upstream_error');
    const parsed = upstreamSchema.safeParse(upstream.body);
    if (!parsed.success) return fail('upstream_error');

    const field = selling ? 'buy' : 'sell';
    const entry = parsed.data.data.find((item) => item[field] !== null && !item.stale);
    const value = entry?.[field];
    if (!entry || !value) return fail('no_rate');
    const micro = toMicro(value);
    if (micro === 0n) return fail('no_rate');

    const rate = selling ? micro : (SCALE * SCALE + micro / 2n) / micro;
    if (rate === 0n) return fail('no_rate');
    const response = {
      rate: format(rate),
      from,
      to,
      source: 'Divisa.do',
      entity: entry.entityName,
      publishedAt: entry.publishedAt ?? null,
      checkedAt: new Date(now()).toISOString(),
    };
    cache.set(key, { at: now(), response });
    return Response.json(response);
  }

  return async (request: Request) => {
    const started = performance.now();
    async function run() {
      if (request.method !== 'POST') return fail('unsupported_pair');
      const body = requestSchema.safeParse(await request.json().catch(() => undefined));
      if (!body.success) return fail('unsupported_pair');
      const { from, to } = body.data;
      if ((from === 'DOP') === (to === 'DOP')) return fail('unsupported_pair');
      return quote(from, to);
    }
    const response = await run().catch(() => fail('upstream_error'));
    const code = (Object.keys(errors) as ErrorCode[]).find(
      (key) => errors[key][0] === response.status,
    );
    deps.log?.(code ?? 'ok', Math.round(performance.now() - started));
    return response;
  };
}
