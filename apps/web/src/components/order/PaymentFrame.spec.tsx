// @vitest-environment happy-dom
import { screen, waitFor } from '@testing-library/react';
import type { PaymentResponseDto } from '@brewlite/api-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { press, renderWithI18n } from '../../../test/render';
import { PaymentFrame } from './PaymentFrame';

const actions = vi.hoisted(() => ({ startPayment: vi.fn() }));
vi.mock('@/actions/payments', () => actions);
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('./StripeCheckout', () => ({ hasStripeKey: false, StripeCheckout: () => null }));
vi.mock('./FakePayment', () => ({ FakePayment: () => <p>fake form</p> }));

type Props = Parameters<typeof PaymentFrame>[0];
const frame = (props: Partial<Props> = {}) =>
  renderWithI18n(
    <PaymentFrame
      orderId="o1"
      orderStatus="PENDING"
      hasPayment={false}
      payment={null}
      amountVnd={45_000}
      returned={false}
      deadlinePassed={false}
      justConfirmed={false}
      onSimulatedSuccess={() => {}}
      {...props}
    />,
  );
const payment = (extra: Partial<PaymentResponseDto>) =>
  ({
    id: 'pay1',
    provider: 'FAKE',
    status: 'PENDING',
    clientSecret: null,
    ...extra,
  }) as PaymentResponseDto;

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.restoreAllMocks());

describe('PaymentFrame', () => {
  it('starts the payment on arrival and refreshes once it exists', async () => {
    actions.startPayment.mockResolvedValue({ ok: true, data: payment({}) });
    frame();
    expect(screen.getByText('Loading secure payment…')).toBeTruthy();
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(actions.startPayment).toHaveBeenCalledWith('o1', expect.any(String));
  });

  it('sends a late order back to the cart', async () => {
    actions.startPayment.mockResolvedValue({ ok: false, code: 'ORDER_NOT_PAYABLE' });
    frame();
    expect(await screen.findByText(/so it will be cancelled/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to cart' }).getAttribute('href')).toBe('/cart');
  });

  it('offers a retry when payments are unavailable', async () => {
    actions.startPayment
      .mockResolvedValueOnce({ ok: false, code: 'UPSTREAM_TIMEOUT' })
      .mockResolvedValueOnce({ ok: true, data: payment({}) });
    frame();
    expect(await screen.findByText(/Payments are unavailable right now/)).toBeTruthy();
    await press(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(actions.startPayment).toHaveBeenCalledTimes(2);
  });

  it('starts a new payment, with a new key, after a failed or closed one', async () => {
    actions.startPayment.mockResolvedValue({ ok: true, data: payment({}) });
    const { unmount } = frame({
      orderStatus: 'PAYMENT_FAILED',
      hasPayment: true,
      payment: payment({ status: 'FAILED' }),
    });
    expect(screen.getByText('The payment didn’t go through. You weren’t charged.')).toBeTruthy();
    expect(actions.startPayment).not.toHaveBeenCalled();
    await press(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(actions.startPayment).toHaveBeenCalledTimes(1));
    unmount();
    frame({
      orderStatus: 'PAYMENT_FAILED',
      hasPayment: true,
      payment: payment({ status: 'EXPIRED' }),
    });
    expect(screen.getByText(/Your payment session closed/)).toBeTruthy();
  });

  it('shows the test form, the confirming state, and the order deadline', () => {
    const { unmount } = frame({ hasPayment: true, payment: payment({}) });
    expect(screen.getByText('fake form')).toBeTruthy();
    expect(screen.getByText('Test payment')).toBeTruthy();
    unmount();
    const second = frame({ hasPayment: true, returned: true });
    expect(screen.getByText('Confirming your payment…')).toBeTruthy();
    second.unmount();
    frame({ orderStatus: 'CANCELLED', hasPayment: true, deadlinePassed: true });
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('says card payments are off, and logs why, when the Stripe key is missing', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    frame({ hasPayment: true, payment: payment({ provider: 'STRIPE', clientSecret: 'cs' }) });
    expect(screen.getByText('Card payments aren’t set up on this device.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(log).toHaveBeenCalledWith(expect.stringContaining('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY'));
  });
});
