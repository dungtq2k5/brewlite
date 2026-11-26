import type { Page } from '@playwright/test';
import {
  adminToken,
  advance,
  api,
  createAccount,
  expect,
  finishOrder,
  PASSWORD,
  resetRateLimits,
  restoreProduct,
  seedPassword,
  setStock,
  signIn,
  staffProducts,
  staffToken,
  test,
  userToken,
  type StaffProduct,
} from '../support';
import {
  fakeProvider,
  holdFiveSecondTimers,
  holdServerActions,
  paidMinutesAgo,
  payFake,
  placeOrder,
  vietnamese,
  type LineSpec,
  type PlacedOrder,
} from './data';
import { look } from './look';

// Staff (D04): the counter tablet. Every open order shows on the board, so each board row first
// clears it (every open order finished through the staff API), then places exactly its frame's
// orders as a fresh customer — fake-paid, moved along by the staff API, and paid the frame's minutes
// ago (`paid_at` in the ordering database). Once the board is live the page's `Date` is held
// (`clock.setFixedTime`; timers keep running), so the wait chips and *New* hold still. The seeded
// staff account is only used; counted stock an order or a row changes is put back after each row.
let fake = false;
test.beforeAll(async () => {
  fake = await fakeProvider();
});

test.use({ viewport: { width: 1024, height: 768 } });

let counted: StaffProduct[] = [];
test.beforeEach(async ({ page }) => {
  test.skip(!fake, 'payment runs with Stripe, not the fake provider — these rows need the fake');
  await page.addInitScript(() => localStorage.setItem('bl_install_dismissed', '1'));
  counted = (await staffProducts()).filter((p) => p.stockQty !== null || !p.isAvailable);
});
test.afterEach(async () => {
  const now = new Map((await staffProducts()).map((p) => [p.id, p]));
  for (const p of counted) {
    const n = now.get(p.id);
    if (n && (n.stockQty !== p.stockQty || n.isAvailable !== p.isAvailable))
      await restoreProduct(p);
  }
});

// ─── The frames' orders (84:21 and its siblings) ─────────────────────────────────────────────

interface FrameOrder {
  lines: LineSpec[];
  note?: string;
  to?: ('PREPARING' | 'READY')[];
  /** Paid this many minutes ago. */
  minutes: number;
}
const NUT_NOTE =
  'Oat milk instead of fresh milk, extra hot, no sugar — customer has a nut allergy.';
const O1033: FrameOrder = {
  lines: [{ product: 'Egg coffee', size: 'S' }],
  to: ['PREPARING', 'READY'],
  minutes: 9,
};
const O1035: FrameOrder = {
  lines: [{ product: 'Iced black coffee', size: 'M', quantity: 2 }],
  note: 'Ít đá',
  to: ['PREPARING', 'READY'],
  minutes: 5,
};
const o1036 = (note = NUT_NOTE): FrameOrder => ({
  lines: [
    { product: 'Latte', size: 'M' },
    { product: 'Tiramisu', size: 'S' },
  ],
  note,
  to: ['PREPARING'],
  minutes: 14,
});
const O1038: FrameOrder = {
  lines: [{ product: 'Coffee frappé', size: 'L', toppings: ['Cheese foam'], quantity: 2 }],
  to: ['PREPARING'],
  minutes: 7,
};
const O1039: FrameOrder = {
  lines: [
    { product: 'Iced milk coffee', size: 'S' },
    { product: 'Matcha milk tea', size: 'M', toppings: ['White pearls'], quantity: 2 },
    { product: 'Peach orange lemongrass tea', size: 'L', toppings: ['Peach slices'] },
    { product: 'Croissant', size: 'S' },
    { product: 'Kumquat tea', size: 'M', quantity: 3 },
    { product: 'Salted cream coffee', size: 'M', toppings: ['Extra espresso shot'] },
  ],
  minutes: 6,
};
const O1041: FrameOrder = { lines: [{ product: 'Americano', size: 'L' }], minutes: 3 };
const O1042: FrameOrder = {
  lines: [
    {
      product: 'Brown sugar milk tea',
      size: 'M',
      toppings: ['Black tapioca pearls', 'Cheese foam'],
      quantity: 2,
    },
    { product: 'Iced milk coffee', size: 'S' },
  ],
  note: 'Ít đá, ít ngọt',
  minutes: 0,
};
/** The rush (84:21): 1033 1035 ready, 1036 1038 preparing, 1039 1041 1042 paid. */
const RUSH = [O1033, O1035, o1036(), O1038, O1039, O1041];
/** The new-order and cancel frames (84:624, 85:2526…): the rush without 1039. */
const RUSH_NO_1039 = [O1033, O1035, o1036(), O1038, O1041];

