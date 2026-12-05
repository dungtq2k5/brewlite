// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { QuoteResponseDto } from '@brewlite/api-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { add, EMPTY_CART } from '@/lib/cart/cart';
import { newLine } from '@/lib/cart/fixtures';
import { press, renderWithI18n } from '../../../test/render';
import { CheckoutView } from './CheckoutView';

const actions = vi.hoisted(() => ({ quoteCart: vi.fn(), placeOrder: vi.fn() }));
vi.mock('@/actions/orders', () => actions);
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
const cart = vi.hoisted(() => ({ markPlaced: vi.fn(), setQuantity: vi.fn() }));
const CART = add(EMPTY_CART, newLine(), 2).cart;
vi.mock('@/lib/cart/CartProvider', () => ({
  useCart: () => ({ cart: CART, ready: true, ...cart, remove: vi.fn(), restore: vi.fn() }),
}));

const QUOTE: QuoteResponseDto = {
  lines: [
    {
      productId: 'p1',
      productName: { en: 'Iced milk coffee', vi: 'Cà phê sữa đá' },
      size: 'S',
      toppings: [],
      unitPriceVnd: 29_000,
      qty: 2,
      lineTotalVnd: 58_000,
    },
  ],
  subtotalVnd: 58_000,
  promoDiscountVnd: 0,
  pointsDiscountVnd: 0,
  totalVnd: 58_000,
  promoCode: null,
  pointsEarnable: 5,
  pointsBalance: 0,
  pointsRedeemable: 0,
  pointsCapReason: 'BALANCE',
  pointsRedeemed: 0,
} as QuoteResponseDto;
const priced = (extra: Partial<QuoteResponseDto> = {}) => ({
  ok: true,
  data: { ...QUOTE, ...extra },
});
const refused = (code: string, details?: unknown) => ({ ok: false, code, details });
const placeButton = () => screen.findByRole('button', { name: /^Place order · / });

beforeEach(() => {
  vi.clearAllMocks();
  actions.quoteCart.mockResolvedValue(priced());
});

describe('CheckoutView — placing', () => {
  it('places the priced order with one key per intent and opens it', async () => {
    actions.placeOrder.mockResolvedValue({ ok: true, data: { id: 'o1' } });
    renderWithI18n(<CheckoutView />);
    await press(await placeButton());
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/orders/o1'));
    expect(cart.markPlaced).toHaveBeenCalledWith('o1');
    expect(actions.placeOrder).toHaveBeenCalledWith(
      expect.objectContaining({ items: [expect.objectContaining({ productId: 'p1', qty: 2 })] }),
      expect.any(String),
    );
  });

  it('keeps the key on a busy retry, and shows each refusal at place time', async () => {
    actions.placeOrder
      .mockResolvedValueOnce(refused('STOCK_CONTENDED'))
      .mockResolvedValueOnce(
        refused('OUT_OF_STOCK', { products: [{ productId: 'p1', available: 1 }] }),
      );
    renderWithI18n(<CheckoutView />);
    await press(await placeButton());
    expect(await screen.findByText('Busy right now — try again.')).toBeTruthy();
    await press(await placeButton());
    expect(await screen.findByText(/Someone just took the last Iced milk coffee/)).toBeTruthy();
    const [first, second] = actions.placeOrder.mock.calls.map((c) => c[1]);
    expect(second).toBe(first);
  });

  it('a balance change at place time resets the points and says so', async () => {
    actions.placeOrder.mockResolvedValueOnce(refused('POINTS_INSUFFICIENT', { balance: 3 }));
    renderWithI18n(<CheckoutView />);
    await press(await placeButton());
    expect(await screen.findByText('Your balance changed — you now have 3 points.')).toBeTruthy();
  });

  it('a failure at place time shows the failed state; Try again prices it again', async () => {
    actions.placeOrder.mockResolvedValueOnce(refused('INTERNAL'));
    renderWithI18n(<CheckoutView />);
    await press(await placeButton());
    expect(await screen.findByText('We couldn’t price your order')).toBeTruthy();
    const calls = actions.quoteCart.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(actions.quoteCart.mock.calls.length).toBe(calls + 1));
    expect(await placeButton()).toBeTruthy();
  });
});

describe('CheckoutView — promo and points at quote time', () => {
  it('a refused code is explained and dropped; a good one applies and can be removed', async () => {
    renderWithI18n(<CheckoutView />);
    await placeButton();
    actions.quoteCart.mockResolvedValueOnce(refused('PROMO_CODE_INVALID', { reason: 'EXPIRED' }));
    fireEvent.change(screen.getByPlaceholderText('e.g. WELCOME10'), {
      target: { value: ' OLD10 ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() =>
      expect(actions.quoteCart).toHaveBeenCalledWith(
        expect.objectContaining({ promoCode: 'OLD10' }),
      ),
    );
    await waitFor(() =>
      expect(actions.quoteCart).toHaveBeenLastCalledWith(
        expect.objectContaining({ promoCode: undefined }),
      ),
    );

    actions.quoteCart.mockResolvedValue(
      priced({ promoCode: 'WELCOME10', promoDiscountVnd: 5_800, totalVnd: 52_200 }),
    );
    fireEvent.change(screen.getByPlaceholderText('e.g. WELCOME10'), {
      target: { value: 'WELCOME10' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(await screen.findByText(/WELCOME10 · −/)).toBeTruthy();
    actions.quoteCart.mockResolvedValue(priced());
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(screen.queryByText(/WELCOME10 · −/)).toBeNull());
  });

  it('a balance change at quote time resets the points and says so', async () => {
    actions.quoteCart.mockResolvedValue(priced({ pointsBalance: 5, pointsRedeemable: 5 }));
    renderWithI18n(<CheckoutView />);
    await placeButton();
    actions.quoteCart
      .mockResolvedValueOnce(refused('POINTS_INSUFFICIENT', { balance: 1 }))
      .mockResolvedValue(priced({ pointsBalance: 1, pointsRedeemable: 1 }));
    fireEvent.click(screen.getByRole('switch', { name: 'Use points, 5 available' }));
    expect(await screen.findByText('Your balance changed — you now have 1 point.')).toBeTruthy();
    expect(actions.quoteCart).toHaveBeenCalledWith(expect.objectContaining({ pointsToRedeem: 5 }));
  });
});
