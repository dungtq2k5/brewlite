// @vitest-environment happy-dom
import { waitFor } from '@testing-library/react';
import { ApiClientError, type OrderResponseDto } from '@brewlite/api-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PaymentFrame } from '@/components/order/PaymentFrame';
import { renderWithI18n } from '../../../test/render';
import { loadPayment } from './load-payment';

const api = vi.hoisted(() => ({ paymentsControllerGetPayment: vi.fn() }));
vi.mock('@brewlite/api-client', async () => ({
  ...(await import('../../../test/api-client-error')),
  ...api,
}));
const actions = vi.hoisted(() => ({ startPayment: vi.fn() }));
vi.mock('@/actions/payments', () => actions);
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/components/order/StripeCheckout', () => ({
  hasStripeKey: true,
  StripeCheckout: () => null,
}));

const order = (extra: Partial<OrderResponseDto> = {}) =>
  ({ id: 'o1', status: 'PENDING', currentPaymentId: 'pay-lost', ...extra }) as OrderResponseDto;

beforeEach(() => vi.clearAllMocks());

describe('loadPayment', () => {
  it('a current payment that 404s is treated as none, and the arrival start runs', async () => {
    api.paymentsControllerGetPayment.mockRejectedValue(
      new ApiClientError(404, 'RESOURCE_NOT_FOUND', undefined, 'r1'),
    );
    actions.startPayment.mockResolvedValue({ ok: true, data: { id: 'pay-new' } });

    const loaded = await loadPayment(order());
    expect(loaded).toEqual({ payment: null, hasPayment: false });

    renderWithI18n(
      <PaymentFrame
        orderId="o1"
        orderStatus="PENDING"
        hasPayment={loaded.hasPayment}
        payment={loaded.payment}
        amountVnd={45_000}
        returned={false}
        deadlinePassed={false}
        justConfirmed={false}
        onSimulatedSuccess={() => {}}
      />,
    );
    await waitFor(() =>
      expect(actions.startPayment).toHaveBeenCalledWith('o1', expect.any(String)),
    );
  });

  it('a payment found is mounted; any other failure is not taken for “none”', async () => {
    api.paymentsControllerGetPayment.mockResolvedValueOnce({
      status: 200,
      data: { data: { id: 'pay1' } },
    });
    expect(await loadPayment(order())).toEqual({ payment: { id: 'pay1' }, hasPayment: true });

    api.paymentsControllerGetPayment.mockRejectedValueOnce(
      new ApiClientError(503, 'UPSTREAM_UNAVAILABLE', undefined, 'r2'),
    );
    await expect(loadPayment(order())).rejects.toBeTruthy();
  });

  it('asks nothing when there is no pointer or the order is past paying', async () => {
    expect(await loadPayment(order({ currentPaymentId: null }))).toEqual({
      payment: null,
      hasPayment: false,
    });
    expect(await loadPayment(order({ status: 'PAID' }))).toEqual({
      payment: null,
      hasPayment: true,
    });
    expect(api.paymentsControllerGetPayment).not.toHaveBeenCalled();
  });
});
