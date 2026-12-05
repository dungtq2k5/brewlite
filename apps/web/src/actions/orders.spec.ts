import { ApiClientError } from '@brewlite/api-client';
import { ORDER_NOTE_MAX_LENGTH, ProductSize } from '@brewlite/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cancelOrder, loadMoreOrders, placeOrder, quoteCart } from './orders';

const api = vi.hoisted(() => ({
  ordersControllerQuote: vi.fn(),
  ordersControllerPlaceOrder: vi.fn(),
  ordersControllerCancelOrder: vi.fn(),
  ordersControllerListMyOrders: vi.fn(),
}));
vi.mock('@brewlite/api-client', async () => ({
  ...(await import('../../test/api-client-error')),
  ...api,
}));
vi.mock('@/lib/api', () => ({}));

const ITEMS = [{ productId: 'p1', size: ProductSize.M, toppingIds: [], qty: 1 }];
const ORDER = { id: 'o1' };
const reply = (status: number, data: unknown, meta?: unknown) => ({ status, data: { data, meta } });

beforeEach(() => vi.clearAllMocks());

describe('the order actions', () => {
  it('quotes with only the parts that apply: no empty code, no zero points, no note', async () => {
    api.ordersControllerQuote.mockResolvedValue(reply(200, { totalVnd: 1 }));
    expect(await quoteCart({ items: ITEMS, promoCode: '', pointsToRedeem: 0, note: 'x' })).toEqual({
      ok: true,
      data: { totalVnd: 1 },
    });
    expect(api.ordersControllerQuote).toHaveBeenCalledWith({ items: ITEMS });

    await quoteCart({ items: ITEMS, promoCode: 'WELCOME10', pointsToRedeem: 5 });
    expect(api.ordersControllerQuote).toHaveBeenLastCalledWith({
      items: ITEMS,
      promoCode: 'WELCOME10',
      pointsToRedeem: 5,
    });
  });

  it('places with the caller’s key and a trimmed, clipped note; a replay (200) is an order too', async () => {
    api.ordersControllerPlaceOrder.mockResolvedValue(reply(200, ORDER));
    const note = `  ${'a'.repeat(ORDER_NOTE_MAX_LENGTH + 5)}  `;
    expect(await placeOrder({ items: ITEMS, note }, 'key-1')).toEqual({ ok: true, data: ORDER });
    expect(api.ordersControllerPlaceOrder).toHaveBeenCalledWith(
      { items: ITEMS, note: 'a'.repeat(ORDER_NOTE_MAX_LENGTH) },
      { headers: { 'Idempotency-Key': 'key-1' } },
    );
    api.ordersControllerPlaceOrder.mockResolvedValue(reply(201, ORDER));
    expect(await placeOrder({ items: ITEMS, note: '   ' }, 'key-2')).toEqual({
      ok: true,
      data: ORDER,
    });
  });

  it('turns an API refusal into its code, and an unexpected status into INTERNAL', async () => {
    const refusal = new ApiClientError(409, 'PROMO_EXPIRED', { code: 'X' }, 'r1');
    for (const call of [
      api.ordersControllerQuote,
      api.ordersControllerPlaceOrder,
      api.ordersControllerCancelOrder,
      api.ordersControllerListMyOrders,
    ]) {
      call.mockRejectedValueOnce(refusal).mockResolvedValueOnce(reply(204, undefined));
    }
    const runs = [
      () => quoteCart({ items: ITEMS }),
      () => placeOrder({ items: ITEMS }, 'k'),
      () => cancelOrder('o1'),
      () => loadMoreOrders('c1'),
    ];
    for (const run of runs) {
      expect(await run()).toEqual({ ok: false, code: 'PROMO_EXPIRED', details: { code: 'X' } });
      expect(await run()).toEqual({ ok: false, code: 'INTERNAL' });
    }
  });

  it('cancels, and loads the next page with its cursor (none at the end)', async () => {
    api.ordersControllerCancelOrder.mockResolvedValue(reply(200, ORDER));
    expect(await cancelOrder('o1')).toEqual({ ok: true, data: ORDER });

    api.ordersControllerListMyOrders.mockResolvedValueOnce(
      reply(200, [ORDER], { nextCursor: 'c2' }),
    );
    expect(await loadMoreOrders('c1')).toEqual({
      ok: true,
      data: { orders: [ORDER], nextCursor: 'c2' },
    });
    expect(api.ordersControllerListMyOrders).toHaveBeenCalledWith({ limit: 20, cursor: 'c1' });
    api.ordersControllerListMyOrders.mockResolvedValueOnce(reply(200, undefined));
    expect(await loadMoreOrders('c2')).toEqual({
      ok: true,
      data: { orders: [], nextCursor: null },
    });
  });
});
