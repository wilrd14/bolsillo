import { createHandler, type UpstreamResult } from './handler.ts';

function equal(actual: unknown, expected: unknown) {
  if (!Object.is(actual, expected)) {
    throw new Error(`Expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`);
  }
}

const entries = [
  { buy: null, sell: '62.10', stale: false, entityName: 'Sin compra', publishedAt: null },
  { buy: '61.40', sell: '61.50', stale: true, entityName: 'Vencida', publishedAt: null },
  {
    buy: '60.95',
    sell: '61.50',
    stale: false,
    entityName: 'Panora Exchange',
    publishedAt: '2026-11-28T13:00:00Z',
  },
  { buy: '60.00', sell: '62.00', stale: false, entityName: 'Otra', publishedAt: null },
];

function setup(result: UpstreamResult = { status: 200, body: { data: entries } }) {
  const calls: string[] = [];
  let time = 1_000;
  const handler = createHandler({
    best(currency, operation) {
      calls.push(`${currency}:${operation}`);
      return Promise.resolve(result);
    },
    now: () => time,
  });
  const call = (body: unknown, method = 'POST') =>
    handler(new Request('http://x/', { method, body: JSON.stringify(body) }));
  return { calls, call, advance: (ms: number) => (time += ms) };
}

Deno.test('selling to DOP uses the first fresh buy rate', async () => {
  const { call, calls } = setup();
  const response = await call({ from: 'USD', to: 'DOP' });
  equal(response.status, 200);
  const body = await response.json();
  equal(body.rate, '60.950000');
  equal(body.entity, 'Panora Exchange');
  equal(body.source, 'Divisa.do');
  equal(body.publishedAt, '2026-11-28T13:00:00Z');
  equal(calls[0], 'USD:sell');
});

Deno.test('buying from DOP inverts the first fresh sell rate with 6 decimals', async () => {
  const { call, calls } = setup();
  const response = await call({ from: 'DOP', to: 'USD' });
  equal(response.status, 200);
  const body = await response.json();
  equal(body.rate, '0.016103'); // 1 / 62.10
  equal(body.entity, 'Sin compra');
  equal(calls[0], 'USD:buy');
});

Deno.test('rejects pairs without exactly one DOP and malformed input', async () => {
  const { call } = setup();
  for (const body of [
    { from: 'USD', to: 'EUR' },
    { from: 'DOP', to: 'DOP' },
    { from: 'usd', to: 'DOP' },
    { from: 'USD' },
    undefined,
  ]) {
    const response = await call(body);
    equal(response.status, 400);
    equal((await response.json()).error.code, 'unsupported_pair');
  }
});

Deno.test('returns no_rate when every entry is stale or empty', async () => {
  const { call } = setup({ status: 200, body: { data: [entries[1]] } });
  const response = await call({ from: 'USD', to: 'DOP' });
  equal(response.status, 404);
  equal((await response.json()).error.code, 'no_rate');
});

Deno.test('maps upstream 429, failures and malformed bodies to stable codes', async () => {
  const cases: [UpstreamResult, number, string][] = [
    [{ status: 429, body: null }, 429, 'rate_limited'],
    [{ status: 500, body: null }, 502, 'upstream_error'],
    [{ status: 200, body: { data: [{ buy: 60.9 }] } }, 502, 'upstream_error'],
  ];
  for (const [result, status, code] of cases) {
    const response = await setup(result).call({ from: 'USD', to: 'DOP' });
    equal(response.status, status);
    equal((await response.json()).error.code, code);
  }
});

Deno.test('caches by pair for 30 minutes', async () => {
  const { call, calls, advance } = setup();
  await call({ from: 'USD', to: 'DOP' });
  await call({ from: 'USD', to: 'DOP' });
  equal(calls.length, 1);
  await call({ from: 'EUR', to: 'DOP' });
  equal(calls.length, 2);
  advance(30 * 60 * 1000);
  await call({ from: 'USD', to: 'DOP' });
  equal(calls.length, 3);
});
