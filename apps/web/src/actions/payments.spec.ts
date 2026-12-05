import { ApiClientError } from '@brewlite/api-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeConfirm, startPayment } from './payments';

const api = vi.hoisted(() => ({ paymentsControllerCreatePayment: vi.fn() }));
vi.mock('@brewlite/api-client', async () => ({
  ...(await import('../../test/api-client-error')),
  ...api,
}));
vi.mock('@/lib/api', () => ({}));
vi.mock('@/config/env.schema', () => ({ parseServerEnv: () => ({ API_URL: 'http://api.test' }) }));
vi.mock('@/lib/request-headers', () => ({ requestHeaders: async () => ({ cookie: 'a=b' }) }));

const fetchMock = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('startPayment', () => {
  it('returns a new (201) or found (200) payment; a refusal as its code; else INTERNAL', async () => {
    const payment = { id: 'pay1' };
    api.paymentsControllerCreatePayment
      .mockResolvedValueOnce({ status: 201, data: { data: payment } })
      .mockResolvedValueOnce({ status: 200, data: { data: payment } })
      .mockRejectedValueOnce(new ApiClientError(409, 'ORDER_NOT_PAYABLE', undefined, 'r'))
      .mockResolvedValueOnce({ status: 204, data: {} });
    expect(await startPayment('o1', 'k1')).toEqual({ ok: true, data: payment });
    expect(api.paymentsControllerCreatePayment).toHaveBeenCalledWith(
      { orderId: 'o1' },
      { headers: { 'Idempotency-Key': 'k1' } },
    );
    expect(await startPayment('o1', 'k1')).toEqual({ ok: true, data: payment });
    expect(await startPayment('o1', 'k1')).toEqual({
      ok: false,
      code: 'ORDER_NOT_PAYABLE',
      details: undefined,
    });
    expect(await startPayment('o1', 'k1')).toEqual({ ok: false, code: 'INTERNAL' });
  });
});

describe('fakeConfirm', () => {
  it('posts the outcome with the request’s headers', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    expect(await fakeConfirm('pay1', 'SUCCEEDED')).toEqual({ ok: true, data: undefined });
    expect(fetchMock).toHaveBeenCalledWith('http://api.test/payments/pay1/fake-confirm', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', cookie: 'a=b' },
      body: '{"outcome":"SUCCEEDED"}',
    });
  });

  it('reads the error envelope, falls back to INTERNAL without one, and on a network failure', async () => {
    fetchMock
      .mockResolvedValueOnce(
        Response.json({ error: { code: 'NOT_FOUND', details: { a: 1 } } }, { status: 404 }),
      )
      .mockResolvedValueOnce(new Response('not json', { status: 502 }))
      .mockRejectedValueOnce(new TypeError('fetch failed'));
    expect(await fakeConfirm('pay1', 'FAILED')).toEqual({
      ok: false,
      code: 'NOT_FOUND',
      details: { a: 1 },
    });
    expect(await fakeConfirm('pay1', 'FAILED')).toEqual({
      ok: false,
      code: 'INTERNAL',
      details: undefined,
    });
    expect(await fakeConfirm('pay1', 'FAILED')).toEqual({ ok: false, code: 'INTERNAL' });
  });
});
