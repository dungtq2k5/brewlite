import { ApiClientError } from '@brewlite/api-client';
import { CANCEL_NOTE_MAX_LENGTH } from '@brewlite/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  advanceOrder,
  cancelPaidOrder,
  setProductAvailability,
  setProductStock,
  setToppingAvailability,
} from './staff';

const api = vi.hoisted(() => ({
  staffOrdersControllerAdvanceStatus: vi.fn(),
  staffOrdersControllerCancelPaid: vi.fn(),
  staffProductsControllerSetAvailability: vi.fn(),
  staffProductsControllerSetStockQty: vi.fn(),
  staffToppingsControllerSetAvailability: vi.fn(),
}));
vi.mock('@brewlite/api-client', async () => ({
  ...(await import('../../test/api-client-error')),
  ...api,
}));
vi.mock('@/lib/api', () => ({}));

const reply = (status: number, data?: unknown) => ({ status, data: { data } });

beforeEach(() => vi.clearAllMocks());

describe('the counter’s actions', () => {
  it('refuses an empty or too long cancel reason without calling the API', async () => {
    expect(await cancelPaidOrder('o1', '   ')).toEqual({ ok: false, code: 'VALIDATION_FAILED' });
    expect(await cancelPaidOrder('o1', 'a'.repeat(CANCEL_NOTE_MAX_LENGTH + 1))).toEqual({
      ok: false,
      code: 'VALIDATION_FAILED',
    });
    expect(api.staffOrdersControllerCancelPaid).not.toHaveBeenCalled();
  });

  it('sends each write and returns what came back, a refusal as its code, any other status as INTERNAL', async () => {
    const cases = [
      [
        api.staffOrdersControllerAdvanceStatus,
        () => advanceOrder('o1', 'READY'),
        ['o1', { to: 'READY' }],
      ],
      [
        api.staffOrdersControllerCancelPaid,
        () => cancelPaidOrder('o1', ' Out of milk '),
        ['o1', { note: 'Out of milk' }],
      ],
      [
        api.staffProductsControllerSetAvailability,
        () => setProductAvailability('p1', false),
        ['p1', { isAvailable: false }],
      ],
      [
        api.staffProductsControllerSetStockQty,
        () => setProductStock('p1', 3, 7),
        ['p1', { stockQty: 3, expectedVersion: 7 }],
      ],
      [
        api.staffToppingsControllerSetAvailability,
        () => setToppingAvailability('t1', true),
        ['t1', { isAvailable: true }],
      ],
    ] as const;
    const refusal = new ApiClientError(409, 'INVALID_STATE', { status: 'COMPLETED' }, 'r');
    for (const [call, run, args] of cases) {
      call
        .mockResolvedValueOnce(reply(200, { id: 'x' }))
        .mockRejectedValueOnce(refusal)
        .mockResolvedValueOnce(reply(204));
      expect(await run()).toEqual({ ok: true, data: { id: 'x' } });
      expect(call).toHaveBeenCalledWith(...args);
      expect(await run()).toEqual({
        ok: false,
        code: 'INVALID_STATE',
        details: { status: 'COMPLETED' },
      });
      expect(await run()).toEqual({ ok: false, code: 'INTERNAL' });
    }
  });
});
