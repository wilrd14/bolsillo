import { createHandler } from './handler.ts';

const apiKey = Deno.env.get('DIVISA_API_KEY');
if (!apiKey) throw new Error('Missing server configuration: DIVISA_API_KEY');

const encoder = new TextEncoder();

Deno.serve(
  createHandler({
    async best(currency, operation) {
      const response = await fetch(
        `https://api.divisa.do/v1/rates/best?currency=${currency}&operation=${operation}`,
        { headers: { Authorization: `Bearer ${apiKey}` } },
      );
      return { status: response.status, body: await response.json().catch(() => null) };
    },
    log(code, elapsedMs) {
      Deno.stdout.writeSync(encoder.encode(JSON.stringify({ code, elapsed_ms: elapsedMs }) + '\n'));
    },
  }),
);
