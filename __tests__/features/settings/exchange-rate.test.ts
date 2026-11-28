import { fetchSuggestedRate } from '@/features/settings/service/exchange-rate';

jest.mock('@/sync/supabase-client', () => ({ getSupabaseClient: jest.fn() }));

const good = {
  rate: '60.950000',
  from: 'USD',
  to: 'DOP',
  source: 'Divisa.do',
  entity: 'Panora Exchange',
  publishedAt: null,
  checkedAt: '2026-11-28T13:00:00.000Z',
};

const client = (invoke: jest.Mock) => ({ functions: { invoke } }) as never;

describe('fetchSuggestedRate', () => {
  it('returns a validated suggestion and calls the function with the pair', async () => {
    const invoke = jest.fn().mockResolvedValue({ data: good, error: null });
    await expect(fetchSuggestedRate('USD', 'DOP', client(invoke))).resolves.toEqual(good);
    expect(invoke).toHaveBeenCalledWith('exchange-rate', { body: { from: 'USD', to: 'DOP' } });
  });

  it('returns null on function errors, malformed bodies and thrown failures', async () => {
    const cases = [
      jest.fn().mockResolvedValue({ data: null, error: new Error('x') }),
      jest.fn().mockResolvedValue({ data: { ...good, rate: '1.1234567' }, error: null }),
      jest.fn().mockResolvedValue({ data: { rate: 1 }, error: null }),
      jest.fn().mockRejectedValue(new Error('offline')),
    ];
    for (const invoke of cases) {
      await expect(fetchSuggestedRate('USD', 'DOP', client(invoke))).resolves.toBeNull();
    }
  });
});
