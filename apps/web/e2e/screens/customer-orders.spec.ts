import type { Page } from '@playwright/test';
import {
  advance,
  api,
  createAccount,
  expect,
  register,
  resetRateLimits,
  restoreProduct,
  staffProducts,
  staffToken,
  statusOf,
  test,
  trackOrder,
  userToken,
} from '../support';
import {
  customer,
  earnPoints,
  expireNow,
  fakeProvider,
  FRAME_NOTE,
  heroDismissed,
  holdServerActions,
  payFake,
  placeOrder,
  startPayment,
  vietnamese,
  type LineSpec,
} from './data';
import { look } from './look';

// Customer — paying, tracking, history (D03, D06). Each row follows its frame's *Reach*
// annotation. Orders are placed through the API as fresh customers, with the frames' cart, code
// and note; the order number, times and dates are masked through their `data-variable` hooks.
let fake = false;
test.beforeAll(async () => {
  fake = await fakeProvider();
});
test.beforeEach(async ({ page, baseURL }) => {
  test.skip(!fake, 'payment runs with Stripe, not the fake provider — these rows need the fake');
  await page.addInitScript(() => localStorage.setItem('bl_install_dismissed', '1'));
  await heroDismissed(page.context(), baseURL!);
});

/** The frames' order: their cart, WELCOME10 and the note. */
const frameOrder = (token: string, pointsToRedeem?: number) =>
  placeOrder(token, { promoCode: 'WELCOME10', note: FRAME_NOTE, pointsToRedeem });
/** The paying frames' order (63:1664…2536): the same, without the note — they draw none. */
const payOrder = (token: string) => placeOrder(token, { promoCode: 'WELCOME10' });
const live = (page: Page, text = 'Live') =>
  expect(page.getByRole('main').getByText(text, { exact: true })).toBeVisible();
const heading = (page: Page, name: string) =>
  expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
const expiresAt = async (token: string, orderId: string) =>
  new Date(
    (await api<{ data: { expiresAt: string } }>(`/orders/${orderId}`, { token })).body.data
      .expiresAt,
  ).getTime();

test('customer-pay-loading', async ({ page }) => {
  const { token } = await customer(page);
  const order = await payOrder(token);
  // Starting the payment is a Server Action the order page posts on arrival: held.
  const release = await holdServerActions(page, `/orders/${order.id}`);
  try {
    await page.goto(`/orders/${order.id}`);
    await expect(page.getByRole('status').getByText('Loading secure payment…')).toBeVisible();
    await look(page, 'customer-pay-loading');
  } finally {
    await release(); // aborts what was held: it must not reach the server later
  }
});

test('customer-pay-fake', async ({ page }) => {
  const { token } = await customer(page);
  const order = await payOrder(token);
  await page.goto(`/orders/${order.id}`);
  await expect(page.getByRole('button', { name: 'Simulate success' })).toBeVisible();
  await heading(page, 'Waiting for payment');
  await live(page);
  await look(page, 'customer-pay-fake');
});