/** Every open order on the board finished, so a row draws only its own. */
async function clearBoard() {
  const token = await staffToken();
  for (let round = 0; round < 5; round++) {
    const { body } = await api<{ data: { id: string }[] }>('/staff/orders', { token });
    if (body.data.length === 0) return;
    for (const { id } of body.data) await finishOrder(id, token);
  }
  throw new Error('the board would not clear');
}

/**
 * The board cleared, then `orders` placed, paid and moved as the frame draws them — and `late`
 * placed but not paid: `pay()` pays it once the board is open, so it arrives *New*.
 */
async function frameBoard(orders: FrameOrder[], late?: FrameOrder) {
  await clearBoard();
  const token = await userToken((await createAccount()).email);
  const placed: PlacedOrder[] = [];
  for (const o of orders) {
    const order = await placeOrder(token, { lines: o.lines, note: o.note });
    resetRateLimits(); // PAYMENT allows ten a minute: two per order
    expect(await payFake(token, order.id)).toBe(true);
    for (const step of o.to ?? []) await advance(order.id, step);
    placed.push(order);
  }
  const waiting = late && (await placeOrder(token, { lines: late.lines, note: late.note }));
  paidMinutesAgo(Object.fromEntries(placed.map((p, i) => [p.id, orders[i]!.minutes])));
  return {
    placed,
    late: waiting,
    pay: async () => {
      resetRateLimits();
      expect(await payFake(token, waiting!.id)).toBe(true);
      return waiting!;
    },
  };
}

const STAFF = 'staff@brewlite.test';

/** The board open and live; then the page's `Date` held. */
async function openBoard(
  page: Page,
  {
    vi = false,
    live = true,
    baseURL = '',
  }: { vi?: boolean; live?: boolean; baseURL?: string } = {},
) {
  await signIn(page, STAFF, seedPassword());
  await expect(page.getByRole('button', { name: 'account menu' })).toBeVisible();
  if (vi) await vietnamese(page.context(), baseURL); // after signing in: the form is read in English
  await page.goto('/staff');
  await expect(
    page.getByRole('heading', { level: 1, name: vi ? 'Bảng đơn' : 'Orders board' }),
  ).toBeVisible();
  if (live) await expect(page.getByText(vi ? 'Trực tiếp' : 'Live', { exact: true })).toBeVisible();
  await page.clock.setFixedTime(Date.now());
}

const column = (page: Page, name: string) =>
  page.getByRole('region', { name: new RegExp(`^${name}`) });
const ticket = (page: Page, order: PlacedOrder) =>
  page.getByRole('img', { name: new RegExp(`^(Order|Đơn) ${order.orderNo}$`) });

/** The late order paid on the open board: it arrives in *Paid*, marked *New*. */
async function arrives(page: Page, pay: () => Promise<PlacedOrder>, chip = 'New') {
  const order = await pay();
  await expect(ticket(page, order)).toBeVisible();
  await expect(page.getByText(chip, { exact: true })).toBeVisible();
  return order;
}

// ─── The board ───────────────────────────────────────────────────────────────────────────────

test('staff-board-rush', async ({ page }) => {
  const { pay } = await frameBoard(RUSH, O1042);
  await openBoard(page);
  await arrives(page, pay);
  await expect(column(page, 'Paid').getByRole('img', { name: /^Order \d+$/ })).toHaveCount(3);
  await look(page, 'staff-board-rush');
});

