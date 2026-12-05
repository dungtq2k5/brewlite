import type { Page } from '@playwright/test';
import {
  adminToken,
  api,
  expect,
  register,
  restoreProduct,
  setStock,
  staffProducts,
  staffToken,
  test,
  userToken,
  withSoldOut,
} from '../support';
import {
  cartLines,
  customer,
  earnPoints,
  FRAME_LINES,
  FRAME_NOTE,
  heroDismissed,
  holdServerActions,
  placeOrder,
  seeded,
  vietnamese,
  withCart,
  type LineSpec,
} from './data';
import { look } from './look';
import type { Width } from './states';

// Customer — checkout and points (D03, D06). Each row follows its frame's *Reach* annotation; the
// cart is the frames' own (FRAME_LINES) unless the frame draws another.
test.beforeEach(async ({ page, baseURL }) => {
  await page.addInitScript(() => localStorage.setItem('bl_install_dismissed', '1'));
  await heroDismissed(page.context(), baseURL!);
});

const STRIPE = 'payment runs with Stripe, not the fake provider — points are earned by paying';
const ICED_MILK: LineSpec = { product: 'Iced milk coffee', size: 'S' };

const place = (page: Page) =>
  page.getByRole('button', { name: /^(Place order|Placing order…|Đặt món)/ });
/** The cart written, the checkout open, the server's quote on screen. */
async function atCheckout(page: Page, lines: LineSpec[] = FRAME_LINES) {
  await withCart(page, await cartLines(lines));
  await page.goto('/checkout');
  await expect(page.getByRole('button', { name: /^(Place order|Đặt món) · / })).toBeEnabled();
}
async function applyPromo(page: Page, code: string) {
  await page.getByLabel('Promo code').fill(code);
  await page.getByRole('button', { name: 'Apply' }).click();
}
/** The 1280 frames draw the code applied and the note typed (`66:3858`, `115:1653`); the 390 ones don't. */
const desktopExtras = (page: Page, total: string) => async (width: Width) => {
  if (width !== 1280) return;
  await applyPromo(page, 'WELCOME10');
  await expect(page.getByText('WELCOME10 · −₫23,600')).toBeVisible();
  await page.getByLabel(/^Note for the barista/).fill(FRAME_NOTE);
  await expect(place(page)).toHaveText(`Place order · ${total}`);
};
/**
 * An expired code named as the frame's (`SUMMER24`), made for the row and deleted after it. Codes
 * stay taken once deleted, so a later run restores the deleted one instead of making it again.
 */
async function withExpiredCode(run: () => Promise<void>) {
  const token = await adminToken();
  const day = 86_400_000;
  const made = await api<{ data: { id: string } }>('/admin/promotions', {
    method: 'POST',
    token,
    body: JSON.stringify({
      code: 'SUMMER24',
      discountType: 'PERCENT',
      discountValue: 10,
      startsAt: new Date(Date.now() - 90 * day).toISOString(),
      endsAt: new Date(Date.now() - 30 * day).toISOString(),
    }),
  });
  let id = made.body.data?.id;
  if (made.status !== 201) {
    const listed = await api<{ data: { id: string; code: string }[] }>(
      '/admin/promotions?deleted=true&q=SUMMER24',
      { token },
    );
    id = listed.body.data.find((p) => p.code === 'SUMMER24')!.id;
    expect((await api(`/admin/promotions/${id}/restore`, { method: 'POST', token })).status).toBe(
      200,
    );
  }
  try {
    await run();
  } finally {
    await api(`/admin/promotions/${id}`, { method: 'DELETE', token });
  }
}
/** Points on (*all*), and the re-quoted total on the button — a pattern (`\s` for the VI money's space). */
const usePoints = async (page: Page, total: string) => {
  await page.getByRole('switch').check();
  await expect(place(page)).toHaveText(new RegExp(`· ${total}$`));
};

test('customer-checkout-loading', async ({ page }) => {
  await register(page);
  await withCart(page, await cartLines(FRAME_LINES));
  // The quote is a Server Action the browser posts: held, the checkout waits for its prices.
  const release = await holdServerActions(page, '/checkout');
  try {
    await page.goto('/checkout');
    await expect(page.getByRole('heading', { level: 1, name: 'Checkout' })).toBeVisible();
    await expect(page.getByRole('status', { name: 'Loading' })).toBeVisible();
    await look(page, 'customer-checkout-loading');
  } finally {
    await release(); // aborts what was held: it must not reach the server later
  }
});