test('customer-pay-near-deadline', async ({ page }) => {
  const { token } = await customer(page);
  const order = await payOrder(token);
  await startPayment(token, order.id); // starting a payment moves the deadline: read it after
  // The page's clock runs from just under two minutes before the deadline — installed, not paused,
  // so axe's and the screenshot's own timers keep running.
  await page.clock.install({ time: (await expiresAt(token, order.id)) - 115_000 });
  await page.goto(`/orders/${order.id}`);
  await expect(page.getByText('2 min left — the order is held until then')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Simulate success' })).toBeVisible();
  await live(page);
  await look(page, 'customer-pay-near-deadline');
});

test('customer-pay-failed', async ({ page }) => {
  const { token } = await customer(page);
  const order = await payOrder(token);
  await page.goto(`/orders/${order.id}`);
  await page.getByRole('button', { name: 'Simulate failure' }).click();
  await expect(
    page.getByRole('alert').getByText('The payment didn’t go through. You weren’t charged.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeEnabled();
  await live(page);
  await look(page, 'customer-pay-failed');
});

test('customer-pay-deadline-passed', async ({ page }) => {
  // The moment the deadline passes on the customer's screen, before the expiry job's next tick:
  // the page's clock past `expiresAt`. (After the job the page is `customer-order-expired`.)
  const { token } = await customer(page);
  const order = await payOrder(token);
  await startPayment(token, order.id);
  try {
    await page.clock.install({ time: (await expiresAt(token, order.id)) + 5_000 });
    await page.goto(`/orders/${order.id}`);
    await expect(page.getByText('Time’s up')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Back to cart' })).toBeVisible();
    await live(page);
    await look(page, 'customer-pay-deadline-passed');
  } finally {
    await api(`/orders/${order.id}/cancel`, { method: 'POST', token });
  }
});

test('customer-order-paid', async ({ page }) => {
  const { token } = await customer(page);
  const order = await frameOrder(token);
  await page.goto(`/orders/${order.id}`);
  await page.getByRole('button', { name: 'Simulate success' }).click();
  trackOrder(order.id); // paid on the page: finished when the test ends
  await heading(page, 'Paid — we’ve got it.');
  await expect(page.getByText('+21 points earned')).toBeVisible();
  await live(page);
  await look(page, 'customer-order-paid');
});

/** A paid frame order, moved along the counter (staff API) to `to`. */
async function movedTo(token: string, to: ('PREPARING' | 'READY' | 'COMPLETED')[]) {
  const order = await frameOrder(token);
  expect(await payFake(token, order.id)).toBe(true);
  for (const step of to) await advance(order.id, step);
  return order;
}

test('customer-order-preparing', async ({ page }) => {
  const { token } = await customer(page);
  const order = await movedTo(token, ['PREPARING']);
  await page.goto(`/orders/${order.id}`);
  await heading(page, 'Brewing');
  await live(page);
  await look(page, 'customer-order-preparing');
});

test('customer-order-preparing-vi', async ({ page, baseURL }) => {
  const { token } = await customer(page);
  await vietnamese(page.context(), baseURL!); // after signing in: the form is read in English
  const order = await movedTo(token, ['PREPARING']);
  await page.goto(`/orders/${order.id}`);
  await heading(page, 'Đang pha chế');
  await live(page, 'Trực tiếp');
  await look(page, 'customer-order-preparing-vi');
});

test('customer-order-ready', async ({ page }) => {
  const { token } = await customer(page);
  // The staff API has no undo window — READY is final at once (the board's 5 s undo is its own).
  const order = await movedTo(token, ['PREPARING', 'READY']);
  await page.goto(`/orders/${order.id}`);
  await heading(page, 'Ready — collect now');
  await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
  await live(page);
  await look(page, 'customer-order-ready');
});

test('customer-order-ready-vi', async ({ page, baseURL }) => {
  const { token } = await customer(page);
  await vietnamese(page.context(), baseURL!); // after signing in: the form is read in English
  const order = await movedTo(token, ['PREPARING', 'READY']);
  await page.goto(`/orders/${order.id}`);
  await heading(page, 'Xong rồi — mời nhận món');
  await live(page, 'Trực tiếp');
  await look(page, 'customer-order-ready-vi');
});

test('customer-order-completed', async ({ page }) => {
  const { token } = await customer(page); // a fresh account: this is its first order
  const order = await movedTo(token, ['PREPARING', 'READY', 'COMPLETED']);
  await page.goto(`/orders/${order.id}`);
  await heading(page, 'Collected — enjoy!');
  await look(page, 'customer-order-completed');
});

test('customer-order-reconnecting', async ({ page }) => {
  const { token } = await customer(page);
  const order = await movedTo(token, ['PREPARING']);
  await page.route('**/api/events/orders/**', (route) => route.abort());
  try {
    await page.goto(`/orders/${order.id}`);
    await heading(page, 'Brewing');
    // *Reconnecting…* after 3 s without a stream.
    await expect(page.getByRole('status').getByText('Reconnecting…')).toBeVisible();
    await look(page, 'customer-order-reconnecting');
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  }
});

test('customer-order-cancel-confirm', async ({ page }) => {
  const { token } = await customer(page);
  const order = await frameOrder(token);
  await page.goto(`/orders/${order.id}`);
  await expect(page.getByRole('button', { name: 'Simulate success' })).toBeVisible();
  await live(page);
  await page.getByRole('button', { name: 'Cancel order' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Cancel this order?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Keep my order' })).toBeFocused();
  // The sheet's body names the order number.
  await look(page, 'customer-order-cancel-confirm', {
    mask: [dialog.getByText(/hasn’t been paid yet/)],
  });
});

test('customer-order-cancelled', async ({ page }) => {
  const { token } = await customer(page);
  const order = await frameOrder(token);
  expect((await api(`/orders/${order.id}/cancel`, { method: 'POST', token })).status).toBe(200);
  await page.goto(`/orders/${order.id}`);
  await heading(page, 'You cancelled this order. Nothing was charged.');
  await look(page, 'customer-order-cancelled');
});

test('customer-order-cancelled-points', async ({ page }) => {
  const { token } = await customer(page);
  expect(await earnPoints(token, 60)).toBeTruthy();
  const order = await frameOrder(token, 60);
  expect((await api(`/orders/${order.id}/cancel`, { method: 'POST', token })).status).toBe(200);
  await page.goto(`/orders/${order.id}`);
  await heading(page, 'You cancelled this order. Nothing was charged.');
  await expect(page.getByText('60 points returned to your balance.')).toBeVisible();
  await look(page, 'customer-order-cancelled-points');
});

test('customer-order-expired', async ({ page }) => {
  const { token } = await customer(page);
  const order = await frameOrder(token);
  expireNow(order.id); // the deadline moved into the past, then `job:run orders-expire`
  expect((await statusOf(order.id, token)).status).toBe('CANCELLED');
  await page.goto(`/orders/${order.id}`);
  await heading(page, 'This order wasn’t paid in time, so we cancelled it. Nothing was charged.');
  await look(page, 'customer-order-expired');
});

test('customer-order-refunded', async ({ page }) => {
  const { token } = await customer(page);
  const order = await frameOrder(token);
  expect(await payFake(token, order.id)).toBe(true);
  const cancelled = await api(`/staff/orders/${order.id}/cancel`, {
    method: 'POST',
    token: await staffToken(),
    body: JSON.stringify({ note: 'Out of oat milk' }),
  });
  expect(cancelled.status).toBe(200);
  await expect.poll(async () => (await statusOf(order.id, token)).refundStatus).toBe('REFUNDED');
  await page.goto(`/orders/${order.id}`);
  await heading(page, 'The café cancelled this order: “Out of oat milk”.');
  await expect(page.getByText('Refunded ₫212,400 the way you paid.')).toBeVisible();
  await look(page, 'customer-order-refunded');
});

test('customer-order-not-found', async ({ page }) => {
  const other = await userToken((await createAccount()).email);
  const theirs = await placeOrder(other, { lines: [{ product: 'Iced black coffee', size: 'S' }] });
  try {
    await register(page);
    // Someone else's order and a malformed id are one page; the frame is drawn once.
    await page.goto('/orders/nope');
    await heading(page, 'We can’t find this order');
    await page.goto(`/orders/${theirs.id}`);
    await heading(page, 'We can’t find this order');
    await expect(page.getByRole('link', { name: 'Back to menu' })).toBeVisible();
    await look(page, 'customer-order-not-found');
  } finally {
    await api(`/orders/${theirs.id}/cancel`, { method: 'POST', token: other });
  }
});

/** The counter takes a paid order through `to`, signed in once (the sign-in bucket holds ten). */
async function counter(orderId: string, to: ('PREPARING' | 'READY' | 'COMPLETED')[]) {
  const token = await staffToken();
  for (const step of to) {
    const { status } = await api(`/staff/orders/${orderId}/status`, {
      method: 'POST',
      token,
      body: JSON.stringify({ to: step }),
    });
    expect(status).toBe(200);
  }
}

/** A collected order of `lines`, paid with the fake provider. */
async function collected(token: string, lines: LineSpec[]) {
  const order = await placeOrder(token, { lines });
  expect(await payFake(token, order.id)).toBe(true);
  await counter(order.id, ['PREPARING', 'READY', 'COMPLETED']);
}

/** The frames' 1038: two iced milk coffees and a Croissant. */
const ORDER_1038: LineSpec[] = [
  { product: 'Iced milk coffee', size: 'S', quantity: 2 },
  { product: 'Croissant', size: 'S' },
];
/** The counted pastries the history frames draw, as found — each put back in `finally`. */
const pastries = async () =>
  (await staffProducts()).filter((p) => ['Croissant', 'Tiramisu', 'Bánh mì'].includes(p.name.en));

/** The frames' newest three, oldest first: a cancelled frappé, 1038 collected, the ready frame order. */
async function newestThree(token: string) {
  const cancelled = await placeOrder(token, { lines: [{ product: 'Matcha frappé', size: 'M' }] });
  await api(`/orders/${cancelled.id}/cancel`, { method: 'POST', token });
  await collected(token, ORDER_1038);
  const ready = await frameOrder(token);
  expect(await payFake(token, ready.id)).toBe(true);
  await counter(ready.id, ['PREPARING', 'READY']);
}

test('customer-history-few', async ({ page }) => {
  const { token } = await customer(page);
  const before = await pastries();
  try {
    await newestThree(token);
    resetRateLimits(); // the finished orders' teardown signs the counter in again
    await page.goto('/orders');
    await heading(page, 'My orders');
    await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(3);
    await look(page, 'customer-history-few');
  } finally {
    for (const product of before) await restoreProduct(product);
  }
});

test('customer-history-many', async ({ page }) => {
  const { token } = await customer(page);
  const before = await pastries();
  try {
    // 21 orders, one past the first page. The oldest fourteen are cancelled fillers; the newest
    // seven are frame 65:3509's, oldest first: 1004, 1012, 1019, 1027 collected, then the three
    // of `customer-history-few`. ORDER_WRITE allows 20 a minute, so buckets are emptied in batches.
    for (let i = 0; i < 14; i++) {
      if (i % 5 === 0) resetRateLimits();
      const order = await placeOrder(token, {
        lines: [{ product: 'Iced black coffee', size: 'S' }],
      });
      await api(`/orders/${order.id}/cancel`, { method: 'POST', token });
    }
    resetRateLimits();
    await collected(token, [
      { product: 'Lychee tea', size: 'M' },
      { product: 'Tiramisu', size: 'S' },
    ]);
    await collected(token, [{ product: 'Iced black coffee', size: 'S' }]);
    await collected(token, [{ product: 'Taro milk tea', size: 'M', quantity: 3 }]);
    resetRateLimits();
    await collected(token, [
      { product: 'Salted cream coffee', size: 'S' },
      { product: 'Bánh mì', size: 'S' },
    ]);
    await newestThree(token);
    resetRateLimits(); // the finished orders' teardown signs the counter in again
    await page.goto('/orders');
    await heading(page, 'My orders');
    await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(20);
    await expect(page.getByRole('button', { name: 'Load more' })).toBeVisible();
    await look(page, 'customer-history-many');
  } finally {
    for (const product of before) await restoreProduct(product);
  }
});

test('customer-history-none', async ({ page }) => {
  await register(page);
  await page.goto('/orders');
  await heading(page, 'My orders');
  await expect(page.getByText('No orders yet — your first one is a few taps away.')).toBeVisible();
  await look(page, 'customer-history-none');
});