test('staff-board-rush-vi', async ({ page }) => {
  // A staff account that is not the seeded one: the language it picks is saved on it.
  const { email, id } = await createAccount();
  const role = async (to: string) =>
    expect(
      (
        await api(`/admin/users/${id}/role`, {
          method: 'PATCH',
          token: await adminToken(),
          body: JSON.stringify({ role: to }),
        })
      ).status,
    ).toBe(200);
  await role('STAFF');
  try {
    const { pay } = await frameBoard(
      [O1033, O1035, o1036('Sữa yến mạch, thật nóng, không đường.'), O1038, O1041],
      O1042,
    );
    await signIn(page, email, PASSWORD);
    await expect(page.getByRole('button', { name: 'account menu' })).toBeVisible();
    await page.goto('/staff');
    await page.getByRole('button', { name: 'Tiếng Việt' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Bảng đơn' })).toBeVisible();
    await expect(page.getByText('Trực tiếp', { exact: true })).toBeVisible();
    await page.clock.setFixedTime(Date.now());
    await arrives(page, pay, 'Mới');
    await look(page, 'staff-board-rush-vi');
  } finally {
    await role('CUSTOMER');
  }
});

test('staff-board-new-order', async ({ page }) => {
  const { pay } = await frameBoard(RUSH_NO_1039, O1042);
  await openBoard(page);
  await page.getByRole('button', { name: 'Enable sound' }).click();
  await expect(page.getByRole('button', { name: 'Sound on' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const order = await arrives(page, pay);
  await expect(
    page.getByRole('status').filter({ hasText: `New order #${order.orderNo}` }),
  ).toBeAttached();
  await look(page, 'staff-board-new-order');
});

test('staff-board-undo', async ({ page }) => {
  await holdFiveSecondTimers(page); // the undo window stays open
  const { placed } = await frameBoard([...RUSH, O1042]);
  const o1038 = placed[3]!;
  await openBoard(page);
  await page.getByRole('button', { name: `Ready #${o1038.orderNo}` }).click();
  await expect(page.getByText(`#${o1038.orderNo} marked Ready`)).toBeVisible();
  await expect(page.getByRole('button', { name: /^Undo · 5\W+sent in 5 seconds$/ })).toBeVisible();
  await expect(ticket(page, o1038)).toBeVisible();
  await look(page, 'staff-board-undo', {
    mask: [page.getByText(`#${o1038.orderNo} marked Ready`)],
  });
});

test('staff-board-moved-elsewhere', async ({ page }) => {
  // Conditional — two contexts: the other tablet is the staff API, moving 1038 inside this
  // tablet's undo window; this tablet's *Ready* then reaches the server second. 1036's *Ready*,
  // sent next, is held, so it stays *Marking ready…*.
  const { placed } = await frameBoard(RUSH);
  const [, , o1036, o1038] = placed as [PlacedOrder, PlacedOrder, PlacedOrder, PlacedOrder];
  await openBoard(page);
  const release = await holdServerActions(page, '/staff', o1036.id);
  try {
    await page.getByRole('button', { name: `Ready #${o1038.orderNo}` }).click();
    await advance(o1038.id, 'READY'); // the other tablet
    // Any other action sends the waiting move first: 1038's, refused.
    await page.getByRole('button', { name: `Ready #${o1036.orderNo}` }).click();
    await expect(page.getByText('Already moved by someone else')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Marking ready…' })).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByRole('button', { name: /^Undo/ })).toBeHidden();
    await look(page, 'staff-board-moved-elsewhere');
  } finally {
    await release();
  }
});

test('staff-board-empty', async ({ page }) => {
  await clearBoard();
  await openBoard(page);
  await expect(page.getByText('New paid orders appear here')).toBeVisible();
  await look(page, 'staff-board-empty');
});

test('staff-board-reconnecting', async ({ page }) => {
  await frameBoard([...RUSH, O1042]);
  await page.route('**/api/events/staff', (route) => route.abort());
  try {
    await openBoard(page, { live: false });
    // *Reconnecting…* after 3 s without a stream.
    await expect(page.getByRole('status').getByText('Reconnecting…')).toBeVisible();
    await look(page, 'staff-board-reconnecting');
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  }
});

// ─── Cancel a paid order ─────────────────────────────────────────────────────────────────────

/** The cancel frames' board with 1042 just arrived, and its *Cancel…* dialog open. */
async function cancelling(page: Page, options: { vi?: boolean; baseURL?: string } = {}) {
  const { placed, pay } = await frameBoard(
    options.vi
      ? [O1033, O1035, o1036('Sữa yến mạch, thật nóng, không đường.'), O1038, O1041]
      : RUSH_NO_1039,
    O1042,
  );
  await openBoard(page, options);
  const order = await arrives(page, pay, options.vi ? 'Mới' : 'New');
  await page
    .getByRole('button', { name: `${options.vi ? 'Hủy' : 'Cancel'} #${order.orderNo}…` })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  // The title names the order number.
  return { order, placed, dialog, mask: [dialog.getByRole('heading')] };
}

test('staff-cancel', async ({ page }) => {
  const { dialog, mask } = await cancelling(page);
  await expect(dialog.getByRole('button', { name: 'Keep order' })).toBeFocused();
  await expect(dialog.getByRole('button', { name: 'Cancel and refund' })).toBeDisabled();
  await look(page, 'staff-cancel', { mask });
});

test('staff-cancel-typing', async ({ page }) => {
  const { dialog, mask } = await cancelling(page);
  await dialog.getByRole('button', { name: 'Out of an ingredient' }).click();
  await page.keyboard.type(' — oat milk');
  await expect(dialog.getByLabel(/^Reason/)).toHaveValue('Out of an ingredient — oat milk');
  await expect(dialog.getByRole('button', { name: 'Cancel and refund' })).toBeEnabled();
  await look(page, 'staff-cancel-typing', { mask });
});

test('staff-cancel-typing-vi', async ({ page, baseURL }) => {
  const { dialog, mask } = await cancelling(page, { vi: true, baseURL });
  await dialog.getByRole('button', { name: 'Hết nguyên liệu' }).click();
  await page.keyboard.type(' — sữa yến mạch');
  await expect(dialog.getByRole('textbox')).toHaveValue('Hết nguyên liệu — sữa yến mạch');
  await look(page, 'staff-cancel-typing-vi', { mask });
});

/** The frame's reason (85:3541), 186 characters. */
const LONG_REASON =
  'Out of an ingredient — we ran out of oat milk and fresh peaches this afternoon, and the delivery comes tomorrow morning. Sorry! Your money is on its way back. Thanks so much for waiting.';

test('staff-cancel-near-limit', async ({ page }) => {
  const { dialog, mask } = await cancelling(page);
  await dialog.getByRole('button', { name: 'Out of an ingredient' }).click();
  await dialog.getByLabel(/^Reason/).fill(LONG_REASON);
  await expect(dialog.getByText('186 / 200')).toBeVisible();
  await look(page, 'staff-cancel-near-limit', { mask });
});

test('staff-cancel-sending', async ({ page }) => {
  // Conditional — the cancel is a Server Action posted to /staff: held until the screenshot.
  const { dialog, mask } = await cancelling(page);
  await dialog.getByRole('button', { name: 'Out of an ingredient' }).click();
  await page.keyboard.type(' — oat milk');
  const release = await holdServerActions(page, '/staff');
  try {
    await dialog.getByRole('button', { name: 'Cancel and refund' }).click();
    await expect(dialog.getByRole('button', { name: 'Cancelling…' })).toBeDisabled();
    await look(page, 'staff-cancel-sending', { mask });
  } finally {
    await release();
  }
});

test('staff-cancel-refused', async ({ page }) => {
  const { dialog, mask, order } = await cancelling(page);
  await dialog.getByRole('button', { name: 'Out of an ingredient' }).click();
  await advance(order.id, 'PREPARING'); // the other tablet starts it first
  await dialog.getByRole('button', { name: 'Cancel and refund' }).click();
  await expect(dialog.getByRole('alert')).toHaveText(
    'It’s being made now — it can’t be cancelled.',
  );
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused();
  await look(page, 'staff-cancel-refused', { mask });
});

test('staff-cancel-done', async ({ page }) => {
  await holdFiveSecondTimers(page); // the toast stays
  const { placed, pay } = await frameBoard(
    [O1033, O1035, o1036('Oat milk, extra hot, no sugar.'), O1038, O1041],
    O1042,
  );
  const o1041 = placed[4]!;
  await openBoard(page);
  await arrives(page, pay);
  await page.getByRole('button', { name: `Cancel #${o1041.orderNo}…` }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Out of an ingredient' }).click();
  await dialog.getByRole('button', { name: 'Cancel and refund' }).click();
  const toast = page.getByText(`#${o1041.orderNo} cancelled — the refund is on its way.`);
  await expect(toast).toBeVisible();
  await expect(ticket(page, o1041)).toHaveCount(0);
  await look(page, 'staff-cancel-done', { mask: [toast] }); // the order number in the toast
});

// ─── Stock ───────────────────────────────────────────────────────────────────────────────────

const byName = async (name: string) => (await staffProducts()).find((p) => p.name.en === name)!;

/** The stock list as the frames draw it: the seed, with Tiramisu counted down to 0. */
async function openStock(page: Page, { vi = false, baseURL = '' } = {}) {
  await setStock((await byName('Tiramisu')).id, 0);
  await signIn(page, STAFF, seedPassword());
  await expect(page.getByRole('button', { name: 'account menu' })).toBeVisible();
  if (vi) await vietnamese(page.context(), baseURL);
  await page.goto('/staff/products');
  await expect(page.getByRole('heading', { level: 1, name: vi ? 'Kho' : 'Stock' })).toBeVisible();
}

const row = (page: Page, name: string) =>
  page
    .getByRole('listitem')
    .filter({ has: page.getByRole('switch', { name: `Available, ${name}` }) });

/** The *Pastry* rows the editing frames draw: the list scrolled to its end. */
const toPastry = (page: Page) =>
  page.getByRole('main').evaluate((main) => main.scrollTo(0, main.scrollHeight));

test('staff-stock', async ({ page }) => {
  await openStock(page);
  await expect(page.getByRole('link', { name: 'Products · 30' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(row(page, 'Avocado smoothie').getByText('Sold out · switched off')).toBeVisible();
  await look(page, 'staff-stock');
});

test('staff-stock-vi', async ({ page, baseURL }) => {
  await openStock(page, { vi: true, baseURL });
  await expect(page.getByRole('heading', { level: 2, name: 'Cà phê' })).toBeVisible();
  await look(page, 'staff-stock-vi');
});

/** *Edit* on the counted Croissant, 20 typed. */
async function editCroissant(page: Page) {
  const croissant = row(page, 'Croissant');
  await croissant.getByRole('button', { name: 'Edit' }).click();
  const field = croissant.getByRole('textbox', { name: 'Stock of Croissant' });
  await expect(field).toBeFocused();
  await field.fill('20');
  await toPastry(page);
  return croissant;
}

test('staff-stock-editing', async ({ page }) => {
  await openStock(page);
  await editCroissant(page);
  await look(page, 'staff-stock-editing');
});

test('staff-stock-saving', async ({ page }) => {
  // Conditional — the save is a Server Action posted to /staff/products: held.
  await openStock(page);
  const croissant = await editCroissant(page);
  const release = await holdServerActions(page, '/staff/products');
  try {
    await croissant.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(croissant.getByText('Saving…')).toBeVisible();
    await look(page, 'staff-stock-saving');
  } finally {
    await release();
  }
});

test('staff-stock-conflict', async ({ page }) => {
  await openStock(page);
  await setStock((await byName('Croissant')).id, 3); // the other tablet, after this page loaded
  const croissant = await editCroissant(page);
  await croissant.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(croissant.getByRole('alert')).toHaveText(
    'The count changed while you were editing — it’s 3 now. Enter your count again.',
  );
  await toPastry(page);
  await look(page, 'staff-stock-conflict');
});

test('staff-stock-toggle-failed', async ({ page }) => {
  // Conditional — the switch is a Server Action, a browser request: its product id is swapped
  // for one that does not exist, so the API refuses it (404) and the row says so.
  await openStock(page);
  const avocado = await byName('Avocado smoothie');
  await page.route(
    (url) => url.pathname === '/staff/products',
    async (route) => {
      const body = route.request().postData();
      if (route.request().headers()['next-action'] && body?.includes(avocado.id))
        return route.continue({
          postData: body.replace(avocado.id, '00000000-0000-7000-8000-000000000000'),
        });
      await route.fallback();
    },
  );
  try {
    await row(page, 'Avocado smoothie').getByRole('switch').click();
    await expect(row(page, 'Avocado smoothie').getByRole('alert')).toHaveText(
      'Couldn’t switch it back on. Try again.',
    );
    await look(page, 'staff-stock-toggle-failed');
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  }
});

test('staff-stock-toppings', async ({ page }) => {
  // The frame's seven toppings, Peach slices switched off and Extra espresso shot being switched
  // back on (its save held, so the row says *Saving…*). Toppings an earlier broken run left
  // behind (`e2e-…`) are deleted (admin API, restorable) — they are no one's.
  const token = await staffToken();
  const toppings = (
    await api<{ data: { id: string; name: { en: string }; isAvailable: boolean }[] }>(
      '/staff/toppings',
      { token },
    )
  ).body.data;
  for (const stray of toppings.filter((t) => t.name.en.startsWith('e2e-')))
    await api(`/admin/toppings/${stray.id}`, { method: 'DELETE', token: await adminToken() });
  const peach = toppings.find((t) => t.name.en === 'Peach slices')!;
  const shot = toppings.find((t) => t.name.en === 'Extra espresso shot')!;
  const available = (id: string, isAvailable: boolean) =>
    api(`/staff/toppings/${id}/availability`, {
      method: 'PATCH',
      token,
      body: JSON.stringify({ isAvailable }),
    });
  await available(peach.id, false);
  await available(shot.id, false);
  let release = async () => {};
  try {
    await openStock(page);
    await page.getByRole('link', { name: 'Toppings · 7' }).click();
    await expect(page).toHaveURL(/tab=toppings/);
    await expect(page.getByRole('switch', { name: 'Available, Peach slices' })).not.toBeChecked();
    release = await holdServerActions(page, '/staff/products');
    await page.getByRole('switch', { name: 'Available, Extra espresso shot' }).click();
    await expect(page.getByText('Saving…')).toBeVisible();
    await look(page, 'staff-stock-toppings');
  } finally {
    await release();
    await available(peach.id, peach.isAvailable);
    await available(shot.id, shot.isAvailable);
  }
});
