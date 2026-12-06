import { Logger } from '@nestjs/common';
import { rpcError } from '@brewlite/nest-common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OrdersService } from '../modules/orders/orders.service.js';
import type { PrismaService } from '../modules/prisma/prisma.service.js';
import { OrdersExpireJob } from './orders-expire.job.js';

function job(failures: Record<string, unknown>) {
  const transition = vi.fn((_tx: unknown, id: string) => {
    if (id in failures) throw failures[id];
    return Promise.resolve({ id });
  });
  const prisma = {
    order: { findMany: vi.fn().mockResolvedValue([{ id: 'a' }, { id: 'b' }, { id: 'c' }]) },
    $transaction: vi.fn((fn: (tx: unknown) => Promise<unknown>) => fn({})),
  };
  return {
    run: () =>
      new OrdersExpireJob(
        prisma as unknown as PrismaService,
        {
          transition,
        } as unknown as OrdersService,
      ).run(),
    transition,
  };
}

afterEach(() => vi.restoreAllMocks());

describe('OrdersExpireJob', () => {
  it('a non-BrewLite error logs a warning and the next order is still processed', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const debug = vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    const { run, transition } = job({ a: new Error('connection terminated') });

    await run();

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('order a could not be expired'));
    expect(debug).not.toHaveBeenCalled();
    expect(transition.mock.calls.map((c) => c[1])).toEqual(['a', 'b', 'c']);
  });

  it('the expected race stays at debug', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const debug = vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    const { run } = job({
      a: rpcError('INVALID_STATE', { status: 'PAID' }),
      b: rpcError('RESOURCE_NOT_FOUND', { resource: 'ORDER' }),
    });

    await run();

    expect(debug).toHaveBeenCalledTimes(2);
    expect(warn).not.toHaveBeenCalled();
  });
});
