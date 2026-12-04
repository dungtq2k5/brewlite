import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import zlib from 'node:zlib';
import type { Page } from '@playwright/test';
import {
  adminToken,
  advance,
  api,
  createAccount,
  expect,
  newEmail,
  PASSWORD,
  productDetail,
  publicMenu,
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
  FRAME_NOTE,
  holdServerActions,
  notSeeded,
  payFake,
  placeOrder,
  sql,
  startPayment,
  withPhoto,
  type LineSpec,
  type PlacedOrder,
} from './data';
import { look } from './look';

// Admin (D05): the desktop console, 1280 only. Admin lists show the whole database, so each row
// makes the frame's own data — named as the frame names it — and keeps everything else out: the
// menu rows draw the seed (the screens setup removes test leftovers), the promotions row hides every
// other live promotion for its duration, the users row fills the first page with the frame's people,
// and the orders rows move their orders onto a past day and filter to it. What a row makes it removes
// again in `finally` (catalog rows, frame people and inserted promotions for good — their names and
// emails are the frame's, so the next run makes them again); what it changes on the seed it puts
// back. Dates the frames show are fixed in the databases, so nothing but order numbers, the stack's
// sales and the account count is masked.
test.use({ viewport: { width: 1280, height: 900 }, hasTouch: false, isMobile: false });

let fake = false;
test.beforeAll(async () => {
  fake = await fakeProvider();
  purgeFixtures(); // a run cut short leaves its frame rows behind
});
const needsFake = () =>
  test.skip(!fake, 'payment runs with Stripe, not the fake provider — this row needs the fake');

// Counted stock an order or a row changes is put back after each row (as the staff rows do).
let counted: StaffProduct[] = [];
test.beforeEach(async () => {
  counted = (await staffProducts()).filter((p) => p.stockQty !== null || !p.isAvailable);
});
test.afterEach(async () => {
  const now = new Map((await staffProducts()).map((p) => [p.id, p]));
  for (const p of counted) {
    const n = now.get(p.id);
    if (n && (n.stockQty !== p.stockQty || n.isAvailable !== p.isAvailable))
      await restoreProduct(p);
  }
  purgePeople();
});

const ADMIN = 'admin@brewlite.test';

async function asAdmin(page: Page) {
  await signIn(page, ADMIN, seedPassword());
  await expect(page.getByRole('button', { name: 'account menu' })).toBeVisible();
}

