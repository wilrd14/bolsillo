import { createDeleteAccountHandler } from './handler.ts';

Deno.test('verifica el JWT y borra primero los objetos del propietario', async () => {
  const calls: string[] = [];
  const handle = createDeleteAccountHandler({
    identify: async (token) => (token === 'synthetic' ? 'owner' : null),
    removeReceipts: async (user) => {
      calls.push(`storage:${user}`);
    },
    removeUser: async (user) => {
      calls.push(`auth:${user}`);
    },
  });
  const url = 'https://example.test/delete-account';
  const unauthorized = await handle(new Request(url, { method: 'POST' }));
  if (unauthorized.status !== 401 || calls.length) throw new Error('Authorization bypass');
  const response = await handle(
    new Request(url, {
      method: 'POST',
      headers: { Authorization: 'Bearer synthetic' },
      body: JSON.stringify({ userId: 'another-user' }),
    }),
  );
  if (response.status !== 204 || calls.join() !== 'storage:owner,auth:owner') {
    throw new Error('Wrong deletion order or scope');
  }
});

Deno.test('conserva el usuario si no se pudo borrar su Storage', async () => {
  let deleted = false;
  const handle = createDeleteAccountHandler({
    identify: async () => 'owner',
    removeReceipts: async () => {
      throw new Error('Unavailable');
    },
    removeUser: async () => {
      deleted = true;
    },
  });
  const response = await handle(
    new Request('https://example.test', {
      method: 'POST',
      headers: { Authorization: 'Bearer synthetic' },
    }),
  );
  if (response.status !== 500 || deleted) throw new Error('Auth deleted before Storage');
});

function deletion(failing: 'receipts' | 'user' | null) {
  const lines: unknown[][] = [];
  const handle = createDeleteAccountHandler(
    {
      identify: async () => 'owner-secret-id',
      removeReceipts: async () => {
        if (failing === 'receipts') throw new Error('boom owner-secret-id');
      },
      removeUser: async () => {
        if (failing === 'user') throw new Error('boom owner-secret-id');
      },
    },
    (...args) => lines.push(args),
  );
  const request = new Request('https://example.test', {
    method: 'POST',
    headers: { Authorization: 'Bearer synthetic-token' },
  });
  return { lines, run: () => handle(request) };
}

for (const failing of ['receipts', 'user'] as const) {
  Deno.test(`registra el fallo de ${failing} sin datos personales`, async () => {
    const { lines, run } = deletion(failing);
    if ((await run()).status !== 500) throw new Error('Expected 500');
    const text = JSON.stringify(lines);
    if (lines.length !== 1 || lines[0][0] !== 'delete_failed') throw new Error('Not logged');
    if (text.includes('owner-secret-id') || text.includes('synthetic-token')) {
      throw new Error('Personal data in log');
    }
  });
}

Deno.test('no registra error cuando el borrado tiene éxito', async () => {
  const { lines, run } = deletion(null);
  if ((await run()).status !== 204 || lines.length) throw new Error('Unexpected log');
});