test('customer-checkout-quote', async ({ page }) => {
  await register(page);
  await atCheckout(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Checkout' })).toBeVisible();
  await expect(place(page)).toHaveText('Place order · ₫236,000');
  await look(page, 'customer-checkout-quote', { atWidth: desktopExtras(page, '₫212,400') });
});

test('customer-checkout-quote-vi', async ({ page, baseURL }) => {
  await register(page);
  await vietnamese(page.context(), baseURL!);
  await atCheckout(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Thanh toán' })).toBeVisible();
  await look(page, 'customer-checkout-quote-vi');
});

test('customer-checkout-promo-applied', async ({ page }) => {
  await register(page);
  await atCheckout(page);
  await applyPromo(page, 'WELCOME10');
  await expect(page.getByText('WELCOME10 · −₫23,600')).toBeVisible();
  await page.getByLabel(/^Note for the barista/).fill(FRAME_NOTE);
  await expect(place(page)).toHaveText('Place order · ₫212,400');
  await look(page, 'customer-checkout-promo-applied');
});

test('customer-checkout-promo-refused', async ({ page }) => {
  await register(page);
  await atCheckout(page);
  await withExpiredCode(async () => {
    await applyPromo(page, 'summer24');
    await expect(page.getByText('This code has expired.')).toBeVisible();
    await expect(place(page)).toHaveText('Place order · ₫236,000');
    await look(page, 'customer-checkout-promo-refused');
  });
});

test('customer-checkout-line-unavailable', async ({ page }) => {
  await register(page);
  await withCart(page, await cartLines(FRAME_LINES));
  const tea = await seeded('Brown sugar milk tea');
  const pearls = tea.toppings.find((t) => t.name.en === 'Black tapioca pearls')!;
  const token = await staffToken();
  const set = (isAvailable: boolean) =>
    api(`/staff/toppings/${pearls.id}/availability`, {
      method: 'PATCH',
      token,
      body: JSON.stringify({ isAvailable }),
    });
  await set(false);
  try {
    await page.goto('/checkout');
    await expect(
      page.getByText('One drink needs a change. Fix it and we’ll check your order again.'),
    ).toBeVisible();
    await look(page, 'customer-checkout-line-unavailable');
  } finally {
    await set(true);
  }
});

test('customer-checkout-several-unavailable', async ({ page }) => {
  await register(page);
  await withCart(page, await cartLines(FRAME_LINES));
  const tea = await seeded('Brown sugar milk tea');
  const peach = await seeded('Peach orange lemongrass tea');
  await withSoldOut(tea.id, () =>
    withSoldOut(peach.id, async () => {
      await page.goto('/checkout');
      await expect(
        page.getByText('2 items sold out since you added them. Remove them to continue.'),
      ).toBeVisible();
      await look(page, 'customer-checkout-several-unavailable');
    }),
  );
});

test('customer-checkout-out-of-stock', async ({ page }) => {
  await register(page);
  const croissant = (await staffProducts()).find((p) => p.name.en === 'Croissant')!;
  await withCart(
    page,
    await cartLines([ICED_MILK, { product: 'Croissant', size: 'S', quantity: 4 }]),
  );
  await setStock(croissant.id, 2);
  try {
    await page.goto('/checkout');
    await expect(
      page.getByText('Only 2 left — lower the quantity to 2 or remove it.'),
    ).toBeVisible();
    await look(page, 'customer-checkout-out-of-stock');
  } finally {
    await restoreProduct(croissant);
  }
});

test('customer-checkout-placing', async ({ page }) => {
  await register(page);
  await atCheckout(page);
  await applyPromo(page, 'WELCOME10');
  await expect(place(page)).toHaveText('Place order · ₫212,400');
  // Placing is a Server Action the browser posts: held, the button stays on *Placing order…*.
  const release = await holdServerActions(page, '/checkout');
  try {
    await place(page).click();
    await expect(place(page)).toHaveText('Placing order…');
    await look(page, 'customer-checkout-placing');
  } finally {
    await release(); // aborts what was held: it must not reach the server later
  }
});

test('customer-checkout-place-refused', async ({ page }) => {
  await register(page);
  const croissant = (await staffProducts()).find((p) => p.name.en === 'Croissant')!;
  await atCheckout(page, [ICED_MILK, { product: 'Croissant', size: 'S', quantity: 2 }]);
  await setStock(croissant.id, 0); // someone took the last ones after the quote
  try {
    await place(page).click();
    await expect(
      page.getByText(
        'Someone just took the last Croissant. Lower the quantity or remove it, then place your order.',
      ),
    ).toBeVisible();
    await look(page, 'customer-checkout-place-refused');
  } finally {
    await restoreProduct(croissant);
  }
});

test('customer-checkout-quote-failed', async ({ page }) => {
  // RATE_LIMITED for real: 20 quotes a minute per customer (ORDER_WRITE), so the page's is the 21st.
  const { email } = await register(page);
  const token = await userToken(email);
  const cart = JSON.parse(await cartLines(FRAME_LINES)) as {
    lines: { productId: string; size: string; toppings: { id: string }[]; quantity: number }[];
  };
  const items = cart.lines.map((l) => ({
    productId: l.productId,
    size: l.size,
    toppingIds: l.toppings.map((t) => t.id),
    qty: l.quantity,
  }));
  for (let i = 0; i < 20; i++) {
    const { status } = await api('/orders/quote', {
      method: 'POST',
      token,
      body: JSON.stringify({ items }),
    });
    expect(status).toBe(200);
  }
  await withCart(page, JSON.stringify(cart));
  await page.goto('/checkout');
  await expect(
    page.getByRole('heading', { level: 2, name: 'We couldn’t price your order' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await look(page, 'customer-checkout-quote-failed');
});

test('customer-checkout-points-none', async ({ page }) => {
  await customer(page);
  await atCheckout(page);
  await expect(page.getByRole('switch')).toHaveCount(0);
  await look(page, 'customer-checkout-points-none');
});

test('customer-checkout-points-offer', async ({ page }) => {
  const { token } = await customer(page);
  test.skip(!(await earnPoints(token, 60)), STRIPE);
  await atCheckout(page);
  await expect(page.getByRole('switch', { name: 'Use points, 60 available' })).not.toBeChecked();
  await expect(page.getByText('Use 60 points · −₫60,000')).toBeVisible();
  await look(page, 'customer-checkout-points-offer');
});

test('customer-checkout-points-all', async ({ page }) => {
  const { token } = await customer(page);
  test.skip(!(await earnPoints(token, 60)), STRIPE);
  await atCheckout(page);
  await usePoints(page, '₫176,000');
  await expect(page.getByText('Using 60 points · −₫60,000')).toBeVisible();
  await look(page, 'customer-checkout-points-all', { atWidth: desktopExtras(page, '₫152,400') });
});

test('customer-checkout-points-all-vi', async ({ page, baseURL }) => {
  const { token } = await customer(page);
  test.skip(!(await earnPoints(token, 60)), STRIPE);
  await vietnamese(page.context(), baseURL!);
  await atCheckout(page);
  await usePoints(page, '176\\.000\\s₫');
  await expect(page.getByText(/^Dùng 60 điểm/)).toBeVisible();
  await look(page, 'customer-checkout-points-all-vi');
});

test('customer-checkout-points-fewer', async ({ page }) => {
  const { token } = await customer(page);
  test.skip(!(await earnPoints(token, 60)), STRIPE);
  await atCheckout(page);
  await usePoints(page, '₫176,000');
  await page.getByRole('button', { name: 'Use fewer' }).click();
  const number = page.getByRole('textbox', { name: 'Points to use' });
  await number.fill('20');
  await number.press('Enter');
  await expect(place(page)).toHaveText('Place order · ₫216,000');
  await expect(page.getByText('Using 20 points · −₫20,000')).toBeVisible();
  await look(page, 'customer-checkout-points-fewer');
});

test('customer-checkout-points-capped-percent', async ({ page }) => {
  const { token } = await customer(page);
  test.skip(!(await earnPoints(token, 300)), STRIPE);
  await atCheckout(page, [
    { product: 'Matcha milk tea', size: 'M' },
    { product: 'Coconut coffee', size: 'M' },
  ]);
  await usePoints(page, '₫51,000');
  await expect(page.getByText('Up to 50% of your order can be paid with points.')).toBeVisible();
  await look(page, 'customer-checkout-points-capped-percent');
});

test('customer-checkout-points-capped-floor', async ({ page }) => {
  const { token } = await customer(page);
  test.skip(!(await earnPoints(token, 300)), STRIPE);
  await atCheckout(page, [{ product: 'Croissant', size: 'S' }]);
  await applyPromo(page, 'WELCOME10');
  await expect(place(page)).toHaveText('Place order · ₫31,500');
  await usePoints(page, '₫15,500');
  await expect(page.getByText('Points can’t bring the total below ₫15,000.')).toBeVisible();
  await look(page, 'customer-checkout-points-capped-floor');
});

test('customer-checkout-points-capped-balance', async ({ page }) => {
  const { token } = await customer(page);
  test.skip(!(await earnPoints(token, 25)), STRIPE);
  await atCheckout(page);
  await usePoints(page, '₫211,000');
  await expect(page.getByText('That’s all your points.')).toBeVisible();
  await look(page, 'customer-checkout-points-capped-balance');
});

test('customer-checkout-points-with-promo', async ({ page }) => {
  const { token } = await customer(page);
  test.skip(!(await earnPoints(token, 60)), STRIPE);
  await atCheckout(page);
  await applyPromo(page, 'WELCOME10');
  await expect(place(page)).toHaveText('Place order · ₫212,400');
  await usePoints(page, '₫152,400');
  await look(page, 'customer-checkout-points-with-promo');
});

test('customer-checkout-points-balance-dropped', async ({ page }) => {
  const { token } = await customer(page);
  test.skip(!(await earnPoints(token, 60)), STRIPE);
  await atCheckout(page);
  await usePoints(page, '₫176,000');
  // Another tab spends 30 of the 60 first.
  const other = await placeOrder(token, { pointsToRedeem: 30 });
  try {
    await place(page).click();
    await expect(page.getByText('Your balance changed — you now have 30 points.')).toBeVisible();
    await expect(place(page)).toHaveText('Place order · ₫206,000');
    await look(page, 'customer-checkout-points-balance-dropped');
  } finally {
    await api(`/orders/${other.id}/cancel`, { method: 'POST', token });
  }
});