/** A call to the admin API as the seeded admin; fails the row on anything but `ok`. */
async function admin<T = { id: string }>(path: string, method = 'GET', body?: unknown) {
  const res = await api<{ data: T }>(path, {
    method,
    token: await adminToken(),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  expect(res.status, `${method} ${path}`).toBeLessThan(300);
  return res.body?.data as T;
}

const quote = (value: string) => `'${value.replace(/'/g, "''")}'`;
const list = (values: readonly string[]) => values.map(quote).join(', ');

// ─── Frame data that is removed for good afterwards ─────────────────────────────────────────

/** The catalog rows the frames name; removed for good after the row (and before the run). */
const CATALOG = {
  categories: ['Seasonal', 'Breakfast'],
  products: ['Seasonal peach tea', 'Pumpkin latte'],
  toppings: ['Pudding'],
};
/** The promotions the frames add to the seed's SUMMER15 and WELCOME10. */
const INSERTED_CODES = ['NOV50K', 'TET2026', 'RAINYDAY', 'STAFFPICK'];

function purgeCatalog() {
  sql(
    'catalog',
    `delete from products where name_en in (${list(CATALOG.products)}) and ${notSeeded()};
     delete from toppings where name_en in (${list(CATALOG.toppings)}) and ${notSeeded()};
     delete from categories c where name_en in (${list(CATALOG.categories)}) and ${notSeeded()}
       and not exists (select 1 from products p where p.category_id = c.id);`,
  );
}

function purgeFixtures() {
  purgeCatalog();
  sql('ordering', `delete from promotions where code in (${list(INSERTED_CODES)})`);
  sql('identity', `delete from users where email in (${list(PEOPLE_EMAILS)})`);
}

// ─── People ─────────────────────────────────────────────────────────────────────────────────

interface Person {
  name: string;
  email: string;
  role?: 'CUSTOMER' | 'STAFF' | 'ADMIN';
  /** Signs in with Google (no password). */
  google?: boolean;
  /** Vietnam time, `2026-11-25 14:21`. */
  lastSignIn?: string;
  locked?: { until: string | null };
  deactivated?: boolean;
}

const LOCK_REASON = 'Repeated failed sign-ins from a shared device';
const LAN_ANH: Person = {
  name: 'Nguyễn Lan Anh',
  email: 'lananh@example.com',
  google: true,
  lastSignIn: '2026-11-25 14:21',
};
const KHOA: Person = {
  name: 'Trần Minh Khoa',
  email: 'khoa.staff@brewlite.vn',
  role: 'STAFF',
  lastSignIn: '2026-11-25 06:58',
};
const HA: Person = {
  name: 'Lê Thu Hà',
  email: 'ha.admin@brewlite.vn',
  role: 'ADMIN',
  google: true,
  lastSignIn: '2026-11-24 21:10',
};
const BAO: Person = {
  name: 'Phạm Quốc Bảo',
  email: 'bao.pq@example.com',
  lastSignIn: '2026-11-12 09:02',
  // The lock's last day is 15 Nov (it ends as the 16th starts, Vietnam time); a year far enough
  // out that the frame's *Locked until 15 Nov* holds. ponytail: a fixed date — move it on in 2030.
  locked: { until: '2030-11-16 00:00' },
};
const MAI: Person = {
  name: 'Võ Ngọc Mai',
  email: 'mai.vn@example.com',
  lastSignIn: '2026-10-02 18:40',
  deactivated: true,
};
const HUY: Person = {
  name: 'Đỗ Gia Huy',
  email: 'huy.staff@brewlite.vn',
  role: 'STAFF',
  lastSignIn: '2026-11-09 07:15',
  locked: { until: null },
};
const MINH: Person = { name: 'Nguyễn Minh', email: 'minh@example.com' };
/** The users list's first page after the frame's six — the frame cuts off below them. */
const MORE_PEOPLE: Person[] = [
  'Trần Bảo Ngọc',
  'Lê Văn Tùng',
  'Phạm Hoài An',
  'Võ Thanh Sơn',
  'Hoàng Gia Bảo',
  'Bùi Minh Thư',
  'Đặng Quốc Việt',
  'Ngô Thị Lan',
  'Dương Minh Khang',
  'Lý Thu Trang',
  'Phan Đức Anh',
  'Trịnh Hải Yến',
  'Mai Xuân Phúc',
  'Hồ Ngọc Hân',
].map((name, i) => ({
  name,
  email: `user${String(i + 7).padStart(2, '0')}@example.com`,
  lastSignIn: `2026-11-0${(i % 9) + 1} 1${i % 10}:${String(i * 4).padStart(2, '0')}`,
}));
const PEOPLE_EMAILS = [LAN_ANH, KHOA, HA, BAO, MAI, HUY, MINH, ...MORE_PEOPLE].map((p) => p.email);

/** The emails this row made; removed for good after it (sessions go with them). */
const made: string[] = [];
function purgePeople() {
  if (made.length === 0) return;
  sql('identity', `delete from users where email in (${list(made.splice(0))})`);
}

/**
 * A frame's person: registered, then given the frame's role, sign-in method, dates, lock or
 * deactivation in the identity database (the frame's *Joined 3 Mar 2026* included). `signIn` keeps a
 * token for orders (a Google person signs in before the password goes).
 */
async function person(p: Person, { token = false, joined = '2026-03-03 09:00' } = {}) {
  resetRateLimits(); // registering spends the sign-in bucket
  const { id } = await createAccount(p.email, p.name);
  made.push(p.email);
  const access = token ? await userToken(p.email) : '';
  const at = (local: string) => `timestamptz ${quote(`${local}+07`)}`;
  sql(
    'identity',
    `update users set role = ${quote(p.role ?? 'CUSTOMER')},
       created_at = ${at(joined)},
       last_login_at = ${p.lastSignIn ? at(p.lastSignIn) : 'null'},
       password_hash = ${p.google ? 'null' : 'password_hash'},
       firebase_uid = ${p.google ? `'screens-' || id` : 'firebase_uid'},
       is_locked = ${p.locked ? 'true' : 'false'},
       locked_until = ${p.locked?.until ? at(p.locked.until) : 'null'},
       lock_reason = ${p.locked ? quote(LOCK_REASON) : 'null'},
       deleted_at = ${p.deactivated ? at('2026-10-02 19:00') : 'null'}
     where id = ${quote(id)}`,
  );
  return { id, token: access };
}

/**
 * A second admin who is not the seeded one, signed in on `page` — for the `-vi` rows (the language
 * a person picks is saved on their account) and the stale session. Back to a customer afterwards.
 */
async function otherAdmin(page: Page) {
  resetRateLimits();
  const { email, id } = await createAccount();
  await admin(`/admin/users/${id}/role`, 'PATCH', { role: 'ADMIN' });
  await signIn(page, email, PASSWORD);
  await expect(page.getByRole('button', { name: 'account menu' })).toBeVisible();
  return {
    id,
    demote: () => admin(`/admin/users/${id}/role`, 'PATCH', { role: 'CUSTOMER' }),
  };
}

/** The language switch, signed in: the choice is saved on the account. */
async function toVietnamese(page: Page) {
  await page.getByRole('button', { name: 'Tiếng Việt' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
}

// ─── Orders ─────────────────────────────────────────────────────────────────────────────────

/** Paid with the fake provider, then moved along by the counter. */
async function paid(
  token: string,
  order: PlacedOrder,
  ...to: ('PREPARING' | 'READY' | 'COMPLETED')[]
) {
  resetRateLimits(); // PAYMENT allows ten a minute
  expect(await payFake(token, order.id)).toBe(true);
  for (const step of to) await advance(order.id, step);
  return order;
}

/** Cancelled by the counter after it was paid — the fake provider refunds at once. */
async function cancelled(token: string, order: PlacedOrder) {
  await paid(token, order);
  const res = await api(`/staff/orders/${order.id}/cancel`, {
    method: 'POST',
    token: await staffToken(),
    body: JSON.stringify({ note: 'Out of an ingredient' }),
  });
  expect(res.status).toBe(200);
  await expect
    .poll(() => sql('ordering', `select refund_status from orders where id = ${quote(order.id)}`))
    .toBe('REFUNDED');
  return order;
}

/** A failed attempt with the fake provider: the order is `PAYMENT_FAILED`. */
async function failedOnce(token: string, order: PlacedOrder) {
  const paymentId = await startPayment(token, order.id);
  await api(`/payments/${paymentId}/fake-confirm`, {
    method: 'POST',
    token,
    body: JSON.stringify({ outcome: 'FAILED' }),
  });
  await expect
    .poll(() => sql('ordering', `select status from orders where id = ${quote(order.id)}`))
    .toBe('PAYMENT_FAILED');
}

const ICED_MILK_COFFEE_TWICE: LineSpec[] = [
  { product: 'Iced milk coffee', size: 'S', quantity: 2 },
  { product: 'Croissant', size: 'S' },
];
const MATCHA_FRAPPE: LineSpec[] = [{ product: 'Matcha frappé', size: 'M' }];

/**
 * The customer frames' history (`104:4245`): #1031 refunded, #1038 collected, #1042 ready (the
 * frames' cart with WELCOME10), and 120 points of 145 earned.
 */
async function customerHistory(id: string, token: string) {
  await cancelled(token, await placeOrder(token, { lines: MATCHA_FRAPPE }));
  await paid(
    token,
    await placeOrder(token, { lines: ICED_MILK_COFFEE_TWICE }),
    'PREPARING',
    'READY',
    'COMPLETED',
  );
  await paid(
    token,
    await placeOrder(token, { promoCode: 'WELCOME10', note: FRAME_NOTE }),
    'PREPARING',
    'READY',
  );
  sql(
    'ordering',
    `update loyalty_accounts set balance = 120, lifetime_earned = 145 where user_id = ${quote(id)}`,
  );
}

/**
 * Every date an order page shows, fixed: placed at `base` (Vietnam time), each later step of its
 * timeline and each payment attempt a minute after the one before.
 */
function pinOrder(orderId: string, base: string) {
  const id = quote(orderId);
  const start = `timestamptz ${quote(`${base}+07`)}`;
  const steps = (table: string, order: string) =>
    `update ${table} t set created_at = ${start} + (r.n - 1) * interval '1 minute'
       from (select id, row_number() over (order by ${order}) n from ${table} where order_id = ${id}) r
      where t.id = r.id`;
  sql(
    'ordering',
    `update orders set created_at = ${start} where id = ${id}; ${steps('order_status_history', 'created_at, id')}`,
  );
  sql('payment', steps('payments', 'created_at, id'));
}

/** Orders moved onto other days for a row, put back on their own afterwards. */
function moveOrders(column: 'created_at' | 'paid_at', to: Record<string, string>) {
  const ids = Object.keys(to);
  const before = sql(
    'ordering',
    `select id || '|' || ${column} from orders where id in (${list(ids)})`,
  )
    .split('\n')
    .map((line) => line.split('|') as [string, string]);
  sql(
    'ordering',
    Object.entries(to)
      .map(
        ([id, at]) =>
          `update orders set ${column} = timestamptz ${quote(`${at}+07`)} where id = ${quote(id)};`,
      )
      .join(' '),
  );
  return () =>
    sql(
      'ordering',
      before
        .map(([id, at]) => `update orders set ${column} = ${quote(at)} where id = ${quote(id)};`)
        .join(' '),
    );
}

// ─── Categories ─────────────────────────────────────────────────────────────────────────────

const categoryRow = (page: Page, name: string) =>
  page.getByRole('row').filter({ has: page.getByText(name, { exact: true }) });

/** The frames' list: the seed's five and *Seasonal*, hidden, sixth. */
async function withSeasonal(body: (seasonal: string) => Promise<void>) {
  const { id } = await admin('/admin/categories', 'POST', {
    name: { en: 'Seasonal', vi: 'Theo mùa' },
    sortOrder: 6,
    isActive: false,
  });
  try {
    await body(id);
  } finally {
    purgeCatalog();
  }
}

async function openCategories(page: Page, query = '') {
  await asAdmin(page);
  await page.goto(`/admin/categories${query}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Categories' })).toBeVisible();
}

test('admin-categories', async ({ page }) => {
  await withSeasonal(async () => {
    await openCategories(page);
    await expect(categoryRow(page, 'Seasonal')).toContainText('Hidden');
    await look(page, 'admin-categories');
  });
});

test('admin-categories-reordering', async ({ page }) => {
  // Conditional — mid-drag: the keyboard pick-up (Space) holds the row lifted, deterministically.
  await withSeasonal(async () => {
    await openCategories(page);
    await page.getByRole('button', { name: 'Move Milk tea' }).focus();
    await page.keyboard.press('Space');
    await expect(page.locator('[aria-live]').filter({ hasText: /Picked up/ })).toBeAttached();
    await look(page, 'admin-categories-reordering');
    await page.keyboard.press('Escape'); // nothing moves
  });
});

test('admin-categories-name-taken', async ({ page }) => {
  // The frame edits the seed's *Tea*: the refused save changes nothing.
  await withSeasonal(async () => {
    await openCategories(page);
    await categoryRow(page, 'Tea').getByRole('button', { name: 'Edit' }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit category' });
    await dialog.getByLabel('Tiếng Việt').fill('Trà sữa');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(
      dialog.getByText('Another category already uses this Vietnamese name.'),
    ).toBeVisible();
    await look(page, 'admin-categories-name-taken');
  });
});

test('admin-categories-delete-confirm', async ({ page }) => {
  await withSeasonal(async () => {
    await openCategories(page);
    await categoryRow(page, 'Seasonal').getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('dialog', { name: 'Delete “Seasonal”?' })).toBeVisible();
    await look(page, 'admin-categories-delete-confirm');
  });
});

test('admin-categories-in-use', async ({ page }) => {
  await withSeasonal(async () => {
    await openCategories(page);
    await categoryRow(page, 'Coffee').getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByText(/“Coffee” still has 10 products/)).toBeVisible();
    await look(page, 'admin-categories-in-use');
  });
});

test('admin-categories-deleted', async ({ page }) => {
  // *Breakfast* deleted, then *Seasonal* (newest first), and a live *Breakfast* made since — so
  // restoring the deleted one is refused.
  try {
    const breakfast = { name: { en: 'Breakfast', vi: 'Bữa sáng' }, sortOrder: 7 };
    const old = await admin('/admin/categories', 'POST', breakfast);
    await admin(`/admin/categories/${old.id}`, 'DELETE');
    const seasonal = await admin('/admin/categories', 'POST', {
      name: { en: 'Seasonal', vi: 'Theo mùa' },
      sortOrder: 6,
      isActive: false,
    });
    await admin(`/admin/categories/${seasonal.id}`, 'DELETE');
    await admin('/admin/categories', 'POST', { ...breakfast, isActive: false });
    await openCategories(page, '?deleted=true');
    await categoryRow(page, 'Breakfast').getByRole('button', { name: 'Restore' }).click();
    await expect(
      page.getByText('Can’t restore “Breakfast” — a live category already uses that name.', {
        exact: false,
      }),
    ).toBeVisible();
    await look(page, 'admin-categories-deleted');
  } finally {
    purgeCatalog();
  }
});

// ─── Products and toppings ──────────────────────────────────────────────────────────────────

const PHOTO = readFileSync(new URL('../../public/icon-512.png', import.meta.url));
const seededId = async (name: string) =>
  (await staffProducts()).find((p) => p.name.en === name)!.id;

test('admin-products', async ({ page }) => {
  // The frame's photos on *Iced milk coffee* and *Salted cream coffee*, and its *Cold brew*
  // counted to 0 — menu order is the category's, then the product's, so Coffee comes first.
  const milkCoffee = await seededId('Iced milk coffee');
  const saltedCream = await seededId('Salted cream coffee');
  const coldBrew = (await staffProducts()).find((p) => p.name.en === 'Cold brew')!;
  await setStock(coldBrew.id, 0);
  try {
    await withPhoto(milkCoffee, PHOTO, () =>
      withPhoto(saltedCream, PHOTO, async () => {
        await asAdmin(page);
        await page.goto('/admin/products');
        await expect(page.getByText('30 products · 5 categories')).toBeVisible();
        await expect(page.getByRole('row').nth(10)).toContainText('Cold brew');
        await look(page, 'admin-products');
      }),
    );
  } finally {
    await restoreProduct(coldBrew);
  }
});

test('admin-products-filtered', async ({ page }) => {
  const milkTea = (await admin<{ id: string; name: { en: string } }[]>('/admin/categories')).find(
    (c) => c.name.en === 'Milk tea',
  )!;
  await asAdmin(page);
  await page.goto(`/admin/products?q=milk&categoryId=${milkTea.id}`);
  await expect(page.getByRole('row', { name: /Brown sugar milk tea/ })).toBeVisible();
  await look(page, 'admin-products-filtered');
});

test('admin-products-deleted', async ({ page }) => {
  // *Pumpkin latte* deleted, then *Seasonal peach tea* with its category *Seasonal*.
  try {
    const coffee = (await admin<{ id: string; name: { en: string } }[]>('/admin/categories')).find(
      (c) => c.name.en === 'Coffee',
    )!;
    const seasonal = await admin('/admin/categories', 'POST', {
      name: { en: 'Seasonal', vi: 'Theo mùa' },
      sortOrder: 6,
    });
    const product = (categoryId: string, en: string, vi: string, basePriceVnd: number) =>
      admin('/admin/products', 'POST', {
        categoryId,
        name: { en, vi },
        basePriceVnd,
        sizes: [{ size: 'M', priceDeltaVnd: 0 }],
        toppingIds: [],
      });
    const latte = await product(coffee.id, 'Pumpkin latte', 'Latte bí đỏ', 55_000);
    await admin(`/admin/products/${latte.id}`, 'DELETE');
    const peach = await product(seasonal.id, 'Seasonal peach tea', 'Trà đào mùa hè', 49_000);
    await admin(`/admin/products/${peach.id}`, 'DELETE');
    await admin(`/admin/categories/${seasonal.id}`, 'DELETE');
    await asAdmin(page);
    await page.goto('/admin/products?deleted=true');
    // The frame's refusal: *Seasonal peach tea* restored from the list while its category is deleted.
    await page.getByRole('button', { name: 'Restore Seasonal peach tea' }).click();
    await expect(
      page.getByText('Can’t restore “Seasonal peach tea” — its category (Seasonal) is deleted.', {
        exact: false,
      }),
    ).toBeVisible();
    await look(page, 'admin-products-deleted');
  } finally {
    purgeCatalog();
  }
});

/** The frame's toppings: the seed's seven, *Peach slices* switched off. */
async function withPeachOff(body: () => Promise<void>) {
  const token = await staffToken();
  const toppings = (
    await api<{ data: { id: string; name: { en: string }; isAvailable: boolean }[] }>(
      '/staff/toppings',
      { token },
    )
  ).body.data;
  const peach = toppings.find((t) => t.name.en === 'Peach slices')!;
  const set = (isAvailable: boolean) =>
    api(`/staff/toppings/${peach.id}/availability`, {
      method: 'PATCH',
      token,
      body: JSON.stringify({ isAvailable }),
    });
  await set(false);
  try {
    await body();
  } finally {
    await set(peach.isAvailable);
  }
}

async function openToppings(page: Page, query = '') {
  await asAdmin(page);
  await page.goto(`/admin/toppings${query}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Toppings' })).toBeVisible();
}

test('admin-toppings', async ({ page }) => {
  await withPeachOff(async () => {
    await openToppings(page);
    await expect(page.getByRole('switch', { name: 'Available, Peach slices' })).not.toBeChecked();
    await look(page, 'admin-toppings');
  });
});

test('admin-toppings-name-taken', async ({ page }) => {
  await withPeachOff(async () => {
    await openToppings(page);
    await page.getByRole('button', { name: 'New topping' }).click();
    const dialog = page.getByRole('dialog', { name: 'New topping' });
    await dialog.getByLabel('English').fill('Cheese foam');
    await dialog.getByLabel('Tiếng Việt').fill('Kem cheese');
    await dialog.getByLabel('Price (₫)').fill('12000');
    await dialog.getByRole('button', { name: 'Create topping' }).click();
    await expect(dialog.getByText('Another topping already uses this English name.')).toBeVisible();
    await look(page, 'admin-toppings-name-taken');
  });
});

test('admin-toppings-deleted', async ({ page }) => {
  try {
    const pudding = await admin('/admin/toppings', 'POST', {
      name: { en: 'Pudding', vi: 'Bánh flan topping' },
      priceVnd: 8000,
    });
    await admin(`/admin/toppings/${pudding.id}`, 'DELETE');
    await openToppings(page, '?deleted=true');
    await expect(page.getByRole('row', { name: /Pudding/ })).toBeVisible();
    await look(page, 'admin-toppings-deleted');
  } finally {
    purgeCatalog();
  }
});

// ─── The product editor ─────────────────────────────────────────────────────────────────────

interface AdminProduct {
  id: string;
  categoryId: string;
  basePriceVnd: number;
  sizes: { size: string; priceDeltaVnd: number }[];
  toppingIds: string[];
  stockQty: number | null;
}

/**
 * The editor frames' product, the seed's *Brown sugar milk tea* — with a photo and 12 counted.
 * `before` sets it up for the row (stored as something else, so the row's edits are unsaved
 * changes the frame draws); everything is put back afterwards, whatever the row saved.
 */
async function withEditorProduct(
  body: (product: AdminProduct) => Promise<void>,
  {
    photo = true,
    dirty = true,
    withoutTopping,
  }: { photo?: boolean; dirty?: boolean; withoutTopping?: string } = {},
) {
  const id = await seededId('Brown sugar milk tea');
  const seed = await admin<AdminProduct>(`/admin/products/${id}`);
  await setStock(id, 12);
  if (dirty) {
    // Stored as ₫42,000 with S offered: the row types ₫45,000 back and unticks S.
    await admin(`/admin/products/${id}`, 'PATCH', { basePriceVnd: 42_000 });
    await admin(`/admin/products/${id}/sizes`, 'PUT', {
      sizes: [{ size: 'S', priceDeltaVnd: 0 }, ...seed.sizes],
    });
  }
  if (withoutTopping)
    await admin(`/admin/products/${id}/toppings`, 'PUT', {
      toppingIds: seed.toppingIds.filter((t) => t !== withoutTopping),
    });
  const run = () => body(seed);
  try {
    await (photo ? withPhoto(id, PHOTO, run) : run());
  } finally {
    await admin(`/admin/products/${id}`, 'PATCH', {
      categoryId: seed.categoryId,
      basePriceVnd: seed.basePriceVnd,
    });
    await admin(`/admin/products/${id}/sizes`, 'PUT', { sizes: seed.sizes });
    await admin(`/admin/products/${id}/toppings`, 'PUT', { toppingIds: seed.toppingIds });
    await setStock(id, seed.stockQty);
  }
}

/** The editor open on it; then the frame's unsaved edits in Basics and Sizes. */
async function openEditor(page: Page, product: AdminProduct, { edit = true } = {}) {
  await page.goto(`/admin/products/${product.id}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Brown sugar milk tea' })).toBeVisible();
  if (!edit) return;
  await page.getByLabel('Base price (₫)').fill('45000');
  await page.getByRole('checkbox', { name: 'S', exact: true }).uncheck();
  await expect(page.getByText('Unsaved changes in Basics and Sizes')).toBeVisible();
}

test('admin-product-editor', async ({ page }) => {
  await withEditorProduct(async (product) => {
    await asAdmin(page);
    await openEditor(page, product);
    await look(page, 'admin-product-editor');
  });
});

test('admin-product-editor-vi', async ({ page }) => {
  await withEditorProduct(async (product) => {
    const other = await otherAdmin(page);
    try {
      await page.goto(`/admin/products/${product.id}`);
      await toVietnamese(page);
      await expect(
        page.getByRole('heading', { level: 1, name: 'Trà sữa đường đen' }),
      ).toBeVisible();
      await page.getByLabel('Giá gốc (₫)').fill('45000');
      await page.getByRole('checkbox', { name: 'S', exact: true }).uncheck();
      await look(page, 'admin-product-editor-vi');
    } finally {
      await other.demote();
    }
  });
});

test('admin-product-new', async ({ page }) => {
  await asAdmin(page);
  await page.goto('/admin/products/new');
  await expect(page.getByRole('heading', { level: 1, name: 'New product' })).toBeVisible();
  await look(page, 'admin-product-new');
});

test('admin-product-editor-uploading', async ({ page }) => {
  // Conditional — the photo goes up in a Server Action posted to the editor's page: held. The
  // product's own photo stays; a new one is chosen and saved.
  await withEditorProduct(
    async (product) => {
      await asAdmin(page);
      await openEditor(page, product, { edit: false });
      await page
        .getByLabel('Choose a file')
        .setInputFiles({ name: 'new.png', mimeType: 'image/png', buffer: PHOTO });
      const release = await holdServerActions(page, `/admin/products/${product.id}`);
      try {
        await page.getByRole('button', { name: 'Save changes' }).click();
        await expect(page.getByRole('status').filter({ hasText: 'Saving…' })).toBeVisible();
        await look(page, 'admin-product-editor-uploading');
      } finally {
        await page.goto('about:blank'); // the editor gone, nothing follows the held upload
        await release();
      }
    },
    { dirty: false },
  );
});

/** A real PNG of noise, stored uncompressed, so its size is what `w × h` says (3.6 MB at 1100²). */
function noisePng(w: number, h: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(zlib.crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y += 1) crypto.randomFillSync(raw, y * (w * 3 + 1) + 1, w * 3);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw, { level: 0 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

test('admin-product-editor-upload-refused', async ({ page }) => {
  await withEditorProduct(
    async (product) => {
      await asAdmin(page);
      await openEditor(page, product);
      await page
        .getByLabel('Choose a file')
        .setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: noisePng(1100, 1100) });
      await expect(page.getByText('That file is over 2 MB — choose a smaller one.')).toBeVisible();
      await look(page, 'admin-product-editor-upload-refused');
    },
    { photo: false },
  );
});

test('admin-product-editor-field-errors', async ({ page }) => {
  // The editor's own checks: the Vietnamese description emptied, no size (a taken name is the
  // API's answer — its own row, below).
  await withEditorProduct(async (product) => {
    await asAdmin(page);
    await openEditor(page, product);
    const description = page.getByRole('group', { name: /^Description/ });
    await description.getByLabel('Tiếng Việt').fill('');
    for (const size of ['M', 'L'])
      await page.getByRole('checkbox', { name: size, exact: true }).uncheck();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('alert').filter({ hasText: /to fix/ })).toBeFocused();
    await look(page, 'admin-product-editor-field-errors');
  });
});

test('admin-product-editor-name-taken', async ({ page }) => {
  // The name typed is one another product has. The editor sends only what changed, so the frame's
  // own-name-refused state cannot happen: the seeded product is renamed aside (*… (old)*, its title
  // here), a stand-in takes *Brown sugar milk tea*, and the row types that name. The stand-in goes
  // by its id; the seeded name comes back.
  await withEditorProduct(async (product) => {
    const seed = await admin<{ name: { en: string; vi: string } }>(`/admin/products/${product.id}`);
    let standIn: string | undefined;
    try {
      await admin(`/admin/products/${product.id}`, 'PATCH', {
        name: { en: `${seed.name.en} (old)`, vi: seed.name.vi },
      });
      standIn = (
        await admin('/admin/products', 'POST', {
          categoryId: product.categoryId,
          name: { en: seed.name.en, vi: 'e2e-stand-in' },
          basePriceVnd: 45_000,
          sizes: [{ size: 'M', priceDeltaVnd: 0 }],
          toppingIds: [],
        })
      ).id;
      await asAdmin(page);
      await page.goto(`/admin/products/${product.id}`);
      await expect(
        page.getByRole('heading', { level: 1, name: `${seed.name.en} (old)` }),
      ).toBeVisible();
      await page.getByRole('group', { name: /^Name/ }).getByLabel('English').fill(seed.name.en);
      await page.getByLabel('Base price (₫)').fill('45000');
      await page.getByRole('checkbox', { name: 'S', exact: true }).uncheck();
      await page.getByRole('button', { name: 'Save changes' }).click();
      await expect(page.getByText('Another product already uses this English name.')).toBeVisible();
      await expect(page.getByRole('alert').filter({ hasText: /1 thing to fix/ })).toBeFocused();
      await look(page, 'admin-product-editor-name-taken');
    } finally {
      if (standIn)
        sql('catalog', `delete from products where id = ${quote(standIn)} and ${notSeeded()}`);
      await admin(`/admin/products/${product.id}`, 'PATCH', { name: seed.name });
    }
  });
});

test('admin-product-editor-partial-failure', async ({ page }) => {
  // *Coconut jelly* ticked, then deleted in another session before the save: Basics and Sizes
  // save, Toppings does not. The topping is restored, and the product put back, afterwards.
  const coconut = (await admin<{ id: string; name: { en: string } }[]>('/admin/toppings')).find(
    (t) => t.name.en === 'Coconut jelly',
  )!;
  await withEditorProduct(
    async (product) => {
      try {
        await asAdmin(page);
        await openEditor(page, product);
        await page.getByRole('checkbox', { name: /Coconut jelly/ }).check();
        await admin(`/admin/toppings/${coconut.id}`, 'DELETE');
        await page.getByRole('button', { name: 'Save changes' }).click();
        await expect(
          page.getByText('Toppings didn’t save — “Coconut jelly” was deleted meanwhile.', {
            exact: false,
          }),
        ).toBeVisible();
        await expect(
          page.getByRole('status').filter({ hasText: 'Basics and Sizes saved' }),
        ).toBeVisible();
        await look(page, 'admin-product-editor-partial-failure');
      } finally {
        await admin(`/admin/toppings/${coconut.id}/restore`, 'POST');
      }
    },
    { withoutTopping: coconut.id },
  );
});

test('admin-product-editor-leave-prompt', async ({ page }) => {
  await withEditorProduct(async (product) => {
    await asAdmin(page);
    await openEditor(page, product);
    await page.getByRole('main').getByRole('link', { name: 'Products', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Leave without saving?' })).toBeVisible();
    await look(page, 'admin-product-editor-leave-prompt');
  });
});

test('admin-product-editor-deleted', async ({ page }) => {
  // The product deleted in *Seasonal*, then the category: restoring it is refused.
  await withEditorProduct(
    async (product) => {
      const seasonal = await admin('/admin/categories', 'POST', {
        name: { en: 'Seasonal', vi: 'Theo mùa' },
        sortOrder: 6,
      });
      try {
        await admin(`/admin/products/${product.id}`, 'PATCH', { categoryId: seasonal.id });
        await admin(`/admin/products/${product.id}`, 'DELETE');
        await admin(`/admin/categories/${seasonal.id}`, 'DELETE');
        await asAdmin(page);
        await openEditor(page, product, { edit: false });
        await page.getByRole('button', { name: 'Restore product' }).click();
        await expect(
          page.getByText('Can’t restore — its category “Seasonal” is deleted.', { exact: false }),
        ).toBeVisible();
        await look(page, 'admin-product-editor-deleted');
      } finally {
        await admin(`/admin/categories/${seasonal.id}/restore`, 'POST');
        await api(`/admin/products/${product.id}/restore`, {
          method: 'POST',
          token: await adminToken(),
        });
        await admin(`/admin/products/${product.id}`, 'PATCH', { categoryId: product.categoryId });
        purgeCatalog();
      }
    },
    { dirty: false },
  );
});

// ─── Promotions ─────────────────────────────────────────────────────────────────────────────

interface FramePromotion {
  code: string;
  description?: string;
  type: 'PERCENT' | 'FIXED';
  value: number;
  cap?: number;
  min?: number;
  /** Vietnam time. */
  starts: string;
  ends: string;
  max: number | null;
  used: number;
  active?: boolean;
}

// The list frame's six, newest first. Their windows keep the frame's states for years:
// ponytail: fixed dates — the running and scheduled ones end in 2030; move them on then.
const PROMOTIONS: FramePromotion[] = [
  {
    code: 'SUMMER15',
    description: 'June campaign — summer drinks',
    type: 'PERCENT',
    value: 15,
    cap: 20_000,
    min: 50_000,
    starts: '2026-06-01 00:00',
    ends: '2030-06-30 23:59',
    max: 200,
    used: 37,
  },
  {
    code: 'WELCOME10',
    description: 'First order campaign',
    type: 'PERCENT',
    value: 10,
    starts: '2026-01-01 00:00',
    ends: '2030-12-31 23:59',
    max: null,
    used: 412,
  },
  {
    code: 'NOV50K',
    type: 'FIXED',
    value: 50_000,
    min: 300_000,
    starts: '2030-11-10 00:00',
    ends: '2030-11-12 23:59',
    max: 100,
    used: 0,
  },
  {
    code: 'TET2026',
    type: 'PERCENT',
    value: 20,
    cap: 30_000,
    starts: '2026-01-20 00:00',
    ends: '2030-02-05 23:59',
    max: 500,
    used: 500,
  },
  {
    code: 'RAINYDAY',
    type: 'FIXED',
    value: 15_000,
    starts: '2025-09-01 00:00',
    ends: '2025-09-30 23:59',
    max: null,
    used: 88,
  },
  {
    code: 'STAFFPICK',
    type: 'PERCENT',
    value: 10,
    starts: '2026-10-01 00:00',
    ends: '2030-12-31 23:59',
    max: 50,
    used: 12,
    active: false,
  },
];
const PROMOTION_COLUMNS =
  'code, description, discount_type, discount_value, max_discount_vnd, min_subtotal_vnd, starts_at, ends_at, max_uses, used_count, per_user_limit, is_active, deleted_at, deleted_by_id, created_at, updated_at';

/**
 * The frame's promotions and no others: every live one hidden (soft-deleted) for the row, the
 * seed's SUMMER15 and WELCOME10 given the frame's values, the other four inserted — then the four
 * removed, the two put back as they were and the hidden ones shown again.
 */
async function withFramePromotions(body: (summer15: string) => Promise<void>) {
  const live = sql('ordering', 'select id from promotions where deleted_at is null').split('\n');
  const seeded = sql(
    'ordering',
    `select row_to_json(p) from promotions p where code in ('SUMMER15', 'WELCOME10')`,
  ).split('\n');
  const at = (local: string) => `timestamptz ${quote(`${local}+07`)}`;
  const values = (p: FramePromotion, rank: number) =>
    `${quote(p.code)}, ${p.description ? quote(p.description) : 'null'}, ${quote(p.type)}, ${p.value},
     ${p.cap ?? 'null'}, ${p.min ?? 0}, ${at(p.starts)}, ${at(p.ends)}, ${p.max ?? 'null'}, ${p.used},
     1, ${p.active ?? true}, null, null, timestamptz '2099-01-01' - interval '${rank} minutes', now()`;
  const by = sql('identity', `select id from users where email = ${quote(ADMIN)}`);
  sql(
    'ordering',
    `update promotions set deleted_at = now(), deleted_by_id = ${quote(by)} where deleted_at is null`,
  );
  try {
    sql(
      'ordering',
      PROMOTIONS.map((p, rank) =>
        p.code === 'SUMMER15' || p.code === 'WELCOME10'
          ? `update promotions set (${PROMOTION_COLUMNS}) = (${values(p, rank)}) where code = ${quote(p.code)};`
          : `insert into promotions (id, ${PROMOTION_COLUMNS}) values (gen_random_uuid(), ${values(p, rank)});`,
      ).join(' '),
    );
    await body(sql('ordering', `select id from promotions where code = 'SUMMER15'`));
  } finally {
    sql(
      'ordering',
      `delete from promotions where code in (${list(INSERTED_CODES)});
       ${seeded
         .map(
           (row) =>
             `update promotions p set (${PROMOTION_COLUMNS}) = (select ${PROMOTION_COLUMNS} from json_populate_record(null::promotions, ${quote(row)})) where p.id = (${quote(row)}::json ->> 'id')::uuid;`,
         )
         .join(' ')}
       update promotions set deleted_at = null, deleted_by_id = null where id in (${list(live)});`,
    );
  }
}

test('admin-promotions', async ({ page }) => {
  await withFramePromotions(async () => {
    await asAdmin(page);
    await page.goto('/admin/promotions');
    await expect(page.getByRole('row', { name: /STAFFPICK/ })).toContainText('Switched off');
    await look(page, 'admin-promotions');
  });
});

/** The new-promotion form filled as the frame fills it. */
async function fillSummer15(page: Page, { percent = '15', ends = '2026-06-30T23:59' } = {}) {
  await asAdmin(page);
  await page.goto('/admin/promotions/new');
  await page.getByRole('textbox', { name: /^Code/ }).fill('SUMMER15');
  await page.getByLabel(/^Description/).fill('June campaign — summer drinks');
  await page.getByLabel('Percent', { exact: true }).fill(percent);
  await page.getByLabel(/^Cap/).fill('20000');
  await page.getByLabel(/^Minimum subtotal/).fill('50000');
  await page.getByLabel(/^Starts/).fill('2026-06-01T00:00');
  await page.getByLabel(/^Ends/).fill(ends);
  await page.getByLabel(/^Total uses/).fill('200');
}

test('admin-promotions-create', async ({ page }) => {
  await fillSummer15(page);
  await expect(page.getByText(/^Customers see: 15% off/)).toBeVisible();
  await look(page, 'admin-promotions-create');
});

test('admin-promotions-create-errors', async ({ page }) => {
  // The form's own checks: 150 %, an end before the start (a taken code is the API's answer — its
  // own row, below).
  await fillSummer15(page, { percent: '150', ends: '2026-05-31T23:59' });
  await page.getByRole('button', { name: 'Create promotion' }).click();
  await expect(page.getByText('End after the start.', { exact: false })).toBeVisible();
  await look(page, 'admin-promotions-create-errors');
});

test('admin-promotions-code-taken', async ({ page }) => {
  // A valid form whose code the seed already has: the API refuses it.
  await fillSummer15(page);
  await page.getByRole('button', { name: 'Create promotion' }).click();
  await expect(
    page.getByText('This code is already taken (deleted codes count too).', { exact: false }),
  ).toBeVisible();
  await look(page, 'admin-promotions-code-taken');
});

test('admin-promotions-edit', async ({ page }) => {
  await withFramePromotions(async (id) => {
    await asAdmin(page);
    await page.goto(`/admin/promotions/${id}`);
    await page.getByLabel(/^Total uses/).fill('30');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(
      page.getByText('37 have already been used — the cap can’t be lower.', { exact: false }),
    ).toBeVisible();
    await look(page, 'admin-promotions-edit');
  });
});

test('admin-promotions-delete-confirm', async ({ page }) => {
  // The build asks on the edit page (*Delete* moved off the list row).
  await withFramePromotions(async (id) => {
    await asAdmin(page);
    await page.goto(`/admin/promotions/${id}`);
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Delete SUMMER15?' })).toBeVisible();
    await look(page, 'admin-promotions-delete-confirm');
  });
});

// ─── Users ──────────────────────────────────────────────────────────────────────────────────

test('admin-users', async ({ page }) => {
  // The first page is the twenty newest accounts: the frame's six on top, fourteen more under them.
  // Joined in the future, so no account made meanwhile (a worker's set-up) comes before them.
  const page1 = [LAN_ANH, KHOA, HA, BAO, MAI, HUY, ...MORE_PEOPLE];
  for (const [i, p] of page1.entries())
    await person(p, { joined: `2099-01-01 00:${String(59 - i).padStart(2, '0')}` });
  await asAdmin(page);
  await page.goto('/admin/users');
  await expect(page.getByRole('row').nth(1)).toContainText('Nguyễn Lan Anh');
  await expect(page.getByRole('row', { name: /Phạm Quốc Bảo/ })).toContainText(
    'Locked until 15 Nov',
  );
  await look(page, 'admin-users');
});

test('admin-users-empty-search', async ({ page }) => {
  await asAdmin(page);
  await page.goto('/admin/users?q=nobody-here-zz');
  await expect(page.getByText('No users match.')).toBeVisible();
  await look(page, 'admin-users-empty-search');
});

/** A customer frame's person with its history, and the admin on their page. */
async function customerPage(page: Page, who: Person) {
  needsFake();
  const { id, token } = await person({ ...who, deactivated: false }, { token: true });
  await customerHistory(id, token);
  if (who.deactivated)
    sql(
      'identity',
      `update users set deleted_at = timestamptz '2026-10-02 19:00+07' where id = ${quote(id)}`,
    );
  await asAdmin(page);
  await page.goto(`/admin/users/${id}`);
  await expect(page.getByRole('heading', { level: 1, name: who.name })).toBeVisible();
  return id;
}

test('admin-user-customer', async ({ page }) => {
  await customerPage(page, LAN_ANH);
  await expect(page.getByText('120 points')).toBeVisible();
  await look(page, 'admin-user-customer');
});

test('admin-user-customer-vi', async ({ page }) => {
  needsFake();
  const { id, token } = await person(LAN_ANH, { token: true });
  await customerHistory(id, token);
  const other = await otherAdmin(page);
  try {
    await page.goto(`/admin/users/${id}`);
    await toVietnamese(page);
    await expect(page.getByRole('heading', { level: 1, name: LAN_ANH.name })).toBeVisible();
    await look(page, 'admin-user-customer-vi');
  } finally {
    await other.demote();
  }
});

test('admin-user-staff', async ({ page }) => {
  const { id } = await person(KHOA);
  await asAdmin(page);
  await page.goto(`/admin/users/${id}`);
  await expect(page.getByRole('heading', { name: 'Counter activity' })).toBeVisible();
  await look(page, 'admin-user-staff');
});

test('admin-user-yourself', async ({ page }) => {
  // The frame's admin is Lê Thu Hà, signed in as herself (before her password goes: Google).
  const { id } = await person({ ...HA, google: false });
  await signIn(page, HA.email, PASSWORD);
  await expect(page.getByRole('button', { name: 'account menu' })).toBeVisible();
  sql(
    'identity',
    `update users set password_hash = null, firebase_uid = 'screens-' || id where id = ${quote(id)}`,
  );
  await page.goto(`/admin/users/${id}`);
  await expect(page.getByRole('button', { name: 'Change role…' })).toBeDisabled();
  await look(page, 'admin-user-yourself');
});

test('admin-user-locked-until', async ({ page }) => {
  await customerPage(page, BAO);
  await expect(page.getByText(`Reason (admins only): ${LOCK_REASON}`)).toBeVisible();
  await look(page, 'admin-user-locked-until');
});

test('admin-user-locked', async ({ page }) => {
  const { id } = await person(HUY);
  await asAdmin(page);
  await page.goto(`/admin/users/${id}`);
  await expect(page.getByRole('button', { name: 'Unlock' })).toBeVisible();
  await look(page, 'admin-user-locked');
});

test('admin-user-deactivated', async ({ page }) => {
  await customerPage(page, MAI);
  await expect(page.getByRole('button', { name: 'Restore account' })).toBeVisible();
  await look(page, 'admin-user-deactivated');
});

test('admin-user-role-confirm', async ({ page }) => {
  await customerPage(page, MINH);
  await page.getByRole('button', { name: 'Change role…' }).click();
  await expect(page.getByRole('dialog', { name: 'Make Nguyễn Minh Staff?' })).toBeVisible();
  await look(page, 'admin-user-role-confirm');
});

test('admin-user-lock-dialog', async ({ page }) => {
  await customerPage(page, MINH);
  await page.getByRole('button', { name: 'Lock account…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Lock Nguyễn Minh’s account?' });
  await dialog.getByLabel(/^Reason/).fill(LOCK_REASON);
  await dialog.getByLabel(/^Until/).fill('2026-11-15');
  await look(page, 'admin-user-lock-dialog');
});

test('admin-user-deactivate-confirm', async ({ page }) => {
  await customerPage(page, MINH);
  await page.getByRole('button', { name: 'Deactivate…' }).click();
  await expect(page.getByRole('dialog', { name: 'Deactivate Nguyễn Minh?' })).toBeVisible();
  await look(page, 'admin-user-deactivate-confirm');
});

test('admin-user-last-admin', async ({ page }) => {
  // Conditional — two sessions: this page is a second admin's, left open while the seeded admin
  // demotes them; it then tries to demote the seeded admin, now the only one. (The frame's target
  // is an admin of its own; the seeded admin is never changed, so the target here is the seeded one.)
  const strays = await admin<{ id: string; email: string }[]>('/admin/users?role=ADMIN');
  for (const stray of strays.filter((u) => u.email.startsWith('e2e-')))
    await admin(`/admin/users/${stray.id}/role`, 'PATCH', { role: 'STAFF' });
  const other = await otherAdmin(page);
  try {
    const seed = strays.find((u) => u.email === ADMIN)!;
    await page.goto(`/admin/users/${seed.id}`);
    await expect(page.getByRole('heading', { name: 'Access' })).toBeVisible();
    await other.demote();
    await page.getByRole('button', { name: 'Change role…' }).click();
    await page.getByRole('dialog').getByRole('radio', { name: 'Customer' }).check();
    await page.getByRole('dialog').getByRole('button', { name: 'Change role' }).click();
    await expect(
      page.getByText(
        'BrewLite needs at least one active admin — make someone else an admin first.',
      ),
    ).toBeVisible();
    await look(page, 'admin-user-last-admin');
  } finally {
    await other.demote(); // a no-op once demoted
  }
});

// ─── Orders ─────────────────────────────────────────────────────────────────────────────────

/**
 * The list frames' seven orders (`105:5029`), each by its frame customer, then moved onto
 * 20–22 Oct 2025 — a month with no other orders — at the frame's times; back afterwards.
 */
async function withFrameOrders(body: () => Promise<void>) {
  needsFake();
  const customer = async (name: string) => {
    resetRateLimits();
    const { email } = await createAccount(newEmail(), name);
    return userToken(email);
  };
  const lan = await customer('Nguyễn Lan Anh');
  const son = await customer('Võ Thanh Sơn');
  const an = await customer('Phạm Hoài An');
  const tung = await customer('Lê Văn Tùng');
  const ngoc = await customer('Trần Bảo Ngọc');
  const o1027 = await placeOrder(son, {
    lines: [
      { product: 'Salted cream coffee', size: 'S' },
      { product: 'Bánh mì', size: 'S' },
    ],
  });
  await cancelled(son, o1027);
  const o1031 = await cancelled(lan, await placeOrder(lan, { lines: MATCHA_FRAPPE }));
  const o1036 = await cancelled(
    an,
    await placeOrder(an, {
      lines: [
        { product: 'Latte', size: 'M' },
        { product: 'Tiramisu', size: 'S' },
      ],
    }),
  );
  const o1038 = await paid(
    lan,
    await placeOrder(lan, { lines: ICED_MILK_COFFEE_TWICE }),
    'PREPARING',
    'READY',
    'COMPLETED',
  );
  const o1040 = await placeOrder(tung, {
    lines: [{ product: 'Matcha frappé', size: 'M', quantity: 2 }],
  });
  await failedOnce(tung, o1040);
  const o1041 = await paid(
    ngoc,
    await placeOrder(ngoc, { lines: [{ product: 'Americano', size: 'L' }] }),
  );
  const o1042 = await paid(
    lan,
    await placeOrder(lan, { promoCode: 'WELCOME10', note: FRAME_NOTE }),
    'PREPARING',
    'READY',
  );
  // The refunds the frame shows still pending and failed (the fake provider refunds at once).
  sql(
    'ordering',
    `update orders set refund_status = 'PENDING' where id = ${quote(o1036.id)};
     update orders set refund_status = 'FAILED' where id = ${quote(o1027.id)};`,
  );
  const back = moveOrders('created_at', {
    [o1042.id]: '2025-10-22 14:20',
    [o1041.id]: '2025-10-22 14:12',
    [o1040.id]: '2025-10-22 14:05',
    [o1038.id]: '2025-10-22 13:40',
    [o1036.id]: '2025-10-22 13:20',
    [o1031.id]: '2025-10-21 17:45',
    [o1027.id]: '2025-10-20 08:05',
  });
  try {
    await body();
  } finally {
    back();
    sql(
      'ordering',
      `update orders set refund_status = 'REFUNDED' where id in (${list([o1036.id, o1027.id])})`,
    );
  }
}

const OCTOBER = 'from=2025-10-01&to=2025-10-31';

test('admin-orders', async ({ page }) => {
  await withFrameOrders(async () => {
    await asAdmin(page);
    await page.goto(`/admin/orders?${OCTOBER}`);
    await expect(page.getByRole('img', { name: /^Order \d+$/ })).toHaveCount(7);
    await look(page, 'admin-orders');
  });
});

test('admin-orders-filtered', async ({ page }) => {
  await withFrameOrders(async () => {
    await asAdmin(page);
    await page.goto(`/admin/orders?status=CANCELLED&${OCTOBER}`);
    await expect(page.getByRole('img', { name: /^Order \d+$/ })).toHaveCount(3);
    await look(page, 'admin-orders-filtered');
  });
});

test('admin-orders-empty', async ({ page }) => {
  await asAdmin(page);
  await page.goto('/admin/orders?orderNo=999999');
  await expect(page.getByText('No orders match.')).toBeVisible();
  await look(page, 'admin-orders-empty');
});

/** The order frame's #1042 (`105:5835`): failed once, paid, brewing, ready — at fixed times. */
async function order1042() {
  needsFake();
  resetRateLimits();
  const { email } = await createAccount(newEmail(), 'Nguyễn Lan Anh');
  const token = await userToken(email);
  const order = await placeOrder(token, { promoCode: 'WELCOME10', note: FRAME_NOTE });
  await failedOnce(token, order);
  await paid(token, order, 'PREPARING', 'READY');
  pinOrder(order.id, '2025-09-15 14:20');
  return { order, token };
}

const openOrder = async (page: Page, id: string) => {
  await page.goto(`/admin/orders/${id}`);
  await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
};

test('admin-order', async ({ page }) => {
  const { order } = await order1042();
  await asAdmin(page);
  await openOrder(page, order.id);
  await expect(page.getByRole('heading', { name: 'Timeline' })).toBeVisible();
  await look(page, 'admin-order');
});

test('admin-order-vi', async ({ page }) => {
  const { order } = await order1042();
  const other = await otherAdmin(page);
  try {
    await openOrder(page, order.id);
    await toVietnamese(page);
    await look(page, 'admin-order-vi');
  } finally {
    await other.demote();
  }
});

test('admin-order-points', async ({ page }) => {
  // Points earned on one order, then spent on the frame's cart.
  needsFake();
  resetRateLimits();
  const { email } = await createAccount(newEmail(), 'Nguyễn Lan Anh');
  const token = await userToken(email);
  await paid(
    token,
    await placeOrder(token, { lines: [{ product: 'Latte', size: 'L', quantity: 5 }] }),
  );
  const order = await placeOrder(token, { note: FRAME_NOTE, pointsToRedeem: 29 });
  await paid(token, order, 'PREPARING', 'READY');
  pinOrder(order.id, '2025-09-15 14:20');
  await asAdmin(page);
  await openOrder(page, order.id);
  await expect(page.getByText(/points spent/i)).toBeVisible();
  await look(page, 'admin-order-points');
});

test('admin-order-cancelled', async ({ page }) => {
  needsFake();
  resetRateLimits();
  const { email } = await createAccount(newEmail(), 'Nguyễn Lan Anh');
  const token = await userToken(email);
  const order = await cancelled(token, await placeOrder(token, { note: FRAME_NOTE }));
  pinOrder(order.id, '2025-09-15 14:20');
  await asAdmin(page);
  await openOrder(page, order.id);
  await expect(page.getByRole('heading', { name: 'Refund' })).toBeVisible();
  await look(page, 'admin-order-cancelled');
});

test('admin-order-not-found', async ({ page }) => {
  await asAdmin(page);
  await page.goto('/admin/orders/00000000-0000-7000-8000-000000000000');
  await expect(page.getByRole('heading', { name: 'Order not found.' })).toBeVisible();
  await look(page, 'admin-order-not-found');
});

// ─── Sales ──────────────────────────────────────────────────────────────────────────────────

test('admin-sales', async ({ page }) => {
  // The stack's own sales, masked; ten products sold today, so the top-ten table is full and the
  // page as tall as the frame whatever else sold.
  needsFake();
  resetRateLimits();
  const token = await userToken((await createAccount()).email);
  const ten: LineSpec[] = [];
  for (const p of (await publicMenu()).products.filter((x) => !x.isSoldOut).slice(0, 10))
    ten.push({ product: p.name.en, size: (await productDetail(p.id)).sizes[0]!.size });
  await paid(token, await placeOrder(token, { lines: ten }), 'PREPARING', 'READY', 'COMPLETED');
  await asAdmin(page);
  await page.goto('/admin');
  await expect(page.getByRole('table', { name: /Top/ }).locator('tbody tr')).toHaveCount(10);
  // The range's figures, chart and tables are the stack's own sales too: masked here, where they
  // vary (the quiet row's are known, and drawn).
  const range = page.getByRole('region', { name: 'Sales' }).locator(':scope > div');
  await look(page, 'admin-sales', { mask: [range.nth(1), range.nth(2), range.nth(3)] });
});

test('admin-sales-quiet', async ({ page }) => {
  // Conditional — known data: a quiet past week (1–7 Nov 2025, before any order in the stack)
  // given the frame's few sales: paid orders moved onto its days, back afterwards.
  needsFake();
  resetRateLimits();
  const token = await userToken((await createAccount()).email);
  const days = [
    '2025-11-03 09:10',
    '2025-11-03 10:40',
    '2025-11-03 15:05',
    '2025-11-04 08:30',
    '2025-11-04 16:20',
    '2025-11-06 11:00',
    '2025-11-07 07:45',
    '2025-11-07 09:30',
    '2025-11-07 13:15',
  ];
  const sold: Record<string, string> = {};
  const menu: LineSpec[][] = [
    [{ product: 'Iced milk coffee', size: 'S' }],
    [{ product: 'Croissant', size: 'S' }],
    [{ product: 'Kumquat tea', size: 'M' }],
  ];
  for (const [i, at] of days.entries()) {
    const order = await paid(
      token,
      await placeOrder(token, { lines: menu[i % 3]! }),
      'PREPARING',
      'READY',
      'COMPLETED',
    );
    sold[order.id] = at;
  }
  const back = moveOrders('paid_at', sold);
  try {
    await asAdmin(page);
    await page.goto('/admin?range=custom&from=2025-11-01&to=2025-11-07');
    await expect(page.getByRole('table', { name: /Per day/ }).locator('tbody tr')).toHaveCount(7);
    await look(page, 'admin-sales-quiet');
  } finally {
    back();
  }
});

test('admin-sales-range-too-long', async ({ page }) => {
  await asAdmin(page);
  await page.goto('/admin?range=custom&from=2026-01-01&to=2026-04-10');
  await expect(page.getByText('That range is 100 days — choose 93 days or fewer.')).toBeVisible();
  await look(page, 'admin-sales-range-too-long');
});
